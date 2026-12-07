# Mp3tag-Style Tag Editor & Selective iTunes Album Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an Mp3tag-style batch tag editor overlay (with `<keep>` multi-select, inline track table, `Filename ↔ Tag` converters, auto-numbering, and text actions) and smart selective album sync to iTunes (with sync status badges, duplicate-free COM/AppleScript updates, AutoAdd fallback, and automatic FLAC→ALAC / Opus→MP3 transcoding).

**Architecture:** Two pure domain modules in `sonicache/engine/` (`tagger.py` and `itunes_sync.py`) own all metadata I/O, template parsing, renaming, registry state, transcoding, and iTunes transport adapters without adding pip dependencies. Two thin bridge mixins (`sonicache/bridge/tagger.py`, `sonicache/bridge/itunes.py`) expose them to `gui.Api`, and two focused frontend modules (`sonicache/web/js/tagger.js`, `sonicache/web/js/itunes_sync.js`) drive the overlay UI and library/album sync controls.

**Tech Stack:** Python 3.12, `mutagen`, `ffmpeg` (bundled), Windows PowerShell COM (`iTunes.Application`), macOS `osascript`, `pywebview`, vanilla JS/HTML/CSS, `pytest`.

**Spec:** [docs/superpowers/specs/2026-12-07-mp3tag-editor-itunes-sync-design.md](../specs/2026-12-07-mp3tag-editor-itunes-sync-design.md)

## Global Constraints

- Zero new external Python dependencies in `requirements.txt` (use stdlib `winreg`, `subprocess`, `json`, `mutagen`, and bundled `ffmpeg`).
- All audio tag operations must support MP3 (preserving ID3v2.4 if present, else ID3v2.3), M4A/MP4/AAC, FLAC, Opus, and Ogg Vorbis.
- All user-visible strings must be localized in Russian and English in `sonicache/i18n.py` and `sonicache/web/i18n.js`.
- Existing `track_tags` and `save_tags` bridge methods remain backward-compatible.
- All UI additions must match the existing iTunes Aluminium aesthetic in both light and dark themes.

## Review Focus

- **Windows file lock while playing:** Saving tags or renaming a track currently loaded in `<audio>` must temporarily release the player handle and restore playback position without `PermissionError` (pinned in Task 6).
- **Cyclic and colliding renames:** `Tag → Filename` swaps (`A → B`, `B → A`) must succeed via two-phase temp rename, while collisions and Windows reserved names (`CON`, `NUL`) must be flagged in preview and blocked before touching disk (pinned in Task 2).
- **Empty/partial track & disc strings:** Editing `track` as `"03/12"`, `"3"`, or `""` must preserve total count and leading zeros where format supports it and cleanly clear tags when empty across MP3/M4A/FLAC/Opus (pinned in Task 1).
- **Cyrillic & special characters in PowerShell COM bridge:** Track titles/paths with Cyrillic, quotes, `$`, or backticks must round-trip safely through UTF-8 JSON files without shell-escaping corruption (pinned in Task 4).
- **Transcode staging cleanup on failure/timeout:** Temporary ALAC/MP3 files created during `ffmpeg` conversion must be deleted in `finally` even when COM times out or fails midway (pinned in Task 3 & Task 4).

---

## File Structure Map

- **Create:** `sonicache/engine/tagger.py` — Extended tag reading/writing, cover info & `cover.jpg` sync, `<keep>` batch patching, `Filename ↔ Tag` converters, safe renaming (+ `.lrc`), auto-numbering, case/replace/clean actions.
- **Create:** `sonicache/engine/itunes_sync.py` — `itunes_sync.json` registry, folder signature & status tracking, `ffmpeg` FLAC→ALAC / Opus→MP3 preparation, `ComBackend`, `AppleScriptBackend`, `AutoAddBackend`, `sync_album()`.
- **Create:** `sonicache/bridge/tagger.py` — `Tagger` bridge mixin (`tagger_load`, `tagger_preview`, `tagger_save`, `tagger_rename`).
- **Create:** `sonicache/bridge/itunes.py` — `ItunesSync` bridge mixin (`itunes_status`, `itunes_sync_albums`, `itunes_stop_sync`, `itunes_forget_album`).
- **Create:** `sonicache/web/js/tagger.js` — Mp3tag overlay controller (table selection, `<keep>` form, inline editing, converter/action panels, cover controls, player release/restore).
- **Create:** `sonicache/web/js/itunes_sync.js` — iTunes sync UI controller (album page button, status badges, context menu & bulk sync, background progress events, post-tag-save toast).
- **Create:** `tests/test_tagger.py` — Unit tests for `engine/tagger.py` and `bridge/tagger.py`.
- **Create:** `tests/test_itunes_sync.py` — Unit tests for `engine/itunes_sync.py` and `bridge/itunes.py`.
- **Modify:** `sonicache/gui.py` — Mix `Tagger` and `ItunesSync` into `Api`; initialize `self._itunes_syncing`.
- **Modify:** `sonicache/playlists.py` — Add `rename_paths(mapping: dict[str, str]) -> int`.
- **Modify:** `sonicache/bridge/library.py` — Delegate `track_tags` / `save_tags` to `engine.tagger`.
- **Modify:** `sonicache/i18n.py` — Add RU→EN translations for backend tagger and iTunes sync messages.
- **Modify:** `sonicache/web/index.html` — Expand `#tag-editor` markup, add `#album-page` buttons (`tags`, `itunes-sync`), include `js/tagger.js` and `js/itunes_sync.js`.
- **Modify:** `sonicache/web/style.css` — Styles for the Mp3tag overlay, track table, converter bar, and iTunes sync badges/buttons.
- **Modify:** `sonicache/web/js/player.js`, `sonicache/web/js/pages.js`, `sonicache/web/js/library.js`, `sonicache/web/js/itunes.js`, `sonicache/web/js/shell.js`, `sonicache/web/i18n.js` — Wire entry points, event dispatch, player handle release helper, and translations.

---

### Task 1: Tag Engine Core — Extended Tag Read/Write & Batch Patching

**Files:**
- Create: `sonicache/engine/tagger.py`
- Test: `tests/test_tagger.py`

**Interfaces:**
- Consumes: `sonicache.engine.folders.is_audio`, `sonicache.engine.folders.cover_file`, `sonicache.engine.downloader._safe_name`
- Produces:
  - `TAG_FIELDS = ("title", "artist", "album", "album_artist", "year", "genre", "track", "disc", "comment", "composer", "compilation")`
  - `image_dimensions(data: bytes) -> tuple[int, int]`
  - `read_track_tags(path: Path) -> dict` — returns `{"path", "filename", "folder", "format", "duration", "title", "artist", "album", "album_artist", "year", "genre", "track", "disc", "comment", "composer", "compilation", "cover_info": {"present", "mime", "bytes", "width", "height"}}`
  - `write_track_patch(path: Path, patch: dict) -> None` — applies only keys present in `patch`; empty string clears field; `cover` key accepts `{"action": "set", "bytes": bytes, "mime": str}` or `{"action": "set", "path": str}` or `{"action": "remove"}`
  - `apply_tag_changes(changes: list[dict], *, update_folder_cover: bool = True) -> dict` — each item is `{"path": str, "patch": dict}`; returns `{"saved": list[str], "failed": list[dict]}`

- [ ] **Step 1: Write failing tests for extended tag read/write, `<keep>` batch patching, and folder cover sync**

Create `tests/test_tagger.py` with fixtures that generate minimal valid MP3 (ID3), M4A (if ffmpeg available or mutagen MP4/FLAC), and FLAC files in `tmp_path` plus a 2×2 PNG byte literal:
```python
def test_read_write_extended_tags_mp3_and_flac(tmp_path):
    # Write title, artist, album, album_artist, year, genre, track="03/12",
    # disc="1/2", comment="Remastered", composer="T. Yorke", compilation=True, cover=PNG_2X2
    # Assert read_track_tags returns exact values and cover_info width==2, height==2, present==True

def test_batch_patch_keeps_omitted_fields_and_clears_empty(tmp_path):
    # Two tracks with distinct titles and same album.
    # apply_tag_changes patches only {"album": "New Album", "comment": ""}
    # Assert titles are untouched (<keep>), album updated on both, comment removed.

def test_update_folder_cover_and_partial_failure(tmp_path):
    # Cover set with update_folder_cover=True writes cover.png/cover.jpg in album folder;
    # Cover remove with update_folder_cover=True deletes cover.* in album folder;
    # Missing file path in batch lands in result["failed"] while valid file lands in result["saved"].
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_tagger.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'sonicache.engine.tagger'`

- [ ] **Step 3: Implement core read/write/patch functions in `sonicache/engine/tagger.py`**

Implement `image_dimensions(data: bytes) -> tuple[int, int]` (pure-Python JPEG SOF, PNG IHDR, WebP VP8/VP8L/VP8X header parser), `read_track_tags(path: Path) -> dict`, `write_track_patch(path: Path, patch: dict) -> None` (handling MP3 ID3v2.3/v2.4 including `COMM`, `TCOM`, `TCMP`, `TRCK`, `TPOS`, `APIC`; MP4 atoms including `©cmt`, `©wrt`, `cpil`, `trkn`, `disk`, `covr`; FLAC/Opus/Ogg Vorbis comments + `tracktotal`/`disctotal` + Picture), and `apply_tag_changes(changes: list[dict], *, update_folder_cover: bool = True) -> dict`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_tagger.py -v`
Expected: PASS (3 passed)

- [ ] **Step 5: Commit**

```bash
git add sonicache/engine/tagger.py tests/test_tagger.py
git commit -m "feat(tagger): add extended tag read/write and batch patching engine"
```

---

### Task 2: Mp3tag Converters, Safe Renaming & Text Actions

**Files:**
- Modify: `sonicache/engine/tagger.py`
- Test: `tests/test_tagger.py`

**Interfaces:**
- Consumes: `TAG_FIELDS`, `_safe_name`
- Produces:
  - `FILENAME_PRESETS: tuple[str, ...]`
  - `preview_filename_to_tag(items: list[dict], pattern: str) -> dict` — returns `{"ok": bool, "error": str, "rows": [{"path", "matched", "fields"}]}`
  - `preview_tag_to_filename(items: list[dict], pattern: str) -> dict` — returns `{"ok": bool, "error": str, "has_collisions": bool, "rows": [{"path", "old_name", "new_name", "new_path", "changed", "collision", "error"}]}`
  - `rename_files(renames: list[dict]) -> dict` — each item `{"old_path": str, "new_path": str}`; renames paired `.lrc`, handles cyclic swaps via two-phase temp rename; returns `{"renamed": [{"old_path", "new_path"}], "failed": [{"path", "error"}]}`
  - `preview_autonumber(items: list[dict], *, start: int = 1, leading_zeros: bool = True, save_total: bool = True, reset_per_disc: bool = True, reset_per_folder: bool = True) -> dict`
  - `preview_action(items: list[dict], action: str, params: dict) -> dict` — supports `action` in `("case", "replace", "trim", "strip_fields")`

- [ ] **Step 1: Write failing tests for converters, renaming collisions/cycles/`.lrc`, auto-numbering, and actions**

Append to `tests/test_tagger.py`:
```python
def test_filename_to_tag_presets_and_folder_pattern():
    # Tests "%track% - %title%", "%artist%\\%album%\\%track% - %title%", "%track% - %dummy% - %title%", Cyrillic names

def test_tag_to_filename_preview_collisions_and_reserved_names(tmp_path):
    # Two tracks yielding same target name -> has_collisions=True
    # Title "CON" -> sanitized safely via _safe_name

def test_rename_files_cyclic_swap_and_paired_lrc(tmp_path):
    # A.mp3 (+ A.lrc) -> B.mp3 and B.mp3 (+ B.lrc) -> A.mp3 succeeds without data loss

def test_autonumber_per_disc_and_leading_zeros():
    # 2 discs (10 tracks on disc 1, 2 tracks on disc 2) -> "01/10".."10/10" and "01/02".."02/02"

def test_actions_case_replace_regex_trim_and_strip():
    # Title/sentence/upper/lower on RU+EN, plain & regex replace, invalid regex returns ok=False, trim & strip_fields
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_tagger.py -v`
Expected: FAIL with `ImportError`

- [ ] **Step 3: Implement converters, `rename_files`, `preview_autonumber`, and `preview_action` in `sonicache/engine/tagger.py`**

Key details:
- Pattern tokens: `%track%`, `%title%`, `%artist%`, `%album%`, `%albumartist%`, `%year%`, `%genre%`, `%discnumber%`, `%comment%`, `%composer%`, `%dummy%`.
- In `rename_files`: validate all targets first, perform two-phase rename (`old → .sonicache_ren_<uuid>` then `temp → new`) for cycles, and move `Path(old).with_suffix(".lrc")` if it exists.
- In `preview_action("replace")`: catch `re.error` and return `{"ok": False, "error": str(e), "rows": []}`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_tagger.py -v`
Expected: PASS (all tests in `test_tagger.py`)

- [ ] **Step 5: Commit**

```bash
git add sonicache/engine/tagger.py tests/test_tagger.py
git commit -m "feat(tagger): add Mp3tag converters, safe rename, autonumber, and actions"
```

---

### Task 3: iTunes Sync Registry & Format Preparation (FLAC→ALAC / Opus→MP3)

**Files:**
- Create: `sonicache/engine/itunes_sync.py`
- Test: `tests/test_itunes_sync.py`

**Interfaces:**
- Consumes: `sonicache.logs.data_dir`, `sonicache.logs.read_json`, `sonicache.logs.write_json`, `sonicache.engine.folders.album_files`, `sonicache.engine.tagger.read_track_tags`, `sonicache.engine.tagger.write_track_patch`
- Produces:
  - `ITUNES_NATIVE_SUFFIXES = frozenset({".mp3", ".m4a", ".mp4", ".aac", ".wav", ".aiff", ".aif"})`
  - `album_signature(path: Path) -> str`
  - `load_registry() -> dict` / `save_registry(data: dict) -> None`
  - `album_sync_status(path: str | Path, registry: dict | None = None) -> str` — `"none" | "synced" | "outdated"`
  - `statuses_for(paths: list[str]) -> dict[str, str]`
  - `forget_album(path: str | Path) -> bool`
  - `update_renamed_paths(renames: list[dict]) -> int`
  - `prepare_track_for_itunes(source: Path, staging_dir: Path, ffmpeg: str | None, stop: threading.Event | None = None) -> tuple[Path, str, bool]` — returns `(ready_path, format_tag, is_temp)`

- [ ] **Step 1: Write failing tests for registry signatures, status transitions, rename tracking, and ffmpeg transcoding**

Create `tests/test_itunes_sync.py`:
```python
def test_registry_status_transitions_and_forget(tmp_path, monkeypatch):
    # Redirect logs.data_dir() to tmp_path
    # Initial status "none" -> after saving signature "synced" -> after modifying file mtime/size "outdated" -> after forget_album "none"

def test_update_renamed_paths_preserves_persistent_id(tmp_path, monkeypatch):
    # Renaming track file updates key inside registry[album]["tracks"] while preserving persistent_id

def test_prepare_track_passthrough_and_transcode(tmp_path, monkeypatch):
    # .mp3 returns (source, "mp3", False) without calling ffmpeg
    # .flac calls ffmpeg with "-c:a", "alac" producing .m4a and returns (staged, "alac", True)
    # .opus calls ffmpeg with "libmp3lame", "-b:a", "320k" producing .mp3 and returns (staged, "mp3", True)
    # Missing ffmpeg for .flac raises ItunesSyncError
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_itunes_sync.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'sonicache.engine.itunes_sync'`

- [ ] **Step 3: Implement registry, signatures, and `prepare_track_for_itunes` in `sonicache/engine/itunes_sync.py`**

Normalize registry keys with `os.path.normcase(os.path.abspath(str(path)))`. For FLAC→ALAC and Opus→MP3 transcoding, run `ffmpeg` with `CREATE_NO_WINDOW` on Windows, then copy tags and embedded cover (or folder cover fallback) onto the transcoded file via `tagger.read_track_tags` / `tagger.write_track_patch`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_itunes_sync.py -v`
Expected: PASS (3 passed)

- [ ] **Step 5: Commit**

```bash
git add sonicache/engine/itunes_sync.py tests/test_itunes_sync.py
git commit -m "feat(itunes-sync): add sync registry, signature tracking, and ffmpeg prep"
```

---

### Task 4: iTunes Sync Transport Backends (Windows COM, macOS AppleScript, AutoAdd Fallback)

**Files:**
- Modify: `sonicache/engine/itunes_sync.py`
- Test: `tests/test_itunes_sync.py`

**Interfaces:**
- Consumes: Task 3 functions, `sonicache.engine.downloader.find_itunes_folder`, `sonicache.engine.downloader._copy_to_itunes`
- Produces:
  - `detect_backend() -> str` — `"com" | "applescript" | "autoadd" | "none"`
  - `ComBackend.sync_album(album_path: Path, prepared: list[dict], existing: dict, *, force: bool = False, timeout: int = 120) -> dict`
  - `AppleScriptBackend.sync_album(...) -> dict`
  - `AutoAddBackend.sync_album(...) -> dict`
  - `sync_album(album_path: Path, *, ffmpeg: str | None = None, force: bool = False, stop: threading.Event | None = None, on_progress: Callable | None = None) -> dict` — orchestrates prepare → backend sync → registry update → `finally` staging cleanup; returns `{"ok": bool, "backend": str, "added": int, "updated": int, "skipped": int, "error": str}`

- [ ] **Step 1: Write failing tests for backend detection, COM JSON batching (including Cyrillic), duplicate-free update, AutoAdd fallback, and staging cleanup on error**

Append to `tests/test_itunes_sync.py`:
```python
def test_com_backend_add_and_update_cyrillic_tracks(tmp_path, monkeypatch):
    # Mock subprocess.run to inspect UTF-8 JSON payload passed to PowerShell and return persistent_id results
    # First sync: action=="add", stores persistent_id in registry
    # Second sync after tag edit: action=="update" with persistent_id, no duplicate add, Cyrillic title preserved

def test_com_backend_timeout_cleans_staging(tmp_path, monkeypatch):
    # Mock subprocess.run raising subprocess.TimeoutExpired
    # Assert sync_album returns ok=False with timeout error AND temporary staging directory is removed

def test_autoadd_backend_copies_to_itunes_folder(tmp_path, monkeypatch):
    # Mock find_itunes_folder -> tmp_path/"Automatically Add to Apple Music"
    # Assert files land in auto-add folder and registry records backend="autoadd"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_itunes_sync.py -v`
Expected: FAIL with `ImportError`

- [ ] **Step 3: Implement `detect_backend`, `ComBackend`, `AppleScriptBackend`, `AutoAddBackend`, and `sync_album` in `sonicache/engine/itunes_sync.py`**

Key details for `ComBackend`:
- `detect_backend()` checks `winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, r"iTunes.Application")` on Windows (instant, does not launch iTunes), falls back to `"autoadd"` if `find_itunes_folder()` exists; on macOS checks `/System/Applications/Music.app` → `"applescript"`.
- PowerShell script reads `$payload = Get-Content -LiteralPath $JobFile -Raw -Encoding UTF8 | ConvertFrom-Json`, creates `$itunes = New-Object -ComObject iTunes.Application`, uses `$itunes.LibraryPlaylist.Tracks.ItemByPersistentID($high, $low)` (converting 16-hex-char `persistent_id` into signed 32-bit `high`/`low`), updates metadata fields + artwork (`AddArtworkFromFile`), or calls `$itunes.LibraryPlaylist.AddFile($path)` and captures `ITObjectPersistentIDHigh`/`Low`. Outputs UTF-8 JSON to `$OutFile`.
- `sync_album` creates a per-run `tempfile.mkdtemp(prefix="sonicache_itunes_")` and always removes it in `finally`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_itunes_sync.py -v`
Expected: PASS (all tests in `test_itunes_sync.py`)

- [ ] **Step 5: Commit**

```bash
git add sonicache/engine/itunes_sync.py tests/test_itunes_sync.py
git commit -m "feat(itunes-sync): add Windows COM, macOS AppleScript, and AutoAdd backends"
```

---

### Task 5: Bridge Mixins, Playlist Path Sync, `gui.Api` Wiring & Backend i18n

**Files:**
- Create: `sonicache/bridge/tagger.py`
- Create: `sonicache/bridge/itunes.py`
- Modify: `sonicache/playlists.py`
- Modify: `sonicache/gui.py:20-65`
- Modify: `sonicache/bridge/library.py:284-344`
- Modify: `sonicache/i18n.py`
- Test: `tests/test_tagger.py`, `tests/test_itunes_sync.py`

**Interfaces:**
- Consumes: `engine.tagger`, `engine.itunes_sync`, `libraryscan`, `playlists.rename_paths`
- Produces:
  - `playlists.rename_paths(mapping: dict[str, str]) -> int`
  - `Tagger` bridge methods: `tagger_load(paths: list[str]) -> dict`, `tagger_preview(op: str, items: list[dict], params: dict) -> dict`, `tagger_save(changes: list[dict], options: dict | None = None) -> dict`, `tagger_rename(renames: list[dict]) -> dict`
  - `ItunesSync` bridge methods: `itunes_status(paths: list[str] | None = None) -> dict`, `itunes_sync_albums(paths: list[str], force: bool = False) -> dict`, `itunes_stop_sync() -> None`, `itunes_forget_album(path: str) -> dict`

- [ ] **Step 1: Write failing tests for `playlists.rename_paths`, `Tagger` bridge, and `ItunesSync` bridge**

Add tests in `tests/test_tagger.py` and `tests/test_itunes_sync.py`:
```python
def test_playlists_rename_paths_updates_entries(tmp_path, monkeypatch):
    # Create playlist with track path A, call playlists.rename_paths({A: B}), assert playlist now has B

def test_bridge_tagger_load_save_and_synced_album_detection(tmp_path, monkeypatch):
    # Load album folder via Api().tagger_load([str(album_dir)])
    # Save patch via Api().tagger_save(...) -> returns ok=True, saved=[...], synced_albums=[str(album_dir)] when album was synced

def test_bridge_itunes_status_and_sync_events(tmp_path, monkeypatch):
    # Api().itunes_status([str(album_dir)]) returns {"backend": ..., "statuses": {...}}
    # Api().itunes_sync_albums([str(album_dir)]) runs in background and emits running + done events on self._events
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_tagger.py tests/test_itunes_sync.py -v`
Expected: FAIL with missing attributes / modules

- [ ] **Step 3: Implement `playlists.rename_paths`, `bridge/tagger.py`, `bridge/itunes.py`, update `gui.py`, `bridge/library.py`, and `i18n.py`**

- In `sonicache/playlists.py`: add `rename_paths(mapping: dict[str, str]) -> int` under `_lock`.
- In `sonicache/bridge/tagger.py`: implement `Tagger` mixin; `tagger_load` expands album dirs via `folders.album_files` and attaches cover URLs via `self.cover()`; `tagger_save` invalidates `libraryscan._LIBRARY_LAST["read"]` and checks `itunes_sync.album_sync_status` for affected album folders to return `synced_albums`; `tagger_rename` calls `tagger.rename_files`, `playlists.rename_paths`, and `itunes_sync.update_renamed_paths`.
- In `sonicache/bridge/itunes.py`: implement `ItunesSync` mixin using `self._itunes_syncing` event lock (same pattern as `self._tidying` in `library.py`), resolving `ffmpeg` via `downloader._find_ffmpeg()` (or `shutil.which("ffmpeg")`).
- In `sonicache/gui.py`: inherit `Tagger` and `ItunesSync` in `class Api(...)`, initialize `self._itunes_syncing: threading.Event | None = None`.
- In `sonicache/bridge/library.py`: keep `track_tags` and `save_tags` working via `engine.tagger`.
- In `sonicache/i18n.py`: add English translations for all new Russian strings.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_tagger.py tests/test_itunes_sync.py tests/test_library.py tests/test_playlists.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add sonicache/bridge/tagger.py sonicache/bridge/itunes.py sonicache/playlists.py sonicache/gui.py sonicache/bridge/library.py sonicache/i18n.py tests/test_tagger.py tests/test_itunes_sync.py
git commit -m "feat(bridge): expose tagger and selective iTunes sync APIs"
```

---

### Task 6: Mp3tag-Style Tag Editor Overlay UI

**Files:**
- Create: `sonicache/web/js/tagger.js`
- Modify: `sonicache/web/index.html` (expand `#tag-editor`, add `data-page-action="tags"` button in `#album-page`, include `js/tagger.js`)
- Modify: `sonicache/web/style.css` (overlay layout, left tag panel, track table, `<keep>` placeholder styling, converter preview panel)
- Modify: `sonicache/web/js/player.js` (remove old single-track `openTagEditor` / `bindTagEditor`, add `withReleasedAudio(paths, fn)` helper so Windows file locks don't block tag save/rename)
- Modify: `sonicache/web/js/pages.js` (wire `data-page-action="tags"` on album page)
- Modify: `sonicache/web/js/library.js` (add "Редактировать теги…" to album context menu & bulk selection)
- Modify: `sonicache/web/js/itunes.js` (update `song-tags` action & `Ctrl+I` shortcut to pass selected albums/tracks or open album or playing track)
- Modify: `sonicache/web/i18n.js` (add RU→EN UI strings for tagger)

**Interfaces:**
- Consumes: `api().tagger_load`, `api().tagger_preview`, `api().tagger_save`, `api().tagger_rename`, `api().choose_tag_cover`, `withReleasedAudio`, `syncAlbumsToItunes` (optional hook for post-save toast)
- Produces:
  - `openTagEditor(pathsOrPath)` — opens the Mp3tag overlay for 1 track, 1 album, or an array of paths
  - `withReleasedAudio(affectedPaths, asyncFn)` — pauses/unloads `<audio>` if current track is in `affectedPaths`, runs `asyncFn()`, then restores playback/position/metadata

- [ ] **Step 1: Add `#tag-editor` overlay HTML and album page "Теги" button in `sonicache/web/index.html`**

Replace the old compact `#tag-editor` dialog (lines 1491–1529) with the full Mp3tag workspace layout:
- Header (`#tag-editor-heading`, `#tag-editor-count`, close button)
- Toolbar (`Имя → Теги`, `Теги → Имя`, `Автонумерация`, `Действия ▾`, unsaved badge, Cancel, Save)
- Split workspace:
  - Left column: cover preview + size/dimensions meta + `Заменить…` / `Удалить` + `Обновить cover.jpg` checkbox + 11 tag inputs (`title`, `artist`, `album`, `album_artist`, `year`, `genre`, `track`, `disc`, `composer`, `comment`, `compilation`)
  - Right column: collapsible converter/action drawer (with template input, preset dropdown, preview table, Apply/Close) + track table (`thead` + `tbody#tagger-tbody`)
- Add `<button type="button" class="tool-btn" data-page-action="tags"><span>Теги</span></button>` in `#album-page .album-actions`.
- Include `<script src="js/tagger.js"></script>` before `app.js`.

- [ ] **Step 2: Add iTunes Aluminium styles for the Mp3tag overlay in `sonicache/web/style.css`**

Style `.tagger-window` (`width: min(92vw, 1180px); height: min(88vh, 780px)`), `.tagger-toolbar`, `.tagger-split` (290px left sidebar + flex right pane), `.tagger-field input[data-keep="1"]` (italic muted `<оставить>` look), `.tagger-table` (sticky header, zebra rows, `.sel` highlight, `.dirty` dot indicator, inline input), `.tagger-drawer` (converter/action preview panel), and dark mode variables.

- [ ] **Step 3: Implement `sonicache/web/js/tagger.js` and `withReleasedAudio` in `player.js`**

Implement:
- Multi-track state (`tracks`, `selected` Set, `dirty` Map, `coverAction`, `activeTool`).
- `<keep>` aggregation across selected tracks + editing any left-panel field updates all selected tracks in memory and marks them dirty.
- Table selection (click, `Ctrl+click`, `Shift+click`, `Ctrl+A`, select-all checkbox) and double-click inline cell editing (`Enter`/`Tab`/`Esc`).
- Converter drawers (`filename_to_tag`, `tag_to_filename`, `autonumber`, `action` for case/replace/trim/strip) calling `api().tagger_preview(...)` with debounced live preview table.
- Save (`Ctrl+S`) wrapped in `withReleasedAudio(...)` calling `api().tagger_save(...)`; on success refreshes player info, invalidates `state.covers`, reloads library/album page, and if `res.synced_albums.length` shows action toast `"Теги сохранены"` with button `"Обновить в iTunes"`.
- `Tag → Filename` Apply wrapped in `withReleasedAudio(...)` calling `api().tagger_rename(...)` and updating in-editor paths.

- [ ] **Step 4: Wire entry points in `pages.js`, `library.js`, `itunes.js`, and add translations to `web/i18n.js`**

- `pages.js`: handle `data-page-action="tags"` → `openTagEditor(currentAlbumPath)`.
- `library.js`: add `"Редактировать теги…"` to album context menu and bulk selection toolbar.
- `itunes.js`: update `song-tags` menu action and `Ctrl+I` shortcut to open selected albums/tracks, open album page, or playing track.
- `web/i18n.js`: add all Russian → English strings for the tag editor.

- [ ] **Step 5: Verify JS syntax and existing test suite**

Run: `node --check sonicache/web/js/tagger.js; node --check sonicache/web/js/player.js; node --check sonicache/web/js/pages.js; node --check sonicache/web/js/library.js; node --check sonicache/web/js/itunes.js; .\.venv\Scripts\python.exe -m pytest tests/test_gui.py tests/test_i18n.py -q`
Expected: Zero syntax errors and all pytest tests pass.

- [ ] **Step 6: Commit**

```bash
git add sonicache/web/js/tagger.js sonicache/web/index.html sonicache/web/style.css sonicache/web/js/player.js sonicache/web/js/pages.js sonicache/web/js/library.js sonicache/web/js/itunes.js sonicache/web/i18n.js
git commit -m "feat(ui): add Mp3tag-style batch tag editor overlay"
```

---

### Task 7: Selective iTunes Sync UI, Status Indicators & Full Verification

**Files:**
- Create: `sonicache/web/js/itunes_sync.js`
- Modify: `sonicache/web/index.html` (add `data-page-action="itunes-sync"` button in `#album-page`, include `js/itunes_sync.js`)
- Modify: `sonicache/web/style.css` (sync status badges on album cards/rows and album page button states)
- Modify: `sonicache/web/js/pages.js` (update album page iTunes button state & click handler)
- Modify: `sonicache/web/js/library.js` (refresh iTunes statuses on library load, render status badges, add context menu & bulk selection "В iTunes")
- Modify: `sonicache/web/js/shell.js` (handle `event.type === "itunes_sync"` background progress/completion events)
- Modify: `sonicache/web/i18n.js` (add RU→EN UI strings for iTunes sync)

**Interfaces:**
- Consumes: `api().itunes_status`, `api().itunes_sync_albums`, `api().itunes_stop_sync`, `api().itunes_forget_album`
- Produces:
  - `refreshItunesStatuses(paths)` — fetches backend + status map into `state.itunesSync`
  - `syncAlbumsToItunes(paths, { force })` — confirms if `backend === "autoadd"` on already-synced album, triggers `api().itunes_sync_albums`
  - `renderAlbumItunesButton(albumPath)` — updates `#album-page [data-page-action="itunes-sync"]` label/style
  - `handleItunesSyncEvent(event)` — updates footer status/progress and announces completion

- [ ] **Step 1: Add album page iTunes button and `<script src="js/itunes_sync.js">` in `sonicache/web/index.html` and styles in `style.css`**

Add `<button type="button" class="tool-btn" data-page-action="itunes-sync" hidden><span>В iTunes</span></button>` in `#album-page .album-actions` and compact `.itunes-badge` (`.is-synced`, `.is-outdated`) CSS rules.

- [ ] **Step 2: Implement `sonicache/web/js/itunes_sync.js` and wire into `library.js`, `pages.js`, `shell.js`, `web/i18n.js`**

- On library load, call `refreshItunesStatuses(albumPaths)` (non-blocking) and render `.itunes-badge` on synced/outdated albums.
- On album page open, call `renderAlbumItunesButton(item.path)`:
  - `none` → `"В iTunes"`
  - `outdated` → `"Обновить в iTunes"` (accented)
  - `synced` → `"В iTunes ✓"` (clicking offers menu: `"Обновить принудительно"` / `"Забыть статус"`)
- In `library.js`: add `"Синхронизировать с iTunes"` / `"Обновить в iTunes"` to album context menu and bulk selection toolbar.
- In `shell.js`: route `event.type === "itunes_sync"` to `handleItunesSyncEvent(event)` (progress in status bar + completion toast + status refresh).
- Connect `tagger.js` post-save toast `"Обновить в iTunes"` button to `syncAlbumsToItunes(res.synced_albums)`.

- [ ] **Step 3: Verify JS syntax and run full pytest suite**

Run: `node --check sonicache/web/js/itunes_sync.js; node --check sonicache/web/js/shell.js; .\.venv\Scripts\python.exe -m pytest -q`
Expected: Zero JS syntax errors and entire pytest suite passes.

- [ ] **Step 4: Commit**

```bash
git add sonicache/web/js/itunes_sync.js sonicache/web/index.html sonicache/web/style.css sonicache/web/js/pages.js sonicache/web/js/library.js sonicache/web/js/shell.js sonicache/web/i18n.js
git commit -m "feat(ui): add selective iTunes album sync controls and status badges"
```
