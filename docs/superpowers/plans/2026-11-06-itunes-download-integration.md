# iTunes Download Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow Sonicache to download music directly into the iTunes/Apple Music auto-add directory with a single click in Settings.

**Architecture:** 
1. `sonicache/system.py` detects the iTunes/Apple Music auto-add folder on Windows and macOS.
2. `sonicache/gui.py` passes the detected path to the frontend via `init()`.
3. `sonicache/web/index.html` and `sonicache/web/js/settings.js` render a "В iTunes" / "To iTunes" button when an iTunes folder is detected, which sets `folder` to the iTunes auto-add folder, ensures the format is `mp3` (or `m4a`), and includes `iTunes Media` in `library_folders`.
4. `sonicache/i18n.py` and `sonicache/web/i18n.js` provide localized strings for RU/EN.

**Tech Stack:** Python 3.12, pywebview, vanilla JavaScript/HTML/CSS, pytest.

---

### Tasks

- [ ] **Task 1: Add `find_itunes_folder()` in `sonicache/system.py` and unit tests in `tests/test_platform.py`**
  - Implement `find_itunes_folder() -> Path | None` checking Windows and macOS standard auto-add paths.
  - Write unit tests in `tests/test_platform.py` with mock paths.
  - Run `.venv\Scripts\pytest tests/test_platform.py`.

- [ ] **Task 2: Expose `itunes_folder` in `sonicache/gui.py`**
  - Update `init()` in `gui.py` to include `"itunes_folder": str(system.find_itunes_folder() or "")`.
  - Verify `gui.init()` returns `itunes_folder`.

- [ ] **Task 3: Add localization strings**
  - In `sonicache/i18n.py` and `sonicache/web/i18n.js`, add:
    - `"В iTunes"` -> `"To iTunes"`
    - `"Загружать напрямую в медиатеку iTunes"` -> `"Download directly to iTunes library"`

- [ ] **Task 4: Add UI button in `index.html` and wire up in `settings.js`**
  - In `sonicache/web/index.html`, add `<button type="button" id="music-folder-itunes" class="tool-btn" hidden><span>В iTunes</span></button>` in the music folder setting item.
  - In `sonicache/web/js/core.js`, store `state.itunesFolder = data.itunes_folder || "";`.
  - In `sonicache/web/js/settings.js`, show `#music-folder-itunes` if `state.itunesFolder` is present.
  - On click: switch `folder` to `state.itunesFolder`, switch format to `mp3` if currently `opus`, ensure iTunes Media parent directory is in `library_folders`, and save settings.
  - If `settings.folder === state.itunesFolder`, toggle active style on the button.

- [ ] **Task 5: Verify with tests and linters**
  - Run `.venv\Scripts\pytest tests/test_platform.py` and `.venv\Scripts\pytest tests/test_gui.py`.
  - Verify all tests pass cleanly.

- [ ] **Task 6: Commit and Push**
  - Run `git add` and `git commit -m "..."`.
  - Run `git push`.
