"""Selective album synchronization with iTunes / Apple Music.

Tracks synced album signatures and iTunes PersistentIDs in `itunes_sync.json`,
transcodes incompatible formats (FLAC -> ALAC .m4a, Opus/OGG -> MP3 320 kbps)
via bundled ffmpeg, and dispatches through Windows COM, macOS AppleScript, or
the Automatically Add folder fallback.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Callable
from pathlib import Path

from . import folders, tagger
from .downloader import find_itunes_folder

REGISTRY_FILE = "itunes_sync.json"
ITUNES_NATIVE_SUFFIXES = frozenset({".mp3", ".m4a", ".mp4", ".aac", ".wav", ".aiff", ".aif"})

_registry_lock = threading.Lock()
_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0


class ItunesSyncError(Exception):
    """Raised when an album or track cannot be prepared or synced to iTunes."""


def norm_key(path: str | Path) -> str:
    return os.path.normcase(os.path.abspath(str(Path(path).expanduser())))


def _data_dir() -> Path:
    if sys.platform == "win32":
        base = Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or (Path.home() / ".local" / "share"))
    return base / "Sonicache"


def _registry_path() -> Path:
    return _data_dir() / REGISTRY_FILE


def load_registry() -> dict:
    with _registry_lock:
        path = _registry_path()
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}


def save_registry(data: dict) -> None:
    with _registry_lock:
        path = _registry_path()
        payload = data if isinstance(data, dict) else {}
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(path)


_SYNCABLE_SUFFIXES = folders.AUDIO_SUFFIXES | ITUNES_NATIVE_SUFFIXES | {".flac", ".ogg", ".opus"}


def _entry_audio_files(path: Path) -> list[Path]:
    if path.is_dir():
        found = list(folders.album_files(path)[0])
        seen = {p.resolve() for p in found}
        for child in path.rglob("*"):
            if child.is_file() and child.suffix.lower() in _SYNCABLE_SUFFIXES:
                rp = child.resolve()
                if rp not in seen:
                    seen.add(rp)
                    found.append(child)
        return sorted(found, key=lambda p: p.name.casefold())
    if path.is_file() and path.suffix.lower() in _SYNCABLE_SUFFIXES:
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
    data = load_registry()
    if key not in data:
        return False
    data.pop(key, None)
    save_registry(data)
    return True


def update_renamed_paths(renames: list[dict]) -> int:
    """Keeps track-level PersistentID mappings intact after Tag->Filename renames."""
    if not renames:
        return 0
    changed = 0
    data = load_registry()
    if not data:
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
        save_registry(data)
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


# ---------- Transport backends & orchestration ----------

_COM_TIMEOUT = 120

_POWERSHELL_COM_SCRIPT = r"""
param(
    [Parameter(Mandatory=$true)][string]$JobFile,
    [Parameter(Mandatory=$true)][string]$OutFile
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Get-PersistentIdHex($itunes, $track) {
    $hi = [uint32]([BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$itunes.ITObjectPersistentIDHigh($track)), 0))
    $lo = [uint32]([BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$itunes.ITObjectPersistentIDLow($track)), 0))
    return ('{0:X8}{1:X8}' -f $hi, $lo)
}

function Find-TrackByPid($library, [string]$pidHex) {
    if ([string]::IsNullOrWhiteSpace($pidHex) -or $pidHex.Length -ne 16) { return $null }
    try {
        $hi = [BitConverter]::ToInt32([BitConverter]::GetBytes([Convert]::ToUInt32($pidHex.Substring(0, 8), 16)), 0)
        $lo = [BitConverter]::ToInt32([BitConverter]::GetBytes([Convert]::ToUInt32($pidHex.Substring(8, 8), 16)), 0)
        return $library.Tracks.ItemByPersistentID($hi, $lo)
    } catch {
        return $null
    }
}

function Apply-Tags($track, $tags, [string]$coverPath) {
    if ($null -ne $tags.title -and $tags.title -ne '') { $track.Name = [string]$tags.title }
    if ($null -ne $tags.artist) { $track.Artist = [string]$tags.artist }
    if ($null -ne $tags.album) { $track.Album = [string]$tags.album }
    if ($null -ne $tags.album_artist) { $track.AlbumArtist = [string]$tags.album_artist }
    if ($null -ne $tags.genre) { $track.Genre = [string]$tags.genre }
    if ($null -ne $tags.comment) { $track.Comment = [string]$tags.comment }
    if ($null -ne $tags.composer) { $track.Composer = [string]$tags.composer }
    if ($null -ne $tags.lyrics) { $track.Lyrics = [string]$tags.lyrics }
    if ($null -ne $tags.compilation) { $track.Compilation = [bool]$tags.compilation }
    if ($tags.year -match '^\d{4}') { $track.Year = [int]$matches[0] }
    if ($tags.track_num -gt 0) { $track.TrackNumber = [int]$tags.track_num }
    if ($tags.track_total -gt 0) { $track.TrackCount = [int]$tags.track_total }
    if ($tags.disc_num -gt 0) { $track.DiscNumber = [int]$tags.disc_num }
    if ($tags.disc_total -gt 0) { $track.DiscCount = [int]$tags.disc_total }
    if (-not [string]::IsNullOrWhiteSpace($coverPath) -and (Test-Path -LiteralPath $coverPath)) {
        try {
            while ($track.Artwork.Count -gt 0) { $track.Artwork.Item(1).Delete() }
        } catch {}
        try { $track.AddArtworkFromFile($coverPath) | Out-Null } catch {}
    }
}

try {
    $payload = Get-Content -LiteralPath $JobFile -Raw -Encoding UTF8 | ConvertFrom-Json
    $itunes = New-Object -ComObject iTunes.Application
    $library = $itunes.LibraryPlaylist
    $results = @()

    foreach ($item in $payload.tracks) {
        $existing = $null
        if ($item.persistent_id) {
            $existing = Find-TrackByPid $library ([string]$item.persistent_id)
        }
        if ($null -ne $existing -and -not [bool]$item.replace_file) {
            Apply-Tags $existing $item.tags ([string]$item.cover_path)
            $results += [ordered]@{
                source_name = [string]$item.source_name
                persistent_id = (Get-PersistentIdHex $itunes $existing)
                itunes_path = [string]$existing.Location
                action = 'updated'
            }
            continue
        }
        if ($null -ne $existing -and [bool]$item.replace_file) {
            try { $existing.Delete() } catch {}
        }
        $status = $library.AddFile([string]$item.ready_path)
        if ($null -ne $status) {
            $deadline = (Get-Date).AddSeconds(30)
            while ($status.InProgress -and (Get-Date) -lt $deadline) {
                Start-Sleep -Milliseconds 100
            }
            $addedTrack = $null
            if ($status.Tracks -and $status.Tracks.Count -gt 0) {
                $addedTrack = $status.Tracks.Item(1)
            }
            if ($null -ne $addedTrack) {
                Apply-Tags $addedTrack $item.tags ([string]$item.cover_path)
                $results += [ordered]@{
                    source_name = [string]$item.source_name
                    persistent_id = (Get-PersistentIdHex $itunes $addedTrack)
                    itunes_path = [string]$addedTrack.Location
                    action = 'added'
                }
            }
        }
    }

    $out = [ordered]@{ ok = $true; tracks = $results }
    [System.IO.File]::WriteAllText($OutFile, ($out | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
} catch {
    $out = [ordered]@{ ok = $false; error = $_.Exception.Message; tracks = @() }
    [System.IO.File]::WriteAllText($OutFile, ($out | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))
    exit 1
}
"""


def _has_windows_itunes_com() -> bool:
    if sys.platform != "win32":
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, r"iTunes.Application"):
            return True
    except OSError:
        return False


def detect_backend() -> str:
    """Detects the best available iTunes / Apple Music sync backend."""
    if sys.platform == "win32":
        if _has_windows_itunes_com():
            return "com"
        if find_itunes_folder() is not None:
            return "autoadd"
        return "none"
    if sys.platform == "darwin":
        if Path("/System/Applications/Music.app").exists() or Path("/Applications/iTunes.app").exists():
            return "applescript"
        if find_itunes_folder() is not None:
            return "autoadd"
        return "none"
    if find_itunes_folder() is not None:
        return "autoadd"
    return "none"


def _parse_int_pair(raw: str) -> tuple[int, int]:
    text = str(raw or "").strip()
    if not text:
        return (0, 0)
    parts = text.split("/", 1)
    n = int(parts[0].strip()) if parts[0].strip().isdigit() else 0
    t_val = int(parts[1].strip()) if len(parts) > 1 and parts[1].strip().isdigit() else 0
    return (n, t_val)


def _extract_cover_to_file(source: Path, staging_dir: Path, idx: int) -> str:
    data = folders.embedded_cover(source)
    if not data and source.parent.is_dir():
        cf = folders.cover_file(source.parent)
        if cf and cf.is_file():
            try:
                data = cf.read_bytes()
            except OSError:
                data = None
    if not data:
        return ""
    mime = tagger.detect_image_mime(data)
    ext = ".png" if mime == "image/png" else ".jpg"
    out = staging_dir / f"_cover_{idx}{ext}"
    out.write_bytes(data)
    return str(out)


class ComBackend:
    """Windows classic iTunes COM bridge via a single batch PowerShell invocation."""

    def sync_album(
        self,
        album_path: Path,
        prepared: list[dict],
        existing: dict,
        staging_dir: Path,
        *,
        force: bool = False,
        timeout: int = _COM_TIMEOUT,
    ) -> dict:
        script_path = staging_dir / "_itunes_sync.ps1"
        job_path = staging_dir / "_itunes_job.json"
        out_path = staging_dir / "_itunes_out.json"
        script_path.write_text(_POWERSHELL_COM_SCRIPT, encoding="utf-8-sig")

        existing_tracks = existing.get("tracks") if isinstance(existing, dict) else {}
        job_tracks = []
        for idx, item in enumerate(prepared):
            src: Path = item["source"]
            prev = existing_tracks.get(src.name) if isinstance(existing_tracks, dict) else None
            pid = str(prev.get("persistent_id") or "") if isinstance(prev, dict) else ""
            tags = item["tags"]
            tr_n, tr_t = _parse_int_pair(tags.get("track", ""))
            dc_n, dc_t = _parse_int_pair(tags.get("disc", ""))
            cover_path = _extract_cover_to_file(src, staging_dir, idx)
            job_tracks.append({
                "source_name": src.name,
                "ready_path": str(item["ready_path"]),
                "persistent_id": pid,
                "replace_file": bool(force and pid),
                "cover_path": cover_path,
                "tags": {
                    "title": tags.get("title") or src.stem,
                    "artist": tags.get("artist") or "",
                    "album": tags.get("album") or "",
                    "album_artist": tags.get("album_artist") or "",
                    "genre": tags.get("genre") or "",
                    "year": tags.get("year") or "",
                    "comment": tags.get("comment") or "",
                    "composer": tags.get("composer") or "",
                    "lyrics": tags.get("lyrics") or "",
                    "compilation": bool(tags.get("compilation", False)),
                    "track_num": tr_n,
                    "track_total": tr_t,
                    "disc_num": dc_n,
                    "disc_total": dc_t,
                },
            })

        job_path.write_text(json.dumps({"tracks": job_tracks}, ensure_ascii=False), encoding="utf-8-sig")

        cmd = [
            "powershell.exe",
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(script_path),
            "-JobFile",
            str(job_path),
            "-OutFile",
            str(out_path),
        ]
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=timeout,
                creationflags=_NO_WINDOW,
            )
        except subprocess.TimeoutExpired:
            raise ItunesSyncError("iTunes COM timeout (120s)")

        if not out_path.is_file():
            err = (proc.stderr or proc.stdout or f"PowerShell exited with {proc.returncode}").strip()
            raise ItunesSyncError(err)

        resp = json.loads(out_path.read_text(encoding="utf-8-sig"))
        if not resp.get("ok"):
            raise ItunesSyncError(str(resp.get("error") or "iTunes COM error"))
        return resp


class AppleScriptBackend:
    """macOS Music.app sync via osascript."""

    def sync_album(
        self,
        album_path: Path,
        prepared: list[dict],
        existing: dict,
        staging_dir: Path,
        *,
        force: bool = False,
        timeout: int = _COM_TIMEOUT,
    ) -> dict:
        existing_tracks = existing.get("tracks") if isinstance(existing, dict) else {}
        results = []
        for item in prepared:
            src: Path = item["source"]
            ready: Path = item["ready_path"]
            prev = existing_tracks.get(src.name) if isinstance(existing_tracks, dict) else None
            pid = str(prev.get("persistent_id") or "") if isinstance(prev, dict) else ""
            tags = item["tags"]
            if pid and not force:
                script = (
                    'on run argv\n'
                    '  set pid to item 1 of argv\n'
                    '  set tTitle to item 2 of argv\n'
                    '  set tArtist to item 3 of argv\n'
                    '  set tAlbum to item 4 of argv\n'
                    '  tell application "Music"\n'
                    '    set matches to (every track of library playlist 1 whose persistent ID is pid)\n'
                    '    if (count of matches) > 0 then\n'
                    '      set tr to item 1 of matches\n'
                    '      set name of tr to tTitle\n'
                    '      set artist of tr to tArtist\n'
                    '      set album of tr to tAlbum\n'
                    '      return persistent ID of tr\n'
                    '    end if\n'
                    '  end tell\n'
                    '  return ""\n'
                    'end run\n'
                )
                proc = subprocess.run(
                    ["osascript", "-e", script, pid, tags.get("title") or src.stem, tags.get("artist") or "", tags.get("album") or ""],
                    capture_output=True, text=True, timeout=timeout,
                )
                if proc.returncode == 0 and proc.stdout.strip():
                    results.append({"source_name": src.name, "persistent_id": proc.stdout.strip(), "itunes_path": "", "action": "updated"})
                    continue
            add_script = (
                'on run argv\n'
                '  set p to POSIX file (item 1 of argv)\n'
                '  tell application "Music"\n'
                '    set tr to add p to library playlist 1\n'
                '    return persistent ID of tr\n'
                '  end tell\n'
                'end run\n'
            )
            proc = subprocess.run(["osascript", "-e", add_script, str(ready)], capture_output=True, text=True, timeout=timeout)
            if proc.returncode != 0:
                raise ItunesSyncError((proc.stderr or "osascript failed").strip())
            results.append({"source_name": src.name, "persistent_id": proc.stdout.strip(), "itunes_path": "", "action": "added"})
        return {"ok": True, "tracks": results}


class AutoAddBackend:
    """Fallback sync by dropping prepared tracks into Automatically Add to iTunes / Apple Music."""

    def sync_album(
        self,
        album_path: Path,
        prepared: list[dict],
        existing: dict,
        staging_dir: Path,
        *,
        force: bool = False,
        timeout: int = _COM_TIMEOUT,
    ) -> dict:
        dest_dir = find_itunes_folder()
        if not dest_dir or not dest_dir.is_dir():
            raise ItunesSyncError("iTunes / Apple Music auto-add folder not found")
        results = []
        for item in prepared:
            src: Path = item["source"]
            ready: Path = item["ready_path"]
            temp_copy = staging_dir / f"_drop_{ready.name}"
            shutil.copy2(ready, temp_copy)
            final = dest_dir / ready.name
            shutil.move(str(temp_copy), str(final))
            results.append({
                "source_name": src.name,
                "persistent_id": "",
                "itunes_path": str(final),
                "action": "added",
            })
        return {"ok": True, "tracks": results}


def sync_album(
    album_path: str | Path,
    *,
    ffmpeg: str | None = None,
    force: bool = False,
    stop: threading.Event | None = None,
    on_progress: Callable[[str, int, int], None] | None = None,
) -> dict:
    """Synchronizes a single album (or track) with iTunes / Apple Music.

    Always cleans up temporary staging files in `finally`.
    """
    target = Path(album_path).expanduser()
    files = _entry_audio_files(target)
    if not files:
        return {"ok": False, "backend": "none", "added": 0, "updated": 0, "skipped": 0, "error": "No audio files found"}

    backend_name = detect_backend()
    if backend_name == "none":
        return {"ok": False, "backend": "none", "added": 0, "updated": 0, "skipped": 0, "error": "iTunes / Apple Music not found"}

    reg = load_registry()
    key = norm_key(target)
    existing = reg.get(key) if isinstance(reg.get(key), dict) else {}
    current_sig = album_signature(target)
    if not force and existing.get("signature") == current_sig:
        return {"ok": True, "backend": backend_name, "added": 0, "updated": 0, "skipped": len(files), "error": ""}

    staging_dir = Path(tempfile.mkdtemp(prefix="sonicache_itunes_"))
    try:
        prepared = []
        for idx, src in enumerate(files):
            if stop is not None and stop.is_set():
                raise ItunesSyncError("Cancelled")
            if on_progress:
                on_progress(src.name, idx, len(files))
            ready_path, fmt, is_temp = prepare_track_for_itunes(src, staging_dir, ffmpeg, stop=stop)
            tags = tagger.read_track_tags(src)
            prepared.append({
                "source": src,
                "ready_path": ready_path,
                "format": fmt,
                "is_temp": is_temp,
                "tags": tags,
            })

        backend = (
            ComBackend() if backend_name == "com"
            else AppleScriptBackend() if backend_name == "applescript"
            else AutoAddBackend()
        )
        resp = backend.sync_album(target, prepared, existing, staging_dir, force=force)

        tracks_map = dict(existing.get("tracks") or {})
        added = 0
        updated = 0
        fmt_by_name = {item["source"].name: item["format"] for item in prepared}
        for row in resp.get("tracks") or []:
            sname = str(row.get("source_name") or "")
            if not sname:
                continue
            action = row.get("action")
            if action == "updated":
                updated += 1
            else:
                added += 1
            tracks_map[sname] = {
                "persistent_id": str(row.get("persistent_id") or ""),
                "itunes_path": str(row.get("itunes_path") or ""),
                "format": fmt_by_name.get(sname, ""),
            }

        first_tags = prepared[0]["tags"]
        reg = load_registry()
        reg[key] = {
            "signature": album_signature(target),
            "synced_at": time.time(),
            "backend": backend_name,
            "album_key": [first_tags.get("album_artist") or first_tags.get("artist") or "", first_tags.get("album") or target.name],
            "tracks": tracks_map,
        }
        save_registry(reg)
        return {"ok": True, "backend": backend_name, "added": added, "updated": updated, "skipped": 0, "error": ""}
    except Exception as exc:
        return {"ok": False, "backend": backend_name, "added": 0, "updated": 0, "skipped": 0, "error": str(exc)}
    finally:
        shutil.rmtree(staging_dir, ignore_errors=True)
