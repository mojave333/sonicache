"use strict";

// What holds the pages together: the bindings of the page, the keys, Home, the side
// list, the switch between the sections, menus, toggles and the toast

function bindUi() {
  for (const button of $$("[data-view]")) {
    button.addEventListener("click", () => showView(button.dataset.view));
  }
  bindSide();
  bindToast();
  bindProfiles();
  bindWatch();
  for (const button of $$("#formats [data-format]")) button.title = t(FORMAT_HINTS[button.dataset.format]);
  radioGroup($("#theme"), "data-theme-choice", (theme) => updateSettings({ theme }));
  radioGroup($("#font"), "data-font-choice", (font) => updateSettings({ font }));
  radioGroup($("#art"), "data-art-choice", (art) => updateSettings({ art }));
  bindSwitch($("#replaygain"), (on) => updateSettings({ replaygain: on }));
  bindSwitch($("#lyrics"), (on) => updateSettings({ lyrics: on }));
  bindSwitch($("#tray"), (on) => updateSettings({ tray: on }));
  bindSwitch($("#notify"), (on) => updateSettings({ notify: on }));
  bindSwitch($("#discord"), (on) => updateSettings({ discord: on }));
  radioGroup($("#itunes-mode"), "data-itunes-mode", setItunesMode);
  bindSettingsNav();
  const chooseFormat = (format) => {
    if (format === "opus" && itunesMode() !== "off") return; // iTunes would not take it
    updateSettings({ format });
  };
  radioGroup($("#formats"), "data-format", chooseFormat);
  radioGroup($("#settings-formats"), "data-format", chooseFormat);
  darkMedia.addEventListener("change", applyTheme);

  const chooseMusicFolder = async () => {
    const folder = await api().choose_folder(state.settings.folder);
    if (folder) updateSettings({ folder });
  };
  $("#folder").addEventListener("click", chooseMusicFolder);
  $("#music-folder-change").addEventListener("click", chooseMusicFolder);
  $("#library-folder-add").addEventListener("click", async () => {
    const folder = await api().choose_folder("");
    const known = libraryFolders();
    if (folder && !known.includes(folder)) {
      updateSettings({ library_folders: [...(state.settings.library_folders || []), folder] });
    }
  });
  for (const button of $$("[data-step]")) {
    button.addEventListener("click", () => {
      const threads = Math.min(8, Math.max(1, state.settings.threads + Number(button.dataset.step)));
      updateSettings({ threads });
    });
  }

  radioGroup($("#language"), "data-language", changeLanguage);
  $("#cookies").addEventListener("change", (event) => updateSettings({ cookies_browser: event.target.value }));
  $("#notify-sound")?.addEventListener("change", async (event) => {
    const mode = event.target.value;
    if (mode === "custom" && !state.settings.notify_sound_path) {
      const picked = await api().choose_notify_sound();
      if (picked) {
        updateSettings({ notify_sound: "custom", notify_sound_path: picked });
      } else {
        renderSettings();
      }
      return;
    }
    updateSettings({ notify_sound: mode });
  });
  $("#notify-sound-pick")?.addEventListener("click", async () => {
    const picked = await api().choose_notify_sound();
    if (picked) updateSettings({ notify_sound: "custom", notify_sound_path: picked });
  });
  $("#notify-test")?.addEventListener("click", () => api().test_notify());
  $("#rate").addEventListener("change", (event) => updateSettings({ rate_limit: Number(event.target.value) }));
  $("#track-name").addEventListener("change", (event) => updateSettings({ track_name: event.target.value }));
  $("#folder-layout").addEventListener("change", (event) => updateSettings({ folder_name: event.target.value }));
  // A proxy is typed rather than picked, so it is taken once the field is left
  $("#proxy").addEventListener("change", (event) => updateSettings({ proxy: event.target.value.trim() }));
  $("#proxy").addEventListener("input", (event) => {
    const value = event.target.value.trim();
    event.target.closest(".field").classList.toggle("invalid", Boolean(value) && !PROXY_RE.test(value));
  });
  // On is the program's own relay, which is what an empty setting means
  bindSwitch($("#relay"), (on) => updateSettings({ relay: on ? "" : "off" }));
  $("#paste").addEventListener("click", pasteFromClipboard);
  $("#link").addEventListener("input", clearLinkError);
  $("#link").addEventListener("input", onLinkInput);
  $("#link").addEventListener("keydown", onLinkKey);
  $("#link").addEventListener("blur", hideSuggest);
  $("#suggest").addEventListener("mousedown", (event) => event.preventDefault()); // the field keeps the focus
  $("#form").addEventListener("submit", submitLinks);
  bindModeMenu();
  for (const button of $$(".stop")) button.addEventListener("click", stopAll);
  for (const button of $$(".pause")) button.addEventListener("click", togglePause);
  $("#clear").addEventListener("click", clearFinished);
  $("#log-open").addEventListener("click", () => api().open_logs());
  $("#log-copy").addEventListener("click", copyReport);
  $("#network-check").addEventListener("click", checkNetwork);

  bindSearch();
  bindPlayer();
  $("#library-delete").addEventListener("click", deleteSelected);
  $("#library-again").addEventListener("click", () => downloadAgain(selectedItems().filter(hasMissing)));
  $("#library").addEventListener("click", onLibraryClick);
  $("#library").addEventListener("keydown", onLibraryKey);
  $("#library").addEventListener("contextmenu", onItemContextMenu);
  $("#search-library").addEventListener("click", onSearchLibraryClick);
  $(".album-more").addEventListener("click", onCardsClick);
  $("#library-cards").addEventListener("click", onCardsClick);
  $("#library-cards").addEventListener("keydown", onCardsKey);
  $("#library-cards").addEventListener("contextmenu", onItemContextMenu);
  $("#library-artists").addEventListener("click", onArtistsClick);
  $("#library-artists").addEventListener("keydown", onCardsKey);
  $(".artist-albums").addEventListener("click", onCardsClick);
  $(".artist-albums").addEventListener("keydown", onCardsKey);
  $("#library-tracks").addEventListener("dblclick", (event) => {
    if (event.target.closest(".row-more")) return;
    const row = event.target.closest(".track-item");
    if (row) playLibraryTrack(row);
  });
  $("#library-tracks").addEventListener("keydown", onTracksKey);
  bindLibrarySide();
  bindDevices();
  bindSyncSide();
  bindWifi();
  $("#page-back").addEventListener("click", () => closePage());
  $("#album-page").addEventListener("click", onPageAction);
  // The mouse's back button, as in a browser
  $("#view-library").addEventListener("mouseup", (event) => {
    if (event.button === 3 && !$("#library-page").hidden) closePage();
  });
  $("#library-menu").addEventListener("click", onLibraryMenuClick);
  registerDismissible({
    inside: "#library-menu",
    isOpen: () => !$("#library-menu").hidden,
    close: (focus) => closeLibraryMenu(focus),
    blur: true,
    escape: true,
  });
  for (const button of $$("#view-library .sort")) {
    button.addEventListener("click", () => sortLibraryBy(button.dataset.sort));
  }
  bindItunes();

  document.addEventListener("keydown", onShortcut);
  document.addEventListener("paste", (event) => {
    if (event.target instanceof Element && event.target.closest("input, textarea")) return;
    const text = event.clipboardData.getData("text/plain").trim();
    if (!text) return;
    event.preventDefault();
    showView("download");
    appendLinks(text);
  });
  // A dropped link would otherwise navigate the whole window away
  document.addEventListener("dragover", (event) => event.preventDefault());
  document.addEventListener("drop", (event) => {
    event.preventDefault();
    const file = [...(event.dataTransfer.files || [])].find((item) => /\.(txt|csv)$/i.test(item.name));
    if (file) {
      file.text().then((text) => api().parse_list(text, file.name)).then(queueList);
      return;
    }
    const text = event.dataTransfer.getData("text/uri-list") || event.dataTransfer.getData("text/plain");
    if (!text.trim()) return;
    showView("download");
    appendLinks(text.trim());
  });
}

function onShortcut(event) {
  if (event.key === "Escape" && dismissOnEscape()) {
    event.preventDefault();
    return;
  }
  if (event.ctrlKey && !event.altKey && !event.shiftKey && /^[1-4]$/.test(event.key)) {
    event.preventDefault();
    showView(VIEWS[Number(event.key) - 1]);
  } else if (event.key === "F5" || (event.ctrlKey && event.code === "KeyR")) {
    event.preventDefault(); // reloading the page would lose the download list
    if (state.view === "library") loadLibrary();
    if (state.view === "search") refreshCatalogue();
  } else if (event.ctrlKey && !event.altKey && !event.shiftKey && event.code === "KeyK") {
    event.preventDefault();
    showView("search");
  } else if (event.key === "Escape" && state.view === "now") {
    closeNowPlaying();
  } else if (event.key === "Escape" && state.view === "search" && !$("#search-page").hidden) {
    closeSearchPage();
  } else if (event.ctrlKey && !event.altKey && event.code === "KeyF") {
    // the library search box is not focused automatically, so give it a shortcut
    event.preventDefault();
    if (state.view === "library") $("#itunes-search-input")?.focus();
    if (state.view === "search") $("#search-input").focus();
  } else if (state.view === "library" && !(event.target instanceof Element && event.target.closest("input, textarea"))) {
    onLibraryShortcut(event);
  }
}

function onLibraryShortcut(event) {
  const { selected, shown } = state.library;
  const pageOpen = !$("#library-page").hidden;
  if (pageOpen && (event.key === "Escape" || event.key === "Backspace" || (event.altKey && event.key === "ArrowLeft"))) {
    event.preventDefault();
    closePage();
    return;
  }
  if (pageOpen) return;
  if (event.ctrlKey && !event.altKey && event.code === "KeyA") {
    event.preventDefault();
    state.library.selected = new Set(shown);
    renderSelection();
  } else if (event.key === "Delete" && selected.size) {
    event.preventDefault();
    deleteSelected();
  } else if (event.key === "Escape" && selected.size) {
    clearSelection();
  }
}

function onSearchLibraryClick(event) {
  const card = event.target.closest(".card");
  const item = card && itemByPath(card.dataset.path);
  if (!item) return;
  if (event.target.closest(".play-btn")) {
    playItem(item);
    $(".cover-mark.new", card)?.remove();
    return;
  }
  showView("library");
  openAlbum(item);
}

/* The column at the side: the sections, the library's list and the devices under them. */

const railMedia = matchMedia("(max-width: 999px)"); // the stylesheet's own figure

const sideWide = () => !railMedia.matches;

function bindSide() {
  railMedia.addEventListener("change", () => placeSideLists());
  placeSideLists(false); // the first section looks for the devices
  $("#prefs-close-btn")?.addEventListener("click", closeSettings);
  $("#prefs-close-done")?.addEventListener("click", closeSettings);
  const modal = $("#view-settings");
  modal?.addEventListener("click", (event) => {
    if (event.target === modal) closeSettings();
  });
  modal?.addEventListener("close", () => {
    $("#menubar-settings")?.classList.remove("on");
  });
}

function openSettings(sectionId = "") {
  const modal = $("#view-settings");
  if (!modal) return;
  if (!modal.open) modal.showModal();
  $("#menubar-settings")?.classList.add("on");
  requestAnimationFrame(() => {
    loadScrobbleAccounts();
    drawAscii();
    if (sectionId) {
      const target = $(`#${sectionId}`);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        markSettingsNav(sectionId);
      }
    } else {
      const first = $(".settings-card:not([hidden])", $("#settings-scroll"));
      if (first) markSettingsNav(first.id);
    }
  });
}

function closeSettings() {
  const modal = $("#view-settings");
  if (modal?.open) modal.close();
  $("#menubar-settings")?.classList.remove("on");
}

function toggleSettings() {
  const modal = $("#view-settings");
  if (modal?.open) closeSettings();
  else openSettings();
}

// The lists live in the side column in the iTunes layout
function placeSideLists(watch = true) {
  setLibrarySideOpen(false, false);
  setSyncSideOpen(false, false);
  if ($("#side-library") && $("#library-side")) $("#side-library").append($("#library-side"));
  if ($("#side-device-list") && $("#sync-side")) $("#side-device-list").append($("#sync-side"));
  $("#library-title").disabled = true;
  $("#sync-title").disabled = true;
  renderSidePane();
  if (watch) watchDevices();
}

function renderSidePane() {
  const side = $("#side");
  $("#side-main").hidden = false;
  side.dataset.view = state.view;
  foldDevices();
}

function foldDevices() {
  const { items, wifi } = state.devices;
  const shown = items.length > 0 || Boolean(wifi?.running) || state.view === "sync";
  const list = $("#side-device-list");
  if (list) list.hidden = !shown;
  const box = $("#side-devices");
  if (box) box.hidden = !shown;
}

function showView(name) {
  if (name === "settings") {
    openSettings();
    return;
  }
  if (name !== "home" && document.documentElement.classList.contains("cf-fullscreen")) {
    setCfFullscreen(false);
  }
  state.view = name;
  for (const button of $$("[data-view]")) {
    if (button.dataset.view === name) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  renderSidePane();
  for (const view of $$(".view")) view.hidden = view.id !== `view-${name}`;
  setMenuOpen(false, false);
  setLibrarySideOpen(false, false);
  if (name === "download") $("#link").focus();
  $("#player-lyrics")?.setAttribute("aria-pressed", String(name === "now"));
  // Now playing covers the whole window; any way out of it gives the window back
  document.documentElement.classList.toggle("now-mode", name === "now");
  // An open album takes the whole window below the top bar only while the library is
  // on screen: "Fetch what is missing" on its page or a shortcut lead elsewhere with
  // the page still open behind, and the library's own bars have to come back
  document.documentElement.classList.toggle("album-full", albumFillsWindow());
  if (name !== "now" && player.fullscreen) toggleFullscreen();
  if (name === "search") {
    renderSearch();
    $("#search-input").focus();
    if (!state.search.query) loadCatalogueHome();
    // The search marks what the library holds: it is read, if it was not yet
    if (state.library.stale && !state.library.loading) loadLibrary();
  }
  if (name === "home") {
    if (state.library.stale && !state.library.loading) loadLibrary();
    renderHome();
  }
  if (name === "library") {
    if (state.library.stale || state.library.folder !== libraryFolders().join("\n")) loadLibrary();
    if (state.playlists.stale && !state.playlists.loading) loadPlaylists();
  } else {
    clearSelection();
  }
  if (name === "sync") {
    // The lists a device is chosen from are made of the library and the playlists
    if (state.library.stale && !state.library.loading) loadLibrary();
    if (state.playlists.stale && !state.playlists.loading) loadPlaylists();
    showSyncPage();
  }
  watchDevices();
  renderStatus();
  syncViewSeg();
  syncLibraryTabs();
  syncSearchInput();
  syncStatusFooter();
  syncArtworkDock();
}

function bindModeMenu() {
  const menu = $("#mode-menu");
  $("#mode").addEventListener("click", () => setMenuOpen(menu.hidden));
  menu.addEventListener("click", (event) => {
    if (event.target.closest("[data-action=import]")) {
      setMenuOpen(false, false);
      api().pick_list().then(queueList);
      return;
    }
    const item = event.target.closest("[data-dry-run]");
    if (!item) return;
    updateSettings({ dry_run: item.dataset.dryRun === "true" });
    setMenuOpen(false, false);
    $("#link").focus();
  });
  menu.addEventListener("keydown", (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const items = [...$$("[role=menuitemradio]", menu)];
    items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
  });
  registerDismissible({
    inside: ".split",
    isOpen: () => !menu.hidden,
    close: (focus) => setMenuOpen(false, focus),
    escape: true,
  });
}

function setMenuOpen(open, restoreFocus = true) {
  const menu = $("#mode-menu");
  const wasOpen = !menu.hidden;
  menu.hidden = !open;
  $("#mode").setAttribute("aria-expanded", String(open));
  if (open) ($("[aria-checked=true]", menu) || $("button", menu)).focus();
  else if (wasOpen && restoreFocus) $("#mode").focus();
}

function radioGroup(group, attribute, onSelect) {
  group.addEventListener("click", (event) => {
    const button = event.target.closest(`[${attribute}]`);
    if (button) onSelect(button.getAttribute(attribute));
  });
  group.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    const buttons = [...group.querySelectorAll(`[${attribute}]`)];
    const current = buttons.indexOf(document.activeElement);
    if (current < 0) return;
    event.preventDefault();
    const next = buttons[(current + step + buttons.length) % buttons.length];
    next.focus();
    onSelect(next.getAttribute(attribute));
  });
}

// A switch, and the row it sits on, which turns it as well: the words of a
// setting are a bigger target than the switch itself
function bindSwitch(button, onChange) {
  button.closest(".setting").addEventListener("click", (event) => {
    const other = event.target.closest("a, button, input, select, label");
    if (other && other !== button) return;
    onChange(button.getAttribute("aria-checked") !== "true");
  });
}

function syncSwitch(button, on) {
  button.setAttribute("aria-checked", String(Boolean(on)));
}

// What an album comes out as under the naming rules chosen, on an example
function namingExample(settings) {
  const slash = settings.folder.includes("\\") ? "\\" : "/";
  const root = settings.folder.split(/[\\/]+/).filter(Boolean).pop() || settings.folder;
  const album = {
    flat: ["Radiohead - In Rainbows (2007)"],
    nested: ["Radiohead", "In Rainbows (2007)"],
    album: ["In Rainbows (2007)"],
  }[settings.folder_name] || ["Radiohead - In Rainbows (2007)"];
  const track = settings.track_name === "artist" ? "01. Radiohead - 15 Step" : "01. 15 Step";
  return [root, ...album, `${track}.${settings.format}`].join(slash);
}

// The subjects beside the cards: a click scrolls to one, and the one in view is lit
function bindSettingsNav() {
  const scroller = $("#settings-scroll");
  $("#settings-nav").addEventListener("click", (event) => {
    const link = event.target.closest("a[href^='#']");
    if (!link) return;
    event.preventDefault();
    const card = $(link.getAttribute("href"));
    card.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
    markSettingsNav(card.id);
  });
  const visible = new Set();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    const cards = [...$$(".settings-card:not([hidden])", scroller)];
    const current = cards.find((card) => visible.has(card)) || cards[0];
    if (current) markSettingsNav(current.id);
  }, { root: scroller, rootMargin: "0px 0px -65% 0px", threshold: 0 });
  for (const card of $$(".settings-card", scroller)) observer.observe(card);
}

function markSettingsNav(id) {
  for (const link of $$("#settings-nav a")) link.setAttribute("aria-current", String(link.getAttribute("href") === `#${id}`));
}

function syncRadios(group, attribute, value) {
  for (const button of group.querySelectorAll(`[${attribute}]`)) {
    const checked = button.getAttribute(attribute) === value;
    button.setAttribute("aria-checked", String(checked));
    button.tabIndex = checked ? 0 : -1;
  }
}

// The queue and the equaliser float over the page, just above the player
// A word from the program wherever the window is, with at most one thing to do
// about it; it goes by itself, but not while the pointer rests on it
const toast = { timer: 0, act: null };

function showToast(text, action = "", act = null) {
  const box = $("#toast");
  $(".toast-text", box).textContent = text;
  $(".toast-text", box).title = text;
  const button = $(".toast-action", box);
  button.textContent = action;
  button.hidden = !action;
  toast.act = act;
  placeFloat(box);
  box.hidden = false;
  holdToast(false);
}

function hideToast() {
  clearTimeout(toast.timer);
  $("#toast").hidden = true;
  toast.act = null;
}

function holdToast(held) {
  clearTimeout(toast.timer);
  if (!held) toast.timer = setTimeout(hideToast, 8000);
}

function bindToast() {
  const box = $("#toast");
  $(".toast-action", box).addEventListener("click", () => {
    const act = toast.act;
    hideToast();
    act?.();
  });
  $(".toast-close", box).addEventListener("click", hideToast);
  box.addEventListener("mouseenter", () => holdToast(true));
  box.addEventListener("mouseleave", () => holdToast(false));
}

// Floating panels sit just above the bottom status bar
function placeFloat(panel) {
  panel.style.bottom = "38px";
}
