"""Batch Mp3tag-style tag editing bridge for gui.Api."""

from __future__ import annotations

from pathlib import Path

from .. import libraryscan, playlists
from ..engine import folders, itunes_sync, tagger
from ..i18n import t


def _expand_audio_paths(raw_paths: list[str]) -> list[Path]:
    """Expands album folders and individual audio files into an ordered deduplicated list."""
    found: list[Path] = []
    seen: set[str] = set()
    for raw in raw_paths or []:
        p = Path(str(raw)).expanduser()
        candidates: list[Path] = []
        if p.is_dir():
            files = list(folders.album_files(p)[0])
            file_set = {f.resolve() for f in files}
            for child in p.rglob("*"):
                if child.is_file() and child.suffix.lower() in itunes_sync._SYNCABLE_SUFFIXES:
                    rp = child.resolve()
                    if rp not in file_set:
                        file_set.add(rp)
                        files.append(child)
            candidates = sorted(files, key=lambda f: f.name.casefold())
        elif p.is_file() and (folders.is_audio(p) or p.suffix.lower() in itunes_sync._SYNCABLE_SUFFIXES):
            candidates = [p]
        for cand in candidates:
            key = itunes_sync.norm_key(cand)
            if key not in seen:
                seen.add(key)
                found.append(cand)
    return found


def _sort_key_track(info: dict) -> tuple:
    disc_s = str(info.get("disc") or "1").split("/", 1)[0].strip()
    track_s = str(info.get("track") or "999").split("/", 1)[0].strip()
    disc_n = int(disc_s) if disc_s.isdigit() else 1
    track_n = int(track_s) if track_s.isdigit() else 999
    return (info.get("folder", "").casefold(), disc_n, track_n, info.get("filename", "").casefold())


class Tagger:
    def tagger_load(self, paths: list[str]) -> dict:
        """Loads full Mp3tag metadata for one or more tracks/album folders."""
        files = _expand_audio_paths(paths)
        if not files:
            return {"ok": False, "error": t("Аудиофайлы не найдены"), "tracks": [], "presets": list(tagger.FILENAME_PRESETS)}
        tracks = []
        for f in files:
            info = tagger.read_track_tags(f)
            info["cover"] = self.cover(str(f)) or self.cover(str(f.parent)) or ""
            tracks.append(info)
        tracks.sort(key=_sort_key_track)
        return {
            "ok": True,
            "error": "",
            "tracks": tracks,
            "presets": list(tagger.FILENAME_PRESETS),
        }

    def tagger_preview(self, op: str, items: list[dict], params: dict | None = None) -> dict:
        """Computes a dry-run preview for Mp3tag converters and actions."""
        params = params or {}
        if op == "filename_to_tag":
            return tagger.preview_filename_to_tag(items, str(params.get("pattern") or ""))
        if op == "tag_to_filename":
            return tagger.preview_tag_to_filename(items, str(params.get("pattern") or ""))
        if op == "autonumber":
            return tagger.preview_autonumber(
                items,
                start=int(params.get("start") or 1),
                leading_zeros=bool(params.get("leading_zeros", True)),
                save_total=bool(params.get("save_total", True)),
                reset_per_disc=bool(params.get("reset_per_disc", True)),
                reset_per_folder=bool(params.get("reset_per_folder", True)),
            )
        if op == "action":
            return tagger.preview_action(items, str(params.get("action") or ""), params)
        return {"ok": False, "error": t("Неизвестная операция"), "rows": []}

    def tagger_save(self, changes: list[dict], options: dict | None = None) -> dict:
        """Saves batch tag patches and reports any synced iTunes albums that are now outdated."""
        opts = options or {}
        update_folder_cover = bool(opts.get("update_folder_cover", True))
        res = tagger.apply_tag_changes(changes, update_folder_cover=update_folder_cover)
        libraryscan._LIBRARY_LAST["read"] = None

        # Detect which parent album folders are tracked in iTunes sync
        reg = itunes_sync.load_registry()
        synced_albums: list[str] = []
        seen_folders: set[str] = set()
        for raw_path in res["saved"]:
            parent = Path(raw_path).parent
            pkey = itunes_sync.norm_key(parent)
            if pkey not in seen_folders and pkey in reg:
                seen_folders.add(pkey)
                synced_albums.append(str(parent))

        updated_tracks = {}
        for raw_path in res["saved"]:
            info = tagger.read_track_tags(raw_path)
            info["cover"] = self.cover(raw_path) or self.cover(str(Path(raw_path).parent)) or ""
            updated_tracks[raw_path] = info

        return {
            "ok": len(res["failed"]) == 0,
            "saved": res["saved"],
            "failed": res["failed"],
            "tracks": updated_tracks,
            "synced_albums": synced_albums,
        }

    def tagger_rename(self, renames: list[dict]) -> dict:
        """Renames audio files (+ .lrc) and keeps playlists and iTunes sync registry updated."""
        res = tagger.rename_files(renames)
        if res["renamed"]:
            mapping = {r["old_path"]: r["new_path"] for r in res["renamed"]}
            playlists.rename_paths(mapping)
            itunes_sync.update_renamed_paths(res["renamed"])
            libraryscan._LIBRARY_LAST["read"] = None
        return {
            "ok": len(res["failed"]) == 0,
            "renamed": res["renamed"],
            "failed": res["failed"],
        }
