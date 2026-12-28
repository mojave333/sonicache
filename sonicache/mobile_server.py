"""Standalone HTTP server and JSON API for the Sonicache Mobile UI (Android / browser).

Runs inside Android via Chaquopy (or locally on desktop via `python -m sonicache.mobile_server`),
serving the iPhone OS 4 / iTunes 10 mobile interface from `sonicache/mobile_web/` and bridging
it directly to `sonicache.engine` (yt-dlp, ytmusicapi, mutagen, Deezer catalogue) and local audio
playback with HTTP Range seeking.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import mimetypes
import os
import queue
import re
import shutil
import threading
import time
import traceback
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable

from . import __version__, i18n, libraryscan, logs, playlists
from .engine import catalog, folders, sources
from .engine.downloader import Downloader, Options, find_tool, read_tags
from .engine.models import SourceError
from .engine.tidy import tidy as tidy_up
from .mediaserver import _CoverServer, _send_audio, image_mime

MOBILE_WEB_DIR = Path(__file__).resolve().parent / "mobile_web"
MOBILE_SETTINGS_FILE = "mobile-settings.json"
MOBILE_HISTORY_FILE = "mobile-downloads.json"

DEFAULT_MOBILE_SETTINGS: dict = {
    "lang": "auto",
    "format": "mp3",
    "bitrate_label": "MP3 320 кбит/с",
    "gapless": True,
    "crossfade": False,
    "replaygain": True,
    "eq": "Выкл.",
    "art_lyrics": True,
    "wifi_only": False,
    "proxy": "",
}

FORMAT_LABELS = {
    "MP3 320 кбит/с": "mp3",
    "MP3 256 кбит/с": "mp3",
    "M4A (AAC)": "m4a",
    "Opus": "opus",
    "mp3": "mp3",
    "m4a": "m4a",
    "opus": "opus",
}


def _album_id(path: str) -> str:
    return hashlib.sha1(path.encode("utf-8", errors="replace")).hexdigest()[:12]


def _service_from_query(query: str) -> str:
    q = query.lower()
    if "spotify.com" in q:
        return "Spotify"
    if "music.apple.com" in q:
        return "Apple Music"
    if "deezer.com" in q:
        return "Deezer"
    if "youtu" in q:
        return "YouTube"
    if "soundcloud.com" in q:
        return "SoundCloud"
    if "bandcamp.com" in q:
        return "Bandcamp"
    if "last.fm" in q:
        return "Last.fm"
    return "Deezer"


def _folder_size_bytes(root: Path) -> int:
    total = 0
    if not root.exists():
        return 0
    try:
        for dirpath, _dirnames, filenames in os.walk(root):
            for name in filenames:
                try:
                    total += (Path(dirpath) / name).stat().st_size
                except OSError:
                    pass
    except OSError:
        pass
    return total


class MobileBackend:
    """Thread-safe controller backing the mobile HTTP API."""

    def __init__(
        self,
        music_dir: Path | None = None,
        data_dir: Path | None = None,
        on_file_saved: Callable[[str], None] | None = None,
        extra_music_dirs: list[Path] | None = None,
    ):
        self.data_dir = Path(data_dir) if data_dir else logs.data_dir()
        self.data_dir.mkdir(parents=True, exist_ok=True)
        default_music = Path(os.environ.get("SONICACHE_MUSIC_DIR") or (Path.home() / "Music" / "Sonicache"))
        self.music_dir = Path(music_dir) if music_dir else default_music
        self.music_dir.mkdir(parents=True, exist_ok=True)
        self.extra_music_dirs: list[Path] = [Path(d) for d in (extra_music_dirs or []) if d]
        self.on_file_saved = on_file_saved

        self._lock = threading.Lock()
        self._covers = _CoverServer()
        self._albums_by_id: dict[str, dict] = {}
        self._albums_cache: list[dict] = []
        self._tracks_cache: dict[str, list[dict]] = {}
        self._library_ts = 0.0

        self._settings = self._load_settings()
        self._downloads: list[dict] = self._load_history()
        self._stop_events: dict[str, threading.Event] = {}
        self._tidy_stop: threading.Event | None = None
        self._tidy_state: dict = {
            "running": False,
            "done": 0,
            "total": 0,
            "current": "",
            "files": 0,
            "covers": 0,
            "lyrics": 0,
            "missed": 0,
            "errors": 0,
            "lastError": "",
        }
        self._apply_proxy_env(self._settings.get("proxy", ""))
        self._job_queue: queue.Queue[str] = queue.Queue()
        self._worker = threading.Thread(target=self._download_loop, name="sonicache-mobile-dl", daemon=True)
        self._worker.start()

    # ---------- settings ----------

    def _settings_path(self) -> Path:
        return self.data_dir / MOBILE_SETTINGS_FILE

    def _history_path(self) -> Path:
        return self.data_dir / MOBILE_HISTORY_FILE

    def _load_settings(self) -> dict:
        raw = logs.read_json(self._settings_path())
        merged = dict(DEFAULT_MOBILE_SETTINGS)
        if isinstance(raw, dict):
            merged.update(raw)
        return merged

    def get_settings(self) -> dict:
        with self._lock:
            return dict(self._settings)

    def _apply_proxy_env(self, proxy: str) -> None:
        p = (proxy or "").strip()
        if p:
            os.environ["HTTP_PROXY"] = p
            os.environ["HTTPS_PROXY"] = p
        else:
            os.environ.pop("HTTP_PROXY", None)
            os.environ.pop("HTTPS_PROXY", None)

    def update_settings(self, patch: dict) -> dict:
        with self._lock:
            for k, v in (patch or {}).items():
                if k in DEFAULT_MOBILE_SETTINGS:
                    self._settings[k] = v
            if "bitrate_label" in patch and patch["bitrate_label"] in FORMAT_LABELS:
                self._settings["format"] = FORMAT_LABELS[patch["bitrate_label"]]
            if "proxy" in patch:
                self._apply_proxy_env(str(patch.get("proxy") or ""))
            if "lang" in patch and patch["lang"] in ("ru", "en"):
                try:
                    i18n.set_language(patch["lang"])
                except Exception:
                    pass
            logs.write_json(self._settings_path(), self._settings)
            return dict(self._settings)

    def _load_history(self) -> list[dict]:
        raw = logs.read_json(self._history_path(), list)
        items = [x for x in raw if isinstance(x, dict)]
        # Any previously active download was interrupted
        for it in items:
            if it.get("st") in ("act", "q", "find"):
                it["st"] = "warn"
                it["note_code"] = "interrupted"
                it["note"] = "Прервано при закрытии приложения"
        return items[:60]

    def _save_history(self) -> None:
        logs.write_json(self._history_path(), self._downloads[:60])

    # ---------- library ----------

    def _cover_url(self, path: str) -> str:
        if not path:
            return ""
        # Return relative path on this same HTTP server using token map
        full = self._covers.address(path)
        token = full.rsplit("/", 1)[-1]
        return f"/cover/{token}"

    def _audio_url(self, path: str) -> str:
        if not path:
            return ""
        full = self._covers.audio_address(path)
        token = full.rsplit("/", 1)[-1]
        return f"/audio/{token}"

    def scan_library(self, force: bool = False) -> dict:
        now = time.time()
        with self._lock:
            if not force and self._albums_cache and (now - self._library_ts) < 15:
                return self._build_library_payload()

        raw_items: list[dict] = []
        scan_roots = [self.music_dir, *self.extra_music_dirs]
        seen_roots: set[str] = set()
        for root in scan_roots:
            key = str(root)
            if key in seen_roots or not root.exists():
                continue
            seen_roots.add(key)
            try:
                raw_items.extend(libraryscan._library_items(root))
            except OSError:
                pass

        albums: list[dict] = []
        by_id: dict[str, dict] = {}
        seen_albums: set[tuple[str, str]] = set()

        for item in raw_items:
            path_str = str(item.get("path") or "")
            if not path_str:
                continue
            title_s = str(item.get("title") or Path(path_str).name)
            raw_artist = str(item.get("artist") or "")
            artist_s = raw_artist or "Неизвестный артист"
            dedupe_key = (title_s.casefold(), artist_s.casefold())
            if dedupe_key in seen_albums:
                continue
            seen_albums.add(dedupe_key)
            aid = _album_id(path_str)
            cover_path = str(item.get("cover_file") or "")
            if not cover_path and item.get("files"):
                cover_path = str(item["files"][0])
            cover_url = self._cover_url(cover_path) if cover_path else ""
            alb = {
                "id": aid,
                "title": title_s,
                "artist": artist_s,
                "raw_artist": raw_artist,
                "year": int(item.get("year") or 0),
                "genre": str(item.get("genre") or "Музыка"),
                "count": int(item.get("tracks") or len(item.get("files") or [])),
                "cover": cover_url,
                "path": path_str,
                "files": [str(f) for f in (item.get("files") or [])],
            }
            albums.append(alb)
            by_id[aid] = alb

        albums.sort(key=lambda a: a["title"].casefold())

        with self._lock:
            self._albums_cache = albums
            self._albums_by_id = by_id
            if force:
                self._tracks_cache.clear()
            self._library_ts = time.time()
            return self._build_library_payload()

    def _build_library_payload(self) -> dict:
        albums = [
            {k: v for k, v in a.items() if k not in ("path", "files", "raw_artist")}
            for a in self._albums_cache
        ]
        artists_map: dict[str, list[str]] = {}
        genres_map: dict[str, list[str]] = {}
        for a in albums:
            artists_map.setdefault(a["artist"], []).append(a["id"])
            genres_map.setdefault(a["genre"], []).append(a["id"])

        artists = [
            {"name": name, "albumIds": ids}
            for name, ids in sorted(artists_map.items(), key=lambda x: x[0].casefold())
        ]
        genres = [
            {"name": name, "albumIds": ids}
            for name, ids in sorted(genres_map.items(), key=lambda x: x[0].casefold())
        ]
        pls = playlists.load() if hasattr(playlists, "load") else []
        return {
            "albums": albums,
            "artists": artists,
            "genres": genres,
            "playlists": pls if isinstance(pls, list) else [],
            "musicDir": str(self.music_dir),
            "ffmpeg": bool(find_tool("ffmpeg")),
        }

    def get_album_tracks(self, aid: str) -> dict:
        with self._lock:
            alb = self._albums_by_id.get(aid)
            cached = self._tracks_cache.get(aid)
        if not alb:
            self.scan_library(force=True)
            with self._lock:
                alb = self._albums_by_id.get(aid)
        if not alb:
            return {"error": "Альбом не найден", "tracks": []}
        if cached is not None:
            return {
                "album": {k: v for k, v in alb.items() if k not in ("path", "files")},
                "tracks": cached,
            }

        files = alb.get("files") or []
        if not files:
            p = Path(alb["path"])
            if p.is_file():
                files = [str(p)]
            elif p.is_dir():
                found, _ = folders.album_files(p)
                files = [str(f) for f in found]

        tracks: list[dict] = []
        for idx, fpath in enumerate(files, start=1):
            p = Path(fpath)
            meta = {}
            try:
                meta = read_tags(p) or {}
            except Exception:
                meta = {}
            title = str(meta.get("title") or p.stem)
            artist = str(meta.get("artist") or alb["artist"])
            duration = int(round(float(meta.get("duration") or 0)))
            track_no = int(meta.get("track_number") or idx)
            tracks.append({
                "id": f"{aid}:{idx}",
                "no": track_no,
                "title": title,
                "artist": artist,
                "album": alb["title"],
                "albumId": aid,
                "duration": duration,
                "cover": alb["cover"],
                "audioUrl": self._audio_url(str(p)),
                "ext": p.suffix.lstrip(".").upper() or "MP3",
            })

        tracks.sort(key=lambda t: (t["no"], t["title"].casefold()))
        with self._lock:
            self._tracks_cache[aid] = tracks
        return {
            "album": {k: v for k, v in alb.items() if k not in ("path", "files")},
            "tracks": tracks,
        }

    def get_all_songs(self) -> list[dict]:
        self.scan_library()
        with self._lock:
            aids = [a["id"] for a in self._albums_cache]
        songs: list[dict] = []
        for aid in aids:
            res = self.get_album_tracks(aid)
            songs.extend(res.get("tracks") or [])
        songs.sort(key=lambda s: s["title"].casefold())
        return songs

    # ---------- downloads ----------

    def get_downloads(self) -> list[dict]:
        with self._lock:
            return [dict(x) for x in self._downloads]

    def start_download(self, query: str, fmt_label: str | None = None) -> dict:
        q = (query or "").strip()
        if not q:
            return {"error": "Пустой запрос"}
        job_id = hashlib.sha1(f"{time.time()}:{q}".encode("utf-8")).hexdigest()[:10]
        settings = self.get_settings()
        audio_fmt = FORMAT_LABELS.get(fmt_label or settings.get("bitrate_label") or settings.get("format") or "mp3", "mp3")

        artist, title = "", q
        m = re.match(r"^(.+?)\s+[-–—]\s+(.+)$", q)
        if m and not q.startswith(("http://", "https://")):
            artist, title = m.group(1).strip(), m.group(2).strip()
        elif q.startswith(("http://", "https://")):
            host = re.sub(r"^https?://(www\.)?", "", q, flags=re.I).split("/")[0]
            title = host

        item = {
            "id": job_id,
            "query": q,
            "format": audio_fmt,
            "t": title,
            "a": artist or "",
            "c": "",
            "n": 1,
            "done": 0,
            "svc": _service_from_query(q),
            "st": "find",
            "note_code": "searching",
            "note": "",
        }
        with self._lock:
            self._downloads.insert(0, item)
            self._stop_events[job_id] = threading.Event()
            self._save_history()
        self._job_queue.put(job_id)
        return {"ok": True, "item": item}

    def cancel_download(self, job_id: str) -> dict:
        with self._lock:
            ev = self._stop_events.get(job_id)
            if ev:
                ev.set()
            self._downloads = [x for x in self._downloads if x.get("id") != job_id]
            self._save_history()
        return {"ok": True}

    def clear_downloads(self) -> dict:
        with self._lock:
            self._downloads = [x for x in self._downloads if x.get("st") in ("find", "act", "q")]
            self._save_history()
        return {"ok": True}

    def _update_job(self, job_id: str, **fields) -> None:
        with self._lock:
            for it in self._downloads:
                if it.get("id") == job_id:
                    it.update(fields)
                    break
            self._save_history()

    def _download_loop(self) -> None:
        while True:
            job_id = self._job_queue.get()
            with self._lock:
                job = next((dict(x) for x in self._downloads if x.get("id") == job_id), None)
                stop_ev = self._stop_events.get(job_id)
            if not job or (stop_ev and stop_ev.is_set()):
                continue
            self._run_download_job(job, stop_ev or threading.Event())

    def _run_download_job(self, job: dict, stop_ev: threading.Event) -> None:
        job_id = job["id"]
        query = job["query"]
        settings = self.get_settings()
        audio_fmt = job.get("format") or settings.get("format") or "mp3"

        try:
            resolved = sources.resolve(query)
            album = resolved.album
            total = max(1, len(album.tracks))
            self._update_job(
                job_id,
                t=album.name or job["t"],
                a=album.artist or job["a"],
                c=album.cover_url or "",
                n=total,
                done=0,
                svc=album.service or job["svc"],
                st="act",
                note_code="track_progress",
                note="",
            )

            done_count = 0

            def on_progress(done: int, tot: int) -> None:
                nonlocal done_count
                done_count = done
                self._update_job(
                    job_id,
                    done=done,
                    n=max(1, tot),
                    note_code="track_progress",
                    note="",
                )

            def on_event(kind: str, data: dict) -> None:
                if kind != "track" or not isinstance(data, dict):
                    return
                state = str(data.get("state") or "")
                text = str(data.get("text") or "")
                src = str(data.get("source") or "")
                frac = float(data.get("progress") or 0)
                cur_n = min(total, done_count + 1)
                if state == "search":
                    step = "поиск…" if self._settings.get("lang") != "en" else "searching…"
                elif state == "download":
                    pct_s = f" {int(frac * 100)}%" if 0 < frac < 1 else ""
                    step = (text or src or ("загрузка…" if self._settings.get("lang") != "en" else "downloading…")) + pct_s
                elif state in ("error", "missing"):
                    step = text or state
                else:
                    return
                self._update_job(
                    job_id,
                    done=done_count + (frac * 0.9 if state == "download" and 0 < frac < 1 else 0),
                    n=total,
                    note_code="",
                    note=f"{cur_n}/{total} · {step}",
                )

            opts = Options(
                output_dir=self.music_dir,
                audio_format=audio_fmt,
                threads=2,
                replaygain=bool(settings.get("replaygain", True)),
                lyrics=bool(settings.get("art_lyrics", True)),
                proxy=str(settings.get("proxy") or "").strip(),
            )
            dl = Downloader(
                options=opts,
                log=lambda _msg: None,
                progress=on_progress,
                stop_event=stop_ev,
                events=on_event,
            )
            dl.matcher._ytdlp_fallback = True
            report = dl.download_release(resolved, link=query)

            if stop_ev.is_set():
                return

            if self.on_file_saved:
                for saved_path in report.paths.values():
                    try:
                        self.on_file_saved(str(saved_path))
                    except Exception:
                        pass

            ok_n = len(report.ok) + len(report.skipped)
            fail_n = len(report.failed)
            if fail_n == 0:
                self._update_job(
                    job_id,
                    done=total,
                    ok_n=ok_n,
                    fail_n=0,
                    st="ok",
                    note_code="done_ok",
                    note="",
                )
            elif ok_n > 0:
                self._update_job(
                    job_id,
                    done=ok_n,
                    ok_n=ok_n,
                    fail_n=fail_n,
                    st="warn",
                    note_code="done_partial",
                    note="",
                )
            else:
                reason = report.failures[0].message if report.failures else ""
                self._update_job(
                    job_id,
                    done=0,
                    ok_n=0,
                    fail_n=fail_n,
                    st="warn",
                    note_code="failed" if not reason else "",
                    note=reason,
                )

            self.scan_library(force=True)
        except Exception as exc:
            if not stop_ev.is_set():
                tb = traceback.extract_tb(exc.__traceback__)
                loc = f" [{Path(tb[-1].filename).name}:{tb[-1].lineno}]" if tb else ""
                msg = (str(exc) or type(exc).__name__) + loc
                self._update_job(
                    job_id,
                    st="warn",
                    note_code="",
                    note=msg,
                )

    # ---------- catalogue ----------

    def search_catalogue(self, query: str) -> dict:
        q = (query or "").strip()
        if not q:
            return {"albums": [], "tracks": [], "artists": [], "service": "Deezer"}
        try:
            res = catalog.search(q)
        except SourceError as exc:
            return {"error": str(exc), "albums": [], "tracks": [], "artists": [], "service": ""}
        except Exception as exc:
            return {"error": str(exc), "albums": [], "tracks": [], "artists": [], "service": ""}

        with self._lock:
            owned = {(a["title"].casefold(), a["artist"].casefold()) for a in self._albums_cache}

        for alb in res.get("albums") or []:
            key = (str(alb.get("title") or "").casefold(), str(alb.get("artist") or "").casefold())
            alb["have"] = key in owned
        return res

    # ---------- tidy (fill in tags & covers) ----------

    def get_tidy_status(self) -> dict:
        with self._lock:
            return dict(self._tidy_state)

    def start_tidy(self, album_id: str = "") -> dict:
        self.scan_library()
        with self._lock:
            if self._tidy_state.get("running"):
                return {"ok": True, "alreadyRunning": True, "state": dict(self._tidy_state)}
            if album_id:
                alb = self._albums_by_id.get(album_id)
                targets = [alb] if alb else []
            else:
                targets = list(self._albums_cache)
            wanted = [
                (Path(a["path"]), str(a.get("raw_artist") or ""), str(a.get("title") or ""))
                for a in targets
                if a and a.get("path")
            ]
            if not wanted:
                return {"ok": False, "error": "empty", "state": dict(self._tidy_state)}
            stop = threading.Event()
            self._tidy_stop = stop
            self._tidy_state = {
                "running": True,
                "done": 0,
                "total": len(wanted),
                "current": wanted[0][2] or wanted[0][0].stem,
                "files": 0,
                "covers": 0,
                "lyrics": 0,
                "missed": 0,
                "errors": 0,
                "lastError": "",
            }
        with_lyrics = bool(self.get_settings().get("art_lyrics", True))
        threading.Thread(
            target=self._run_tidy,
            args=(wanted, with_lyrics, stop),
            name="sonicache-mobile-tidy",
            daemon=True,
        ).start()
        return {"ok": True, "state": self.get_tidy_status()}

    def stop_tidy(self) -> dict:
        with self._lock:
            if self._tidy_stop is not None:
                self._tidy_stop.set()
        return {"ok": True}

    def _run_tidy(self, wanted: list[tuple[Path, str, str]], with_lyrics: bool, stop: threading.Event) -> None:
        files_n = 0
        covers_n = 0
        lyrics_n = 0
        missed_n = 0
        errors_n = 0
        last_err = ""
        try:
            for idx, (path, artist, title) in enumerate(wanted):
                if stop.is_set():
                    break
                name = title or path.stem
                with self._lock:
                    self._tidy_state.update(done=idx, current=name)
                try:
                    outcome = tidy_up(path, artist, title, with_lyrics=with_lyrics, stop=stop, prefer_deezer=True)
                except Exception as exc:
                    outcome = None
                    errors_n += 1
                    last_err = str(exc) or type(exc).__name__
                if outcome is None or not outcome.found:
                    missed_n += 1
                else:
                    files_n += int(outcome.files or 0)
                    covers_n += int(outcome.cover or 0)
                    lyrics_n += int(outcome.lyrics or 0)
                    if getattr(outcome, "errors", 0):
                        errors_n += int(outcome.errors)
                        last_err = str(getattr(outcome, "last_error", "") or last_err)
                with self._lock:
                    self._tidy_state.update(
                        done=idx + 1,
                        files=files_n,
                        covers=covers_n,
                        lyrics=lyrics_n,
                        missed=missed_n,
                        errors=errors_n,
                        lastError=last_err,
                    )
        finally:
            with self._lock:
                self._tidy_state.update(running=False, current="")
                self._tidy_stop = None
                # Reset cover server tokens so freshly written covers bypass browser cache
                self._covers = _CoverServer()
                self._tracks_cache.clear()
            self.scan_library(force=True)

    # ---------- storage ----------

    def storage_info(self) -> dict:
        try:
            usage = shutil.disk_usage(self.music_dir)
            total, used, free = usage.total, usage.used, usage.free
        except OSError:
            total, used, free = 64 * 1024**3, 16 * 1024**3, 48 * 1024**3
        audio = _folder_size_bytes(self.music_dir)
        other = max(0, used - audio)
        with self._lock:
            album_count = len(self._albums_cache)
            song_count = sum(a.get("count", 0) for a in self._albums_cache)
        return {
            "total": total,
            "audio": audio,
            "other": other,
            "free": free,
            "albums": album_count,
            "songs": song_count,
            "musicDir": str(self.music_dir),
            "ffmpeg": bool(find_tool("ffmpeg")),
        }

    # ---------- media lookup ----------

    def cover_bytes(self, token: str) -> bytes | None:
        path = self._covers.path(token, "cover")
        return libraryscan._cover_bytes(Path(path)) if path else None

    def audio_path(self, token: str) -> Path | None:
        path = self._covers.path(token, "audio")
        return Path(path) if path else None


def _make_handler(backend: MobileBackend):
    web_root = MOBILE_WEB_DIR.resolve()

    class MobileHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def _send_json(self, payload: dict | list, status: int = 200) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(raw)

        def _read_json(self) -> dict:
            size = int(self.headers.get("Content-Length") or 0)
            if size <= 0:
                return {}
            raw = self.rfile.read(min(size, 2_000_000))
            try:
                data = json.loads(raw.decode("utf-8"))
                return data if isinstance(data, dict) else {}
            except ValueError:
                return {}

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Range")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self) -> None:
            parsed = urllib.parse.urlsplit(self.path)
            route = parsed.path
            params = {k: v[-1] for k, v in urllib.parse.parse_qs(parsed.query).items()}

            if route == "/api/health":
                self._send_json({
                    "ok": True,
                    "version": __version__,
                    "ffmpeg": bool(find_tool("ffmpeg")),
                    "musicDir": str(backend.music_dir),
                })
                return
            if route == "/api/library":
                force = params.get("refresh") in ("1", "true")
                self._send_json(backend.scan_library(force=force))
                return
            if route == "/api/album":
                self._send_json(backend.get_album_tracks(params.get("id", "")))
                return
            if route == "/api/songs":
                self._send_json({"songs": backend.get_all_songs()})
                return
            if route == "/api/downloads":
                self._send_json({"items": backend.get_downloads()})
                return
            if route == "/api/catalogue/search":
                self._send_json(backend.search_catalogue(params.get("q", "")))
                return
            if route == "/api/settings":
                self._send_json(backend.get_settings())
                return
            if route == "/api/storage":
                self._send_json(backend.storage_info())
                return
            if route == "/api/tidy/status":
                self._send_json(backend.get_tidy_status())
                return
            if route.startswith("/cover/"):
                token = route.removeprefix("/cover/")
                data = backend.cover_bytes(token)
                if not data:
                    self.send_error(404)
                    return
                self.send_response(200)
                self.send_header("Content-Type", image_mime(data))
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "private, max-age=86400")
                self.end_headers()
                self.wfile.write(data)
                return
            if route.startswith("/audio/"):
                token = route.removeprefix("/audio/")
                path = backend.audio_path(token)
                try:
                    if path and path.is_file():
                        _send_audio(self, path)
                    else:
                        self.send_error(404)
                except (ConnectionError, OSError):
                    pass
                return

            # Static files from sonicache/mobile_web/
            rel = "index.html" if route in ("", "/") else route.lstrip("/")
            candidate = (web_root / rel).resolve()
            if not str(candidate).startswith(str(web_root)) or not candidate.is_file():
                self.send_error(404)
                return
            ctype, _ = mimetypes.guess_type(str(candidate))
            body = candidate.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", ctype or "application/octet-stream")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self) -> None:
            route = urllib.parse.urlsplit(self.path).path
            body = self._read_json()

            if route == "/api/downloads/start":
                res = backend.start_download(body.get("query", ""), body.get("format"))
                self._send_json(res, status=400 if res.get("error") else 200)
                return
            if route == "/api/downloads/cancel":
                self._send_json(backend.cancel_download(str(body.get("id") or "")))
                return
            if route == "/api/downloads/clear":
                self._send_json(backend.clear_downloads())
                return
            if route == "/api/settings":
                self._send_json(backend.update_settings(body))
                return
            if route == "/api/tidy/start":
                self._send_json(backend.start_tidy(str(body.get("albumId") or "")))
                return
            if route == "/api/tidy/stop":
                self._send_json(backend.stop_tidy())
                return
            self.send_error(404)

        def log_message(self, format: str, *args) -> None:
            pass

    return MobileHandler


class _MobileServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def start_server(
    host: str = "127.0.0.1",
    port: int = 0,
    music_dir: str | Path | None = None,
    data_dir: str | Path | None = None,
    on_file_saved: Callable[[str], None] | None = None,
    extra_music_dirs: list[Path] | None = None,
) -> tuple[_MobileServer, int, MobileBackend]:
    """Starts the mobile HTTP server in a background thread and returns (server, port, backend)."""
    backend = MobileBackend(
        music_dir=Path(music_dir) if music_dir else None,
        data_dir=Path(data_dir) if data_dir else None,
        on_file_saved=on_file_saved,
        extra_music_dirs=extra_music_dirs,
    )
    server = _MobileServer((host, port), _make_handler(backend))
    actual_port = server.server_address[1]
    threading.Thread(target=server.serve_forever, name="sonicache-mobile-http", daemon=True).start()
    return server, actual_port, backend


# Global handle for Chaquopy (Android) entry point
_ANDROID_SERVER: _MobileServer | None = None
_ANDROID_PORT: int = 0


def start_android(
    music_dir: str,
    data_dir: str,
    native_lib_dir: str = "",
    on_file_saved: Callable[[str], None] | None = None,
    ffmpeg_path: str = "",
    ffmpeg_lib_dir: str = "",
    extra_music_dirs: str = "",
) -> int:
    """Entry point invoked from Kotlin via Chaquopy. Returns the bound localhost port."""
    global _ANDROID_SERVER, _ANDROID_PORT
    if _ANDROID_SERVER is not None and _ANDROID_PORT:
        return _ANDROID_PORT
    os.environ["HOME"] = data_dir
    os.environ["XDG_DATA_HOME"] = data_dir
    tmp_dir = Path(data_dir) / "tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    os.environ["TMPDIR"] = str(tmp_dir)
    os.environ["SONICACHE_MUSIC_DIR"] = music_dir
    if native_lib_dir:
        os.environ["SONICACHE_NATIVE_LIB_DIR"] = native_lib_dir
    if ffmpeg_path:
        os.environ["SONICACHE_FFMPEG"] = ffmpeg_path
    ld_parts = [p for p in (ffmpeg_lib_dir, native_lib_dir, os.environ.get("LD_LIBRARY_PATH", "")) if p]
    if ld_parts:
        os.environ["LD_LIBRARY_PATH"] = ":".join(ld_parts)
    extras = [Path(p) for p in extra_music_dirs.split(os.pathsep) if p.strip()]
    _ANDROID_SERVER, _ANDROID_PORT, _ = start_server(
        host="127.0.0.1",
        port=0,
        music_dir=music_dir,
        data_dir=data_dir,
        on_file_saved=on_file_saved,
        extra_music_dirs=extras,
    )
    return _ANDROID_PORT


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Sonicache Mobile web server locally")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--music-dir", default=None)
    args = parser.parse_args()
    server, port, backend = start_server(host=args.host, port=args.port, music_dir=args.music_dir)
    print(f"Sonicache Mobile listening on http://{args.host}:{port} (music: {backend.music_dir})")
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        server.shutdown()


if __name__ == "__main__":
    main()
