# iTunes Dual Save (Duplicate to iTunes) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow Sonicache to save downloads to the primary music folder (e.g. `C:\Users\new_user\Music`) while simultaneously copying completed tracks into the iTunes auto-add folder.

**Architecture:**
1. Add `itunes_sync: bool` to settings (`sonicache/prefs.py`) and `Options` (`sonicache/engine/downloader.py`).
2. In `downloader._process`: when a track is successfully downloaded and tagged at `target`, if `itunes_sync` is enabled (and `folder` is not already the iTunes folder), safely copy the finished file to the iTunes auto-add directory via a staging file to prevent iTunes file locking.
3. Expose the `itunes_sync` switch in `sonicache/web/index.html` under the music folder settings card, bound in `sonicache/web/js/settings.js` and `sonicache/web/js/shell.js`.
4. Add localization in `sonicache/i18n.py` and `sonicache/web/i18n.js`.
5. Update user's local settings `~/.sonicache.json` with `folder = "C:\Users\new_user\Music"` and `itunes_sync = true`.

**Tech Stack:** Python 3.12, pywebview, vanilla JavaScript/HTML/CSS, pytest.

---

### Tasks

- [ ] **Task 1: Add `itunes_sync` setting to `prefs.py` and `Options` in `downloader.py`**
  - In `sonicache/prefs.py`: add `"itunes_sync": bool(settings.get("itunes_sync", False))` to `_normalize()`.
  - In `sonicache/engine/downloader.py`: add `itunes_sync: bool = False` to `Options` dataclass.
  - Verify settings load and normalize properly.

- [ ] **Task 2: Implement iTunes safe copying in `downloader.py` and unit tests in `test_downloader.py`**
  - In `sonicache/engine/downloader.py`: implement `_copy_to_itunes(source: Path, log: Callable[[str], None] | None = None) -> bool`.
  - In `_process`: after saving `target`, if `self.options.itunes_sync and not _is_itunes_folder(folder)` and format is `mp3` or `m4a`, call `_copy_to_itunes(target)`.
  - Write unit tests in `tests/test_downloader.py` verifying that when `itunes_sync=True`, a copy is staged and moved into the iTunes auto-add folder.

- [ ] **Task 3: Add localization strings**
  - In `sonicache/i18n.py` and `sonicache/web/i18n.js`:
    - `"Дублировать в iTunes"` -> `"Copy to iTunes"`
    - `"Сохранять треки в папку для музыки и отправлять копию в медиатеку iTunes"` -> `"Keep tracks in your music folder and send a copy to iTunes library"`

- [ ] **Task 4: Add UI toggle switch in `index.html`, `settings.js`, and `shell.js`**
  - In `sonicache/web/index.html`: add `#itunes-sync-setting` toggle with `#itunes-sync` switch.
  - In `sonicache/web/js/settings.js`: render switch state (`settings.itunes_sync`) and hide if no iTunes folder is detected (`!state.itunesFolder`).
  - In `sonicache/web/js/shell.js`: bind switch toggle event to `updateSettings({ itunes_sync: on })`.

- [ ] **Task 5: Update user's local config `~/.sonicache.json`**
  - Set `folder` to `C:\Users\new_user\Music`.
  - Set `itunes_sync` to `True`.

- [ ] **Task 6: Run full test suite**
  - Run `.venv\Scripts\pytest tests/test_downloader.py tests/test_gui.py tests/test_platform.py`.

- [ ] **Task 7: Commit and Push**
  - Commit changes with message: `Add option to duplicate downloads into iTunes while keeping files in Music folder`.
  - Push to `origin/main`.
