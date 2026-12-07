"""Playlists of one's own, and what has been listened to.

A playlist is a name and a list of tracks. Each track keeps its path and what
its row shows (title, artists, album, length), so a playlist opens without
reading a hundred files' tags, and a file that has since gone is still named.
They are kept in playlists.json beside the library's cache, and go out to other
players as .m3u8, the list of paths every player reads; one comes back in the
same way. A cover chosen for a playlist is copied into playlist-covers/ beside
it, so the picture stays when the original is moved; a playlist with none shows
the cover of its first track that has one.

What was listened to goes into plays.jsonl, a line a track, once the player has
played enough of it to count (the rule Last.fm and ListenBrainz use: half the
track or four minutes). The lines only grow, so nothing is rewritten; they make
the play counts, "Recently played" and "Most played".
"""

from __future__ import annotations

import json
import os
import secrets
import threading
import time
from collections import Counter
from pathlib import Path

from . import logs

TRACK_FIELDS = ("path", "title", "artists", "album", "album_artist", "duration")
NAME_LIMIT = 120
TRACKS_LIMIT = 20_000
SMART = ("recent", "top")  # the playlists made from the plays themselves
SMART_SIZE = 100
COVER_BYTES = 8 * 1024 * 1024  # a picture chosen for a playlist is read whole: more than this is not one to keep
PICTURES = (b"\x89PNG\r\n\x1a\n", ".png"), (b"\xff\xd8\xff", ".jpg")

_lock = threading.Lock()


def playlists_file() -> Path:
    return logs.data_dir() / "playlists.json"


def plays_file() -> Path:
    return logs.data_dir() / "plays.jsonl"


def track(value: dict) -> dict | None:
    """What a playlist keeps of a track, or None for something that is not one."""
    if not isinstance(value, dict) or not str(value.get("path") or "").strip():
        return None
    kept = {field: str(value.get(field) or "").strip() for field in TRACK_FIELDS if field != "duration"}
    try:
        kept["duration"] = max(0, round(float(value.get("duration") or 0)))
    except (TypeError, ValueError):
        kept["duration"] = 0
    if not kept["title"]:
        kept["title"] = Path(kept["path"]).stem
    return kept


def _playlist(value) -> dict | None:
    if not isinstance(value, dict) or not isinstance(value.get("id"), str):
        return None
    tracks = [kept for kept in map(track, value.get("tracks") or []) if kept][:TRACKS_LIMIT]
    name = " ".join(str(value.get("name") or "").split())[:NAME_LIMIT]
    return {"id": value["id"], "name": name or "Playlist", "tracks": tracks,
            "created": int(value.get("created") or 0), "modified": int(value.get("modified") or 0)}


def load() -> list[dict]:
    return [kept for kept in map(_playlist, logs.read_json(playlists_file(), list)) if kept]


def save(playlist_id: str | None, name: str, tracks: list[dict]) -> dict:
    """Writes one playlist, a new one when there is no id, and returns it."""
    with _lock:
        playlists = load()
        now = int(time.time())
        found = next((entry for entry in playlists if entry["id"] == playlist_id), None)
        if found is None:
            found = {"id": secrets.token_hex(6), "created": now}
            playlists.append(found)
        found.update({"name": name, "tracks": tracks, "modified": now})
        kept = _playlist(found)
        playlists[playlists.index(found)] = kept
        logs.write_json(playlists_file(), playlists)
        return kept


def add(playlist_id: str, tracks: list[dict]) -> dict | None:
    """Puts tracks at the end of a playlist; None when it is gone."""
    with _lock:
        playlists = load()
        found = next((entry for entry in playlists if entry["id"] == playlist_id), None)
        if found is None:
            return None
        found["tracks"] = (found["tracks"] + [kept for kept in map(track, tracks) if kept])[:TRACKS_LIMIT]
        found["modified"] = int(time.time())
        logs.write_json(playlists_file(), playlists)
        return found


def delete(playlist_id: str) -> None:
    with _lock:
        logs.write_json(playlists_file(), [entry for entry in load() if entry["id"] != playlist_id])
        _forget_cover(playlist_id)


# The cover chosen for a playlist

def covers_dir() -> Path:
    return logs.data_dir() / "playlist-covers"


def picture_suffix(data: bytes) -> str | None:
    """The file ending for a PNG, JPEG or WebP picture, or None for anything else."""
    for signature, suffix in PICTURES:
        if data.startswith(signature):
            return suffix
    return ".webp" if data[:4] == b"RIFF" and data[8:12] == b"WEBP" else None


def cover_file(playlist_id: str) -> Path | None:
    """The picture chosen for a playlist, or None when it has none."""
    if not playlist_id.isalnum():  # the ids are hex; nothing else names a file here
        return None
    for suffix in (".jpg", ".png", ".webp"):
        path = covers_dir() / f"{playlist_id}{suffix}"
        if path.is_file():
            return path
    return None


def _forget_cover(playlist_id: str) -> None:
    while (path := cover_file(playlist_id)) is not None:
        try:
            path.unlink()
        except OSError:
            return


def set_cover(playlist_id: str, data: bytes) -> bool:
    """Keeps a picture as a playlist's cover; False when the playlist is gone or
    the bytes are not a picture of a kind the window shows, or too big."""
    suffix = picture_suffix(data)
    if suffix is None or len(data) > COVER_BYTES:
        return False
    with _lock:
        if not any(entry["id"] == playlist_id for entry in load()):
            return False
        target = covers_dir() / f"{playlist_id}{suffix}"
        spare = target.with_name(f"{target.name}.{threading.get_ident()}.tmp")
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            spare.write_bytes(data)
            _forget_cover(playlist_id)
            os.replace(spare, target)
        except OSError as e:
            logs.log.warning("обложка плейлиста не записана: %s", e)
            return False
        return True


def clear_cover(playlist_id: str) -> None:
    with _lock:
        _forget_cover(playlist_id)


# .m3u8: the list of paths, with each track's length and name on the line above

def to_m3u8(playlist: dict, target: Path) -> str:
    """The playlist as .m3u8 text for a file at target: a path on the same drive
    is written relative to it, so the folder can be moved or copied whole."""
    lines = ["#EXTM3U", f"#PLAYLIST:{playlist['name']}"]
    for entry in playlist["tracks"]:
        name = " - ".join(part for part in (entry["artists"] or entry["album_artist"], entry["title"]) if part)
        lines.append(f"#EXTINF:{entry['duration'] or -1},{name}")
        try:
            lines.append(os.path.relpath(entry["path"], target.parent))
        except ValueError:  # another drive has no relative way to it
            lines.append(entry["path"])
    return "\n".join(lines) + "\n"


def from_m3u8(path: Path, text: str) -> dict:
    """A playlist's name and tracks from .m3u or .m3u8 text: the paths, taken
    relative to the file, and the names its #EXTINF lines give them."""
    name, tracks, extinf = path.stem, [], None
    for raw in text.splitlines():
        line = raw.strip().lstrip("﻿")
        if line.startswith("#PLAYLIST:"):
            name = line.removeprefix("#PLAYLIST:").strip() or name
        elif line.startswith("#EXTINF:"):
            extinf = line.removeprefix("#EXTINF:")
        elif line and not line.startswith("#"):
            if "://" in line and not line.lower().startswith("file://"):
                extinf = None
                continue  # a stream or a web address is no file of the library
            file = Path(line.removeprefix("file:///") if line.lower().startswith("file://") else line)
            file = file if file.is_absolute() else path.parent / file
            entry = {"path": os.path.normpath(str(file)), "title": "", "artists": "", "duration": 0}
            if extinf:
                seconds, _, shown = extinf.partition(",")
                artists, _, title = shown.partition(" - ")
                entry.update({"title": (title or artists).strip(), "artists": artists.strip() if title else "",
                              "duration": _seconds(seconds)})
            tracks.append(track(entry))
            extinf = None
    return {"name": name, "tracks": [entry for entry in tracks if entry]}


def _seconds(text: str) -> int:
    try:
        return max(0, round(float(text.strip().split()[0])))
    except (ValueError, IndexError):
        return 0


# What has been listened to

def record(played: dict, when: float | None = None) -> dict | None:
    """Writes one listen; returns it as written, or None for no track."""
    kept = track(played)
    if kept is None:
        return None
    kept["time"] = int(when if when is not None else time.time())
    path = plays_file()
    with _lock:
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("a", encoding="utf-8") as lines:
                lines.write(json.dumps(kept, ensure_ascii=False) + "\n")
        except OSError as e:
            logs.log.warning("прослушивание не записано: %s", e)
    return kept


def plays() -> list[dict]:
    """Every listen, oldest first; a line cut short by a crash is skipped."""
    try:
        text = plays_file().read_text(encoding="utf-8")
    except OSError:
        return []
    found = []
    for line in text.splitlines():
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        kept = track(entry)
        if kept is not None:
            kept["time"] = int(entry.get("time") or 0) if isinstance(entry.get("time"), (int, float)) else 0
            found.append(kept)
    return found


def counts(listens: list[dict] | None = None) -> dict[str, int]:
    """How many times each file was listened to, by its path."""
    return dict(Counter(entry["path"] for entry in (plays() if listens is None else listens)))


def smart(kind: str, listens: list[dict] | None = None, size: int = SMART_SIZE) -> list[dict]:
    """The tracks of a playlist made from the plays: "recent", the latest
    first, each once; "top", the most listened to, ties going to the later."""
    listens = plays() if listens is None else listens
    latest: dict[str, dict] = {}
    for entry in listens:
        latest[entry["path"]] = entry  # the newest line names the track as it is now
    if kind == "recent":
        ordered = sorted(latest.values(), key=lambda entry: entry["time"], reverse=True)
        return [{**entry, "plays": 0} for entry in ordered[:size]]
    tally = counts(listens)
    ordered = sorted(latest.values(), key=lambda entry: (tally[entry["path"]], entry["time"]), reverse=True)
    return [{**entry, "plays": tally[entry["path"]]} for entry in ordered[:size]]



def rename_paths(mapping: dict[str, str]) -> int:
    """Updates track paths across all user playlists after Tag->Filename renames."""
    if not mapping:
        return 0
    norm_map = {os.path.normcase(os.path.abspath(k)): v for k, v in mapping.items() if k and v}
    changed = 0
    with _lock:
        playlists = load()
        now = int(time.time())
        touched = False
        for pl in playlists:
            pl_touched = False
            for tr in pl.get("tracks") or []:
                old_p = tr.get("path") or ""
                new_p = norm_map.get(os.path.normcase(os.path.abspath(old_p))) if old_p else None
                if new_p and new_p != old_p:
                    tr["path"] = new_p
                    changed += 1
                    pl_touched = True
            if pl_touched:
                pl["modified"] = now
                touched = True
        if touched:
            logs.write_json(playlists_file(), playlists)
    return changed
