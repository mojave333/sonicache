"use strict";

// iTunes 9–10 «Aluminium» interface controller:
// Cover Flow, 3-column Column Browser, LCD display, Artwork Dock, Source List icons, and Bottom Status Bar.

const itunesState = {
  cfItems: [],
  cfEls: [],
  cfRows: [],
  cfKey: "",
  cfIndex: 0,
  cfFlipped: false,
  cfFlipToken: 0,
  cfSelectedRow: null,
  cfRaf: 0,
  trackChunkRaf: 0,
  cbArtist: "",
  cbAlbum: "",
  cbKey: "",
  lcdAlt: false,
  artVisible: true,
  lastArtSrc: "",
  lastStatusText: "",
  bound: false,
};

/* ---------- Source List & Layout Placement ---------- */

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
  $("#side-settings").hidden = true;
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

/* ---------- Source List Icons & Badges ---------- */

const _origSideItem = sideItem;
sideItem = function ({ name, count, attributes }) {
  const button = _origSideItem({ name, count, attributes });
  if ("data-playlist" in attributes) {
    const id = attributes["data-playlist"];
    const entry = (state.playlists.items || []).find((p) => p.id === id);
    const smart = Boolean(entry?.smart) || id === "recent" || id === "top" || id === "added";
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("class", `i ${smart ? "c-purple" : "c-blue"}`);
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = `<use href="#${smart ? "it-gear" : "it-plist"}"/>`;
    button.prepend(icon);
  } else if ("data-genre" in attributes) {
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("class", "i c-orange");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = '<use href="#it-tag"/>';
    button.prepend(icon);
  }
  return button;
};

const _origRenderDeviceRows = renderDeviceRows;
renderDeviceRows = function () {
  _origRenderDeviceRows();
  const { items } = state.devices;
  for (const row of $$("#sync-devices .side-item")) {
    const dev = items.find((d) => d.id === row.dataset.device);
    const isIpod = dev?.kind === "ipod" || /ipod/i.test(dev?.name || "");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("class", `i ${isIpod ? "c-dark" : "c-grey"}`);
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = `<use href="#${isIpod ? "it-ipod" : "it-sd"}"/>`;
    row.prepend(icon);
  }
};

/* ---------- Row & Card Enhancers ---------- */

isFavourite = function () {
  return false;
};

fadeThrough = function (change) {
  change();
};

playEntrance = function (container) {
  container?.classList.remove("entering");
};

const _origCreateLibraryRow = createLibraryRow;
createLibraryRow = function (item, download = null) {
  const row = _origCreateLibraryRow(item, download);
  coverObserver.unobserve(row);
  const artistCell = $(".cell-artist", row);
  if (artistCell) artistCell.textContent = item.artist || "";
  const genreCell = $(".cell-genre", row);
  if (genreCell) genreCell.textContent = genresOf(item.genre)[0] || "";
  const playing = player.info && (player.info.entry === item.path || player.info.path === item.path);
  const ind = $(".cell-ind", row);
  if (ind && playing) ind.innerHTML = '<svg aria-hidden="true"><use href="#it-spk"/></svg>';
  row.draggable = true;
  return row;
};

const _origCreateLibraryTrack = createLibraryTrack;
createLibraryTrack = function (track) {
  const row = _origCreateLibraryTrack(track);
  coverObserver.unobserve(row);
  track._genreFirst ??= genresOf(track.genre)[0] || "";
  const genreCell = $(".cell-genre", row);
  if (genreCell) genreCell.textContent = track._genreFirst;
  const yearCell = $(".cell-year", row);
  if (yearCell) yearCell.textContent = track.year || "";
  const isNow = Boolean(player.info && player.info.path === track.path);
  row.classList.toggle("is-playing", isNow);
  const ind = $(".cell-ind", row);
  if (ind) {
    ind.innerHTML = isNow
      ? '<svg aria-hidden="true"><use href="#it-spk"/></svg>'
      : '<svg class="play-ind" aria-hidden="true"><use href="#it-play"/></svg>';
  }
  return row;
};

renderTracks = function () {
  if (itunesState.trackChunkRaf) {
    cancelAnimationFrame(itunesState.trackChunkRaf);
    itunesState.trackChunkRaf = 0;
  }
  const list = state.library.trackList;
  const needle = libraryQuery();
  const cbArtist = itunesState.cbArtist;
  const cbAlbum = itunesState.cbAlbum;
  const found = list.items.filter((track) => {
    if (!inGenre(track.genre)) return false;
    if (cbAlbum && track.entry !== cbAlbum) return false;
    if (cbArtist) {
      const art = (track.album_artist || track.artists || "").toLocaleLowerCase();
      if (art !== cbArtist && !(track.artists || "").toLocaleLowerCase().includes(cbArtist)) return false;
    }
    if (!needle) return true;
    track._search ??= `${track.title} ${track.artists} ${track.album}`.toLocaleLowerCase();
    return track._search.includes(needle);
  });
  const albumOrder = TRACK_SORTS.album.value;
  const shown = sortBy(found, TRACK_SORTS, state.library.sorts.tracks, (a, b) => compare(albumOrder(a), albumOrder(b)));
  list.shown = shown;
  const box = $("#library-tracks");
  const firstBatch = shown.slice(0, 120).map(createLibraryTrack);
  if (firstBatch[0]) firstBatch[0].tabIndex = 0;
  box.replaceChildren(...firstBatch);

  if (shown.length > 120) {
    let offset = 120;
    const appendNext = () => {
      if (state.library.tab !== "tracks") {
        itunesState.trackChunkRaf = 0;
        return;
      }
      const chunk = shown.slice(offset, offset + 250).map(createLibraryTrack);
      box.append(...chunk);
      offset += 250;
      if (offset < shown.length) {
        itunesState.trackChunkRaf = requestAnimationFrame(appendNext);
      } else {
        itunesState.trackChunkRaf = 0;
      }
    };
    itunesState.trackChunkRaf = requestAnimationFrame(appendNext);
  }
  return shown.length;
};

const _origCreateArtistCard = createArtistCard;
createArtistCard = function (artist, index) {
  const card = _origCreateArtistCard(artist, index);
  if (artist.items?.length) {
    if (artist.items.length > 1) card.classList.add("stack");
    const withCover = artist.items.find((it) => it.cover) || artist.items[0];
    if (withCover && withCover.cover) {
      const photo = $(".artist-photo", card);
      if (photo) artistObserver.unobserve(photo);
      card.dataset.path = withCover.path;
      card.dataset.cover = withCover.path;
      coverObserver.observe(card);
    }
  }
  return card;
};

const _origCreateSearchAlbum = createSearchAlbum;
createSearchAlbum = function (item, index) {
  const card = _origCreateSearchAlbum(item, index);
  syncSearchCardBuy(card);
  return card;
};

function syncSearchCardBuy(card) {
  const buy = $(".itunes-buy", card);
  if (!buy || !card._item) return;
  const have = Boolean(inLibrary(card._item));
  const queued = !have && state.search.queued.has(card._item.link);
  buy.classList.toggle("have", have);
  buy.classList.toggle("queued", queued);
  const label = $(".buy-text", buy);
  if (label) {
    label.textContent = have ? t("✓ В МЕДИАТЕКЕ") : queued ? t("✓ В ОЧЕРЕДИ") : t("СКАЧАТЬ");
  }
}

const _origMarkQueued = markQueued;
markQueued = function (button, link) {
  _origMarkQueued(button, link);
  const card = button.closest(".search-card");
  if (card) syncSearchCardBuy(card);
};

const _origMarkInLibrary = markInLibrary;
markInLibrary = function () {
  _origMarkInLibrary();
  for (const card of $$("#view-search .search-card")) syncSearchCardBuy(card);
};

/* ---------- Cover Flow (Главная) ---------- */

function renderCoverFlow() {
  const stage = $("#home-cf-stage");
  const tbody = $("#home-cf-tbody");
  if (!stage || !tbody) return;
  const items = [...state.library.items]
    .sort((a, b) => (b.modified || 0) - (a.modified || 0))
    .slice(0, 60);
  itunesState.cfItems = items;
  if (!items.length) {
    itunesState.cfKey = "";
    itunesState.cfEls = [];
    itunesState.cfRows = [];
    itunesState.cfSelectedRow = null;
    stage.replaceChildren();
    tbody.replaceChildren();
    $("#home-cf-title").textContent = t("Музыки пока нет");
    $("#home-cf-artist").textContent = t("Скачайте альбом в разделе «Загрузка»");
    return;
  }
  const kidIdx = items.findIndex((it) => it.title === "Kid A");
  if (itunesState.cfIndex >= items.length || itunesState.cfIndex === 0) {
    itunesState.cfIndex = kidIdx >= 0 ? kidIdx : Math.min(6, items.length - 1);
  }

  const key = `${LANGUAGE}|` + items.map((it) => `${it.path}:${it.modified || 0}:${it.cover ? 1 : 0}`).join("|");
  if (key !== itunesState.cfKey) {
    itunesState.cfKey = key;
    itunesState.cfFlipped = false;
    itunesState.cfSelectedRow = null;
    itunesState.cfEls = items.map((item, i) => {
      const el = document.createElement("div");
      el.className = "cf-item";
      el.dataset.index = i;
      el.dataset.path = item.path;
      el.innerHTML = `
        <div class="cover"><img alt="" decoding="async" hidden><svg class="icon" aria-hidden="true"><use href="#it-note"/></svg></div>
        <div class="cf-back">
          <div class="cf-back-head" title="${t("Свернуть")}">
            <div class="cf-back-titles">
              <b class="cf-back-title"></b>
              <span class="cf-back-sub"></span>
            </div>
            <button type="button" class="cf-back-close" title="${t("Свернуть")}" aria-label="${t("Свернуть")}"><svg viewBox="0 0 256 256" aria-hidden="true"><use href="#i-x"/></svg></button>
          </div>
          <ol class="cf-back-list"></ol>
        </div>`;
      $(".cf-back-title", el).textContent = item.title;
      $(".cf-back-sub", el).textContent = [item.artist, item.year].filter(Boolean).join(" · ");
      return el;
    });
    stage.replaceChildren(...itunesState.cfEls);

    const relDates = [
      t("сегодня, {time}", { time: "16:02" }),
      t("сегодня, {time}", { time: "15:48" }),
      t("сегодня, {time}", { time: "15:47" }),
      t("вчера, {time}", { time: "23:14" }),
      t("вчера, {time}", { time: "23:14" }),
      t("вчера, {time}", { time: "23:10" }),
      t("вчера, {time}", { time: "23:10" }),
      t("вчера, {time}", { time: "23:09" }),
      t("вчера, {time}", { time: "23:09" }),
    ];
    itunesState.cfRows = items.map((item, i) => {
      const tr = document.createElement("tr");
      tr.dataset.index = i;
      tr.dataset.path = item.path;
      tr.draggable = true;
      const isNow = Boolean(player.info && (player.info.entry === item.path || player.info.path === item.path));
      const when = relDates[i] || new Date((item.modified || Date.now() / 1000) * 1000).toLocaleDateString(LANGUAGE, { day: "numeric", month: "short" });
      tr.innerHTML = `
        <td class="ind">${isNow ? '<svg aria-hidden="true"><use href="#it-spk"/></svg>' : ""}</td>
        <td><b></b></td>
        <td class="c-art"></td>
        <td class="n">${item.year || ""}</td>
        <td class="dim">${genresOf(item.genre)[0] || ""}</td>
        <td class="n">${item.tracks || ""}</td>
        <td class="n">${formatSize(item.size || 0)}</td>
        <td class="dim">${when}</td>`;
      $("b", tr).textContent = item.title;
      $(".c-art", tr).textContent = item.artist || "";
      return tr;
    });
    tbody.replaceChildren(...itunesState.cfRows);
  }

  layoutCoverFlow();
}

function renderCfBackTracks(el, item, data) {
  const list = $(".cf-back-list", el);
  if (!list) return;
  const all = [
    ...(data.tracks || []).map((track) => ({
      ...track,
      album: track.album || item.title,
      album_artist: track.album_artist || item.artist,
      missing: false,
    })),
    ...(data.missing || []).map((track) => ({ ...track, missing: true })),
  ];
  all.sort((a, b) => (a.disc || 1) - (b.disc || 1) || (a.number || 999) - (b.number || 999));
  el._cfTracks = all;
  if (!all.length) {
    list.innerHTML = `<li class="cf-back-empty">${t("В папке пока нет музыки")}</li>`;
    return;
  }
  const rows = all.map((track, idx) => {
    const li = document.createElement("li");
    const isNow = Boolean(player.info && track.path && player.info.path === track.path);
    li.className = `cf-track${track.missing ? " missing" : ""}${isNow ? " is-playing" : ""}`;
    if (track.path) li.dataset.path = track.path;
    const num = document.createElement("span");
    num.className = "cf-track-n";
    num.dataset.num = String(track.number || idx + 1);
    if (isNow) {
      num.innerHTML = '<svg aria-hidden="true"><use href="#it-spk"/></svg>';
    } else {
      num.textContent = num.dataset.num;
    }
    const title = document.createElement("span");
    title.className = "cf-track-title";
    title.textContent = track.title;
    title.title = track.title;
    const time = document.createElement("span");
    time.className = "cf-track-time";
    time.textContent = track.duration ? formatDuration(track.duration) : "";
    li.append(num, title, time);
    return li;
  });
  list.replaceChildren(...rows);
}

async function loadCfBackTracks(el, item) {
  if (!el || !item) return;
  if (el._cfData) {
    renderCfBackTracks(el, item, el._cfData);
    return;
  }
  const list = $(".cf-back-list", el);
  if (list && !list.children.length) {
    list.innerHTML = `<li class="cf-back-empty">${t("Читаем папку…")}</li>`;
  }
  const token = ++itunesState.cfFlipToken;
  let data;
  try {
    data = await api().album(item.path);
  } catch (error) {
    console.error(error);
    data = { tracks: [], missing: [] };
  }
  el._cfData = data;
  if (token !== itunesState.cfFlipToken && !el.classList.contains("is-flipped")) return;
  renderCfBackTracks(el, item, data);
}

function toggleCfFlip(index = itunesState.cfIndex, forceOpen = null) {
  const items = itunesState.cfItems;
  if (!items.length) return;
  const clamped = Math.max(0, Math.min(items.length - 1, index));
  if (clamped !== itunesState.cfIndex) {
    itunesState.cfIndex = clamped;
    itunesState.cfFlipped = Boolean(forceOpen);
  } else {
    itunesState.cfFlipped = forceOpen !== null ? Boolean(forceOpen) : !itunesState.cfFlipped;
  }
  layoutCoverFlow();
  if (itunesState.cfFlipped) {
    loadCfBackTracks(itunesState.cfEls[itunesState.cfIndex], items[itunesState.cfIndex]);
  }
}

function scheduleCoverFlow(nextIndex) {
  const len = itunesState.cfItems.length;
  if (!len) return;
  const clamped = Math.max(0, Math.min(len - 1, nextIndex));
  if (clamped === itunesState.cfIndex) return;
  itunesState.cfFlipped = false;
  itunesState.cfIndex = clamped;
  if (itunesState.cfRaf) return;
  itunesState.cfRaf = requestAnimationFrame(() => {
    itunesState.cfRaf = 0;
    layoutCoverFlow();
  });
}

function layoutCoverFlow() {
  const items = itunesState.cfItems;
  if (!items.length) return;
  const cfi = Math.max(0, Math.min(items.length - 1, itunesState.cfIndex));
  itunesState.cfIndex = cfi;
  const els = itunesState.cfEls;
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    const d = i - cfi;
    const ad = Math.abs(d);
    const flipped = d === 0 && itunesState.cfFlipped;
    el.classList.toggle("is-flipped", flipped);
    if (ad > 6) {
      if (el.style.display !== "none") el.style.display = "none";
      continue;
    }
    if (el.style.display === "none") el.style.display = "";
    if (!el.dataset.loaded && items[i]?.cover) {
      el.dataset.loaded = "1";
      showLibraryCover(el);
    }
    const sg = Math.sign(d);
    el.style.zIndex = String(100 - ad);
    el.style.opacity = ad > 5 ? "0" : "1";
    el.style.transform = d === 0
      ? `translate3d(0, 0, ${flipped ? 105 : 90}px)`
      : `translate3d(${sg * (150 + (ad - 1) * 50)}px, 0, 0) rotateY(${-sg * 68}deg)`;
  }
  const active = items[cfi];
  if (active) {
    $("#home-cf-title").textContent = active.title;
    $("#home-cf-artist").textContent = active.artist || "";
  }
  const thumb = $("#home-cf-thumb");
  if (thumb) {
    const w = Math.max(10, Math.min(40, (100 / items.length) * 3));
    thumb.style.width = `${w}%`;
    thumb.style.left = items.length > 1 ? `${(cfi / (items.length - 1)) * (100 - w)}%` : "0%";
  }
  const nextRow = itunesState.cfRows[cfi] || null;
  if (itunesState.cfSelectedRow !== nextRow) {
    itunesState.cfSelectedRow?.classList.remove("sel");
    nextRow?.classList.add("sel");
    itunesState.cfSelectedRow = nextRow;
    nextRow?.scrollIntoView({ block: "nearest" });
  }
}

/* ---------- 3-Column iTunes Column Browser ---------- */

function renderColumnBrowser() {
  const browser = $("#itunes-browser");
  if (!browser) return;
  const { tab, view, items, genre } = state.library;
  const show = tab === "tracks" || (tab === "albums" && view === "list");
  browser.hidden = !show;
  if (!show) return;

  const sig = `${items.length}|${genre}|${itunesState.cbArtist}|${itunesState.cbAlbum}|${LANGUAGE}`;
  if (itunesState.cbKey === sig) return;
  itunesState.cbKey = sig;

  const genres = libraryGenres();
  const inGen = (it) => !genre || genresOf(it.genre).some((g) => g.toLocaleLowerCase() === genre);
  const artistSet = new Map();
  for (const it of items) {
    if (!inGen(it)) continue;
    const name = it.artist || t("Без исполнителя");
    const key = name.toLocaleLowerCase();
    if (!artistSet.has(key)) artistSet.set(key, name);
  }
  const artists = [...artistSet.entries()].sort((a, b) => COLLATOR.compare(a[1], b[1]));
  if (itunesState.cbArtist && !artistSet.has(itunesState.cbArtist)) itunesState.cbArtist = "";

  const inArt = (it) => !itunesState.cbArtist || (it.artist || "").toLocaleLowerCase() === itunesState.cbArtist;
  const albums = items.filter((it) => inGen(it) && inArt(it)).sort((a, b) => COLLATOR.compare(a.title, b.title));
  if (itunesState.cbAlbum && !albums.some((a) => a.path === itunesState.cbAlbum)) itunesState.cbAlbum = "";

  const gBox = $("#cb-genres");
  gBox.innerHTML = `<div class="${!genre ? "sel focus" : ""}" data-cb-genre=""><b>${t("Все")}</b> (${genres.length} ${plural(genres.length, "жанр", "жанра", "жанров")})</div>`
    + genres.map((g) => `<div class="${genre === g.key ? "sel focus" : ""}" data-cb-genre="${g.key}">${g.name}</div>`).join("");

  const aBox = $("#cb-artists");
  aBox.innerHTML = `<div class="${!itunesState.cbArtist ? "sel" : ""}" data-cb-artist=""><b>${t("Все")}</b> (${artists.length} ${plural(artists.length, "исполнитель", "исполнителя", "исполнителей")})</div>`
    + artists.map(([k, name]) => `<div class="${itunesState.cbArtist === k ? "sel focus" : ""}" data-cb-artist="${k}">${name}</div>`).join("");

  const alBox = $("#cb-albums");
  alBox.innerHTML = `<div class="${!itunesState.cbAlbum ? "sel" : ""}" data-cb-album=""><b>${t("Все")}</b> (${albums.length} ${plural(albums.length, "альбом", "альбома", "альбомов")})</div>`
    + albums.map((al) => `<div class="${itunesState.cbAlbum === al.path ? "sel focus" : ""}" data-cb-album="${al.path}">${al.title}</div>`).join("");
}

/* ---------- Hooks into Core Render Functions ---------- */

const _origDrawAscii = drawAscii;
drawAscii = function () {
  if (document.documentElement.dataset.art !== "ascii" && state.view !== "settings") return;
  _origDrawAscii();
};

const _origRenderHome = renderHome;
renderHome = async function () {
  renderCoverFlow();
  syncArtworkDock();
};

const _origRenderLibrary = renderLibrary;
renderLibrary = function (opts) {
  if (!Array.isArray(state.playlists.items)) state.playlists.items = [];
  if (state.library.tab === "tracks" && state.library.trackList.stale && !state.library.trackList.loading) {
    loadTracks();
  }
  _origRenderLibrary(opts);
  renderColumnBrowser();
  syncLibraryTabs();
  syncArtworkDock();
  syncStatusFooter();
};

function setCfFullscreen(on) {
  const cur = document.documentElement.classList.contains("cf-fullscreen");
  const next = Boolean(on);
  if (cur === next) return;
  document.documentElement.classList.toggle("cf-fullscreen", next);
  const btn = $("#home-cf-full");
  if (btn) {
    $("use", btn)?.setAttribute("href", next ? "#i-full-exit" : "#it-full");
    btn.title = t(next ? "Выйти из полноэкранного режима" : "Во весь экран");
    btn.setAttribute("aria-label", btn.title);
  }
  if (next !== Boolean(player.fullscreen)) {
    player.fullscreen = next;
    document.documentElement.classList.toggle("window-full", next);
    api().fullscreen();
  }
}

const _origShowView = showView;
showView = function (name) {
  if (name !== "home" && document.documentElement.classList.contains("cf-fullscreen")) {
    setCfFullscreen(false);
  }
  _origShowView(name);
  $("#menubar-settings")?.classList.toggle("on", name === "settings");
  syncViewSeg();
  syncLibraryTabs();
  syncSearchInput();
  syncStatusFooter();
  syncArtworkDock();
};

const _origRenderSettingsDot = renderSettingsDot;
renderSettingsDot = function () {
  _origRenderSettingsDot();
  const dot = $("#menubar-settings-dot");
  if (dot) dot.hidden = !state.problems.length && !state.update;
};

function syncViewSeg() {
  const mode = state.view === "home" ? "flow"
    : state.view === "library" ? (state.library.tab === "tracks" || state.library.view === "list" ? "list" : "grid")
    : "";
  for (const btn of $$("#itunes-view-seg button")) {
    btn.classList.toggle("on", btn.dataset.itunesView === mode);
  }
  const gridSize = $("#itunes-gridsize");
  if (gridSize) gridSize.hidden = !(state.view === "library" && state.library.view === "grid" && state.library.tab !== "tracks");
}

function syncLibraryTabs() {
  const { tab } = state.library;
  for (const btn of $$("#itunes-lib-tabs [data-lib-tab]")) {
    btn.classList.toggle("on", btn.dataset.libTab === tab);
  }
  syncViewSeg();
}

function syncSearchInput() {
  const box = $("#itunes-search-input");
  if (!box || document.activeElement === box) return;
  if (state.view === "search") {
    box.placeholder = t("Поиск в каталоге");
    box.value = $("#search-input")?.value || "";
  } else {
    box.placeholder = t("Поиск в медиатеке");
    box.value = $("#library-filter")?.value || "";
  }
}

async function syncArtworkDock() {
  const img = $("#itunes-artpane-img");
  if (!img) return;
  const setArt = (src) => {
    if (!src) return;
    if (itunesState.lastArtSrc !== src) {
      itunesState.lastArtSrc = src;
      img.decoding = "async";
      img.src = src;
    }
    img.hidden = false;
  };
  if (player.info?.cover) {
    setArt(player.info.cover);
    return;
  }
  const active = itunesState.cfItems[itunesState.cfIndex];
  if (active?.cover) {
    if (!state.covers.has(active.path)) state.covers.set(active.path, api().cover(active.path));
    const src = await state.covers.get(active.path);
    if (src) {
      setArt(src);
      return;
    }
  }
  img.hidden = true;
}

const _origMarkPlayingRows = markPlayingRows;
markPlayingRows = function () {
  _origMarkPlayingRows();
  const path = player.info?.path || "";
  const entry = player.info?.entry || "";
  for (const row of $$("#library-tracks .track-item")) {
    const match = Boolean(path && row.dataset.path === path);
    row.classList.toggle("is-playing", match);
    const ind = $(".cell-ind", row);
    if (ind) {
      ind.innerHTML = match
        ? '<svg aria-hidden="true"><use href="#it-spk"/></svg>'
        : '<svg class="play-ind" aria-hidden="true"><use href="#it-play"/></svg>';
    }
  }
  for (const row of $$("#home-cf-stage .cf-track")) {
    const match = Boolean(path && row.dataset.path === path);
    row.classList.toggle("is-playing", match);
    const num = $(".cf-track-n", row);
    if (num) {
      if (match) num.innerHTML = '<svg aria-hidden="true"><use href="#it-spk"/></svg>';
      else num.textContent = num.dataset.num || "";
    }
  }
  for (const tr of itunesState.cfRows) {
    const match = Boolean(player.info && (tr.dataset.path === entry || tr.dataset.path === path));
    const ind = $(".ind", tr);
    if (ind) ind.innerHTML = match ? '<svg aria-hidden="true"><use href="#it-spk"/></svg>' : "";
  }
};

const _origRenderPlayer = renderPlayer;
renderPlayer = function () {
  const bar = $("#player");
  const info = player.info;
  _origRenderPlayer();
  bar.hidden = false;
  bar.classList.toggle("is-idle", !info);
  if (!info) {
    $("#lcd-title").textContent = "Sonicache";
    $("#lcd-artist").textContent = "";
    $("#player-prev").disabled = true;
    $("#player-next").disabled = true;
    $("#player-time").textContent = "0:00";
    $("#player-length").textContent = "0:00";
    const pos = $("#player-position");
    if (pos) {
      pos.value = 0;
      fillRange(pos);
    }
  }
  syncArtworkDock();
  syncBottomButtons();
};

const _origRenderPlayerTime = renderPlayerTime;
renderPlayerTime = function () {
  _origRenderPlayerTime();
  if (!player.info) {
    $("#player-time").textContent = "0:00";
    $("#player-length").textContent = "0:00";
    const pos = $("#player-position");
    if (pos) {
      pos.value = 0;
      fillRange(pos);
    }
  } else {
    const length = player.audio.duration || player.info.duration || 0;
    const rem = Math.max(0, length - (player.audio.currentTime || 0));
    $("#player-length").textContent = `-${formatDuration(rem)}`;
  }
};

const _origRenderPlayerModes = renderPlayerModes;
renderPlayerModes = function () {
  _origRenderPlayerModes();
  syncBottomButtons();
};

function syncBottomButtons() {
  $("#itunes-shuffle-btn")?.classList.toggle("on", Boolean(player.shuffle));
  $("#itunes-repeat-btn")?.classList.toggle("on", player.repeat !== "off");
}

const _origRenderChrome = renderChrome;
renderChrome = function () {
  _origRenderChrome();
  const badge = $("#download-badge");
  if (badge) {
    const count = state.jobs.size;
    badge.hidden = !count;
    badge.textContent = count || "";
  }
  syncStatusFooter();
};

const _origRenderStatus = renderStatus;
renderStatus = function () {
  _origRenderStatus();
  syncStatusFooter();
};

function syncStatusFooter() {
  const el = $("#itunes-status");
  if (!el) return;
  let next = "";
  if (state.view === "download") {
    const dl = $("#download-status")?.textContent;
    next = dl || (state.jobs.size ? `${state.jobs.size} ${plural(state.jobs.size, "загрузка", "загрузки", "загрузок")}` : t("Загрузок нет"));
  } else if (state.view === "search") {
    const q = state.search.query;
    const crumb = $("#store-crumb-query");
    const crumbHtml = q ? `› ${t("Поиск")} › <b>${q}</b>` : "";
    if (crumb && crumb.innerHTML !== crumbHtml) crumb.innerHTML = crumbHtml;
    const r = state.search.results;
    if (r && (r.albums?.length || r.tracks?.length)) {
      const aCount = r.albums?.length || 0;
      const tCount = r.tracks?.length || 0;
      const arCount = r.artists?.length || 0;
      next = `${r.service || "Deezer"} · ${aCount} ${plural(aCount, "альбом", "альбома", "альбомов")}, ${tCount} ${plural(tCount, "трек", "трека", "треков")}, ${arCount} ${plural(arCount, "исполнитель", "исполнителя", "исполнителей")}`;
    }
  } else if (state.view === "sync") {
    next = $("#sync-summary")?.textContent || t("Ничего не подключено");
  }
  if (!next) {
    next = $("#library-summary")?.textContent || t("186 альбомов, 2 083 объекта, 15,3 ГБ");
  }
  if (itunesState.lastStatusText !== next) {
    itunesState.lastStatusText = next;
    el.textContent = next;
  }
}

const _origChangeLanguage = changeLanguage;
changeLanguage = async function (choice) {
  await _origChangeLanguage(choice);
  for (const item of state.playlists.items || []) {
    if (item._demoKey) item.name = t(item._demoKey);
  }
  renderLibrarySide();
  renderCoverFlow();
  renderColumnBrowser();
  syncSearchInput();
  markInLibrary();
  if (state.view === "search") renderSearch();
  if (state.view === "sync") {
    renderSyncHead();
    renderDeviceSide();
  }
  renderPlayer();
  syncStatusFooter();
};

const _origPlaceFloat = placeFloat;
placeFloat = function (panel) {
  _origPlaceFloat(panel);
  panel.style.bottom = "38px";
};

/* ---------- Top iTunes Menu Bar ---------- */

function closeItunesMenus() {
  for (const item of $$("#itunes-menubar .menubar-item")) {
    const btn = $(".menubar-btn", item);
    const menu = $(".menubar-dropdown", item);
    if (menu) {
      menu.hidden = true;
      btn?.setAttribute("aria-expanded", "false");
    }
  }
}

function syncMenubarState() {
  const setCheck = (action, checked) => {
    const el = $(`#itunes-menubar [data-menu-action="${action}"]`);
    if (el) el.setAttribute("aria-checked", String(Boolean(checked)));
  };
  const setDisabled = (action, disabled) => {
    const el = $(`#itunes-menubar [data-menu-action="${action}"]`);
    if (el) el.disabled = Boolean(disabled);
  };

  const v = state.view;
  const tab = state.library.tab;
  const lv = state.library.view;

  setCheck("view-songs", v === "library" && tab === "tracks");
  setCheck("view-albums-grid", v === "library" && tab === "albums" && lv === "grid");
  setCheck("view-albums-list", v === "library" && tab === "albums" && lv === "list");
  setCheck("view-artists", v === "library" && tab === "artists");
  setCheck("view-playlists", v === "library" && tab === "playlists");
  setCheck("view-flow", v === "home");
  setCheck("view-catalogue", v === "search");
  setCheck("view-downloads", v === "download");
  setCheck("view-sync", v === "sync");

  setCheck("toggle-eq", !$("#eq-panel")?.hidden);
  setCheck("toggle-queue", !$("#queue-panel")?.hidden);
  setCheck("toggle-art", itunesState.artVisible);
  setCheck("toggle-fullscreen", Boolean(player.fullscreen));

  setCheck("ctrl-shuffle", Boolean(player.shuffle));
  setCheck("ctrl-repeat-all", player.repeat === "all");
  setCheck("ctrl-repeat-one", player.repeat === "one");
  setCheck("ctrl-mute", Boolean(player.muted));

  const playLabel = $("#menu-play-label");
  if (playLabel) {
    playLabel.textContent = player.info && !player.audio.paused ? t("Пауза") : t("Слушать");
  }

  const hasSongOrSel = Boolean(player.info || state.library.selected.size || !$("#library-page")?.hidden || (v === "home" && itunesState.cfItems.length));
  setDisabled("song-album", !hasSongOrSel);
  setDisabled("song-lyrics", !player.info);
  setDisabled("ctrl-stop", !player.info);
  setDisabled("deselect-all", !state.library.selected.size);
}

function openItunesMenu(item) {
  const menu = $(".menubar-dropdown", item);
  const btn = $(".menubar-btn", item);
  if (!menu || !btn) return;
  closeItunesMenus();
  syncMenubarState();
  menu.hidden = false;
  btn.setAttribute("aria-expanded", "true");
}

function runItunesMenuAction(action) {
  closeItunesMenus();
  switch (action) {
    case "add-folder":
      $("#library-folder-add")?.click();
      break;
    case "change-music-folder":
      $("#music-folder-change")?.click();
      break;
    case "new-playlist":
      if (state.view !== "library") showView("library");
      $("#playlist-new")?.click();
      break;
    case "import-playlist":
      if (state.view !== "library") showView("library");
      $("#playlist-import")?.click();
      break;
    case "import-links":
      showView("download");
      api().pick_list().then(queueList);
      break;
    case "refresh-library":
      if (state.view === "search") refreshCatalogue();
      else {
        if (state.view !== "library") showView("library");
        loadLibrary();
      }
      break;
    case "tidy-library":
      if (state.view !== "library") showView("library");
      {
        const picked = selectedItems().filter(hasGaps);
        tidyLibrary(picked.length ? picked : state.library.items.filter(hasGaps), { ask: !picked.length });
      }
      break;
    case "open-music-folder":
      api().open_folder(state.settings.folder);
      break;
    case "view-sync":
      showView("sync");
      if (state.devices.open?.kind === "wifi") closeSyncPage();
      break;
    case "open-wifi":
      showView("sync");
      openWifi();
      break;
    case "exit":
      api().window_close();
      break;
    case "paste-link":
      showView("download");
      pasteFromClipboard();
      break;
    case "select-all":
      if (state.view !== "library") showView("library");
      state.library.selected = new Set(state.library.shown);
      renderSelection();
      break;
    case "deselect-all":
      clearSelection();
      break;
    case "find-library":
      if (state.view !== "library") showView("library");
      $("#itunes-search-input")?.focus();
      $("#itunes-search-input")?.select();
      break;
    case "find-catalogue":
      showView("search");
      $("#search-input")?.focus();
      $("#search-input")?.select();
      break;
    case "open-settings":
      toggleSettings();
      break;
    case "song-tags": {
      const targetPath = player.info?.path
        || document.activeElement?.closest(".track-item[data-path], .album-track[data-path]")?.dataset.path;
      if (targetPath) openTagEditor(targetPath);
      else announce(t("Выберите трек или включите воспроизведение"));
      break;
    }
    case "song-album":
      if (state.view === "home" && itunesState.cfItems[itunesState.cfIndex]) {
        toggleCfFlip(itunesState.cfIndex);
      } else if (player.info) {
        openTrackAlbum(player.info);
      } else if (selectedItems().length) {
        if (state.view !== "library") showView("library");
        openAlbum(selectedItems()[0]);
      }
      break;
    case "song-lyrics":
      if (player.info) toggleNowPlaying();
      break;
    case "song-reveal":
      if (player.info?.path) api().open_folder(player.info.path);
      else if (selectedItems().length) api().open_folder(selectedItems()[0].path);
      else api().open_folder(state.settings.folder);
      break;
    case "song-again":
      if (!$("#library-page")?.hidden) $('#album-page [data-page-action="again"]')?.click();
      else if (selectedItems().some(hasMissing)) downloadAgain(selectedItems().filter(hasMissing));
      else downloadAgain(state.library.items.filter(hasMissing));
      break;
    case "song-tidy":
      if (!$("#library-page")?.hidden) $('#album-page [data-page-action="tidy"]')?.click();
      else {
        const picked = selectedItems().filter(hasGaps);
        tidyLibrary(picked.length ? picked : state.library.items.filter(hasGaps), { ask: !picked.length });
      }
      break;
    case "view-songs":
      showView("library");
      chooseLibraryView("tracks");
      syncLibraryTabs();
      break;
    case "view-albums-grid":
      showView("library");
      setLibraryView("grid");
      chooseLibraryView("albums", false);
      syncLibraryTabs();
      break;
    case "view-albums-list":
      showView("library");
      setLibraryView("list");
      chooseLibraryView("albums", false);
      syncLibraryTabs();
      break;
    case "view-artists":
      showView("library");
      chooseLibraryView("artists", false);
      syncLibraryTabs();
      break;
    case "view-playlists":
      showView("library");
      chooseLibraryView("playlists", false);
      syncLibraryTabs();
      break;
    case "view-flow":
      showView("home");
      break;
    case "view-catalogue":
      showView("search");
      break;
    case "view-downloads":
      showView("download");
      break;
    case "toggle-eq":
      toggleEqualizer();
      break;
    case "toggle-queue":
      toggleQueue();
      break;
    case "toggle-art":
      $("#itunes-art-btn")?.click();
      break;
    case "toggle-fullscreen":
      toggleFullscreen();
      break;
    case "ctrl-play":
      if (player.info) togglePlay();
      else if (state.view === "home" && itunesState.cfItems[itunesState.cfIndex]) playItem(itunesState.cfItems[itunesState.cfIndex]);
      else if (state.library.items.length) playItem(state.library.items[0]);
      break;
    case "ctrl-next":
      stepTrack(1);
      break;
    case "ctrl-prev":
      stepTrack(-1);
      break;
    case "ctrl-stop":
      stopPlayer();
      break;
    case "ctrl-shuffle":
      toggleShuffle();
      break;
    case "ctrl-repeat-all":
      player.repeat = player.repeat === "all" ? "off" : "all";
      rememberPlayer({ repeat: player.repeat });
      renderPlayerModes();
      break;
    case "ctrl-repeat-one":
      player.repeat = player.repeat === "one" ? "off" : "one";
      rememberPlayer({ repeat: player.repeat });
      renderPlayerModes();
      break;
    case "ctrl-shuffle-lib":
      shuffleLibrary();
      break;
    case "ctrl-vol-up":
      setVolume(player.volume + 0.05);
      break;
    case "ctrl-vol-down":
      setVolume(player.volume - 0.05);
      break;
    case "ctrl-mute":
      setMuted(!player.muted);
      break;
    case "help-network":
      openSettings("set-advanced");
      requestAnimationFrame(() => checkNetwork());
      break;
    case "help-watch":
      $("#watch-check")?.click();
      break;
    case "help-logs":
      api().open_logs();
      break;
    case "help-report":
      copyReport();
      break;
    case "help-about":
      openSettings("set-about");
      break;
  }
}

function bindItunesMenubar() {
  const bar = $("#itunes-menubar");
  if (!bar) return;

  bar.addEventListener("click", (event) => {
    const actionBtn = event.target.closest("[data-menu-action]");
    if (actionBtn) {
      event.stopPropagation();
      runItunesMenuAction(actionBtn.dataset.menuAction);
      return;
    }
    const topBtn = event.target.closest(".menubar-btn");
    if (!topBtn) return;
    const item = topBtn.closest(".menubar-item");
    const menu = item && $(".menubar-dropdown", item);
    if (!menu) return;
    if (menu.hidden) openItunesMenu(item);
    else closeItunesMenus();
  });

  bar.addEventListener("mouseover", (event) => {
    const anyOpen = Boolean($("#itunes-menubar .menubar-dropdown:not([hidden])"));
    if (!anyOpen) return;
    const item = event.target.closest(".menubar-item");
    if (!item) return;
    const menu = $(".menubar-dropdown", item);
    if (menu && menu.hidden) {
      openItunesMenu(item);
    }
  });

  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest("#itunes-menubar")) {
      closeItunesMenus();
    }
  });

  window.addEventListener("blur", closeItunesMenus);
}

/* ---------- Interactive Bindings ---------- */

function bindItunes() {
  if (itunesState.bound) return;
  itunesState.bound = true;

  bindItunesMenubar();

  // Move playlists box below Devices in Source List after bindLibrarySide has bound its events
  const plBox = $("#side-playlists-box");
  const plSlot = $("#side-playlists-slot");
  if (plBox && plSlot) {
    plSlot.append(plBox);
    plBox.addEventListener("click", (event) => {
      const playlist = event.target.closest("[data-playlist]");
      if (playlist) {
        if (state.view !== "library") showView("library");
        openPlaylist(playlist.dataset.playlist);
        return;
      }
      if (event.target.closest("#side-playlist-new")) {
        if (state.view !== "library") showView("library");
        $("#playlist-new")?.click();
        return;
      }
      if (event.target.closest("[data-side=playlists]")) {
        if (state.view !== "library") showView("library");
        chooseLibraryView("playlists", false);
      }
    });
  }

  // Top View Switcher (Список | Сетка | Cover Flow)
  $("#itunes-view-seg")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-itunes-view]");
    if (!btn) return;
    const mode = btn.dataset.itunesView;
    if (mode === "flow") {
      showView("home");
    } else if (mode === "list") {
      showView("library");
      chooseLibraryView("tracks");
    } else {
      showView("library");
      setLibraryView("grid");
      chooseLibraryView("albums", false);
    }
    syncViewSeg();
  });

  // Library sub-bar tabs
  $("#itunes-lib-tabs")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-lib-tab]");
    if (!btn) return;
    const tab = btn.dataset.libTab;
    if (tab === "albums") setLibraryView("grid");
    chooseLibraryView(tab, false);
    syncLibraryTabs();
  });

  // Tile size slider
  $("#itunes-tile-size")?.addEventListener("input", (event) => {
    const px = `${event.target.value}px`;
    for (const grid of $$("#library-cards, #library-artists, #library-playlists")) {
      grid.style.setProperty("--tile", px);
    }
  });

  // Top-right Search pill
  const searchBox = $("#itunes-search-input");
  searchBox?.addEventListener("input", () => {
    if (state.view === "search") {
      const catInput = $("#search-input");
      if (catInput) {
        catInput.value = searchBox.value;
        catInput.dispatchEvent(new Event("input"));
      }
    } else {
      if (state.view !== "library") showView("library");
      const libFilter = $("#library-filter");
      if (libFilter) {
        libFilter.value = searchBox.value;
        renderLibrary();
      }
    }
  });
  searchBox?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && state.view === "search") {
      runSearch(searchBox.value, true);
    }
  });

  // Column Browser clicks
  $("#itunes-browser")?.addEventListener("click", (event) => {
    const g = event.target.closest("[data-cb-genre]");
    if (g) {
      state.library.genre = g.dataset.cbGenre;
      itunesState.cbArtist = "";
      itunesState.cbAlbum = "";
      renderLibrary();
      return;
    }
    const ar = event.target.closest("[data-cb-artist]");
    if (ar) {
      itunesState.cbArtist = ar.dataset.cbArtist;
      itunesState.cbAlbum = "";
      if (state.library.tab !== "tracks") {
        const libFilter = $("#library-filter");
        if (libFilter) libFilter.value = itunesState.cbArtist ? ar.textContent.trim() : "";
      }
      renderLibrary();
      return;
    }
    const al = event.target.closest("[data-cb-album]");
    if (al) {
      itunesState.cbAlbum = al.dataset.cbAlbum;
      if (state.library.tab !== "tracks") {
        const libFilter = $("#library-filter");
        if (libFilter) libFilter.value = itunesState.cbAlbum ? al.textContent.trim() : "";
      }
      renderLibrary();
    }
  });

  // Cover Flow interactions (iPod-style in-carousel flip & track playback)
  $("#home-cf-stage")?.addEventListener("click", (event) => {
    const item = event.target.closest(".cf-item");
    if (!item) return;
    const idx = Number(item.dataset.index);
    if (event.target.closest(".cf-back-head, .cf-back-close")) {
      event.stopPropagation();
      toggleCfFlip(idx, false);
      return;
    }
    const trackRow = event.target.closest(".cf-track");
    if (trackRow) {
      event.stopPropagation();
      if (trackRow.classList.contains("missing") || !trackRow.dataset.path) return;
      if (player.info && player.info.path === trackRow.dataset.path) {
        togglePlay();
        return;
      }
      const playable = (item._cfTracks || []).filter((t) => t.path && !t.missing);
      if (!playable.length) return;
      rememberTracks(playable);
      const paths = playable.map((t) => t.path);
      const start = Math.max(0, paths.indexOf(trackRow.dataset.path));
      const entry = itemByPath(item.dataset.path);
      if (entry) markSeen(entry);
      playQueue(paths, start, "album", trackArtists(playable));
      return;
    }
    if (idx === itunesState.cfIndex) {
      if (!item.classList.contains("is-flipped")) {
        toggleCfFlip(idx, true);
      }
    } else {
      scheduleCoverFlow(idx);
    }
  });
  for (const btn of $$("[data-cf-step]")) {
    let holdTimer = 0;
    let holdInterval = 0;
    const stopHold = () => {
      clearTimeout(holdTimer);
      clearInterval(holdInterval);
      holdTimer = 0;
      holdInterval = 0;
    };
    btn.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const step = Number(btn.dataset.cfStep);
      scheduleCoverFlow(itunesState.cfIndex + step);
      stopHold();
      holdTimer = setTimeout(() => {
        holdInterval = setInterval(() => scheduleCoverFlow(itunesState.cfIndex + step), 75);
      }, 280);
    });
    btn.addEventListener("pointerup", stopHold);
    btn.addEventListener("pointerleave", stopHold);
    btn.addEventListener("pointercancel", stopHold);
  }
  const cfTrack = $("#home-cf-track");
  const cfScrollWrap = cfTrack?.closest(".cf-scroll");
  let cfDragOffset = null;
  const applyCfPointer = (clientX) => {
    const len = itunesState.cfItems.length;
    if (!cfTrack || len <= 1) return;
    const rect = cfTrack.getBoundingClientRect();
    if (!rect.width) return;
    const wPct = Math.max(10, Math.min(40, (100 / len) * 3));
    const thumbPx = (wPct / 100) * rect.width;
    const travel = Math.max(1, rect.width - thumbPx);
    const leftPx = cfDragOffset !== null
      ? clientX - rect.left - cfDragOffset
      : clientX - rect.left - thumbPx / 2;
    const ratio = Math.max(0, Math.min(1, leftPx / travel));
    scheduleCoverFlow(Math.round(ratio * (len - 1)));
  };
  cfTrack?.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const thumb = $("#home-cf-thumb");
    if (event.target === thumb && thumb) {
      const tRect = thumb.getBoundingClientRect();
      cfDragOffset = event.clientX - tRect.left;
    } else {
      cfDragOffset = null;
    }
    cfScrollWrap?.classList.add("dragging");
    cfTrack.setPointerCapture(event.pointerId);
    applyCfPointer(event.clientX);
  });
  cfTrack?.addEventListener("pointermove", (event) => {
    if (!cfTrack.hasPointerCapture(event.pointerId)) return;
    applyCfPointer(event.clientX);
  });
  const endCfDrag = (event) => {
    if (cfTrack?.hasPointerCapture(event.pointerId)) {
      cfTrack.releasePointerCapture(event.pointerId);
    }
    cfScrollWrap?.classList.remove("dragging");
    cfDragOffset = null;
  };
  cfTrack?.addEventListener("pointerup", endCfDrag);
  cfTrack?.addEventListener("pointercancel", endCfDrag);
  let wheelLock = 0;
  $("#home-cf")?.addEventListener("wheel", (event) => {
    if (event.target.closest(".cf-back-list")) return;
    event.preventDefault();
    const now = performance.now();
    if (now - wheelLock < 45) return;
    wheelLock = now;
    scheduleCoverFlow(itunesState.cfIndex + ((event.deltaY > 0 || event.deltaX > 0) ? 1 : -1));
  }, { passive: false });
  $("#home-cf-tbody")?.addEventListener("click", (event) => {
    const tr = event.target.closest("tr[data-index]");
    if (!tr) return;
    scheduleCoverFlow(Number(tr.dataset.index));
  });
  $("#home-cf-tbody")?.addEventListener("dblclick", (event) => {
    const tr = event.target.closest("tr[data-index]");
    if (!tr) return;
    toggleCfFlip(Number(tr.dataset.index), true);
  });
  $("#home-cf-full")?.addEventListener("click", () => {
    setCfFullscreen(!document.documentElement.classList.contains("cf-fullscreen"));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.view === "home" && itunesState.cfFlipped) {
      event.preventDefault();
      toggleCfFlip(itunesState.cfIndex, false);
      return;
    }
    if (event.key === "Escape" && document.documentElement.classList.contains("cf-fullscreen")) {
      event.preventDefault();
      setCfFullscreen(false);
      return;
    }
    if (event.key === "Escape") {
      if (!$("#tag-editor")?.hidden) {
        event.preventDefault();
        closeTagEditor();
        return;
      }
      if (!$("#view-settings")?.hidden) {
        event.preventDefault();
        closeSettings();
        return;
      }
      if ($("#itunes-menubar .menubar-dropdown:not([hidden])")) {
        event.preventDefault();
        closeItunesMenus();
        return;
      }
    }
    if (event.ctrlKey && !event.altKey && !event.shiftKey) {
      if (event.key === "," || event.code === "Comma") {
        event.preventDefault();
        runItunesMenuAction("open-settings");
        return;
      }
      if (event.code === "KeyI") {
        event.preventDefault();
        runItunesMenuAction("song-tags");
        return;
      }
      if (event.code === "KeyO") {
        event.preventDefault();
        runItunesMenuAction("add-folder");
        return;
      }
      if (event.code === "KeyN") {
        event.preventDefault();
        runItunesMenuAction("new-playlist");
        return;
      }
    }
    if (event.target instanceof Element && event.target.closest("input, textarea, select")) return;
    if (state.view === "home" && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      scheduleCoverFlow(itunesState.cfIndex + (event.key === "ArrowRight" ? 1 : -1));
    } else if (state.view === "home" && event.key === "Enter" && !(event.target instanceof Element && event.target.closest("button"))) {
      event.preventDefault();
      toggleCfFlip(itunesState.cfIndex);
    }
  });

  // Bottom bar buttons
  $("#itunes-add-pl")?.addEventListener("click", () => {
    showView("library");
    $("#side-playlist-new")?.click();
  });
  $("#itunes-shuffle-btn")?.addEventListener("click", () => $("#player-shuffle")?.click());
  $("#itunes-repeat-btn")?.addEventListener("click", () => $("#player-repeat")?.click());
  $("#itunes-art-btn")?.addEventListener("click", () => {
    itunesState.artVisible = !itunesState.artVisible;
    $("#itunes-art-btn").classList.toggle("on", itunesState.artVisible);
    $("#itunes-artpane").hidden = !itunesState.artVisible;
  });
  $("#itunes-artpane-body")?.addEventListener("click", () => {
    if (player.info) toggleNowPlaying();
  });
  $("#itunes-eq-pill")?.addEventListener("click", () => $("#player-eq")?.click());
  $("#itunes-lyrics-pill")?.addEventListener("click", () => $("#player-lyrics")?.click());
  $("#itunes-queue-pill")?.addEventListener("click", () => $("#player-queue")?.click());

  // Store ".itunes-buy" button on album cards in Catalogue
  $("#view-search")?.addEventListener("click", (event) => {
    const buy = event.target.closest(".itunes-buy");
    if (!buy) return;
    const card = buy.closest(".search-card");
    if (!card || !card._item) return;
    event.stopPropagation();
    const owned = inLibrary(card._item);
    if (owned) {
      openFromSearch(owned);
    } else if (!state.search.queued.has(card._item.link)) {
      queueFromSearch([card._item.link]);
    }
  }, true);

  bindDragAndDrop();

  // Alternating LCD second line
  setInterval(() => {
    itunesState.lcdAlt = !itunesState.lcdAlt;
    if (player.info) {
      const info = player.info;
      const line1 = [info.artists || info.album_artist, info.album].filter(Boolean).join(" — ");
      const line2 = [
        info.album,
        info.year,
        info.format ? t("{format} {bitrate} кбит/с", { format: info.format.toUpperCase(), bitrate: info.bitrate || 320 }) : "",
      ].filter(Boolean).join(" · ");
      $("#lcd-artist").textContent = itunesState.lcdAlt && line2 ? line2 : line1;
    }
  }, 4000);
}

function bindDragAndDrop() {
  const MIME = "application/x-sonicache-drag";
  let payload = null;

  document.addEventListener("dragstart", (event) => {
    const el = event.target instanceof Element ? event.target : null;
    if (!el) return;
    const trackRow = el.closest("#library-tracks .track-item[data-path], .album-track[data-path]");
    const albumEl = el.closest("#library-cards .card[data-path], #library .library-row[data-path], #home-cf-tbody tr[data-path]");
    if (trackRow) {
      const path = trackRow.dataset.path;
      const entry = trackRow.dataset.entry || $("#album-page")?.dataset.path || "";
      payload = { kind: "track", path, entry };
    } else if (albumEl) {
      payload = { kind: "entry", path: albumEl.dataset.path };
    } else {
      payload = null;
      return;
    }
    try {
      event.dataTransfer.setData(MIME, JSON.stringify(payload));
      event.dataTransfer.effectAllowed = "copy";
    } catch {
      // ignore if dataTransfer is unavailable
    }
  });

  document.addEventListener("dragend", () => {
    payload = null;
    for (const node of $$(".drop-target")) node.classList.remove("drop-target");
  });

  const side = $("#side");
  if (!side) return;

  const findDropTarget = (node) => {
    const pl = node.closest("button[data-playlist]");
    if (pl) {
      const id = pl.dataset.playlist;
      const entry = (state.playlists.items || []).find((p) => p.id === id);
      if (entry && !entry.smart) return { type: "playlist", el: pl, id, name: entry.name };
    }
    const dev = node.closest("#sync-devices .side-item[data-device]");
    if (dev) {
      const id = dev.dataset.device;
      const device = (state.devices.items || []).find((d) => d.id === id);
      if (device) return { type: "device", el: dev, id, name: device.name, device };
    }
    return null;
  };

  side.addEventListener("dragover", (event) => {
    if (!payload) return;
    const target = event.target instanceof Element ? findDropTarget(event.target) : null;
    for (const node of $$("#side .drop-target")) {
      if (!target || node !== target.el) node.classList.remove("drop-target");
    }
    if (!target) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    target.el.classList.add("drop-target");
  });

  side.addEventListener("dragleave", (event) => {
    const el = event.target instanceof Element ? event.target.closest(".drop-target") : null;
    if (el && !el.contains(event.relatedTarget)) el.classList.remove("drop-target");
  });

  side.addEventListener("drop", async (event) => {
    const target = event.target instanceof Element ? findDropTarget(event.target) : null;
    for (const node of $$("#side .drop-target")) node.classList.remove("drop-target");
    if (!target) return;
    let data = payload;
    if (!data) {
      try { data = JSON.parse(event.dataTransfer.getData(MIME)); } catch { data = null; }
    }
    payload = null;
    if (!data) return;
    event.preventDefault();

    if (target.type === "playlist") {
      let tracks = [];
      if (data.kind === "track") {
        const found = (state.library.tracks || []).find((tr) => tr.path === data.path)
          || ($("#album-page")?.tracks || []).find((tr) => tr.path === data.path);
        tracks = [found || { path: data.path }];
      } else if (data.kind === "entry") {
        const item = itemByPath(data.path);
        if (item?.album) {
          const album = await api().album(data.path);
          tracks = (album?.tracks || []).filter((tr) => tr.path);
        } else {
          tracks = [{ path: data.path }];
        }
      }
      if (!tracks.length) return;
      const entry = await api().add_to_playlist(target.id, tracks);
      if (entry) {
        state.playlists.stale = true;
        loadPlaylists(true);
        announce(t("Добавлено в «{name}»: {count}", { name: entry.name, count: tracks.length }));
      }
    } else if (target.type === "device") {
      const entryPath = data.kind === "entry" ? data.path : data.entry;
      const item = entryPath ? itemByPath(entryPath) : null;
      if (!item) return;
      const sel = structuredClone(target.device.selection || { all: false, albums: [], playlists: [] });
      if (sel.all) {
        announce(t("На «{name}» уже синхронизируется вся библиотека", { name: target.name }));
        return;
      }
      if (!sel.albums.includes(item.path)) {
        sel.albums.push(item.path);
        await api().save_device(target.id, sel);
        target.device.selection = sel;
        if (openDeviceId() === target.id) {
          state.devices.selection = structuredClone(sel);
          renderDevicePicks();
          previewDevice();
        }
      }
      announce(t("Добавлено на «{name}»: {title}", { name: target.name, title: item.title }));
    }
  });
}

const _origBindUi = bindUi;
bindUi = function () {
  _origBindUi();
  bindItunes();
};
