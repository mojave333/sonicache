"""Mp3tag-style batch audio tag reading, patching, cover management, converters, and actions.

Supports MP3 (ID3v2.3/v2.4), M4A/MP4/AAC, FLAC, Opus, and Ogg Vorbis via Mutagen
with zero extra third-party dependencies.
"""

from __future__ import annotations

import base64
import os
import re
import struct
import uuid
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
    USLT,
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
    "lyrics",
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
    "lyrics": "\xa9lyr",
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
    "lyrics": "lyrics",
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
        "lyrics": "",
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
            uslts = tags.getall("USLT")
            if uslts:
                uslt = next((u for u in uslts if not u.desc), uslts[0])
                result["lyrics"] = str(uslt.text or "").strip()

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

        if "lyrics" in patch:
            tags.delall("USLT")
            val = str(patch["lyrics"] or "").strip()
            if val:
                tags.add(USLT(encoding=3, lang="und", desc="", text=val))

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


# ---------- Mp3tag-style converters & actions ----------

FILENAME_PRESETS = (
    "%track% - %title%",
    "%track%. %title%",
    "%track% - %artist% - %title%",
    "%artist% - %title%",
    "%artist% - %album% - %track% - %title%",
    r"%artist%\%album%\%track% - %title%",
)

_TOKEN_TO_FIELD = {
    "track": "track",
    "title": "title",
    "artist": "artist",
    "album": "album",
    "albumartist": "album_artist",
    "year": "year",
    "genre": "genre",
    "discnumber": "disc",
    "disc": "disc",
    "comment": "comment",
    "composer": "composer",
    "dummy": None,
}

_TOKEN_RE = re.compile(r"%([a-zA-Z0-9_]+)%")
_TEXT_ACTION_FIELDS = ("title", "artist", "album", "album_artist", "genre", "comment", "composer", "year")


def _compile_filename_pattern(pattern: str) -> tuple[re.Pattern | None, list[tuple[str, str]], int, str]:
    """Compiles an Mp3tag pattern like '%track% - %title%' into a regex.

    Returns (regex, [(group_name, field_key), ...], path_segments_needed, error).
    """
    pat = (pattern or "").strip()
    if not pat:
        return (None, [], 1, "Empty pattern")
    norm_pat = pat.replace("\\", "/")
    segments = norm_pat.split("/")
    parts: list[str] = []
    groups: list[tuple[str, str]] = []
    pos = 0
    idx = 0
    for match in _TOKEN_RE.finditer(norm_pat):
        if match.start() > pos:
            parts.append(re.escape(norm_pat[pos:match.start()]))
        token = match.group(1).lower()
        if token not in _TOKEN_TO_FIELD:
            return (None, [], 1, f"Unknown placeholder: %{match.group(1)}%")
        field = _TOKEN_TO_FIELD[token]
        if field is None:
            parts.append(r"[^/]+?")
        else:
            gname = f"g{idx}"
            idx += 1
            groups.append((gname, field))
            # Last token in a segment is greedy so titles with dashes stay intact
            rest = norm_pat[match.end():]
            is_last_in_seg = (not rest) or rest.startswith("/")
            quant = r"[^/]+" if is_last_in_seg else r"[^/]+?"
            parts.append(f"(?P<{gname}>{quant})")
        pos = match.end()
    if pos < len(norm_pat):
        parts.append(re.escape(norm_pat[pos:]))
    if not groups:
        return (None, [], 1, "Pattern has no tag placeholders")
    regex = re.compile("^" + "".join(parts) + "$")
    return (regex, groups, len(segments), "")


def preview_filename_to_tag(items: list[dict], pattern: str) -> dict:
    """Extracts tag fields from filenames (and parent folders when pattern contains / or \\)."""
    regex, groups, seg_count, err = _compile_filename_pattern(pattern)
    if err or regex is None:
        return {"ok": False, "error": err, "rows": []}

    rows = []
    for item in items or []:
        raw_path = str(item.get("path") or "")
        p = Path(raw_path.replace("\\", "/"))
        if seg_count <= 1:
            subject = p.stem
        else:
            parent_parts = list(p.parent.parts)[-(seg_count - 1):]
            subject = "/".join([*parent_parts, p.stem])
        m = regex.match(subject)
        if not m:
            rows.append({"path": raw_path, "matched": False, "fields": {}})
            continue
        fields = {}
        for gname, field in groups:
            val = (m.group(gname) or "").strip()
            if val:
                fields[field] = val
        rows.append({"path": raw_path, "matched": True, "fields": fields})
    return {"ok": True, "error": "", "rows": rows}


def _track_num_only(value: str) -> str:
    raw = str(value or "").strip()
    if "/" in raw:
        raw = raw.split("/", 1)[0].strip()
    return raw


def _render_filename_template(item: dict, pattern: str) -> str:
    def repl(match: re.Match) -> str:
        token = match.group(1).lower()
        field = _TOKEN_TO_FIELD.get(token)
        if not field:
            return ""
        val = str(item.get(field) or "").strip()
        if field in ("track", "disc"):
            val = _track_num_only(val)
            if val.isdigit() and len(val) == 1 and field == "track":
                val = val.zfill(2)
        return val

    rendered = _TOKEN_RE.sub(repl, pattern)
    return _safe_name(rendered)


def preview_tag_to_filename(items: list[dict], pattern: str) -> dict:
    """Computes proposed filenames from tags and flags collisions before touching disk."""
    pat = (pattern or "").strip()
    if not pat:
        return {"ok": False, "error": "Empty pattern", "has_collisions": False, "rows": []}
    if "/" in pat or "\\" in pat:
        return {"ok": False, "error": "Folder separators are not allowed in filename pattern", "has_collisions": False, "rows": []}

    rows = []
    old_norm_set = {os.path.normcase(os.path.abspath(str(it.get("path") or ""))) for it in items or [] if it.get("path")}
    target_counts: dict[str, int] = {}

    for item in items or []:
        raw_path = str(item.get("path") or "")
        p = Path(raw_path)
        stem = _render_filename_template(item, pat)
        new_name = f"{stem}{p.suffix}"
        new_path = p.with_name(new_name)
        norm_new = os.path.normcase(os.path.abspath(str(new_path)))
        target_counts[norm_new] = target_counts.get(norm_new, 0) + 1
        changed = new_name != p.name
        rows.append({
            "path": raw_path,
            "old_name": p.name,
            "new_name": new_name,
            "new_path": str(new_path),
            "changed": changed,
            "collision": False,
            "error": "",
            "_norm_new": norm_new,
        })

    has_collisions = False
    for row in rows:
        norm_new = row.pop("_norm_new")
        if target_counts.get(norm_new, 0) > 1:
            row["collision"] = True
            row["error"] = "Duplicate target filename"
            has_collisions = True
        elif row["changed"] and norm_new not in old_norm_set and Path(row["new_path"]).exists():
            row["collision"] = True
            row["error"] = "Target file already exists"
            has_collisions = True

    return {"ok": True, "error": "", "has_collisions": has_collisions, "rows": rows}


def rename_files(renames: list[dict]) -> dict:
    """Safely renames audio files (and paired .lrc files), supporting cyclic swaps via two-phase temp names."""
    pairs: list[tuple[Path, Path]] = []
    for entry in renames or []:
        if not isinstance(entry, dict):
            continue
        old_s = str(entry.get("old_path") or "").strip()
        new_s = str(entry.get("new_path") or "").strip()
        if not old_s or not new_s or old_s == new_s:
            continue
        pairs.append((Path(old_s), Path(new_s)))

    if not pairs:
        return {"renamed": [], "failed": []}

    # Validate collisions upfront
    norm_targets = [os.path.normcase(os.path.abspath(str(dst))) for _, dst in pairs]
    if len(set(norm_targets)) != len(norm_targets):
        return {"renamed": [], "failed": [{"path": str(pairs[0][0]), "error": "Duplicate target filename"}]}

    # Phase 1: move sources to unique temporary names in the same folder
    staged: list[tuple[Path, Path, Path, Path | None, Path | None]] = []
    failed: list[dict] = []
    for src, dst in pairs:
        if not src.exists():
            failed.append({"path": str(src), "error": "File not found"})
            continue
        token = uuid.uuid4().hex[:8]
        tmp_audio = src.with_name(f".sonicache_ren_{token}{src.suffix}")
        src_lrc = src.with_suffix(".lrc")
        tmp_lrc = src.with_name(f".sonicache_ren_{token}.lrc") if src_lrc.is_file() else None
        try:
            src.rename(tmp_audio)
            if tmp_lrc is not None:
                src_lrc.rename(tmp_lrc)
            staged.append((src, tmp_audio, dst, src_lrc if tmp_lrc else None, tmp_lrc))
        except OSError as exc:
            # Roll back audio if lrc failed
            if tmp_audio.exists() and not src.exists():
                try:
                    tmp_audio.rename(src)
                except OSError:
                    pass
            failed.append({"path": str(src), "error": str(exc)})

    # Phase 2: move temporary names to final destinations
    renamed: list[dict] = []
    for src, tmp_audio, dst, src_lrc, tmp_lrc in staged:
        try:
            tmp_audio.rename(dst)
            if tmp_lrc is not None and tmp_lrc.exists():
                tmp_lrc.rename(dst.with_suffix(".lrc"))
            renamed.append({"old_path": str(src), "new_path": str(dst)})
        except OSError as exc:
            # Attempt rollback
            if tmp_audio.exists():
                try:
                    tmp_audio.rename(src)
                except OSError:
                    pass
            if tmp_lrc is not None and tmp_lrc.exists() and src_lrc is not None:
                try:
                    tmp_lrc.rename(src_lrc)
                except OSError:
                    pass
            failed.append({"path": str(src), "error": str(exc)})

    return {"renamed": renamed, "failed": failed}


def preview_autonumber(
    items: list[dict],
    *,
    start: int = 1,
    leading_zeros: bool = True,
    save_total: bool = True,
    reset_per_disc: bool = True,
    reset_per_folder: bool = True,
) -> dict:
    """Computes Mp3tag-style auto-numbering for selected tracks in their current order."""
    start = max(1, int(start or 1))
    groups: list[tuple[tuple[str, str], list[int]]] = []
    group_map: dict[tuple[str, str], list[int]] = {}

    for idx, item in enumerate(items or []):
        folder_key = str(item.get("folder") or Path(str(item.get("path") or "")).parent) if reset_per_folder else ""
        disc_key = _track_num_only(str(item.get("disc") or "1")) or "1" if reset_per_disc else ""
        key = (folder_key, disc_key)
        if key not in group_map:
            bucket: list[int] = []
            group_map[key] = bucket
            groups.append((key, bucket))
        group_map[key].append(idx)

    rows = [{"path": str(it.get("path") or ""), "matched": True, "fields": {}} for it in items or []]
    for _, indices in groups:
        total = start + len(indices) - 1
        width = max(2, len(str(total))) if leading_zeros else 1
        for offset, idx in enumerate(indices):
            num = start + offset
            num_s = str(num).zfill(width) if leading_zeros else str(num)
            if save_total:
                tot_s = str(total).zfill(width) if leading_zeros else str(total)
                rows[idx]["fields"]["track"] = f"{num_s}/{tot_s}"
            else:
                rows[idx]["fields"]["track"] = num_s
    return {"ok": True, "error": "", "rows": rows}


def _apply_case(text: str, mode: str) -> str:
    clean = " ".join(text.split())
    if not clean:
        return ""
    if mode == "upper":
        return clean.upper()
    if mode == "lower":
        return clean.lower()
    if mode == "sentence":
        return clean[0].upper() + clean[1:].lower()
    # title case: capitalize first letter of every word (works for Cyrillic + Latin)
    return re.sub(r"([^\W\d_])([^\W\d_]*)", lambda m: m.group(1).upper() + m.group(2).lower(), clean)


def preview_action(items: list[dict], action: str, params: dict | None = None) -> dict:
    """Computes Mp3tag quick actions: case, replace, trim, strip_fields."""
    params = params or {}
    act = (action or "").strip().lower()
    rows = []

    if act == "case":
        mode = str(params.get("mode") or "title").lower()
        fields = [f for f in (params.get("fields") or ["title"]) if f in _TEXT_ACTION_FIELDS]
        for item in items or []:
            out = {}
            for f in fields:
                old = str(item.get(f) or "")
                new = _apply_case(old, mode)
                if new != old:
                    out[f] = new
            rows.append({"path": str(item.get("path") or ""), "matched": bool(out), "fields": out})
        return {"ok": True, "error": "", "rows": rows}

    if act == "replace":
        find = str(params.get("find") or "")
        if not find:
            return {"ok": False, "error": "Empty search pattern", "rows": []}
        repl = str(params.get("replace") or "")
        use_regex = bool(params.get("regex", False))
        case_sensitive = bool(params.get("case_sensitive", False))
        field_sel = str(params.get("field") or "all")
        fields = list(_TEXT_ACTION_FIELDS) if field_sel == "all" else ([field_sel] if field_sel in _TEXT_ACTION_FIELDS else [])
        flags = 0 if case_sensitive else re.IGNORECASE
        try:
            rx = re.compile(find if use_regex else re.escape(find), flags)
        except re.error as exc:
            return {"ok": False, "error": str(exc), "rows": []}
        for item in items or []:
            out = {}
            for f in fields:
                old = str(item.get(f) or "")
                if not old:
                    continue
                new = rx.sub(repl, old).strip() if repl == "" else rx.sub(repl, old)
                if new != old:
                    out[f] = new
            rows.append({"path": str(item.get("path") or ""), "matched": bool(out), "fields": out})
        return {"ok": True, "error": "", "rows": rows}

    if act == "trim":
        fields = [f for f in (params.get("fields") or _TEXT_ACTION_FIELDS) if f in _TEXT_ACTION_FIELDS]
        for item in items or []:
            out = {}
            for f in fields:
                old = str(item.get(f) or "")
                new = " ".join(old.split())
                if new != old:
                    out[f] = new
            rows.append({"path": str(item.get("path") or ""), "matched": bool(out), "fields": out})
        return {"ok": True, "error": "", "rows": rows}

    if act == "strip_fields":
        fields = [f for f in (params.get("fields") or []) if f in TAG_FIELDS]
        for item in items or []:
            out = {}
            for f in fields:
                if f == "compilation":
                    if item.get(f):
                        out[f] = False
                elif str(item.get(f) or ""):
                    out[f] = ""
            rows.append({"path": str(item.get("path") or ""), "matched": bool(out), "fields": out})
        return {"ok": True, "error": "", "rows": rows}

    return {"ok": False, "error": f"Unknown action: {act}", "rows": []}
