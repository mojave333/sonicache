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


class TestItunesSyncBackends:
    @pytest.mark.skipif(not FFMPEG, reason="needs ffmpeg")
    def test_com_backend_add_and_update_cyrillic_tracks(self, tmp_path, monkeypatch):
        import json

        album_dir = tmp_path / "Кино - Группа крови"
        album_dir.mkdir()
        track = _make_audio(album_dir, "01 - Группа крови", "mp3")
        tagger.write_track_patch(track, {
            "title": "Группа крови",
            "artist": "Кино",
            "album": "Группа крови",
            "album_artist": "Кино",
            "year": "1988",
            "track": "1/11",
        })

        seen_payloads = []

        def fake_run(cmd, **kwargs):
            # Locate -JobFile and -OutFile args passed to PowerShell
            job_path = Path(cmd[cmd.index("-JobFile") + 1])
            out_path = Path(cmd[cmd.index("-OutFile") + 1])
            payload = json.loads(job_path.read_text(encoding="utf-8-sig"))
            seen_payloads.append(payload)
            results = []
            for item in payload["tracks"]:
                pid = item.get("persistent_id") or "0000000A0000000B"
                action = "updated" if item.get("persistent_id") else "added"
                results.append({
                    "source_name": item["source_name"],
                    "persistent_id": pid,
                    "itunes_path": r"C:\iTunes\Music\Кино\Группа крови\01 Группа крови.mp3",
                    "action": action,
                })
            out_path.write_text(json.dumps({"ok": True, "tracks": results}, ensure_ascii=False), encoding="utf-8")
            return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

        monkeypatch.setattr(itunes_sync, "detect_backend", lambda: "com")
        monkeypatch.setattr(subprocess, "run", fake_run)

        res1 = itunes_sync.sync_album(album_dir, ffmpeg=FFMPEG)
        assert res1["ok"] is True
        assert res1["backend"] == "com"
        assert res1["added"] == 1
        assert res1["updated"] == 0
        assert seen_payloads[0]["tracks"][0]["tags"]["title"] == "Группа крови"
        assert seen_payloads[0]["tracks"][0]["persistent_id"] == ""
        assert itunes_sync.album_sync_status(album_dir) == "synced"

        # Edit tag -> status becomes outdated -> second sync updates via persistent_id without duplicate
        tagger.write_track_patch(track, {"title": "Группа крови (Remaster)"})
        assert itunes_sync.album_sync_status(album_dir) == "outdated"

        res2 = itunes_sync.sync_album(album_dir, ffmpeg=FFMPEG)
        assert res2["ok"] is True
        assert res2["added"] == 0
        assert res2["updated"] == 1
        assert seen_payloads[1]["tracks"][0]["persistent_id"] == "0000000A0000000B"
        assert seen_payloads[1]["tracks"][0]["tags"]["title"] == "Группа крови (Remaster)"
        assert itunes_sync.album_sync_status(album_dir) == "synced"

    @pytest.mark.skipif(not FFMPEG, reason="needs ffmpeg")
    def test_com_backend_timeout_cleans_staging(self, tmp_path, monkeypatch):
        album_dir = tmp_path / "FlacAlbum"
        album_dir.mkdir()
        _make_audio(album_dir, "01 - Track", "flac")

        created_staging: list[Path] = []
        orig_mkdtemp = itunes_sync.tempfile.mkdtemp

        def track_mkdtemp(*args, **kwargs):
            d = orig_mkdtemp(*args, **kwargs)
            created_staging.append(Path(d))
            return d

        def fake_run(cmd, **kwargs):
            raise subprocess.TimeoutExpired(cmd, timeout=120)

        monkeypatch.setattr(itunes_sync, "detect_backend", lambda: "com")
        monkeypatch.setattr(itunes_sync.tempfile, "mkdtemp", track_mkdtemp)
        monkeypatch.setattr(subprocess, "run", fake_run)

        res = itunes_sync.sync_album(album_dir, ffmpeg=FFMPEG)
        assert res["ok"] is False
        assert "timeout" in res["error"].lower() or "время" in res["error"].lower()
        assert created_staging and not created_staging[0].exists()

    @pytest.mark.skipif(not FFMPEG, reason="needs ffmpeg")
    def test_autoadd_backend_copies_to_itunes_folder(self, tmp_path, monkeypatch):
        album_dir = tmp_path / "Album"
        album_dir.mkdir()
        _make_audio(album_dir, "01 - Song", "mp3")
        auto_dir = tmp_path / "Automatically Add to Apple Music"
        auto_dir.mkdir()

        monkeypatch.setattr(itunes_sync, "detect_backend", lambda: "autoadd")
        monkeypatch.setattr(itunes_sync, "find_itunes_folder", lambda: auto_dir)

        res = itunes_sync.sync_album(album_dir, ffmpeg=FFMPEG)
        assert res["ok"] is True
        assert res["backend"] == "autoadd"
        assert res["added"] == 1
        assert (auto_dir / "01 - Song.mp3").is_file()
        assert itunes_sync.album_sync_status(album_dir) == "synced"


class TestItunesSyncBridge:
    @pytest.mark.skipif(not FFMPEG, reason="needs ffmpeg")
    def test_bridge_itunes_status_and_sync_events(self, tmp_path, monkeypatch):
        import time
        from sonicache import gui

        album_dir = tmp_path / "Album"
        album_dir.mkdir()
        _make_audio(album_dir, "01 - Track", "mp3")
        auto_dir = tmp_path / "Automatically Add to Apple Music"
        auto_dir.mkdir()

        monkeypatch.setattr(itunes_sync, "detect_backend", lambda: "autoadd")
        monkeypatch.setattr(itunes_sync, "find_itunes_folder", lambda: auto_dir)

        api = gui.Api()
        status = api.itunes_status([str(album_dir)])
        assert status["backend"] == "autoadd"
        assert status["statuses"][str(album_dir)] == "none"

        started = api.itunes_sync_albums([str(album_dir)], force=False)
        assert started["ok"] is True

        # Drain events until done (max 5s)
        events = []
        deadline = time.monotonic() + 5.0
        while time.monotonic() < deadline:
            while not api._events.empty():
                events.append(api._events.get_nowait())
            if any(ev.get("type") == "itunes_sync" and ev.get("state") == "done" for ev in events):
                break
            time.sleep(0.05)

        done_ev = next((ev for ev in events if ev.get("type") == "itunes_sync" and ev.get("state") == "done"), None)
        assert done_ev is not None
        assert done_ev["added"] == 1
        assert api.itunes_status([str(album_dir)])["statuses"][str(album_dir)] == "synced"
