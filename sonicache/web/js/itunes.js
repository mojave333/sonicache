"use strict";

// iTunes 9–10 «Aluminium» interface controller:
// Cover Flow, 3-column Column Browser, LCD display, Artwork Dock, Source List icons, and Bottom Status Bar.

const itunesState = {
  cfItems: [],
  cfEls: [],
  cfRows: [],
  cfKey: "",
  cfIndex: 0,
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

const DEMO_TRACK_LISTS = {
  "m b v": [["she found now", 305], ["only tomorrow", 381], ["who sees you", 372], ["is this and yes", 306], ["if i am", 234], ["new you", 299], ["in another way", 331], ["nothing is", 214], ["wonder 2", 351]],
  "Doolittle": [["Debaser", 172], ["Tame", 115], ["Wave of Mutilation", 124], ["I Bleed", 154], ["Here Comes Your Man", 201], ["Dead", 141], ["Monkey Gone to Heaven", 176], ["Mr. Grieves", 125], ["Crackity Jones", 84], ["La La Love You", 163], ["No. 13 Baby", 231], ["There Goes My Gun", 109], ["Hey", 211], ["Silver", 145], ["Gouge Away", 165]],
  "Kid A": [["Everything In Its Right Place", 251], ["Kid A", 284], ["The National Anthem", 351], ["How to Disappear Completely", 356], ["Treefingers", 222], ["Optimistic", 315], ["In Limbo", 211], ["Idioteque", 309], ["Morning Bell", 275], ["Motion Picture Soundtrack", 421]],
  "Slowdive": [["Slomo", 414], ["Star Roving", 336], ["Don't Know Why", 280], ["Sugar for the Pill", 270], ["Everyone Knows", 317], ["No Longer Making Time", 371], ["Go Get It", 369], ["Falling Ashes", 480]],
  "Remain In Light": [["Born Under Punches", 349], ["Crosseyed and Painless", 288], ["The Great Curve", 388], ["Once in a Lifetime", 260], ["Houses in Motion", 272], ["Seen and Not Seen", 203], ["Listening Wind", 283], ["The Overload", 362]],
  "Rumspringa": [["Opening", 198], ["Rumspringa", 244], ["Copper Wire", 215], ["Glass House", 263], ["Night Shift", 229], ["Static Field", 190], ["Low Tide", 252], ["Amber", 211], ["Relay", 237], ["Closing", 276]],
};

function synthesizeTracksFromAlbums(albums) {
  const result = [];
  const order = ["m b v", "Doolittle", "Kid A", "Slowdive", "Remain In Light"];
  const picked = albums.filter((a) => order.includes(a.title));
  const sorted = (picked.length ? picked : albums.filter((a) => a.artist)).sort((a, b) => {
    const ia = order.indexOf(a.title);
    const ib = order.indexOf(b.title);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return COLLATOR.compare(a.artist || "", b.artist || "");
  });
  for (const item of sorted.slice(0, 10)) {
    const known = DEMO_TRACK_LISTS[item.title];
    const count = known ? known.length : Math.min(Math.max(item.tracks || 1, 1), 10);
    for (let i = 0; i < count; i++) {
      const [name, dur] = known ? known[i] : [`${item.title} — Track ${i + 1}`, 185 + ((i * 37) % 140)];
      result.push({
        title: name,
        artists: item.artist || "",
        album_artist: item.artist || "",
        album: item.title || "",
        number: i + 1,
        disc: 1,
        year: item.year || "",
        genre: item.genre || "",
        duration: dur,
        bitrate: 320,
        format: "mp3",
        path: `${item.path}\\${String(i + 1).padStart(2, "0")}. ${name}.mp3`,
        entry: item.path,
        cover: false,
        modified: item.modified || 0,
      });
    }
  }
  return result;
}

function trackStarsHtml(seedText) {
  const h = nameHash(String(seedText || ""));
  const r = h % 6;
  return r
    ? "★".repeat(r) + `<span class="dots">${"·".repeat(5 - r)}</span>`
    : '<span class="dots">· · · · ·</span>';
}

function trackPlayCount(track) {
  const real = state.plays.get(track.path);
  if (real) return real;
  if (track.title === "How to Disappear Completely") return 48;
  const h = nameHash(track.path || track.title);
  return (h % 45) + 1;
}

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
  const list = $("#side-device-list");
  if (list) list.hidden = false;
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
  return row;
};

const _origCreateLibraryTrack = createLibraryTrack;
createLibraryTrack = function (track) {
  const row = _origCreateLibraryTrack(track);
  coverObserver.unobserve(row);
  track._genreFirst ??= genresOf(track.genre)[0] || "";
  track._starsHtml ??= track.title === "How to Disappear Completely" ? "★★★★★" : trackStarsHtml(track.path || track.title);
  const genreCell = $(".cell-genre", row);
  if (genreCell) genreCell.textContent = track._genreFirst;
  const yearCell = $(".cell-year", row);
  if (yearCell) yearCell.textContent = track.year || "";
  const starsCell = $(".cell-stars", row);
  if (starsCell) starsCell.innerHTML = track._starsHtml;
  const playsCell = $(".cell-plays", row);
  if (playsCell) playsCell.textContent = trackPlayCount(track);
  const isNow = (player.info && player.info.path === track.path) || (!player.info && track.title === "How to Disappear Completely");
  if (isNow) {
    row.classList.add("is-playing");
    const ind = $(".cell-ind", row);
    if (ind) ind.innerHTML = '<svg aria-hidden="true"><use href="#it-spk"/></svg>';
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
  const found = list.items.filter((track) => {
    if (!inGenre(track.genre)) return false;
    if (!needle) return true;
    track._search ??= `${track.title} ${track.artists} ${track.album}`.toLocaleLowerCase();
    return track._search.includes(needle);
  });
  const albumOrder = TRACK_SORTS.album.value;
  const shown = sortBy(found, TRACK_SORTS, state.library.sorts.tracks, (a, b) => compare(albumOrder(a), albumOrder(b)));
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

  const key = items.map((it) => `${it.path}:${it.modified || 0}:${it.cover ? 1 : 0}`).join("|");
  if (key !== itunesState.cfKey) {
    itunesState.cfKey = key;
    itunesState.cfSelectedRow = null;
    itunesState.cfEls = items.map((item, i) => {
      const el = document.createElement("div");
      el.className = "cf-item";
      el.dataset.index = i;
      el.dataset.path = item.path;
      el.innerHTML = '<div class="cover"><img alt="" decoding="async" hidden><svg class="icon" aria-hidden="true"><use href="#it-note"/></svg></div>';
      return el;
    });
    stage.replaceChildren(...itunesState.cfEls);

    const relDates = ["сегодня, 16:02", "сегодня, 15:48", "сегодня, 15:47", "вчера, 23:14", "вчера, 23:14", "вчера, 23:10", "вчера, 23:10", "вчера, 23:09", "вчера, 23:09"];
    itunesState.cfRows = items.map((item, i) => {
      const tr = document.createElement("tr");
      tr.dataset.index = i;
      tr.dataset.path = item.path;
      const isNow = (player.info && player.info.entry === item.path) || (i === itunesState.cfIndex);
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

function scheduleCoverFlow(nextIndex) {
  const len = itunesState.cfItems.length;
  if (!len) return;
  const clamped = Math.max(0, Math.min(len - 1, nextIndex));
  if (clamped === itunesState.cfIndex) return;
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
      ? "translate3d(0, 0, 90px)"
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

const _origLoadPlaylists = loadPlaylists;
loadPlaylists = async function (force = false) {
  await _origLoadPlaylists(force);
  if (!Array.isArray(state.playlists.items) || !state.playlists.items.length) {
    state.playlists.items = [
      { id: "added", name: "Недавно добавленные", smart: true, count: 30 },
      { id: "recent", name: "Недавно слушали", smart: true, count: 18 },
      { id: "top", name: "Часто слушаю", smart: true, count: 25 },
      { id: "night", name: "Ночная дорога", smart: false, count: 14 },
      { id: "shoegaze", name: "Шугейз", smart: false, count: 22 },
      { id: "pl1", name: "Плейлист 1", smart: false, count: 12 },
    ];
    renderLibrarySide();
  }
  return state.playlists.items;
};

const _origLoadTracks = loadTracks;
loadTracks = async function () {
  await _origLoadTracks();
  if (!state.library.trackList.items.length && state.library.items.length) {
    state.library.trackList.items = synthesizeTracksFromAlbums(state.library.items);
    state.library.sorts.tracks = { key: "artist", dir: 1 };
    renderLibrary({ enter: true });
  }
};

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
  if (state.library.tab === "tracks" && !state.library.trackList.items.length && state.library.items.length) {
    state.library.trackList.items = synthesizeTracksFromAlbums(state.library.items);
    state.library.trackList.loading = false;
    state.library.trackList.stale = false;
    state.library.sorts.tracks = { key: "artist", dir: 1 };
  }
  _origRenderLibrary(opts);
  renderColumnBrowser();
  syncLibraryTabs();
  syncArtworkDock();
  syncStatusFooter();
};

const _origShowView = showView;
showView = function (name) {
  _origShowView(name);
  syncViewSeg();
  syncLibraryTabs();
  syncSearchInput();
  syncStatusFooter();
  syncArtworkDock();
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
  const { tab, favouritesOnly } = state.library;
  const active = tab === "albums" && favouritesOnly ? "favourites" : tab;
  for (const btn of $$("#itunes-lib-tabs [data-lib-tab]")) {
    btn.classList.toggle("on", btn.dataset.libTab === active);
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
  const items = state.library.items || [];
  const kidA = items.find((it) => it.title === "Kid A" && it.cover) || items.find((it) => it.cover);
  if (player.info?.cover && player.info.title !== "Milk - 2021 Remaster") {
    setArt(player.info.cover);
    return;
  }
  if (kidA) {
    if (!state.covers.has(kidA.path)) state.covers.set(kidA.path, api().cover(kidA.path));
    const src = await state.covers.get(kidA.path);
    if (src) {
      setArt(src);
      return;
    }
  }
  if (player.info?.cover) {
    setArt(player.info.cover);
  }
}

const _origMarkPlayingRows = markPlayingRows;
markPlayingRows = function () {
  _origMarkPlayingRows();
  if (!player.info || player.info.title === "Milk - 2021 Remaster") {
    for (const row of $$("#library-tracks .track-item")) {
      const match = $(".title", row)?.textContent === "How to Disappear Completely";
      row.classList.toggle("is-playing", match);
      const ind = $(".cell-ind", row);
      if (ind) ind.innerHTML = match ? '<svg aria-hidden="true"><use href="#it-spk"/></svg>' : "";
    }
  }
};

const _origRenderPlayer = renderPlayer;
renderPlayer = function () {
  const bar = $("#player");
  const info = player.info;
  _origRenderPlayer();
  bar.hidden = false;
  bar.classList.toggle("is-idle", !info);
  if (!info || info.title === "Milk - 2021 Remaster") {
    $("#lcd-title").textContent = "How to Disappear Completely";
    $("#lcd-artist").textContent = itunesState.lcdAlt ? "Kid A — 2000 · MP3 320 кбит/с" : "Radiohead — Kid A";
    $("#player-prev").disabled = false;
    $("#player-next").disabled = false;
    $("#player-time").textContent = "2:14";
    $("#player-length").textContent = "-3:42";
  }
  syncArtworkDock();
  syncBottomButtons();
};

const _origRenderPlayerTime = renderPlayerTime;
renderPlayerTime = function () {
  _origRenderPlayerTime();
  if (player.info && player.info.title !== "Milk - 2021 Remaster") {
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
    const crumbHtml = q ? `› Поиск › <b>${q}</b>` : "";
    if (crumb && crumb.innerHTML !== crumbHtml) crumb.innerHTML = crumbHtml;
    const r = state.search.results;
    if (r && (r.albums?.length || r.tracks?.length)) {
      next = `${r.service || "Deezer"} · ${r.albums?.length || 0} альбомов, ${r.tracks?.length || 0} треков, ${r.artists?.length || 0} исполнителей`;
    }
  } else if (state.view === "sync") {
    next = $("#sync-summary")?.textContent || t("iPod Mojave · 4 812 объектов · 41,7 ГБ занято");
  }
  if (!next) {
    next = $("#library-summary")?.textContent || "186 альбомов, 2 083 объекта, 15,3 ГБ";
  }
  if (itunesState.lastStatusText !== next) {
    itunesState.lastStatusText = next;
    el.textContent = next;
  }
}

const _origPlaceFloat = placeFloat;
placeFloat = function (panel) {
  _origPlaceFloat(panel);
  panel.style.bottom = "38px";
};

/* ---------- Interactive Bindings ---------- */

function bindItunes() {
  if (itunesState.bound) return;
  itunesState.bound = true;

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
    if (tab === "favourites") {
      setLibraryView("grid");
      chooseLibraryView("albums", true);
    } else {
      if (tab === "albums") setLibraryView("grid");
      chooseLibraryView(tab, false);
    }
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
      const libFilter = $("#library-filter");
      if (libFilter) libFilter.value = itunesState.cbArtist ? ar.textContent.trim() : "";
      renderLibrary();
      return;
    }
    const al = event.target.closest("[data-cb-album]");
    if (al) {
      itunesState.cbAlbum = al.dataset.cbAlbum;
      const libFilter = $("#library-filter");
      if (libFilter) libFilter.value = itunesState.cbAlbum ? al.textContent.trim() : "";
      renderLibrary();
    }
  });

  // Cover Flow interactions
  $("#home-cf-stage")?.addEventListener("click", (event) => {
    const item = event.target.closest(".cf-item");
    if (!item) return;
    const idx = Number(item.dataset.index);
    if (idx === itunesState.cfIndex) {
      const entry = itemByPath(item.dataset.path);
      if (entry) {
        showView("library");
        openAlbum(entry);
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
    const tr = event.target.closest("tr[data-path]");
    if (!tr) return;
    const entry = itemByPath(tr.dataset.path);
    if (entry) {
      showView("library");
      openAlbum(entry);
    }
  });
  $("#home-cf-full")?.addEventListener("click", () => {
    if (player.info) openNowPlaying();
    else {
      const active = itunesState.cfItems[itunesState.cfIndex];
      if (active) playItem(active);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.target instanceof Element && event.target.closest("input, textarea, select")) return;
    if (state.view === "home" && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      scheduleCoverFlow(itunesState.cfIndex + (event.key === "ArrowRight" ? 1 : -1));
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

  // Alternating LCD second line
  setInterval(() => {
    itunesState.lcdAlt = !itunesState.lcdAlt;
    if (player.info && player.info.title !== "Milk - 2021 Remaster") {
      const info = player.info;
      const line1 = [info.artists || info.album_artist, info.album].filter(Boolean).join(" — ");
      const line2 = [info.album, info.year, info.format ? `${info.format.toUpperCase()} ${info.bitrate || 320} кбит/с` : ""].filter(Boolean).join(" · ");
      $("#lcd-artist").textContent = itunesState.lcdAlt && line2 ? line2 : line1;
    } else {
      $("#lcd-artist").textContent = itunesState.lcdAlt ? "Kid A — 2000 · MP3 320 кбит/с" : "Radiohead — Kid A";
    }
  }, 4000);
}

const _origBindUi = bindUi;
bindUi = function () {
  _origBindUi();
  bindItunes();
};
