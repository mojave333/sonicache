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
