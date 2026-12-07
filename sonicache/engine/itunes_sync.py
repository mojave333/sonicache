"""Selective album synchronization with iTunes / Apple Music.

Tracks synced album signatures and iTunes PersistentIDs in `itunes_sync.json`,
transcodes incompatible formats (FLAC -> ALAC .m4a, Opus/OGG -> MP3 320 kbps)
via bundled ffmpeg, and dispatches through Windows COM, macOS AppleScript, or
the Automatically Add folder fallback.
"""

from __future__ import annotations

import hashlib
import os
import subprocess
import sys
import threading
from pathlib import Path

from .. import logs
from . import folders, tagger

REGISTRY_FILE = "itunes_sync.json"
ITUNES_NATIVE_SUFFIXES = frozenset({".mp3", ".m4a", ".mp4", ".aac", ".wav", ".aiff", ".aif"})

_registry_lock = threading.Lock()
_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0


class ItunesSyncError(Exception):
    """Raised when an album or track cannot be prepared or synced to iTunes."""


def norm_key(path: str | Path) -> str:
    return os.path.normcase(os.path.abspath(str(Path(path).expanduser())))


def _registry_path() -> Path:
    return logs.data_dir() / REGISTRY_FILE


def load_registry() -> dict:
    with _registry_lock:
        data = logs.read_json(_registry_path(), dict)
        return data if isinstance(data, dict) else {}


def save_registry(data: dict) -> None:
    with _registry_lock:
        logs.write_json(_registry_path(), data if isinstance(data, dict) else {})


def _entry_audio_files(path: Path) -> list[Path]:
    if path.is_dir():
        return sorted(folders.album_files(path)[0], key=lambda p: p.name.casefold())
    if path.is_file() and folders.is_audio(path):
        return [path]
    return []


def album_signature(path: str | Path) -> str:
    """Computes a stable digest over an album's audio files, cover file, mtime_ns, and size."""
    target = Path(path).expanduser()
    files = _entry_audio_files(target)
    if not files:
        return ""
    h = hashlib.sha256()
    for f in files:
        try:
            st = f.stat()
            h.update(f"{f.name}|{st.st_mtime_ns}|{st.st_size}\n".encode("utf-8", "replace"))
        except OSError:
            continue
    if target.is_dir():
        cover = folders.cover_file(target)
        if cover and cover.is_file():
            try:
                st = cover.stat()
                h.update(f"__cover__|{cover.name}|{st.st_mtime_ns}|{st.st_size}\n".encode("utf-8", "replace"))
            except OSError:
                pass
    return h.hexdigest()


def album_sync_status(path: str | Path, registry: dict | None = None) -> str:
    """Returns 'none', 'synced', or 'outdated' for an album or single track."""
    reg = load_registry() if registry is None else registry
    entry = reg.get(norm_key(path))
    if not isinstance(entry, dict):
        return "none"
    current_sig = album_signature(path)
    if not current_sig:
        return "none"
    return "synced" if entry.get("signature") == current_sig else "outdated"


def statuses_for(paths: list[str]) -> dict[str, str]:
    reg = load_registry()
    return {str(p): album_sync_status(p, reg) for p in paths or []}


def forget_album(path: str | Path) -> bool:
    key = norm_key(path)
    with _registry_lock:
        data = logs.read_json(_registry_path(), dict)
        if not isinstance(data, dict) or key not in data:
            return False
        data.pop(key, None)
        logs.write_json(_registry_path(), data)
        return True


def update_renamed_paths(renames: list[dict]) -> int:
    """Keeps track-level PersistentID mappings intact after Tag->Filename renames."""
    if not renames:
        return 0
    changed = 0
    with _registry_lock:
        data = logs.read_json(_registry_path(), dict)
        if not isinstance(data, dict) or not data:
            return 0
        for item in renames:
            old_p = Path(str(item.get("old_path") or ""))
            new_p = Path(str(item.get("new_path") or ""))
            if not old_p.name or not new_p.name:
                continue
            album_key = norm_key(old_p.parent)
            entry = data.get(album_key)
            if not isinstance(entry, dict):
                continue
            tracks = entry.get("tracks")
            if isinstance(tracks, dict) and old_p.name in tracks:
                tracks[new_p.name] = tracks.pop(old_p.name)
                changed += 1
        if changed:
            logs.write_json(_registry_path(), data)
    return changed


def _run_ffmpeg(command: list[str], stop: threading.Event | None = None) -> None:
    proc = subprocess.Popen(
        command,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        creationflags=_NO_WINDOW,
    )
    try:
        while proc.poll() is None:
            if stop is not None and stop.is_set():
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
                raise ItunesSyncError("Cancelled")
            try:
                proc.wait(timeout=0.2)
            except subprocess.TimeoutExpired:
                continue
        if proc.returncode != 0:
            err = (proc.stderr.read().decode("utf-8", "replace") if proc.stderr else "").strip()
            last = err.splitlines()[-1] if err else f"ffmpeg exited with {proc.returncode}"
            raise ItunesSyncError(last)
    finally:
        if proc.stderr:
            proc.stderr.close()


def _copy_tags_and_cover(source: Path, dest: Path) -> None:
    """Transfers extended tags and artwork from source (e.g. FLAC/Opus) to transcoded file."""
    info = tagger.read_track_tags(source)
    patch = {field: info[field] for field in tagger.TAG_FIELDS if info.get(field) not in ("", False, None)}
    cover_bytes = folders.embedded_cover(source)
    if not cover_bytes and source.parent.is_dir():
        cf = folders.cover_file(source.parent)
        if cf and cf.is_file():
            try:
                cover_bytes = cf.read_bytes()
            except OSError:
                cover_bytes = None
    if cover_bytes:
        patch["cover"] = {
            "action": "set",
            "bytes": cover_bytes,
            "mime": tagger.detect_image_mime(cover_bytes),
        }
    if patch:
        tagger.write_track_patch(dest, patch)


def prepare_track_for_itunes(
    source: Path,
    staging_dir: Path,
    ffmpeg: str | None,
    stop: threading.Event | None = None,
) -> tuple[Path, str, bool]:
    """Ensures a track is in an iTunes-compatible format.

    Returns (ready_path, format_tag, is_temp).
    - Native formats (.mp3, .m4a, .mp4, .aac, .wav, .aiff): returned as-is.
    - .flac -> ALAC .m4a (lossless) in staging_dir.
    - Other formats (.opus, .ogg, etc.) -> MP3 320 kbps in staging_dir.
    """
    ext = source.suffix.lower()
    if ext in ITUNES_NATIVE_SUFFIXES:
        return (source, ext.lstrip("."), False)

    if not ffmpeg:
        raise ItunesSyncError(f"ffmpeg is required to convert {source.name} for iTunes")

    staging_dir.mkdir(parents=True, exist_ok=True)
    if ext == ".flac":
        dest = staging_dir / f"{source.stem}.m4a"
        cmd = [
            ffmpeg, "-y", "-hide_banner", "-nostdin", "-loglevel", "error",
            "-i", str(source), "-map", "0:a:0", "-c:a", "alac", str(dest),
        ]
        _run_ffmpeg(cmd, stop=stop)
        _copy_tags_and_cover(source, dest)
        return (dest, "alac", True)

    dest = staging_dir / f"{source.stem}.mp3"
    cmd = [
        ffmpeg, "-y", "-hide_banner", "-nostdin", "-loglevel", "error",
        "-i", str(source), "-map", "0:a:0", "-c:a", "libmp3lame", "-b:a", "320k",
        "-id3v2_version", "3", str(dest),
    ]
    _run_ffmpeg(cmd, stop=stop)
    _copy_tags_and_cover(source, dest)
    return (dest, "mp3", True)
