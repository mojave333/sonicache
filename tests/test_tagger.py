"""Tests for sonicache.engine.tagger (Mp3tag-style batch tagging, converters, actions) and bridge."""

from __future__ import annotations

import struct
import subprocess
from pathlib import Path

import pytest

from sonicache.engine import downloader, tagger

FFMPEG = downloader.find_tool("ffmpeg")
CODECS = {
    "mp3": ["-c:a", "libmp3lame", "-b:a", "128k"],
    "m4a": ["-c:a", "aac", "-b:a", "96k"],
    "flac": ["-c:a", "flac"],
    "opus": ["-c:a", "libopus", "-b:a", "64k"],
}


def _make_png(width: int = 2, height: int = 2) -> bytes:
    """Minimal valid PNG header with IHDR carrying exact dimensions."""
    ihdr_data = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    ihdr = struct.pack(">I", len(ihdr_data)) + b"IHDR" + ihdr_data + b"\x00\x00\x00\x00"
    iend = struct.pack(">I", 0) + b"IEND" + b"\x00\x00\x00\x00"
    return b"\x89PNG\r\n\x1a\n" + ihdr + iend


PNG_2X2 = _make_png(2, 2)
PNG_4X3 = _make_png(4, 3)


def make_audio(folder: Path, name: str, ext: str = "mp3") -> Path:
    path = folder / f"{name}.{ext}"
    subprocess.run(
        [FFMPEG, "-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
         "-i", "sine=frequency=440:duration=0.3", "-map_metadata", "-1", *CODECS[ext], str(path)],
        check=True,
    )
    return path


@pytest.mark.skipif(not FFMPEG, reason="needs ffmpeg")
class TestTaggerCore:
    @pytest.mark.parametrize("ext", ["mp3", "m4a", "flac", "opus"])
    def test_read_write_extended_tags_all_formats(self, tmp_path, ext):
        path = make_audio(tmp_path, "01 - Track", ext)
        tagger.write_track_patch(path, {
            "title": "Everything In Its Right Place",
            "artist": "Radiohead",
            "album": "Kid A",
            "album_artist": "Radiohead",
            "year": "2000",
            "genre": "Electronic",
            "track": "03/10",
            "disc": "1/2",
            "comment": "Remastered",
            "composer": "Thom Yorke",
            "compilation": True,
            "cover": {"action": "set", "bytes": PNG_2X2, "mime": "image/png"},
        })

        info = tagger.read_track_tags(path)
        assert info["title"] == "Everything In Its Right Place"
        assert info["artist"] == "Radiohead"
        assert info["album"] == "Kid A"
        assert info["album_artist"] == "Radiohead"
        assert info["year"] == "2000"
        assert info["genre"] == "Electronic"
        assert info["track"] in ("03/10", "3/10")
        assert info["disc"] == "1/2"
        assert info["comment"] == "Remastered"
        assert info["composer"] == "Thom Yorke"
        assert info["compilation"] is True
        assert info["cover_info"]["present"] is True
        assert info["cover_info"]["width"] == 2
        assert info["cover_info"]["height"] == 2
        assert info["cover_info"]["bytes"] == len(PNG_2X2)

    def test_batch_patch_keeps_omitted_fields_and_clears_empty(self, tmp_path):
        a = make_audio(tmp_path, "01 - One", "mp3")
        b = make_audio(tmp_path, "02 - Two", "mp3")
        tagger.write_track_patch(a, {"title": "One", "album": "Old", "comment": "Drop me", "track": "1/2"})
        tagger.write_track_patch(b, {"title": "Two", "album": "Old", "comment": "Drop me too", "track": "2/2"})

        res = tagger.apply_tag_changes([
            {"path": str(a), "patch": {"album": "New Album", "comment": ""}},
            {"path": str(b), "patch": {"album": "New Album", "comment": ""}},
        ], update_folder_cover=False)

        assert res["saved"] == [str(a), str(b)]
        assert res["failed"] == []
        info_a = tagger.read_track_tags(a)
        info_b = tagger.read_track_tags(b)
        assert info_a["title"] == "One"
        assert info_b["title"] == "Two"
        assert info_a["album"] == "New Album"
        assert info_b["album"] == "New Album"
        assert info_a["comment"] == ""
        assert info_b["comment"] == ""
        assert info_a["track"] == "1/2"

    def test_update_folder_cover_and_partial_failure(self, tmp_path):
        album_dir = tmp_path / "Album"
        album_dir.mkdir()
        a = make_audio(album_dir, "01 - Track", "mp3")
        cover_src = tmp_path / "new_cover.png"
        cover_src.write_bytes(PNG_4X3)
        missing = album_dir / "missing.mp3"

        res = tagger.apply_tag_changes([
            {"path": str(a), "patch": {"cover": {"action": "set", "path": str(cover_src)}}},
            {"path": str(missing), "patch": {"title": "Nope"}},
        ], update_folder_cover=True)

        assert res["saved"] == [str(a)]
        assert len(res["failed"]) == 1
        assert res["failed"][0]["path"] == str(missing)
        assert (album_dir / "cover.png").read_bytes() == PNG_4X3
        assert tagger.read_track_tags(a)["cover_info"]["width"] == 4

        res2 = tagger.apply_tag_changes([
            {"path": str(a), "patch": {"cover": {"action": "remove"}}},
        ], update_folder_cover=True)
        assert res2["saved"] == [str(a)]
        assert not (album_dir / "cover.png").exists()
        assert tagger.read_track_tags(a)["cover_info"]["present"] is False


class TestTaggerConvertersAndActions:
    def test_filename_to_tag_presets_and_folder_pattern(self):
        items = [
            {"path": r"C:\Music\Radiohead\Kid A\01 - Everything In Its Right Place.mp3"},
            {"path": r"C:\Music\Кино\Группа крови\02 - Закрой за мной дверь.flac"},
        ]
        res = tagger.preview_filename_to_tag(items, "%track% - %title%")
        assert res["ok"] is True
        assert res["rows"][0]["matched"] is True
        assert res["rows"][0]["fields"] == {"track": "01", "title": "Everything In Its Right Place"}
        assert res["rows"][1]["fields"] == {"track": "02", "title": "Закрой за мной дверь"}

        res_folder = tagger.preview_filename_to_tag(items, r"%artist%\%album%\%track% - %title%")
        assert res_folder["ok"] is True
        assert res_folder["rows"][0]["fields"] == {
            "artist": "Radiohead",
            "album": "Kid A",
            "track": "01",
            "title": "Everything In Its Right Place",
        }

        res_dummy = tagger.preview_filename_to_tag(
            [{"path": r"C:\Music\03 - Live - Paranoid Android.mp3"}],
            "%track% - %dummy% - %title%",
        )
        assert res_dummy["rows"][0]["fields"] == {"track": "03", "title": "Paranoid Android"}

    def test_tag_to_filename_preview_collisions_and_reserved_names(self, tmp_path):
        f1 = tmp_path / "a.mp3"
        f2 = tmp_path / "b.mp3"
        f3 = tmp_path / "c.mp3"
        for f in (f1, f2, f3):
            f.write_bytes(b"x")

        items = [
            {"path": str(f1), "track": "1/3", "title": "Same"},
            {"path": str(f2), "track": "1", "title": "Same"},
            {"path": str(f3), "track": "", "title": "CON"},
        ]
        res = tagger.preview_tag_to_filename(items, "%track% - %title%")
        assert res["ok"] is True
        assert res["has_collisions"] is True
        assert res["rows"][0]["collision"] is True
        assert res["rows"][1]["collision"] is True

        res_reserved = tagger.preview_tag_to_filename([{"path": str(f3), "title": "CON"}], "%title%")
        assert res_reserved["ok"] is True
        assert res_reserved["rows"][0]["new_name"] == "_CON.mp3"

    def test_rename_files_cyclic_swap_and_paired_lrc(self, tmp_path):
        a = tmp_path / "A.mp3"
        b = tmp_path / "B.mp3"
        a_lrc = tmp_path / "A.lrc"
        b_lrc = tmp_path / "B.lrc"
        a.write_bytes(b"audio-A")
        b.write_bytes(b"audio-B")
        a_lrc.write_text("[00:01.00] A", encoding="utf-8")
        b_lrc.write_text("[00:01.00] B", encoding="utf-8")

        res = tagger.rename_files([
            {"old_path": str(a), "new_path": str(b)},
            {"old_path": str(b), "new_path": str(a)},
        ])
        assert res["failed"] == []
        assert len(res["renamed"]) == 2
        assert a.read_bytes() == b"audio-B"
        assert b.read_bytes() == b"audio-A"
        assert a_lrc.read_text(encoding="utf-8") == "[00:01.00] B"
        assert b_lrc.read_text(encoding="utf-8") == "[00:01.00] A"

    def test_autonumber_per_disc_and_leading_zeros(self):
        items = [
            {"path": f"C:\\Alb\\t{i}.mp3", "folder": "C:\\Alb", "disc": "1"} for i in range(1, 11)
        ] + [
            {"path": f"C:\\Alb\\d2_{i}.mp3", "folder": "C:\\Alb", "disc": "2"} for i in range(1, 3)
        ]
        res = tagger.preview_autonumber(items, start=1, leading_zeros=True, save_total=True, reset_per_disc=True)
        assert res["ok"] is True
        assert res["rows"][0]["fields"]["track"] == "01/10"
        assert res["rows"][9]["fields"]["track"] == "10/10"
        assert res["rows"][10]["fields"]["track"] == "01/02"
        assert res["rows"][11]["fields"]["track"] == "02/02"

    def test_actions_case_replace_regex_trim_and_strip(self):
        items = [
            {"path": "a.mp3", "title": "  hello   world  ", "artist": "группа кино", "comment": "rip by xyz"},
        ]
        r_case = tagger.preview_action(items, "case", {"mode": "title", "fields": ["title", "artist"]})
        assert r_case["ok"] is True
        assert r_case["rows"][0]["fields"]["title"] == "Hello World"
        assert r_case["rows"][0]["fields"]["artist"] == "Группа Кино"

        r_rep = tagger.preview_action(items, "replace", {
            "find": r"rip by \w+", "replace": "", "regex": True, "case_sensitive": False, "field": "comment",
        })
        assert r_rep["ok"] is True
        assert r_rep["rows"][0]["fields"]["comment"] == ""

        r_bad = tagger.preview_action(items, "replace", {"find": "[unclosed", "replace": "", "regex": True, "field": "title"})
        assert r_bad["ok"] is False

        r_trim = tagger.preview_action(items, "trim", {"fields": ["title"]})
        assert r_trim["rows"][0]["fields"]["title"] == "hello world"

        r_strip = tagger.preview_action(items, "strip_fields", {"fields": ["comment"]})
        assert r_strip["rows"][0]["fields"]["comment"] == ""


class TestTaggerBridgeAndPlaylists:
    def test_playlists_rename_paths_updates_entries(self, tmp_path):
        from sonicache import playlists

        old_p = str(tmp_path / "01.mp3")
        new_p = str(tmp_path / "01 - Track.mp3")
        pl = playlists.save(None, "My Mix", [{"path": old_p, "title": "Track", "artists": "Band", "album": "LP", "duration": 100}])
        changed = playlists.rename_paths({old_p: new_p})
        assert changed == 1
        reloaded = next(p for p in playlists.load() if p["id"] == pl["id"])
        assert reloaded["tracks"][0]["path"] == new_p

    @pytest.mark.skipif(not FFMPEG, reason="needs ffmpeg")
    def test_bridge_tagger_load_save_and_synced_album_detection(self, tmp_path):
        from sonicache import gui
        from sonicache.engine import itunes_sync

        album_dir = tmp_path / "Radiohead - Kid A"
        album_dir.mkdir()
        track = make_audio(album_dir, "01 - Track", "mp3")
        tagger.write_track_patch(track, {"title": "Old", "artist": "Radiohead", "album": "Kid A"})

        # Mark album as synced in iTunes registry
        reg = itunes_sync.load_registry()
        reg[itunes_sync.norm_key(album_dir)] = {
            "signature": itunes_sync.album_signature(album_dir),
            "synced_at": 1000.0,
            "backend": "com",
            "album_key": ["Radiohead", "Kid A"],
            "tracks": {track.name: {"persistent_id": "1111222233334444", "itunes_path": "", "format": "mp3"}},
        }
        itunes_sync.save_registry(reg)

        api = gui.Api()
        loaded = api.tagger_load([str(album_dir)])
        assert loaded["ok"] is True
        assert len(loaded["tracks"]) == 1
        assert loaded["tracks"][0]["title"] == "Old"

        saved = api.tagger_save([{"path": str(track), "patch": {"title": "New Title"}}], {"update_folder_cover": False})
        assert saved["ok"] is True
        assert saved["saved"] == [str(track)]
        assert str(album_dir) in saved["synced_albums"]
        assert tagger.read_track_tags(track)["title"] == "New Title"


@pytest.mark.skipif(not FFMPEG, reason="needs ffmpeg")
class TestTaggerLyrics:
    @pytest.mark.parametrize("ext", ["mp3", "m4a", "flac", "opus"])
    def test_read_write_and_clear_multiline_lyrics(self, tmp_path, ext):
        path = make_audio(tmp_path, "01 - LyricsSong", ext)
        text = "Тёплое место, но улицы ждут\nОтпечатков наших ног.\nLine 3!"
        tagger.write_track_patch(path, {"lyrics": text})
        assert tagger.read_track_tags(path)["lyrics"] == text

        # Clear lyrics
        tagger.write_track_patch(path, {"lyrics": ""})
        assert tagger.read_track_tags(path)["lyrics"] == ""

    @pytest.mark.parametrize("ext", ["mp3", "m4a", "flac", "opus"])
    def test_api_lyrics_returns_saved_lyrics_for_all_formats(self, tmp_path, ext):
        from sonicache import gui

        path = make_audio(tmp_path, "01 - ApiLyrics", ext)
        text = "Первая строка\nВторая строка"
        api = gui.Api()
        res = api.tagger_save([{"path": str(path), "patch": {"lyrics": text}}], {"update_folder_cover": False})
        assert res["ok"] is True

        got = api.lyrics(str(path))
        assert got["plain"] == text
        assert got["source"] == "file"
