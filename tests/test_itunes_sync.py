"""Tests for sonicache.engine.itunes_sync (registry, status, transcoding, backends) and bridge."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from sonicache.engine import downloader, itunes_sync, tagger

FFMPEG = downloader.find_tool("ffmpeg")


def _make_audio(folder: Path, name: str, ext: str) -> Path:
    codecs = {
        "mp3": ["-c:a", "libmp3lame", "-b:a", "128k"],
        "flac": ["-c:a", "flac"],
        "opus": ["-c:a", "libopus", "-b:a", "64k"],
    }
    path = folder / f"{name}.{ext}"
    subprocess.run(
        [FFMPEG, "-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
         "-i", "sine=frequency=440:duration=0.3", "-map_metadata", "-1", *codecs[ext], str(path)],
        check=True,
    )
    return path


class TestItunesSyncRegistry:
    def test_registry_status_transitions_and_forget(self, tmp_path):
        album_dir = tmp_path / "Radiohead - Kid A"
        album_dir.mkdir()
        track = album_dir / "01 - Track.mp3"
        track.write_bytes(b"initial-data")

        assert itunes_sync.album_sync_status(album_dir) == "none"

        sig = itunes_sync.album_signature(album_dir)
        reg = itunes_sync.load_registry()
        reg[itunes_sync.norm_key(album_dir)] = {
            "signature": sig,
            "synced_at": 1000.0,
            "backend": "com",
            "album_key": ["Radiohead", "Kid A"],
            "tracks": {track.name: {"persistent_id": "0000000100000002", "itunes_path": "", "format": "mp3"}},
        }
        itunes_sync.save_registry(reg)

        assert itunes_sync.album_sync_status(album_dir) == "synced"
        assert itunes_sync.statuses_for([str(album_dir)]) == {str(album_dir): "synced"}

        # Modifying file changes signature -> outdated
        track.write_bytes(b"initial-data-edited-tags")
        assert itunes_sync.album_sync_status(album_dir) == "outdated"

        assert itunes_sync.forget_album(album_dir) is True
        assert itunes_sync.album_sync_status(album_dir) == "none"

    def test_update_renamed_paths_preserves_persistent_id(self, tmp_path):
        album_dir = tmp_path / "Album"
        album_dir.mkdir()
        old_p = album_dir / "01.mp3"
        new_p = album_dir / "01 - Renamed.mp3"
        new_p.write_bytes(b"audio")

        reg = {
            itunes_sync.norm_key(album_dir): {
                "signature": "old",
                "synced_at": 1000.0,
                "backend": "com",
                "album_key": ["A", "B"],
                "tracks": {"01.mp3": {"persistent_id": "AABBCCDD11223344", "itunes_path": "", "format": "mp3"}},
            }
        }
        itunes_sync.save_registry(reg)

        updated = itunes_sync.update_renamed_paths([{"old_path": str(old_p), "new_path": str(new_p)}])
        assert updated == 1
        after = itunes_sync.load_registry()[itunes_sync.norm_key(album_dir)]
        assert "01.mp3" not in after["tracks"]
        assert after["tracks"]["01 - Renamed.mp3"]["persistent_id"] == "AABBCCDD11223344"

    @pytest.mark.skipif(not FFMPEG, reason="needs ffmpeg")
    def test_prepare_track_passthrough_and_transcode(self, tmp_path):
        staging = tmp_path / "staging"
        staging.mkdir()

        mp3 = _make_audio(tmp_path, "01 - Native", "mp3")
        ready_mp3, fmt_mp3, is_temp_mp3 = itunes_sync.prepare_track_for_itunes(mp3, staging, FFMPEG)
        assert ready_mp3 == mp3
        assert fmt_mp3 == "mp3"
        assert is_temp_mp3 is False

        flac = _make_audio(tmp_path, "02 - Lossless", "flac")
        tagger.write_track_patch(flac, {"title": "Lossless", "artist": "Band", "album": "LP", "track": "2/3"})
        ready_flac, fmt_flac, is_temp_flac = itunes_sync.prepare_track_for_itunes(flac, staging, FFMPEG)
        assert ready_flac.suffix == ".m4a"
        assert ready_flac.is_file()
        assert fmt_flac == "alac"
        assert is_temp_flac is True
        assert tagger.read_track_tags(ready_flac)["title"] == "Lossless"

        opus = _make_audio(tmp_path, "03 - OpusSong", "opus")
        tagger.write_track_patch(opus, {"title": "OpusSong", "artist": "Band"})
        ready_opus, fmt_opus, is_temp_opus = itunes_sync.prepare_track_for_itunes(opus, staging, FFMPEG)
        assert ready_opus.suffix == ".mp3"
        assert ready_opus.is_file()
        assert fmt_opus == "mp3"
        assert is_temp_opus is True
        assert tagger.read_track_tags(ready_opus)["title"] == "OpusSong"

        with pytest.raises(itunes_sync.ItunesSyncError):
            itunes_sync.prepare_track_for_itunes(flac, staging, None)
