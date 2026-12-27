"""Tests for sonicache.mobile_server and sonicache/mobile_web/ assets."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from pathlib import Path

from sonicache.engine.downloader import find_tool
from sonicache.mobile_server import MOBILE_WEB_DIR, start_server


def _get(url: str) -> tuple[int, dict | str]:
    with urllib.request.urlopen(url, timeout=5) as resp:
        raw = resp.read().decode("utf-8")
        ctype = resp.headers.get("Content-Type", "")
        if "application/json" in ctype:
            return resp.status, json.loads(raw)
        return resp.status, raw


def _post(url: str, data: dict) -> tuple[int, dict]:
    body = json.dumps(data).encode("utf-8")
    req = urllib.request.Request(
        url, data=body, headers={"Content-Type": "application/json"}, method="POST"
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        return exc.code, json.loads(exc.read().decode("utf-8"))


def test_mobile_web_assets_exist():
    assert (MOBILE_WEB_DIR / "index.html").is_file()
    assert (MOBILE_WEB_DIR / "mobile.css").is_file()
    assert (MOBILE_WEB_DIR / "mobile.js").is_file()


def test_mobile_server_endpoints(tmp_path: Path):
    music = tmp_path / "Music"
    data = tmp_path / "Data"
    music.mkdir()
    data.mkdir()

    server, port, _backend = start_server(host="127.0.0.1", port=0, music_dir=music, data_dir=data)
    base = f"http://127.0.0.1:{port}"
    try:
        # Static UI
        status, html = _get(f"{base}/")
        assert status == 200
        assert "Sonicache" in html
        assert "mobile.js" in html

        status, css = _get(f"{base}/mobile.css")
        assert status == 200
        assert "--nav:" in css

        # Health
        status, health = _get(f"{base}/api/health")
        assert status == 200
        assert health["ok"] is True
        assert health["musicDir"] == str(music)

        # Library (empty initially)
        status, lib = _get(f"{base}/api/library")
        assert status == 200
        assert lib["albums"] == []
        assert lib["artists"] == []

        # Settings read & update
        status, settings = _get(f"{base}/api/settings")
        assert status == 200
        assert settings["format"] == "mp3"
        assert settings["lang"] == "auto"
        assert "lastfm" not in settings

        status, updated = _post(f"{base}/api/settings", {"bitrate_label": "M4A (AAC)", "eq": "Рок", "lang": "en"})
        assert status == 200
        assert updated["format"] == "m4a"
        assert updated["eq"] == "Рок"
        assert updated["lang"] == "en"

        # Storage info
        status, storage = _get(f"{base}/api/storage")
        assert status == 200
        assert storage["total"] > 0
        assert storage["albums"] == 0

        # Empty download query rejected cleanly
        status, err = _post(f"{base}/api/downloads/start", {"query": "   "})
        assert status == 400
        assert "error" in err

        # Downloads list & clear
        status, dls = _get(f"{base}/api/downloads")
        assert status == 200
        assert dls["items"] == []

        status, cleared = _post(f"{base}/api/downloads/clear", {})
        assert status == 200
        assert cleared["ok"] is True

        # Tidy status & empty start
        status, tidy_st = _get(f"{base}/api/tidy/status")
        assert status == 200
        assert tidy_st["running"] is False

        status, tidy_res = _post(f"{base}/api/tidy/start", {})
        assert status == 200
        assert tidy_res["ok"] is False
        assert tidy_res["error"] == "empty"
    finally:
        server.shutdown()
        server.server_close()


def test_find_tool_android_native_lib_dir(tmp_path: Path, monkeypatch):
    fake_ffmpeg = tmp_path / "libffmpeg.so"
    fake_ffmpeg.write_bytes(b"\x7fELF")
    monkeypatch.setenv("SONICACHE_NATIVE_LIB_DIR", str(tmp_path))
    assert find_tool("ffmpeg") == str(fake_ffmpeg)
