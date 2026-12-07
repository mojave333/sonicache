"""Selective iTunes / Apple Music album synchronization bridge for gui.Api."""

from __future__ import annotations

import threading
from pathlib import Path

from .. import logs
from ..engine import downloader, itunes_sync
from ..i18n import t


class ItunesSync:
    def itunes_status(self, paths: list[str] | None = None) -> dict:
        """Returns the detected iTunes backend and sync statuses for requested album paths."""
        backend = itunes_sync.detect_backend()
        statuses = itunes_sync.statuses_for(paths or []) if paths else {}
        return {
            "backend": backend,
            "statuses": statuses,
            "running": self._itunes_syncing is not None,
        }

    def itunes_sync_albums(self, paths: list[str], force: bool = False) -> dict:
        """Starts background synchronization of the given albums with iTunes / Apple Music."""
        wanted = [str(p) for p in (paths or []) if str(p).strip()]
        if not wanted:
            return {"ok": False, "error": t("Не выбраны альбомы для синхронизации")}
        backend = itunes_sync.detect_backend()
        if backend == "none":
            return {"ok": False, "error": t("iTunes или Apple Music не найден на этом компьютере")}
        with self._lock:
            if self._itunes_syncing is not None:
                return {"ok": False, "error": t("Синхронизация с iTunes уже выполняется")}
            stop = self._itunes_syncing = threading.Event()
        threading.Thread(
            target=self._run_itunes_sync,
            args=(wanted, bool(force), stop),
            daemon=True,
        ).start()
        return {"ok": True, "backend": backend, "total": len(wanted)}

    def itunes_stop_sync(self) -> None:
        with self._lock:
            if self._itunes_syncing is not None:
                self._itunes_syncing.set()

    def itunes_forget_album(self, path: str) -> dict:
        removed = itunes_sync.forget_album(path)
        return {"ok": True, "removed": removed}

    def _run_itunes_sync(self, wanted: list[str], force: bool, stop: threading.Event) -> None:
        ffmpeg = downloader.find_tool("ffmpeg")
        summary = {
            "type": "itunes_sync",
            "state": "done",
            "total": len(wanted),
            "added": 0,
            "updated": 0,
            "skipped": 0,
            "failed": [],
            "synced_paths": [],
            "backend": itunes_sync.detect_backend(),
        }
        logs.log.info("iTunes: синхронизация альбомов: %d", len(wanted))
        try:
            for idx, raw_path in enumerate(wanted):
                if stop.is_set():
                    break
                name = Path(raw_path).name
                self._events.put({
                    "type": "itunes_sync",
                    "state": "running",
                    "done": idx,
                    "total": len(wanted),
                    "title": name,
                    "path": raw_path,
                })
                res = itunes_sync.sync_album(raw_path, ffmpeg=ffmpeg, force=force, stop=stop)
                if res.get("ok"):
                    summary["added"] += int(res.get("added") or 0)
                    summary["updated"] += int(res.get("updated") or 0)
                    summary["skipped"] += int(res.get("skipped") or 0)
                    summary["synced_paths"].append(raw_path)
                else:
                    summary["failed"].append({"path": raw_path, "name": name, "error": str(res.get("error") or "")})
        finally:
            with self._lock:
                self._itunes_syncing = None
            summary["stopped"] = stop.is_set()
            logs.log.info(
                "iTunes: синхронизация завершена — добавлено: %d, обновлено: %d, пропущено: %d, ошибок: %d",
                summary["added"], summary["updated"], summary["skipped"], len(summary["failed"]),
            )
            self._events.put(summary)
