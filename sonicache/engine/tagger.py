"""Mp3tag-style batch audio tag reading, patching, cover management, converters, and actions.

Supports MP3 (ID3v2.3/v2.4), M4A/MP4/AAC, FLAC, Opus, and Ogg Vorbis via Mutagen
with zero extra third-party dependencies.
"""

from __future__ import annotations

import base64
import re
import struct
from pathlib import Path

from mutagen import File as MutagenFile
from mutagen.flac import FLAC, Picture
from mutagen.id3 import (
    APIC,
    COMM,
    ID3,
    ID3NoHeaderError,
    TALB,
    TCMP,
    TCOM,
    TCON,
    TDRC,
    TIT2,
    TPE1,
    TPE2,
    TPOS,
    TRCK,
)
from mutagen.mp4 import MP4, MP4Cover
from mutagen.oggopus import OggOpus

from . import folders
from .downloader import MAX_COVER_BYTES, _safe_name

TAG_FIELDS = (
    "title",
    "artist",
    "album",
    "album_artist",
    "year",
    "genre",
    "track",
    "disc",
    "comment",
    "composer",
    "compilation",
)

_ID3_TEXT_FRAMES = {
    "title": ("TIT2", TIT2),
    "artist": ("TPE1", TPE1),
    "album": ("TALB", TALB),
    "album_artist": ("TPE2", TPE2),
    "year": ("TDRC", TDRC),
    "genre": ("TCON", TCON),
    "track": ("TRCK", TRCK),
    "disc": ("TPOS", TPOS),
    "composer": ("TCOM", TCOM),
}

_MP4_TEXT_ATOMS = {
    "title": "\xa9nam",
    "artist": "\xa9ART",
    "album": "\xa9alb",
    "album_artist": "aART",
    "year": "\xa9day",
    "genre": "\xa9gen",
    "comment": "\xa9cmt",
    "composer": "\xa9wrt",
}

_VORBIS_TEXT_KEYS = {
    "title": "title",
    "artist": "artist",
    "album": "album",
    "album_artist": "albumartist",
    "year": "date",
    "genre": "genre",
    "comment": "comment",
    "composer": "composer",
}


def detect_image_mime(data: bytes, fallback: str = "image/jpeg") -> str:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return fallback


def image_dimensions(data: bytes) -> tuple[int, int]:
    """Extracts (width, height) from PNG, JPEG, or WebP headers without Pillow."""
    if not data:
        return (0, 0)
    # PNG: IHDR chunk at offset 16
    if data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) >= 24:
        w, h = struct.unpack(">II", data[16:24])
        return (int(w), int(h))
    # JPEG: scan for SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15
    if data.startswith(b"\xff\xd8"):
        pos = 2
        n = len(data)
        while pos + 4 <= n:
            if data[pos] != 0xFF:
                pos += 1
                continue
            while pos < n and data[pos] == 0xFF:
                pos += 1
            if pos >= n:
                break
            marker = data[pos]
            pos += 1
            if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
                continue
            if pos + 2 > n:
                break
            seg_len = struct.unpack(">H", data[pos:pos + 2])[0]
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                if pos + 7 <= n:
                    h, w = struct.unpack(">HH", data[pos + 3:pos + 7])
                    return (int(w), int(h))
                break
            pos += seg_len
    # WebP
    if len(data) >= 30 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        chunk = data[12:16]
        if chunk == b"VP8X" and len(data) >= 30:
            w = 1 + int.from_bytes(data[24:27], "little")
            h = 1 + int.from_bytes(data[27:30], "little")
            return (w, h)
        if chunk == b"VP8 " and len(data) >= 30:
            w, h = struct.unpack("<HH", data[26:30])
            return (w & 0x3FFF, h & 0x3FFF)
        if chunk == b"VP8L" and len(data) >= 25:
            bits = struct.unpack("<I", data[21:25])[0]
            return ((bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1)
    return (0, 0)


def _parse_pair(value: str) -> tuple[int, int] | None:
    """Parses '3', '03/12', or '3 / 12' into (number, total)."""
    text = str(value or "").strip()
    if not text:
        return None
    parts = [p.strip() for p in text.split("/", 1)]
    m_num = re.match(r"(\d+)", parts[0])
    if not m_num:
        return None
    num = int(m_num.group(1))
    total = 0
    if len(parts) > 1:
        m_tot = re.match(r"(\d+)", parts[1])
        if m_tot:
            total = int(m_tot.group(1))
    return (num, total)


def _format_pair(num: int, total: int) -> str:
    if not num and not total:
        return ""
    if total:
        return f"{num}/{total}"
    return str(num)


def _extract_embedded_cover(audio) -> tuple[bytes, str]:
    """Returns (raw_bytes, mime) for embedded artwork or (b'', '')."""
    if isinstance(audio, FLAC):
        if audio.pictures:
            pic = audio.pictures[0]
            return (bytes(pic.data), pic.mime or detect_image_mime(bytes(pic.data)))
        return (b"", "")
    tags = getattr(audio, "tags", None)
    if tags is None:
        return (b"", "")
    if isinstance(tags, ID3):
        apics = tags.getall("APIC")
        if apics:
            pic = next((p for p in apics if p.type == 3), apics[0])
            data = bytes(pic.data)
            return (data, pic.mime or detect_image_mime(data))
        return (b"", "")
    if isinstance(audio, MP4):
        covr = tags.get("covr")
        if covr:
            data = bytes(covr[0])
            mime = "image/png" if getattr(covr[0], "imageformat", None) == MP4Cover.FORMAT_PNG else detect_image_mime(data)
            return (data, mime)
        return (b"", "")
    # Ogg/Opus metadata_block_picture
    raw_pics = tags.get("metadata_block_picture") or []
    if raw_pics:
        try:
            pic = Picture(base64.b64decode(raw_pics[0]))
            data = bytes(pic.data)
            return (data, pic.mime or detect_image_mime(data))
        except Exception:
            return (b"", "")
    return (b"", "")


def read_track_tags(path: Path | str) -> dict:
    """Reads all Mp3tag-editable metadata and cover info for one audio file."""
    target = Path(path)
    ext = target.suffix.lower()
    result: dict = {
        "path": str(target),
        "filename": target.name,
        "folder": str(target.parent),
        "format": ext.lstrip("."),
        "duration": 0,
        "title": "",
        "artist": "",
        "album": "",
        "album_artist": "",
        "year": "",
        "genre": "",
        "track": "",
        "disc": "",
        "comment": "",
        "composer": "",
        "compilation": False,
        "cover_info": {"present": False, "mime": "", "bytes": 0, "width": 0, "height": 0},
    }
    try:
        audio = OggOpus(target) if ext == ".opus" else MutagenFile(target)
    except Exception:
        return result
    if audio is None:
        return result

    result["duration"] = round(getattr(audio.info, "length", 0) or 0)
    tags = audio.tags

    if tags is not None:
        if isinstance(tags, ID3):
            for field, (frame_id, _) in _ID3_TEXT_FRAMES.items():
                frames = tags.getall(frame_id)
                if frames and frames[0].text:
                    result[field] = str(frames[0].text[0]).strip()
            comms = tags.getall("COMM")
            if comms:
                comm = next((c for c in comms if not c.desc), comms[0])
                if comm.text:
                    result["comment"] = str(comm.text[0]).strip()
            tcmp = tags.getall("TCMP")
            result["compilation"] = bool(tcmp and tcmp[0].text and str(tcmp[0].text[0]).strip() not in ("", "0"))

        elif isinstance(audio, MP4):
            for field, atom in _MP4_TEXT_ATOMS.items():
                vals = tags.get(atom)
                if vals:
                    val = vals[0]
                    result[field] = (val.decode("utf-8", "replace") if isinstance(val, bytes) else str(val)).strip()
            for field, atom in (("track", "trkn"), ("disc", "disk")):
                vals = tags.get(atom)
                if vals and isinstance(vals[0], tuple):
                    result[field] = _format_pair(int(vals[0][0] or 0), int(vals[0][1] or 0))
            result["compilation"] = bool(tags.get("cpil"))

        else:
            for field, vkey in _VORBIS_TEXT_KEYS.items():
                vals = tags.get(vkey)
                if vals:
                    result[field] = str(vals[0]).strip()
            for field, num_k, tot_k in (("track", "tracknumber", "tracktotal"), ("disc", "discnumber", "disctotal")):
                raw_num = str((tags.get(num_k) or [""])[0]).strip()
                raw_tot = str((tags.get(tot_k) or [""])[0]).strip()
                if "/" in raw_num:
                    result[field] = raw_num
                elif raw_num and raw_tot:
                    result[field] = f"{raw_num}/{raw_tot}"
                else:
                    result[field] = raw_num
            comp = str((tags.get("compilation") or [""])[0]).strip()
            result["compilation"] = comp not in ("", "0", "false", "False")

    cover_bytes, cover_mime = _extract_embedded_cover(audio)
    if cover_bytes:
        w, h = image_dimensions(cover_bytes)
        result["cover_info"] = {
            "present": True,
            "mime": cover_mime,
            "bytes": len(cover_bytes),
            "width": w,
            "height": h,
        }
    return result


def _load_cover_payload(cover_spec: dict) -> tuple[bytes, str]:
    """Resolves a cover patch {'action': 'set', 'bytes'|'path', 'mime'?} into (bytes, mime)."""
    if "bytes" in cover_spec and cover_spec["bytes"]:
        data = bytes(cover_spec["bytes"])
        if len(data) > MAX_COVER_BYTES:
            raise ValueError("Cover image exceeds 8 MB limit")
        mime = str(cover_spec.get("mime") or "") or detect_image_mime(data)
        return (data, mime)
    raw_path = str(cover_spec.get("path") or "").strip()
    if not raw_path:
        raise ValueError("Missing cover path")
    cp = Path(raw_path).expanduser()
    if not cp.is_file():
        raise FileNotFoundError(f"Cover file not found: {cp}")
    if cp.stat().st_size > MAX_COVER_BYTES:
        raise ValueError("Cover image exceeds 8 MB limit")
    data = cp.read_bytes()
    ext = cp.suffix.lower()
    fallback = "image/png" if ext == ".png" else "image/webp" if ext == ".webp" else "image/jpeg"
    return (data, detect_image_mime(data, fallback=fallback))


def write_track_patch(path: Path | str, patch: dict) -> None:
    """Writes only the fields present in `patch` to `path` (omitted keys stay untouched)."""
    target = Path(path)
    if not target.is_file():
        raise FileNotFoundError(f"File not found: {target}")
    if not patch:
        return

    ext = target.suffix.lower()
    cover_spec = patch.get("cover") if isinstance(patch.get("cover"), dict) else None
    cover_bytes, cover_mime = (b"", "")
    if cover_spec and cover_spec.get("action") == "set":
        cover_bytes, cover_mime = _load_cover_payload(cover_spec)

    if ext == ".mp3":
        tags, version = ID3(), 3
        try:
            tags = ID3(target)
            version = 4 if tags.version >= (2, 4, 0) else 3
        except ID3NoHeaderError:
            pass

        for field, (frame_id, frame_cls) in _ID3_TEXT_FRAMES.items():
            if field not in patch:
                continue
            tags.delall(frame_id)
            val = str(patch[field] or "").strip()
            if val:
                tags.add(frame_cls(encoding=3, text=val))

        if "comment" in patch:
            tags.delall("COMM")
            val = str(patch["comment"] or "").strip()
            if val:
                tags.add(COMM(encoding=3, lang="eng", desc="", text=val))

        if "compilation" in patch:
            tags.delall("TCMP")
            if bool(patch["compilation"]):
                tags.add(TCMP(encoding=3, text="1"))

        if cover_spec:
            action = cover_spec.get("action")
            if action == "remove":
                tags.delall("APIC")
            elif action == "set":
                tags.delall("APIC")
                tags.add(APIC(encoding=3, mime=cover_mime, type=3, desc="Cover", data=cover_bytes))

        tags.save(target, v2_version=version)

    elif ext in (".m4a", ".mp4", ".aac"):
        audio = MP4(target)
        if audio.tags is None:
            audio.add_tags()

        for field, atom in _MP4_TEXT_ATOMS.items():
            if field not in patch:
                continue
            val = str(patch[field] or "").strip()
            if val:
                audio.tags[atom] = [val]
            else:
                audio.tags.pop(atom, None)

        for field, atom in (("track", "trkn"), ("disc", "disk")):
            if field not in patch:
                continue
            pair = _parse_pair(str(patch[field] or ""))
            if pair:
                audio.tags[atom] = [pair]
            else:
                audio.tags.pop(atom, None)

        if "compilation" in patch:
            if bool(patch["compilation"]):
                audio.tags["cpil"] = True
            else:
                audio.tags.pop("cpil", None)

        if cover_spec:
            action = cover_spec.get("action")
            if action == "remove":
                audio.tags.pop("covr", None)
            elif action == "set":
                img_fmt = MP4Cover.FORMAT_PNG if cover_mime == "image/png" else MP4Cover.FORMAT_JPEG
                audio.tags["covr"] = [MP4Cover(cover_bytes, imageformat=img_fmt)]

        audio.save()

    else:
        audio = OggOpus(target) if ext == ".opus" else MutagenFile(target)
        if audio is None:
            raise ValueError(f"Unsupported audio format: {ext}")

        for field, vkey in _VORBIS_TEXT_KEYS.items():
            if field not in patch:
                continue
            val = str(patch[field] or "").strip()
            if val:
                audio[vkey] = [val]
            else:
                audio.pop(vkey, None)

        for field, num_k, tot_k in (("track", "tracknumber", "tracktotal"), ("disc", "discnumber", "disctotal")):
            if field not in patch:
                continue
            raw = str(patch[field] or "").strip()
            if not raw:
                audio.pop(num_k, None)
                audio.pop(tot_k, None)
            elif "/" in raw:
                num_s, tot_s = [p.strip() for p in raw.split("/", 1)]
                if num_s:
                    audio[num_k] = [num_s]
                else:
                    audio.pop(num_k, None)
                if tot_s:
                    audio[tot_k] = [tot_s]
                else:
                    audio.pop(tot_k, None)
            else:
                audio[num_k] = [raw]
                audio.pop(tot_k, None)

        if "compilation" in patch:
            if bool(patch["compilation"]):
                audio["compilation"] = ["1"]
            else:
                audio.pop("compilation", None)

        if cover_spec:
            action = cover_spec.get("action")
            if action == "remove":
                if isinstance(audio, FLAC):
                    audio.clear_pictures()
                else:
                    audio.pop("metadata_block_picture", None)
            elif action == "set":
                pic = Picture()
                pic.type = 3
                pic.mime = cover_mime
                pic.desc = "Cover"
                pic.data = cover_bytes
                if isinstance(audio, FLAC):
                    audio.clear_pictures()
                    audio.add_picture(pic)
                else:
                    audio["metadata_block_picture"] = [base64.b64encode(pic.write()).decode("ascii")]

        audio.save()


def _sync_folder_cover(folder: Path, cover_spec: dict) -> None:
    """Updates or removes cover.* in an album folder when cover art is edited."""
    if not folder.is_dir():
        return
    action = cover_spec.get("action")
    existing = folders.cover_file(folder)
    if action == "remove":
        if existing and existing.is_file():
            try:
                existing.unlink()
            except OSError:
                pass
        return
    if action == "set":
        data, mime = _load_cover_payload(cover_spec)
        ext = ".png" if mime == "image/png" else ".webp" if mime == "image/webp" else ".jpg"
        dest = folder / f"cover{ext}"
        if existing and existing.is_file() and existing != dest:
            try:
                existing.unlink()
            except OSError:
                pass
        dest.write_bytes(data)


def apply_tag_changes(changes: list[dict], *, update_folder_cover: bool = True) -> dict:
    """Applies a batch of {'path': str, 'patch': dict} changes.

    Errors on individual files do not abort the rest of the batch.
    """
    saved: list[str] = []
    failed: list[dict] = []
    folder_covers: dict[Path, dict] = {}

    for entry in changes or []:
        if not isinstance(entry, dict) or not entry.get("path"):
            continue
        raw_path = str(entry["path"])
        patch = entry.get("patch") or {}
        target = Path(raw_path)
        try:
            write_track_patch(target, patch)
            saved.append(raw_path)
            if update_folder_cover and isinstance(patch.get("cover"), dict):
                folder_covers[target.parent] = patch["cover"]
        except Exception as exc:
            failed.append({"path": raw_path, "error": str(exc)})

    if update_folder_cover:
        for folder, cover_spec in folder_covers.items():
            try:
                _sync_folder_cover(folder, cover_spec)
            except Exception:
                pass

    return {"saved": saved, "failed": failed}
