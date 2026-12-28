/* ============================================================
   Sonicache Mobile · Real Backend Client (Android WebView + Browser)
   Faithful implementation of docs/design/itunes/mobile.html
   Supports RU / EN i18n and automatic landscape Cover Flow
   ============================================================ */
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = s => {
  s = Math.max(0, Math.floor(Number(s) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const pluralRu = (n, one, few, many) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};

/* ============================================================ i18n (RU / EN) */
const I18N = {
  ru: {
    tab_albums: "Альбомы", tab_artists: "Артисты", tab_downloads: "Загрузки", tab_catalogue: "Каталог", tab_more: "Ещё",
    now_playing_btn: "Сейчас<br>играет", now_playing: "Исполняется", back: "Назад",
    on: "ВКЛ", off: "ВЫКЛ", search: "Поиск", clear: "Очистить", close: "Закрыть",
    empty_lib_title: "Медиатека пока пуста",
    empty_lib_desc: "Скачайте альбом по ссылке или найдите его в каталоге Deezer — треки сразу появятся здесь и на устройстве.",
    go_downloads: "Перейти в «Загрузки»",
    no_artists: "Нет артистов", no_artists_desc: "Скачайте музыку во вкладке «Загрузки» или «Каталог».",
    artist: "Артист", released: "Дата выпуска:", min_short: "мин.", music: "Музыка",
    new_download: "Новая загрузка", dl_placeholder: "Ссылка или «Исполнитель – Альбом»",
    format: "Формат", download_btn: "Загрузить",
    dl_services_hint: "Spotify, Apple\u00a0Music, Deezer, YouTube, SoundCloud, Bandcamp, Last.fm или просто название",
    dl_device_hint: "Файлы скачиваются прямо на телефон (yt-dlp + ffmpeg) и попадают в папку Music/Sonicache.",
    downloading: "Загружается", done: "Готово", queued: "В очереди", searching: "Ищем треки…",
    resolving: "Определяем…", interrupted: "Прервано при закрытии приложения", failed_dl: "Не удалось скачать",
    track_of: (cur, tot) => `Трек ${cur} из ${tot}`,
    done_ok: (ok, tot) => `${ok} из ${tot} · готово`,
    done_partial: (ok, tot, fail) => `${ok} из ${tot} · не найдено: ${fail}`,
    nothing_dl_title: "Нечего загружать",
    nothing_dl_msg: "Вставьте ссылку на альбом, плейлист или трек либо введите «Исполнитель – Альбом».",
    cat_placeholder: "Поиск в Deezer (артист, альбом…)",
    cat_albums: "Альбомы", cat_songs: "Песни", cat_artists: "Артисты",
    cat_title: "Каталог Deezer", cat_desc: "Введите имя артиста или название альбома в строке поиска сверху и нажмите Enter.",
    cat_err: "Ошибка поиска", cat_empty: "Ничего не найдено", cat_empty_desc: "Попробуйте другой запрос.",
    cat_no_songs: "Песни не найдены", cat_no_artists: "Артисты не найдены",
    cat_searching: q => `Ищем «${q}» в Deezer…`,
    cat_found: n => `Deezer · найдено ${n}`,
    in_library: "В МЕДИАТЕКЕ", in_queue: "В ОЧЕРЕДИ",
    btn_download: "СКАЧАТЬ", btn_dl_album: "СКАЧАТЬ АЛЬБОМ", btn_dl_song: "СКАЧАТЬ ПЕСНЮ",
    more_songs: "Песни", more_genres: "Жанры", more_storage: "Хранилище", more_settings: "Настройки",
    shuffle: "Перемешать", no_songs: "Песен пока нет", no_genres: "Жанров пока нет", genre: "Жанр",
    on_device: "На этом устройстве", albums_lbl: "Альбомов", songs_lbl: "Песен",
    embedded_ok: "Встроен ✓", not_found: "Не найден", memory: "Память",
    audio: "Аудио", other: "Другое", free: "Свободно",
    rescan: "Обновить медиатеку", rescanning: "Обновление…",
    rescan_done: n => `В медиатеке: ${n} ${pluralRu(n, "альбом", "альбома", "альбомов")}.`,
    tidy_btn: "Дописать теги и обложки", tidy_album_btn: "Дописать теги и обложку",
    tidy_running: (d, t) => `Дописываем теги (${d}/${t})…`,
    tidy_empty: "В медиатеке нет альбомов для обработки.",
    tidy_done: (f, c, l, m, e) => `Обновлено файлов: ${f}, обложек: ${c}, текстов: ${l}.` + (m ? ` Не найдено: ${m}.` : "") + (e ? ` Ошибка: ${e}` : ""),
    sec_playback: "Воспроизведение", gapless: "Без пауз", crossfade: "Плавный переход",
    replaygain: "Ровная громкость", eq: "Эквалайзер",
    sec_downloads: "Загрузки", art_lyrics: "Обложки, тексты", wifi_only: "Только Wi‑Fi",
    proxy_lbl: "Прокси", proxy_ph: "socks5://127.0.0.1:1080 (необязательно)",
    sec_app: "Приложение", language: "Язык", lang_auto: "Системный",
    fmt_hint: "320 кбит/с — по умолчанию. Opus сохраняется так, как его отдаёт YouTube.",
    settings_footer: "Sonicache Mobile для Android<br>Python + yt-dlp + FFmpeg",
    loading_tracks: "Загрузка треков…",
    of: "из",
    albums_count: n => `${n} ${pluralRu(n, "альбом", "альбома", "альбомов")}`,
    artists_count: n => `${n} ${pluralRu(n, "артист", "артиста", "артистов")}`,
    songs_count: n => `${n} ${pluralRu(n, "песня", "песни", "песен")}`,
    gb: "ГБ", mb: "МБ", kb: "КБ",
  },
  en: {
    tab_albums: "Albums", tab_artists: "Artists", tab_downloads: "Downloads", tab_catalogue: "Catalogue", tab_more: "More",
    now_playing_btn: "Now<br>Playing", now_playing: "Now Playing", back: "Back",
    on: "ON", off: "OFF", search: "Search", clear: "Clear", close: "Close",
    empty_lib_title: "Your library is empty",
    empty_lib_desc: "Download an album by link or search the Deezer catalogue — tracks will appear here and on your device.",
    go_downloads: "Go to Downloads",
    no_artists: "No artists", no_artists_desc: "Download music from the Downloads or Catalogue tab.",
    artist: "Artist", released: "Released:", min_short: "min", music: "Music",
    new_download: "New Download", dl_placeholder: "Link or «Artist – Album»",
    format: "Format", download_btn: "Download",
    dl_services_hint: "Spotify, Apple\u00a0Music, Deezer, YouTube, SoundCloud, Bandcamp, Last.fm or a plain name",
    dl_device_hint: "Files download directly on your phone (yt-dlp + ffmpeg) into Music/Sonicache.",
    downloading: "Downloading", done: "Done", queued: "Queued", searching: "Searching tracks…",
    resolving: "Resolving…", interrupted: "Interrupted when app closed", failed_dl: "Download failed",
    track_of: (cur, tot) => `Track ${cur} of ${tot}`,
    done_ok: (ok, tot) => `${ok} of ${tot} · done`,
    done_partial: (ok, tot, fail) => `${ok} of ${tot} · missing: ${fail}`,
    nothing_dl_title: "Nothing to download",
    nothing_dl_msg: "Paste a link to an album, playlist or track, or type «Artist – Album».",
    cat_placeholder: "Search Deezer (artist, album…)",
    cat_albums: "Albums", cat_songs: "Songs", cat_artists: "Artists",
    cat_title: "Deezer Catalogue", cat_desc: "Type an artist or album name in the search bar above and press Enter.",
    cat_err: "Search error", cat_empty: "Nothing found", cat_empty_desc: "Try a different query.",
    cat_no_songs: "No songs found", cat_no_artists: "No artists found",
    cat_searching: q => `Searching Deezer for «${q}»…`,
    cat_found: n => `Deezer · ${n} found`,
    in_library: "IN LIBRARY", in_queue: "QUEUED",
    btn_download: "DOWNLOAD", btn_dl_album: "GET ALBUM", btn_dl_song: "GET SONG",
    more_songs: "Songs", more_genres: "Genres", more_storage: "Storage", more_settings: "Settings",
    shuffle: "Shuffle", no_songs: "No songs yet", no_genres: "No genres yet", genre: "Genre",
    on_device: "On this device", albums_lbl: "Albums", songs_lbl: "Songs",
    embedded_ok: "Built-in ✓", not_found: "Not found", memory: "Storage",
    audio: "Audio", other: "Other", free: "Free",
    rescan: "Rescan Library", rescanning: "Scanning…",
    rescan_done: n => `Library contains ${n} ${n === 1 ? "album" : "albums"}.`,
    tidy_btn: "Fill in tags & covers", tidy_album_btn: "Fill in tags & cover",
    tidy_running: (d, t) => `Filling tags (${d}/${t})…`,
    tidy_empty: "No albums in library to process.",
    tidy_done: (f, c, l, m, e) => `Files updated: ${f}, covers: ${c}, lyrics: ${l}.` + (m ? ` Not found: ${m}.` : "") + (e ? ` Error: ${e}` : ""),
    sec_playback: "Playback", gapless: "Gapless", crossfade: "Crossfade",
    replaygain: "Sound Check", eq: "Equalizer",
    sec_downloads: "Downloads", art_lyrics: "Artwork & Lyrics", wifi_only: "Wi‑Fi Only",
    proxy_lbl: "Proxy", proxy_ph: "socks5://127.0.0.1:1080 (optional)",
    sec_app: "App", language: "Language", lang_auto: "System",
    fmt_hint: "320 kbps is the default. Opus is saved as YouTube streams it.",
    settings_footer: "Sonicache Mobile for Android<br>Python + yt-dlp + FFmpeg",
    loading_tracks: "Loading tracks…",
    of: "of",
    albums_count: n => `${n} ${n === 1 ? "album" : "albums"}`,
    artists_count: n => `${n} ${n === 1 ? "artist" : "artists"}`,
    songs_count: n => `${n} ${n === 1 ? "song" : "songs"}`,
    gb: "GB", mb: "MB", kb: "KB",
  }
};

const FALLBACK_COVER = "data:image/svg+xml," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dfe4eb"/><stop offset="1" stop-color="#aeb8c6"/></linearGradient></defs><rect width="120" height="120" fill="url(#g)"/><path fill="#7c8796" d="M46 84V34l44-10v50a11 9 0 1 1-6-8V40l-32 7v37a11 9 0 1 1-6-8z"/></svg>`
);

/* ============================================================ icons */
const P = {
  play: "M7 4.5v15l13-7.5z",
  pause: "M6 4.5h4.5v15H6zM13.5 4.5H18v15h-4.5z",
  prev: "M4 5.5h2.3v13H4zM6.6 12 13.8 6.6v10.8zM13.6 12l7.2-5.4v10.8z",
  next: "M17.7 5.5H20v13h-2.3zM17.4 12l-7.2-5.4v10.8zM10.4 12 3.2 6.6v10.8z",
  spk: "M3 9h4l5-4v14l-5-4H3zM15 8.6a4.8 4.8 0 0 1 0 6.8l-1.3-1.3a3 3 0 0 0 0-4.2zM17.7 6a8.5 8.5 0 0 1 0 12l-1.3-1.3a6.7 6.7 0 0 0 0-9.4z",
  volLo: "M4 9h4l5-4v14l-5-4H4z",
  rep: "M7 7h10V4l4 4-4 4V9H7a3 3 0 0 0-3 3H2a5 5 0 0 1 5-5zM17 17H7v3l-4-4 4-4v3h10a3 3 0 0 0 3-3h2a5 5 0 0 1-5 5z",
  shf: "M2 6h4c2.5 0 4 1.5 5.5 4l1.5 2.5c1.3 2.2 2.3 3.5 4 3.5h1v-3l4 4-4 4v-3h-1c-2.6 0-4-1.6-5.6-4.2L10 11.4C8.8 9.4 7.7 8 6 8H2zM2 16h4c1 0 1.7-.4 2.4-1.2l1.2 1.8C8.6 17.5 7.5 18 6 18H2zM17 6h1V3l4 4-4 4V8h-1c-1.1 0-2 .5-2.8 1.5L13 7.8C14.1 6.6 15.4 6 17 6z",
  list: "M3 5h3v3H3zM8 5h13v3H8zM3 10.5h3v3H3zM8 10.5h13v3H8zM3 16h3v3H3zM8 16h13v3H8z",
  mag: "M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z",
  larr: "M11 5.5 4.5 12l6.5 6.5 1.5-1.5-4-4H20v-2H8.5l4-4z",
  check: "M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z",
  warn: "M12 2.5 22.5 21h-21zM11 9v6h2V9zm0 8v2h2v-2z",
  note: "M9 18.5V6l11-2.5v12.5a2.8 2.3 0 1 1-1.6-2.1V7.4L10.6 9.1v9.4a2.8 2.3 0 1 1-1.6-2.1z"
};
const ic = (n, c = "") => `<svg class="${c}" viewBox="0 0 24 24"><path d="${P[n]}"/></svg>`;
const SPIN = `<svg class="spin" viewBox="0 0 24 24">${Array.from({ length: 12 }, (_, k) =>
  `<rect x="11" y="1.5" width="2.2" height="6" rx="1.1" transform="rotate(${k * 30} 12 12)" opacity="${((k + 1) / 12).toFixed(2)}"/>`
).join("")}</svg>`;

function gearPath(cx, cy, ro, ri, n, hole) {
  const pt = (a, r) => `${(cx + Math.cos(a) * r).toFixed(2)} ${(cy + Math.sin(a) * r).toFixed(2)}`;
  let d = "";
  const s = Math.PI / n;
  for (let i = 0; i < n; i++) {
    const b = i * 2 * s;
    d += (i ? "L" : "M") + pt(b - s * .42, ro) + "L" + pt(b + s * .42, ro) + "L" + pt(b + s * .68, ri) + "L" + pt(b + s * 1.32, ri);
  }
  return d + `Z M${cx + hole} ${cy}a${hole} ${hole} 0 1 0-${hole * 2} 0a${hole} ${hole} 0 1 0 ${hole * 2} 0z`;
}

const MASKS = {
  albums: `<path fill-rule="evenodd" d="M3 5.5h19v19H3zM12.5 10.2a4.8 4.8 0 1 1 0 9.6 4.8 4.8 0 1 1 0-9.6zM12.5 14a1 1 0 1 0 0 2 1 1 0 1 0 0-2z"/><path d="M23.6 7.5h1.6a.8.8 0 0 1 .8.8v13.4a.8.8 0 0 1-.8.8h-1.6z"/>`,
  artists: `<circle cx="15" cy="9.5" r="5.6"/><path d="M4 27c.4-6.6 5-10.6 11-10.6S25.6 20.4 26 27z"/>`,
  downloads: `<path d="M12 3h6v10h5.5L15 22.5 6.5 13H12z"/><path d="M3 21h3.2v3.6h17.6V21H27v7H3z"/>`,
  catalogue: `<ellipse cx="9" cy="23.6" rx="4" ry="3.2"/><ellipse cx="21.4" cy="20.6" rx="4" ry="3.2"/><path d="M11 23.5V8.2L25.4 5v15.6h-2.1V10.4L13 12.7v10.8z"/>`,
  more: `<circle cx="6" cy="15" r="3.2"/><circle cx="15" cy="15" r="3.2"/><circle cx="24" cy="15" r="3.2"/>`,
  songs: `<ellipse cx="11" cy="22.5" rx="5" ry="4"/><path d="M14.2 22.5V3.5h2.4c.3 3.2 2.2 4.6 4.3 6.2 2.6 2 3.6 4.6 2.3 8.2-.2-3.4-2.6-5.2-6.6-5.6v10.2z"/>`,
  genres: `<path d="M4 17h4.2v10H4zM10.2 9h4.2v18h-4.2zM16.4 13h4.2v14h-4.2zM22.6 4h4.2v23h-4.2z"/>`,
  devices: `<path fill-rule="evenodd" d="M8.5 2h13A2.5 2.5 0 0 1 24 4.5v21a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 6 25.5v-21A2.5 2.5 0 0 1 8.5 2zM9 5v8.5h12V5zM15 15.4a5.3 5.3 0 1 0 0 10.6 5.3 5.3 0 1 0 0-10.6zM15 18.9a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 1 1 0-3.6z"/>`,
  settings: `<path fill-rule="evenodd" d="${gearPath(15, 15, 13, 9.6, 10, 4.2)}"/>`
};
(() => {
  let css = "";
  for (const [k, v] of Object.entries(MASKS)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30">${v}</svg>`;
    css += `.m-${k}{--m:url("data:image/svg+xml,${encodeURIComponent(svg)}")}`;
  }
  const st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);
})();

/* ============================================================ API helpers */
async function apiGet(path) {
  const res = await fetch(path, { cache: "no-store" });
  return res.json();
}
async function apiPost(path, data = {}) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  return res.json();
}

/* ============================================================ Real Audio Player */
class AudioPlayer {
  constructor() {
    this.el = document.getElementById("audio-el");
    this.list = [];
    this.listId = "";
    this.i = -1;
    this.rep = 0;
    this.shf = false;
    this.subs = new Set();
    this.el.volume = window.AndroidAudio ? 1.0 : 0.85;

    this.el.addEventListener("timeupdate", () => this.emit("tick"));
    this.el.addEventListener("play", () => this.emit("state"));
    this.el.addEventListener("pause", () => this.emit("state"));
    this.el.addEventListener("loadedmetadata", () => this.emit("track"));
    this.el.addEventListener("ended", () => {
      if (this.rep === 2) {
        this.el.currentTime = 0;
        this.el.play().catch(() => {});
      } else if (this.rep === 1 || this.i + 1 < this.list.length) {
        this.next();
      } else {
        this.emit("state");
      }
    });
  }
  get cur() { return this.list[this.i] || null; }
  get playing() { return !this.el.paused && !this.el.ended; }
  get pos() { return this.el.currentTime || 0; }
  get dur() { return (isFinite(this.el.duration) && this.el.duration > 0) ? this.el.duration : (this.cur?.duration || 1); }
  get vol() {
    if (window.AndroidAudio) {
      try { return clamp(Number(window.AndroidAudio.getVolume())); } catch (_) {}
    }
    return this.el.volume;
  }
  set vol(v) {
    const c = clamp(v);
    if (window.AndroidAudio) {
      this.el.volume = 1.0;
      try { window.AndroidAudio.setVolume(c); } catch (_) {}
    } else {
      this.el.volume = c;
    }
  }
  on(f) { this.subs.add(f); }
  emit(t) { this.subs.forEach(f => f(t)); }

  load(list, idx, listId = "") {
    if (!list || !list.length) return;
    this.list = list;
    this.listId = listId;
    this.i = clamp(idx, 0, list.length - 1);
    const tr = this.cur;
    this.el.src = tr.audioUrl;
    this.el.play().catch(() => {});
    this.updateMediaSession(tr);
    this.emit("track");
  }
  next() {
    const n = this.list.length;
    if (!n) return;
    if (this.shf && n > 1) {
      let j;
      do j = Math.floor(Math.random() * n); while (j === this.i);
      this.i = j;
    } else {
      this.i = (this.i + 1) % n;
    }
    this.load(this.list, this.i, this.listId);
  }
  prev() {
    if (this.pos > 3) {
      this.el.currentTime = 0;
      this.emit("tick");
      return;
    }
    if (!this.list.length) return;
    this.i = (this.i - 1 + this.list.length) % this.list.length;
    this.load(this.list, this.i, this.listId);
  }
  toggle() {
    if (!this.cur) return;
    if (this.playing) this.el.pause();
    else this.el.play().catch(() => {});
  }
  seek(frac) {
    if (!this.cur) return;
    this.el.currentTime = clamp(frac) * this.dur;
    this.emit("tick");
  }
  updateMediaSession(tr) {
    if (!("mediaSession" in navigator) || !tr) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: tr.title,
        artist: tr.artist,
        album: tr.album,
        artwork: tr.cover ? [{ src: tr.cover, sizes: "512x512" }] : []
      });
      navigator.mediaSession.setActionHandler("play", () => this.el.play().catch(() => {}));
      navigator.mediaSession.setActionHandler("pause", () => this.el.pause());
      navigator.mediaSession.setActionHandler("previoustrack", () => this.prev());
      navigator.mediaSession.setActionHandler("nexttrack", () => this.next());
    } catch (_) {}
  }
}

function slider(el, get, set) {
  const upd = () => {
    const v = clamp(get()) * 100;
    el.querySelector(".f").style.width = v + "%";
    el.querySelector(".k").style.left = v + "%";
  };
  el.addEventListener("pointerdown", e => {
    e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    const mv = ev => {
      const r = el.getBoundingClientRect();
      set(clamp((ev.clientX - r.left) / r.width));
      upd();
    };
    mv(e);
    el.onpointermove = mv;
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
  });
  el.addEventListener("click", e => e.stopPropagation());
  upd();
}

const TAB_KEYS = ["albums", "artists", "downloads", "catalogue", "more"];
const CHOICES = {
  eq: ["Выкл.", "Акустика", "Бас+", "Джаз", "Классика", "Поп", "Рок", "Электроника"],
  bitrate_label: ["MP3 320 кбит/с", "MP3 256 кбит/с", "M4A (AAC)", "Opus"],
  lang: ["auto", "ru", "en"]
};
const LANG_NAMES = { ru: "Русский", en: "English" };
const EQ_EN = {
  "Выкл.": "Off", "Акустика": "Acoustic", "Бас+": "Bass Booster", "Джаз": "Jazz",
  "Классика": "Classical", "Поп": "Pop", "Рок": "Rock", "Электроника": "Electronic"
};
const FMT_EN = {
  "MP3 320 кбит/с": "MP3 320 kbps", "MP3 256 кбит/с": "MP3 256 kbps",
  "M4A (AAC)": "M4A (AAC)", "Opus": "Opus"
};
const detectSystemLang = () => ((navigator.language || (navigator.languages && navigator.languages[0]) || "en").toLowerCase().startsWith("ru") ? "ru" : "en");

/* ============================================================ Mobile App */
class SonicacheMobileApp {
  constructor(root) {
    this.scr = root;
    this.p = new AudioPlayer();
    this.tab = "albums";
    this.st = {};
    this.busy = false;
    this.pend = null;
    this.queued = new Set();
    this.cfDismissedInLandscape = false;

    this.lib = { albums: [], artists: [], genres: [], playlists: [], musicDir: "", ffmpeg: true };
    this.albumsById = {};
    this.trackLists = {};
    this.downloads = [];
    this.set = {
      lang: "auto",
      bitrate_label: "MP3 320 кбит/с",
      format: "mp3",
      gapless: true,
      crossfade: false,
      replaygain: true,
      eq: "Выкл.",
      art_lyrics: true,
      wifi_only: false
    };

    this.scr.innerHTML = `<div class="navbg"></div><div class="views"></div><div class="tabbar"></div>`;
    this.views = $(".views", this.scr);
    this.tb = $(".tabbar", this.scr);
    TAB_KEYS.forEach(k => this.st[k] = []);

    this.scr.addEventListener("click", e => this.click(e));
    this.p.on(kind => this.paintPlayer(kind !== "tick"));

    this.init();
  }

  resolvedLang() {
    if (this.set.lang === "ru" || this.set.lang === "en") return this.set.lang;
    return detectSystemLang();
  }

  langLabel(code) {
    if (code === "auto") return this.tr("lang_auto");
    return LANG_NAMES[code] || this.tr("lang_auto");
  }

  choiceLabel(k, val) {
    if (k === "lang") return this.langLabel(val);
    if (this.resolvedLang() === "en") {
      if (k === "eq") return EQ_EN[val] || val;
      if (k === "bitrate_label") return FMT_EN[val] || val;
    }
    return val;
  }

  dlNote(x) {
    const code = x.note_code || "";
    const n = Math.max(1, Number(x.n) || 1);
    const done = Number(x.done) || 0;
    const ok = Number(x.ok_n ?? done) || 0;
    const fail = Number(x.fail_n) || 0;
    if (code === "searching") return this.tr("searching");
    if (code === "track_progress") return this.tr("track_of", Math.min(n, Math.floor(done) + 1), n);
    if (code === "done_ok") return this.tr("done_ok", ok, n);
    if (code === "done_partial") return this.tr("done_partial", ok, n, fail);
    if (code === "interrupted" || x.note === "Прервано при закрытии приложения") return this.tr("interrupted");
    if (code === "failed" || x.note === "Не удалось скачать") return this.tr("failed_dl");
    if (x.note === "Ищем треки…") return this.tr("searching");
    return x.note || "";
  }

  tr(key, ...args) {
    const dict = I18N[this.resolvedLang()];
    const val = dict[key];
    return typeof val === "function" ? val(...args) : (val ?? key);
  }

  fmtBytes(b) {
    b = Number(b) || 0;
    if (b >= 1024 ** 3) return (b / 1024 ** 3).toFixed(1) + " " + this.tr("gb");
    if (b >= 1024 ** 2) return (b / 1024 ** 2).toFixed(1) + " " + this.tr("mb");
    return Math.max(1, Math.round(b / 1024)) + " " + this.tr("kb");
  }

  npBtn() {
    return `<button class="bb fwd r" data-np${this.p.cur ? "" : ' style="display:none"'}><span>${this.tr("now_playing_btn")}</span></button>`;
  }

  swHtml(k, on) {
    return `<div class="sw${on ? " on" : ""}" data-sw="${k}"><div class="tr"><span class="y">${this.tr("on")}</span><span class="k"></span><span class="n">${this.tr("off")}</span></div></div>`;
  }

  renderTabbar() {
    this.tb.innerHTML = TAB_KEYS.map(
      k => `<div class="tab${k === this.tab ? " on" : ""}" data-tab="${k}"><i class="ic mask m-${k}"></i>${this.tr("tab_" + k)}${k === "downloads" ? '<span class="bdg"></span>' : ""}</div>`
    ).join("");
  }

  async init() {
    const [lib, sets, dls] = await Promise.all([
      apiGet("/api/library").catch(() => this.lib),
      apiGet("/api/settings").catch(() => this.set),
      apiGet("/api/downloads").catch(() => ({ items: [] }))
    ]);
    Object.assign(this.set, sets || {});
    document.documentElement.lang = this.resolvedLang();
    this.applyLibrary(lib);
    this.downloads = (dls && dls.items) || [];
    this.renderTabbar();
    this.switchTab("albums");
    this.renderDownloads();

    setInterval(() => this.pollDownloads(), 1500);

    // Orientation -> automatic Cover Flow
    const mq = window.matchMedia("(orientation: landscape)");
    if (mq.addEventListener) mq.addEventListener("change", () => this.checkOrientation());
    window.addEventListener("resize", () => this.checkOrientation());
    window.addEventListener("orientationchange", () => setTimeout(() => this.checkOrientation(), 120));
    this.checkOrientation();
  }

  applyLanguage(lang) {
    this.set.lang = (lang === "ru" || lang === "en") ? lang : "auto";
    document.documentElement.lang = this.resolvedLang();
    apiPost("/api/settings", { lang: this.set.lang }).catch(() => {});
    // Rebuild all tabs cleanly in the new language and keep user on Settings
    TAB_KEYS.forEach(k => {
      this.st[k].forEach(e => e.el.remove());
      this.st[k] = [];
    });
    this.renderTabbar();
    this.switchTab("more");
    this.push(this.viewSettings(), false);
    this.renderDownloads();
  }

  applyLibrary(lib) {
    if (!lib || !Array.isArray(lib.albums)) return;
    this.lib = lib;
    this.albumsById = {};
    lib.albums.forEach(a => { this.albumsById[a.id] = a; });
  }

  async refreshLibrary() {
    const lib = await apiGet("/api/library?refresh=1").catch(() => null);
    if (lib) {
      this.applyLibrary(lib);
      if (this.tab === "albums" && this.st.albums.length === 1) this.rebuildRoot("albums");
      else if (this.tab === "artists" && this.st.artists.length === 1) this.rebuildRoot("artists");
      this.checkOrientation();
    }
  }

  rebuildRoot(tab) {
    const s = this.st[tab];
    if (!s.length) return;
    const old = s[0];
    const spec = this.makeRootSpec(tab);
    const el = this.build(spec, null);
    old.el.replaceWith(el);
    s[0] = { spec, el };
    this.vis();
  }

  async pollDownloads() {
    const prevPending = this.downloads.filter(x => x.st === "act" || x.st === "q" || x.st === "find").length;
    const res = await apiGet("/api/downloads").catch(() => null);
    if (!res || !Array.isArray(res.items)) return;
    this.downloads = res.items;
    const nowPending = this.downloads.filter(x => x.st === "act" || x.st === "q" || x.st === "find").length;
    this.renderDownloads(nowPending > prevPending);
    this.syncBackgroundService();
    if (prevPending > 0 && nowPending < prevPending) {
      this.refreshLibrary();
    }
  }

  syncBackgroundService() {
    if (!window.AndroidAudio || typeof window.AndroidAudio.setBackgroundActive !== "function") return;
    const activeDl = this.downloads.find(x => x.st === "act" || x.st === "find" || x.st === "q");
    const playing = this.p && this.p.playing && this.p.cur;
    let status = "";
    if (activeDl) {
      const note = this.dlNote(activeDl);
      status = `${activeDl.t || ""}${note ? " · " + note : ""}`.trim();
    } else if (playing) {
      status = `${this.p.cur.artist} — ${this.p.cur.title}`;
    }
    const want = Boolean(activeDl || playing);
    if (this._bgWant === want && this._bgStatus === status) return;
    this._bgWant = want;
    this._bgStatus = status;
    try {
      window.AndroidAudio.setBackgroundActive(want, status);
    } catch (_) {}
  }

  top() {
    const s = this.st[this.tab];
    return s[s.length - 1];
  }

  build(spec, prev) {
    const el = document.createElement("div");
    el.className = "view" + (spec.full ? " full" : "") + (spec.cls ? " " + spec.cls : "");
    let nav = spec.nav;
    if (!nav) {
      let left = spec.left || "";
      if (prev) {
        const lbl = prev.spec.title;
        left = `<button class="bb back" data-back>${esc(lbl.length > 10 ? this.tr("back") : lbl)}</button>`;
      }
      nav = `<div class="nav">${left}<h1>${esc(spec.title)}</h1>${spec.right || ""}</div>`;
    }
    el.innerHTML = nav + `<div class="body${spec.grouped ? " grouped" : ""}">${spec.body}</div>${spec.extra || ""}`;
    spec.mount && spec.mount(el, this);
    return el;
  }

  vis() {
    const t = this.top();
    TAB_KEYS.forEach(k => this.st[k].forEach(e => { e.el.style.visibility = e === t ? "" : "hidden"; }));
  }

  chrome(spec, anim) {
    this.tb.style.transition = anim ? "" : "none";
    this.tb.style.transform = spec.full ? "translateX(-100%)" : "";
  }

  makeRootSpec(k) {
    if (k === "albums") return this.viewAlbums();
    if (k === "artists") return this.viewArtists();
    if (k === "downloads") return this.viewDownloads();
    if (k === "catalogue") return this.viewCatalogue();
    return this.viewMore();
  }

  switchTab(k) {
    if (this.busy) return;
    if (k === this.tab && this.st[k].length > 1) {
      this.home();
      return;
    }
    this.tab = k;
    const s = this.st[k];
    if (!s.length) {
      const spec = this.makeRootSpec(k);
      const ent = { spec, el: this.build(spec, null) };
      s.push(ent);
      this.views.appendChild(ent.el);
    }
    $$(".tab", this.scr).forEach(t => t.classList.toggle("on", t.dataset.tab === k));
    this.chrome(this.top().spec, false);
    this.vis();
    if (k === "downloads") this.renderDownloads();
    this.paintPlayer(true);
  }

  push(spec, anim = true) {
    const s = this.st[this.tab], prev = s[s.length - 1];
    const ent = { spec, el: this.build(spec, prev) };
    s.push(ent);
    this.views.appendChild(ent.el);
    this.chrome(spec, anim);
    this.paintPlayer(true);
    if (!anim || !prev) { this.vis(); return; }
    this.slide(prev.el, ent.el, 1);
  }

  pop() {
    const s = this.st[this.tab];
    if (s.length < 2 || this.busy) return false;
    const cur = s.pop(), top = s[s.length - 1];
    this.chrome(top.spec, true);
    this.slide(cur.el, top.el, -1, () => cur.el.remove());
    this.unhl(top);
    return true;
  }

  home() {
    const s = this.st[this.tab];
    if (s.length < 2 || this.busy) return false;
    const cur = s[s.length - 1];
    s.splice(1).forEach(e => { if (e !== cur) e.el.remove(); });
    const root = s[0];
    this.chrome(root.spec, true);
    this.slide(cur.el, root.el, -1, () => cur.el.remove());
    this.unhl(root);
    return true;
  }

  unhl(ent) {
    if (ent.hl) {
      const h = ent.hl;
      ent.hl = null;
      setTimeout(() => h.classList.remove("hl"), 120);
    }
  }

  slide(oldEl, newEl, dir, after) {
    this.busy = true;
    const on = $(".nav", oldEl), nn = $(".nav", newEl);
    const fade = !on.classList.contains("own") && !nn.classList.contains("own");
    oldEl.style.visibility = newEl.style.visibility = "";
    oldEl.style.transition = newEl.style.transition = "none";
    newEl.style.transform = `translateX(${dir * 100}%)`;
    oldEl.style.transform = "translateX(0)";
    if (fade) { nn.style.transition = "none"; nn.style.opacity = 0; }
    void newEl.offsetWidth;
    oldEl.style.transition = newEl.style.transition = "";
    if (fade) nn.style.transition = "";
    newEl.style.transform = "translateX(0)";
    oldEl.style.transform = `translateX(${-dir * 100}%)`;
    if (fade) { nn.style.opacity = 1; on.style.opacity = 0; }
    setTimeout(() => {
      oldEl.style.transition = newEl.style.transition = on.style.transition = nn.style.transition = "none";
      oldEl.style.visibility = "hidden";
      oldEl.style.transform = newEl.style.transform = on.style.opacity = nn.style.opacity = "";
      void newEl.offsetWidth;
      oldEl.style.transition = newEl.style.transition = on.style.transition = nn.style.transition = "";
      this.busy = false;
      after && after();
    }, 340);
  }

  /* ---------- Views ---------- */
  albumRow(a, sub) {
    const cover = a.cover || FALLBACK_COVER;
    return `<div class="arow" data-push="album:${esc(a.id)}" data-s="${esc((a.title + " " + a.artist).toLowerCase())}" data-l="${esc((a.title[0] || "#").toUpperCase())}"><img src="${esc(cover)}" alt="" onerror="this.src='${FALLBACK_COVER}'"><div class="tx"><b>${esc(a.title)}</b><span>${esc(sub ?? a.artist)}</span></div></div>`;
  }

  songRow(t, lid, k) {
    return `<div class="srow2" data-play="${esc(lid)}:${k}" data-tk="${esc(t.id)}"><div class="tx"><b>${esc(t.title)}</b><span>${esc(t.artist)} — ${esc(t.album)}</span></div><i class="pi">${ic("spk")}</i></div>`;
  }

  viewAlbums() {
    const letters = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z", "#"];
    const albums = this.lib.albums || [];
    const body = albums.length
      ? `<div class="sbar" style="padding-right:24px"><div class="field">${ic("mag")}<input placeholder="${esc(this.tr("search"))}" data-filter></div></div><div class="prow shuf" data-act="shufall" style="padding-right:30px"><span class="nm">${this.tr("shuffle")}</span>${ic("shf")}</div>${albums.map(a => this.albumRow(a)).join("")}<div class="afoot">${this.tr("albums_count", albums.length)}</div>`
      : `<div class="empty-box"><b>${this.tr("empty_lib_title")}</b><p>${this.tr("empty_lib_desc")}</p><button class="cta" data-tab="downloads">${this.tr("go_downloads")}</button></div>`;
    return {
      title: this.tr("tab_albums"),
      left: albums.length ? `<button class="bb l" data-act="cf">Cover</button>` : "",
      right: this.npBtn(),
      body,
      extra: albums.length ? `<div class="idx">${ic("mag")}${letters.map(l => `<span data-ix="${l}">${l}</span>`).join("")}</div>` : "",
      mount(el) {
        const inp = $("[data-filter]", el);
        if (inp) {
          inp.addEventListener("input", () => {
            const q = inp.value.trim().toLowerCase();
            $$(".arow", el).forEach(r => r.style.display = r.dataset.s.includes(q) ? "" : "none");
          });
        }
        const idx = $(".idx", el);
        if (idx) {
          idx.addEventListener("click", e => {
            const b = $(".body", el);
            const s = e.target.closest("[data-ix]");
            if (!s) { b.scrollTop = 0; return; }
            const L = s.dataset.ix;
            const rows = $$(".arow", el);
            const r = L === "#"
              ? rows.find(x => !/[A-Z]/.test(x.dataset.l))
              : rows.find(x => x.dataset.l >= L && /[A-Z]/.test(x.dataset.l));
            if (r) b.scrollTop = r.offsetTop;
          });
        }
      }
    };
  }

  viewArtists() {
    const artists = this.lib.artists || [];
    let html = "", last = "";
    artists.forEach((a, k) => {
      let L = (a.name[0] || "#").toUpperCase();
      if (!/[A-Z]/.test(L)) L = /[А-ЯЁ]/.test(L) ? L : "#";
      if (L !== last) { html += `<div class="sh">${esc(L)}</div>`; last = L; }
      html += `<div class="prow" data-push="artist:${k}"><span class="nm">${esc(a.name)}</span></div>`;
    });
    return {
      title: this.tr("tab_artists"),
      right: this.npBtn(),
      body: artists.length ? html + `<div class="afoot">${this.tr("artists_count", artists.length)}</div>`
        : `<div class="empty-box"><b>${this.tr("no_artists")}</b><p>${this.tr("no_artists_desc")}</p></div>`
    };
  }

  viewArtist(k) {
    const a = this.lib.artists[+k];
    const albs = (a?.albumIds || []).map(id => this.albumsById[id]).filter(Boolean);
    return {
      title: a ? a.name : this.tr("artist"),
      right: this.npBtn(),
      body: albs.map(x => this.albumRow(x, x.year ? String(x.year) : x.genre)).join("")
    };
  }

  async openAlbum(aid) {
    const data = await apiGet(`/api/album?id=${encodeURIComponent(aid)}`).catch(() => ({ tracks: [] }));
    const a = data.album || this.albumsById[aid];
    if (!a) return;
    const tracks = data.tracks || [];
    const lid = "alb:" + aid;
    this.trackLists[lid] = tracks;
    const totalMins = Math.max(1, Math.round(tracks.reduce((s, t) => s + (t.duration || 0), 0) / 60));
    const cover = a.cover || FALLBACK_COVER;
    this.push({
      title: a.title,
      right: this.npBtn(),
      body: `<div class="ahead"><img src="${esc(cover)}" alt="" onerror="this.src='${FALLBACK_COVER}'"><div><b class="aa">${esc(a.artist)}</b><b class="at">${esc(a.title)}</b>${a.year ? `<span>${this.tr("released")} ${a.year}</span>` : ""}<span>${this.tr("songs_count", tracks.length)}, ${totalMins} ${this.tr("min_short")}</span></div></div><div class="tracks">${tracks.map((t, k) => `<div class="trk" data-play="${esc(lid)}:${k}" data-tk="${esc(t.id)}" data-no="${t.no}"><span class="no">${t.no}</span><b>${esc(t.title)}</b><span class="du">${fmt(t.duration)}</span></div>`).join("")}</div><div class="afoot">${esc(a.genre || this.tr("music"))}</div><div class="grp" style="margin:0 12px 20px"><div class="gc center" data-act="tidy" data-aid="${esc(a.id)}">${this.tr("tidy_album_btn")}</div></div>`
    });
  }

  viewNowPlaying() {
    return {
      title: this.tr("now_playing"), full: true, cls: "np",
      nav: `<div class="nav own blk"><button class="bb blk back" data-back>${ic("larr")}</button><div class="np-t"><span data-b="artist"></span><b data-b="title"></b><span data-b="album"></span></div><button class="bb blk r flipb" data-act="flip"><span class="li">${ic("list")}</span><img class="th" data-b="cover" alt=""></button></div>`,
      body: `<div class="np-stage"><div class="np-card">
          <div class="face front"><img data-b="cover" alt="">
            <div class="np-ov"><div class="cnt" data-b="count"></div><div class="row">
              <button class="ic" data-b="rep" data-act="rep">${ic("rep")}<sup>1</sup></button>
              <span class="tm" data-b="cur">0:00</span><div class="sl" data-b="scrub"><i class="f"></i><i class="k"></i></div><span class="tm r" data-b="left">-0:00</span>
              <button class="ic" data-b="shf" data-act="shf">${ic("shf")}</button></div></div></div>
          <div class="face back"><div class="bk-top">${[1, 2, 3, 4, 5].map(n => `<i data-star="${n}"${n <= 4 ? ' class="on"' : ""}>★</i>`).join("")}</div><div class="bk-list"></div></div>
        </div></div>
        <div class="np-ctl"><div class="np-btns"><button class="pb" data-pc="prev">${ic("prev")}</button><button class="pb big" data-pc="pp" data-b="pp">${ic("pause")}</button><button class="pb" data-pc="next">${ic("next")}</button></div>
        <div class="vol">${ic("volLo")}<div class="vsl"><i class="f"></i><i class="k"></i></div>${ic("spk")}</div></div>`,
      mount(el, app) {
        const p = app.p;
        slider($(".sl", el), () => p.pos / p.dur, f => p.seek(f));
        slider($(".vsl", el), () => p.vol, v => { p.vol = v; });
        $(".face.front", el).addEventListener("click", e => { if (!e.target.closest(".np-ov")) el.classList.toggle("ovoff"); });
        $(".bk-top", el).addEventListener("click", e => {
          const s = e.target.closest("[data-star]");
          if (!s) return;
          const n = +s.dataset.star;
          $$("[data-star]", el).forEach(x => x.classList.toggle("on", +x.dataset.star <= n));
        });
        $(".bk-list", el).addEventListener("click", e => {
          const r = e.target.closest("[data-bk]");
          if (r) p.load(p.list, +r.dataset.bk, p.listId);
        });
      }
    };
  }

  viewDownloads() {
    return {
      title: this.tr("tab_downloads"), grouped: true,
      right: `<button class="bb r" data-act="dlclear">${this.tr("clear")}</button>`,
      body: `<div class="gh">${this.tr("new_download")}</div><div class="grp">
          <div class="gc in"><input data-dlin placeholder="${esc(this.tr("dl_placeholder"))}"></div>
          <div class="gc" data-push="choice:bitrate_label"><span class="lb">${this.tr("format")}</span><span class="val" data-val="bitrate_label">${esc(this.choiceLabel("bitrate_label", this.set.bitrate_label))}</span><i class="chev"></i></div>
          <div class="gc center" data-act="dlgo">${this.tr("download_btn")}</div></div>
        <div class="gf small">${this.tr("dl_services_hint")}</div>
        <div class="dl-live"></div>
        <div class="gf">${this.tr("dl_device_hint")}</div>`,
      mount(el, app) {
        $("[data-dlin]", el).addEventListener("keydown", e => { if (e.key === "Enter") app.act("dlgo"); });
      }
    };
  }

  renderDownloads(popBadge = false) {
    const pending = this.downloads.filter(x => x.st === "act" || x.st === "q" || x.st === "find").length;
    const bdg = $('[data-tab="downloads"] .bdg', this.scr);
    if (bdg) {
      bdg.textContent = pending || "";
      if (popBadge && pending) {
        bdg.classList.remove("pop");
        void bdg.offsetWidth;
        bdg.classList.add("pop");
      }
    }
    const box = $(".dl-live", this.scr);
    if (!box) return;
    const live = this.downloads.filter(x => x.st !== "ok" && x.st !== "warn");
    const done = this.downloads.filter(x => x.st === "ok" || x.st === "warn");
    const art = x => x.c ? `<img src="${esc(x.c)}" alt="" onerror="this.src='${FALLBACK_COVER}'">` : `<div class="noart">${ic("note")}</div>`;
    const row = x => {
      const artist = x.a || this.tr("resolving");
      const note = this.dlNote(x);
      if (x.st === "find") return `<div class="gc dl">${art(x)}<div class="dtx"><b>${esc(x.t)}</b><span>${esc(note || this.tr("searching"))}</span></div>${SPIN}</div>`;
      if (x.st === "act") {
        const pct = clamp((Number(x.done) || 0) / Math.max(1, Number(x.n) || 1)) * 100;
        return `<div class="gc dl">${art(x)}<div class="dtx"><b>${esc(x.t)}</b><span>${esc(artist)} · ${esc(x.svc)}</span><div class="pv"><i style="width:${pct.toFixed(1)}%"></i></div><span class="st">${esc(note)}</span></div><button class="xbtn" data-act="dlx" data-id="${esc(x.id)}">×</button></div>`;
      }
      if (x.st === "q") return `<div class="gc dl">${art(x)}<div class="dtx"><b>${esc(x.t)}</b><span>${esc(artist)} · ${esc(x.svc)}</span><div class="pv"><i style="width:0"></i></div><span class="st">${this.tr("queued")}</span></div><button class="xbtn" data-act="dlx" data-id="${esc(x.id)}">×</button></div>`;
      return `<div class="gc dl">${art(x)}<div class="dtx"><b>${esc(x.t)}</b><span>${esc(artist)} · ${esc(x.svc)}</span><span class="st ${x.st}">${esc(note)}</span></div>${ic(x.st === "ok" ? "check" : "warn", "dico " + x.st)}</div>`;
    };
    box.innerHTML =
      (live.length ? `<div class="gh">${this.tr("downloading")}</div><div class="grp">${live.map(row).join("")}</div>` : "") +
      (done.length ? `<div class="gh">${this.tr("done")}</div><div class="grp">${done.map(row).join("")}</div>` : "");
  }

  viewCatalogue() {
    const app = this;
    return {
      title: this.tr("tab_catalogue"), cls: "store",
      nav: `<div class="nav own snav"><div class="field">${ic("mag")}<input placeholder="${esc(this.tr("cat_placeholder"))}" data-q><i class="clr" data-act="clr">×</i></div><div class="seg"><b class="on" data-seg="al">${this.tr("cat_albums")}</b><b data-seg="tr">${this.tr("cat_songs")}</b><b data-seg="ar">${this.tr("cat_artists")}</b></div></div>`,
      body: `<div class="slist"><div class="empty-box"><b>${this.tr("cat_title")}</b><p>${this.tr("cat_desc")}</p></div></div>`,
      mount(el) {
        const list = $(".slist", el);
        const inp = $("[data-q]", el);
        let lastData = { albums: [], tracks: [], artists: [] };

        const draw = seg => {
          if (lastData.error) {
            list.innerHTML = `<div class="empty-box"><b>${app.tr("cat_err")}</b><p>${esc(lastData.error)}</p></div>`;
            return;
          }
          if (seg === "al") {
            const rows = lastData.albums || [];
            list.innerHTML = rows.length
              ? rows.map(a => {
                  const key = "a:" + (a.link || a.title);
                  const btn = a.have
                    ? `<span class="buy have">${app.tr("in_library")}</span>`
                    : app.queued.has(key)
                      ? `<span class="buy q">${app.tr("in_queue")}</span>`
                      : `<button class="buy" data-act="buy" data-kind="al" data-link="${esc(a.link || (a.artist + " - " + a.title))}" data-key="${esc(key)}">${app.tr("btn_download")}</button>`;
                  return `<div class="srow"><img src="${esc(a.cover || FALLBACK_COVER)}" alt="" onerror="this.src='${FALLBACK_COVER}'"><div class="tx"><b>${esc(a.title)}</b><span>${esc(a.artist)}</span><span>${a.year || ""}${a.tracks ? ` · ${app.tr("songs_count", a.tracks)}` : ""}</span></div>${btn}</div>`;
                }).join("") + `<div class="afoot">${app.tr("cat_found", rows.length)}</div>`
              : `<div class="empty-box"><b>${app.tr("cat_empty")}</b><p>${app.tr("cat_empty_desc")}</p></div>`;
          } else if (seg === "tr") {
            const rows = lastData.tracks || [];
            list.innerHTML = rows.length
              ? rows.map((t, k) => {
                  const key = "t:" + (t.link || t.title);
                  const btn = app.queued.has(key)
                    ? `<span class="buy q">${app.tr("in_queue")}</span>`
                    : `<button class="buy" data-act="buy" data-kind="tr" data-link="${esc(t.link || (t.artist + " - " + t.title))}" data-key="${esc(key)}">${app.tr("btn_download")}</button>`;
                  return `<div class="srow song"><span class="no">${k + 1}</span><img src="${esc(t.cover || FALLBACK_COVER)}" alt="" onerror="this.src='${FALLBACK_COVER}'"><div class="tx"><b>${esc(t.title)}</b><span>${esc(t.artist)}${t.duration ? " · " + fmt(t.duration) : ""}</span></div>${btn}</div>`;
                }).join("")
              : `<div class="empty-box"><b>${app.tr("cat_no_songs")}</b></div>`;
          } else {
            const rows = lastData.artists || [];
            list.innerHTML = rows.length
              ? rows.map(ar => `<div class="prow" data-act="searchArtist" data-name="${esc(ar.name)}"><div class="tx"><b style="font-size:16px">${esc(ar.name)}</b><span>${ar.albums ? app.tr("albums_count", ar.albums) : "Deezer"}</span></div><i class="chev"></i></div>`).join("")
              : `<div class="empty-box"><b>${app.tr("cat_no_artists")}</b></div>`;
          }
          $(".body", el).scrollTop = 0;
        };

        const runSearch = async q => {
          q = (q || "").trim();
          if (!q) return;
          list.innerHTML = `<div class="empty-box">${SPIN}<p style="margin-top:10px">${esc(app.tr("cat_searching", q))}</p></div>`;
          lastData = await apiGet(`/api/catalogue/search?q=${encodeURIComponent(q)}`).catch(e => ({ error: String(e) }));
          draw($(".seg b.on", el).dataset.seg);
        };

        el._runSearch = runSearch;
        inp.addEventListener("keydown", e => { if (e.key === "Enter") { inp.blur(); runSearch(inp.value); } });
        $(".seg", el).addEventListener("click", e => {
          const b = e.target.closest("[data-seg]");
          if (!b) return;
          $$(".seg b", el).forEach(x => x.classList.toggle("on", x === b));
          draw(b.dataset.seg);
        });
      }
    };
  }

  viewMore() {
    const row = (k, lbl, m) => `<div class="prow" data-push="${k}"><i class="ic mask m-${m}" style="width:30px;height:30px;flex:none;background:linear-gradient(#8e9db2,#56677f)"></i><span class="nm">${lbl}</span><i class="chev"></i></div>`;
    return {
      title: this.tr("tab_more"),
      right: this.npBtn(),
      body: row("songs", this.tr("more_songs"), "songs") +
        row("genres", this.tr("more_genres"), "genres") +
        row("storage", this.tr("more_storage"), "devices") +
        row("settings", this.tr("more_settings"), "settings")
    };
  }

  async openSongs() {
    const data = await apiGet("/api/songs").catch(() => ({ songs: [] }));
    const songs = data.songs || [];
    this.trackLists["all:songs"] = songs;
    this.push({
      title: this.tr("more_songs"),
      right: this.npBtn(),
      body: songs.length
        ? `<div class="prow shuf" data-shuffle="all:songs"><span class="nm">${this.tr("shuffle")}</span>${ic("shf")}</div>${songs.map((t, j) => this.songRow(t, "all:songs", j)).join("")}`
        : `<div class="empty-box"><b>${this.tr("no_songs")}</b></div>`
    });
  }

  viewGenres() {
    const genres = this.lib.genres || [];
    return {
      title: this.tr("more_genres"),
      right: this.npBtn(),
      body: genres.length
        ? genres.map((g, k) => `<div class="prow" data-push="genre:${k}"><span class="nm">${esc(g.name)}</span><span class="ct">${g.albumIds.length}</span></div>`).join("")
        : `<div class="empty-box"><b>${this.tr("no_genres")}</b></div>`
    };
  }

  viewGenre(k) {
    const g = this.lib.genres[+k];
    const albs = (g?.albumIds || []).map(id => this.albumsById[id]).filter(Boolean);
    return { title: g ? g.name : this.tr("genre"), right: this.npBtn(), body: albs.map(a => this.albumRow(a)).join("") };
  }

  async openStorage() {
    const st = await apiGet("/api/storage").catch(() => ({ total: 1, audio: 0, other: 0, free: 1, albums: 0, songs: 0, musicDir: "", ffmpeg: false }));
    const tot = Math.max(1, st.total);
    const auPct = Math.max(st.audio > 0 ? 3 : 0, (st.audio / tot) * 100);
    const otPct = Math.min(100 - auPct, (st.other / tot) * 100);
    this.push({
      title: this.tr("more_storage"), grouped: true, right: this.npBtn(),
      body: `<div class="gh">${this.tr("on_device")}</div>
        <div class="grp">
          <div class="gc"><span class="lb">${this.tr("albums_lbl")}</span><span class="val">${st.albums}</span></div>
          <div class="gc"><span class="lb">${this.tr("songs_lbl")}</span><span class="val">${st.songs}</span></div>
          <div class="gc"><span class="lb">FFmpeg</span><span class="val">${st.ffmpeg ? this.tr("embedded_ok") : this.tr("not_found")}</span></div>
        </div>
        <div class="gh">${this.tr("memory")} · ${this.fmtBytes(st.total)}</div>
        <div class="cap"><div class="capbar"><i class="c-au" style="width:${auPct.toFixed(1)}%"></i><i class="c-ot" style="width:${otPct.toFixed(1)}%"></i></div>
          <div class="leg"><span><i class="c-au"></i>${this.tr("audio")} <em>${this.fmtBytes(st.audio)}</em></span><span><i class="c-ot"></i>${this.tr("other")} <em>${this.fmtBytes(st.other)}</em></span><span><i class="fr"></i>${this.tr("free")} <em>${this.fmtBytes(st.free)}</em></span></div></div>
        <div class="grp"><div class="gc center" data-act="rescan">${this.tr("rescan")}</div><div class="gc center" data-act="tidy">${this.tr("tidy_btn")}</div></div>
        <div class="gf small">${esc(st.musicDir)}</div>`
    });
  }

  viewSettings() {
    const s = this.set;
    const sw = (k, l) => `<div class="gc"><span class="lb">${l}</span>${this.swHtml(k, s[k])}</div>`;
    const ch = (k, l) => `<div class="gc" data-push="choice:${k}"><span class="lb">${l}</span><span class="val" data-val="${k}">${esc(this.choiceLabel(k, s[k]))}</span><i class="chev"></i></div>`;
    return {
      title: this.tr("more_settings"), grouped: true, right: this.npBtn(),
      body: `<div class="gh">${this.tr("sec_app")}</div><div class="grp">${ch("lang", this.tr("language"))}</div>
        <div class="gh">${this.tr("sec_playback")}</div><div class="grp">${sw("gapless", this.tr("gapless"))}${sw("crossfade", this.tr("crossfade"))}${sw("replaygain", this.tr("replaygain"))}${ch("eq", this.tr("eq"))}</div>
        <div class="gh">${this.tr("sec_downloads")}</div><div class="grp">${ch("bitrate_label", this.tr("format"))}${sw("art_lyrics", this.tr("art_lyrics"))}${sw("wifi_only", this.tr("wifi_only"))}<div class="gc in"><input data-proxy value="${esc(s.proxy || "")}" placeholder="${esc(this.tr("proxy_ph"))}"></div></div>
        <div class="gf">${this.tr("settings_footer")}</div>`,
      mount(el, app) {
        const pinp = $("[data-proxy]", el);
        if (pinp) {
          const save = () => {
            const val = pinp.value.trim();
            if (val !== (app.set.proxy || "")) {
              app.set.proxy = val;
              apiPost("/api/settings", { proxy: val }).catch(() => {});
            }
          };
          pinp.addEventListener("change", save);
          pinp.addEventListener("blur", save);
        }
      }
    };
  }

  viewChoice(k) {
    const opts = CHOICES[k] || [];
    const title = k === "eq" ? this.tr("eq") : k === "lang" ? this.tr("language") : this.tr("format");
    return {
      title, grouped: true,
      body: `<div class="grp" style="margin-top:14px">${opts.map(o => {
        const label = this.choiceLabel(k, o);
        return `<div class="gc${o === this.set[k] ? " on" : ""}" data-pick="${esc(o)}"><span class="lb">${esc(label)}</span>${ic("check", "ck")}</div>`;
      }).join("")}</div>${k === "bitrate_label" ? `<div class="gf">${this.tr("fmt_hint")}</div>` : ""}`,
      mount(el, app) {
        $(".grp", el).addEventListener("click", e => {
          const r = e.target.closest("[data-pick]");
          if (!r) return;
          const val = r.dataset.pick;
          if (k === "lang") {
            app.applyLanguage(val);
            return;
          }
          app.set[k] = val;
          apiPost("/api/settings", { [k]: val }).catch(() => {});
          $$(".gc", el).forEach(x => x.classList.toggle("on", x === r));
          $$(`[data-val="${k}"]`, app.scr).forEach(v => v.textContent = app.choiceLabel(k, val));
        });
      }
    };
  }

  paintVolume(v) {
    const pct = clamp(v !== undefined ? v : this.p.vol) * 100;
    $$(".vsl", this.scr).forEach(el => {
      const f = el.querySelector(".f"), k = el.querySelector(".k");
      if (f) f.style.width = pct + "%";
      if (k) k.style.left = pct + "%";
    });
  }

  /* ---------- Player Paint ---------- */
  paintPlayer(full) {
    const t = this.p.cur;
    $$("[data-np]", this.scr).forEach(b => { b.style.display = t ? "" : "none"; });
    this.syncBackgroundService();
    if (!t) return;
    if (full) {
      this.paintVolume();
      const set = (k, v) => $$(`[data-b="${k}"]`, this.scr).forEach(e => e.textContent = v);
      set("title", t.title);
      set("artist", t.artist);
      set("album", t.album);
      set("count", `${this.p.i + 1} ${this.tr("of")} ${this.p.list.length}`);
      const cov = t.cover || FALLBACK_COVER;
      $$('img[data-b="cover"]', this.scr).forEach(e => { if (e.getAttribute("src") !== cov) e.src = cov; });
      $$('[data-b="pp"]', this.scr).forEach(e => e.innerHTML = ic(this.p.playing ? "pause" : "play"));
      $$("[data-tk]", this.scr).forEach(e => {
        const on = e.dataset.tk === t.id;
        e.classList.toggle("cur", on);
        const no = e.querySelector(".no");
        if (no) no.innerHTML = on ? ic("spk") : e.dataset.no;
      });
      $$(".bk-list", this.scr).forEach(b => {
        if (b.dataset.lid !== this.p.listId) {
          b.dataset.lid = this.p.listId;
          b.innerHTML = this.p.list.map((tr, k) => `<div class="bk-row" data-bk="${k}"><span class="no">${k === this.p.i ? ic("spk") : k + 1}</span><span class="n">${esc(tr.title)}</span><span class="du">${fmt(tr.duration)}</span></div>`).join("");
        } else {
          b.querySelectorAll(".bk-row").forEach((r, k) => {
            r.querySelector(".no").innerHTML = k === this.p.i ? ic("spk") : k + 1;
          });
        }
      });
      $$('[data-b="rep"]', this.scr).forEach(e => {
        e.classList.toggle("on", this.p.rep > 0);
        e.classList.toggle("one", this.p.rep === 2);
      });
      $$('[data-b="shf"]', this.scr).forEach(e => e.classList.toggle("on", this.p.shf));
    }
    const dur = this.p.dur;
    const pos = this.p.pos;
    $$('[data-b="cur"]', this.scr).forEach(e => e.textContent = fmt(pos));
    $$('[data-b="left"]', this.scr).forEach(e => e.textContent = "-" + fmt(Math.max(0, dur - pos)));
    const f = clamp(pos / dur) * 100;
    $$('[data-b="scrub"]', this.scr).forEach(e => {
      e.querySelector(".f").style.width = f + "%";
      e.querySelector(".k").style.left = f + "%";
    });
  }

  /* ---------- Events ---------- */
  click(e) {
    if (this.pend && !e.target.closest(".buy.ok")) {
      this.pend.classList.remove("ok");
      this.pend.textContent = this.tr("btn_download");
      this.pend = null;
    }
    const sw = e.target.closest("[data-sw]");
    if (sw) {
      sw.classList.toggle("on");
      const key = sw.dataset.sw;
      this.set[key] = sw.classList.contains("on");
      apiPost("/api/settings", { [key]: this.set[key] }).catch(() => {});
      return;
    }
    const pc = e.target.closest("[data-pc]");
    if (pc) {
      const a = pc.dataset.pc;
      if (a === "pp") this.p.toggle();
      else if (a === "next") this.p.next();
      else if (a === "prev") this.p.prev();
      return;
    }
    const t = e.target.closest("[data-tab],[data-back],[data-push],[data-np],[data-play],[data-shuffle],[data-act]");
    if (!t || this.busy) return;
    const d = t.dataset;
    if (d.tab) return this.switchTab(d.tab);
    if (d.back !== undefined) return this.pop();
    if (d.np !== undefined) return this.push(this.viewNowPlaying());
    if (d.push) {
      const [k, arg] = d.push.split(":");
      t.classList.add("hl");
      this.top().hl = t;
      this.busy = true;
      setTimeout(() => {
        this.busy = false;
        if (k === "album") this.openAlbum(arg);
        else if (k === "artist") this.push(this.viewArtist(arg));
        else if (k === "songs") this.openSongs();
        else if (k === "genres") this.push(this.viewGenres());
        else if (k === "genre") this.push(this.viewGenre(arg));
        else if (k === "storage") this.openStorage();
        else if (k === "settings") this.push(this.viewSettings());
        else if (k === "choice") this.push(this.viewChoice(arg));
      }, 80);
      return;
    }
    if (d.play || d.shuffle) {
      const raw = d.play || (d.shuffle + ":0");
      const lastColon = raw.lastIndexOf(":");
      const lid = raw.slice(0, lastColon);
      const k = +raw.slice(lastColon + 1);
      const list = this.trackLists[lid];
      if (!list || !list.length) return;
      if (d.shuffle) {
        this.p.shf = true;
        this.p.load(list, Math.floor(Math.random() * list.length), lid);
      } else {
        this.p.load(list, k, lid);
      }
      t.classList.add("hl");
      this.top().hl = t;
      this.busy = true;
      setTimeout(() => { this.busy = false; this.push(this.viewNowPlaying()); }, 80);
      return;
    }
    if (d.act) this.act(d.act, t);
  }

  async act(a, t) {
    const view = this.top().el;
    if (a === "flip") view.classList.toggle("flip");
    if (a === "rep") { this.p.rep = (this.p.rep + 1) % 3; this.p.emit("state"); }
    if (a === "shf") { this.p.shf = !this.p.shf; this.p.emit("state"); }
    if (a === "clr") { const i = $("[data-q]", view); if (i) { i.value = ""; i.focus(); } }
    if (a === "cf") { this.cfDismissedInLandscape = false; this.openCoverFlow(); }
    if (a === "shufall") {
      let songs = this.trackLists["all:songs"];
      if (!songs || !songs.length) {
        const data = await apiGet("/api/songs").catch(() => ({ songs: [] }));
        songs = data.songs || [];
        this.trackLists["all:songs"] = songs;
      }
      if (!songs.length) return;
      this.p.shf = true;
      this.p.load(songs, Math.floor(Math.random() * songs.length), "all:songs");
      this.push(this.viewNowPlaying());
      return;
    }
    if (a === "dlx") {
      await apiPost("/api/downloads/cancel", { id: t.dataset.id }).catch(() => {});
      this.pollDownloads();
    }
    if (a === "dlclear") {
      await apiPost("/api/downloads/clear").catch(() => {});
      this.pollDownloads();
    }
    if (a === "dlgo") {
      const inp = $("[data-dlin]", this.scr);
      const v = (inp?.value || "").trim();
      if (!v) {
        this.alert(this.tr("nothing_dl_title"), this.tr("nothing_dl_msg"));
        return;
      }
      inp.value = "";
      inp.blur();
      await this.startDownload(v);
    }
    if (a === "buy") {
      if (!t.classList.contains("ok")) {
        t.classList.add("ok");
        t.textContent = t.dataset.kind === "al" ? this.tr("btn_dl_album") : this.tr("btn_dl_song");
        this.pend = t;
        return;
      }
      this.pend = null;
      const key = t.dataset.key;
      const link = t.dataset.link;
      this.queued.add(key);
      const img = t.closest(".srow")?.querySelector("img");
      const q = document.createElement("span");
      q.className = "buy q";
      q.textContent = this.tr("in_queue");
      t.replaceWith(q);
      if (img) this.fly(img, () => this.startDownload(link));
      else this.startDownload(link);
    }
    if (a === "searchArtist") {
      const name = t.dataset.name;
      const inp = $("[data-q]", view);
      if (inp) inp.value = name;
      $$(".seg b", view).forEach(x => x.classList.toggle("on", x.dataset.seg === "al"));
      if (view._runSearch) view._runSearch(name);
    }
    if (a === "rescan") {
      t.innerHTML = `${SPIN}&nbsp;${this.tr("rescanning")}`;
      await this.refreshLibrary();
      t.textContent = this.tr("rescan");
      this.alert(this.tr("done"), this.tr("rescan_done", this.lib.albums.length));
    }
    if (a === "tidy") {
      const aid = t.dataset.aid || "";
      const origLabel = aid ? this.tr("tidy_album_btn") : this.tr("tidy_btn");
      const res = await apiPost("/api/tidy/start", aid ? { albumId: aid } : {}).catch(() => ({ ok: false }));
      if (!res || !res.ok) {
        this.alert(this.tr("done"), this.tr("tidy_empty"));
        return;
      }
      t.innerHTML = `${SPIN}&nbsp;${this.tr("tidy_running", 0, res.state?.total || 1)}`;
      const waitDone = async () => {
        const st = await apiGet("/api/tidy/status").catch(() => ({ running: false }));
        if (st.running) {
          t.innerHTML = `${SPIN}&nbsp;${this.tr("tidy_running", st.done || 0, st.total || 1)}`;
          setTimeout(waitDone, 900);
          return;
        }
        t.textContent = origLabel;
        await this.refreshLibrary();
        this.alert(this.tr("done"), this.tr("tidy_done", st.files || 0, st.covers || 0, st.lyrics || 0, st.missed || 0, st.lastError || ""));
      };
      setTimeout(waitDone, 700);
    }
  }

  async startDownload(query) {
    await apiPost("/api/downloads/start", { query, format: this.set.bitrate_label }).catch(() => {});
    await this.pollDownloads();
  }

  fly(img, done) {
    const r = img.getBoundingClientRect();
    const tab = $('[data-tab="downloads"] .ic', this.scr)?.getBoundingClientRect();
    if (!tab) { done(); return; }
    const w = r.width, x0 = r.left, y0 = r.top;
    const x1 = tab.left + tab.width / 2 - w / 2, y1 = tab.top + tab.height / 2 - w / 2;
    const c = img.cloneNode();
    c.className = "flyer";
    c.style.width = c.style.height = w + "px";
    document.body.appendChild(c);
    const an = c.animate([
      { transform: `translate(${x0}px,${y0}px) scale(1)` },
      { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 70}px) scale(.75)`, offset: .42 },
      { transform: `translate(${x1}px,${y1}px) scale(.12)`, opacity: .4 }
    ], { duration: 720, easing: "ease-in" });
    an.onfinish = () => { c.remove(); done(); };
  }

  alert(title, msg) {
    const o = document.createElement("div");
    o.className = "al-wrap";
    o.innerHTML = `<div class="al"><b>${esc(title)}</b><p>${esc(msg)}</p><div class="bt"><button>OK</button></div></div>`;
    o.addEventListener("click", e => {
      e.stopPropagation();
      if (e.target.tagName === "BUTTON") {
        o.classList.add("out");
        setTimeout(() => o.remove(), 200);
      }
    });
    document.body.appendChild(o);
  }

  /* ---------- Cover Flow (auto-opens on landscape rotation) ---------- */
  checkOrientation() {
    const isLand = window.matchMedia("(orientation: landscape)").matches || window.innerWidth > window.innerHeight;
    const ov = document.getElementById("cf-overlay");
    if (isLand) {
      if (this.lib.albums.length && ov.hidden && !this.cfDismissedInLandscape) {
        this.openCoverFlow();
      }
    } else {
      this.cfDismissedInLandscape = false;
      if (!ov.hidden) {
        this.closeCoverFlow(false);
      }
    }
  }

  openCoverFlow() {
    const items = this.lib.albums || [];
    if (!items.length) return;
    const ov = document.getElementById("cf-overlay");
    ov.hidden = false;
    let ci = Math.floor(items.length / 2), flip = false;
    ov.innerHTML = `<div class="cf"><button class="cf-close" data-cf-close>✕ ${this.tr("close")}</button><div class="cf-stage">${items.map((a, k) => {
      const cov = a.cover || FALLBACK_COVER;
      return `<div class="cf-it" data-k="${k}"><div class="cf-card"><img src="${esc(cov)}" alt="" draggable="false"><div class="cf-back"><div class="h">${esc(a.title)} — ${esc(a.artist)}</div><div class="cf-tracks" data-aid="${esc(a.id)}"><div class="r"><span>…</span><span>${this.tr("loading_tracks")}</span><span></span></div></div></div></div><img class="cf-ref" src="${esc(cov)}" alt="" draggable="false"></div>`;
    }).join("")}</div><div class="cf-cap"><b></b><span></span></div><button class="cf-i">i</button></div>`;

    const its = $$(".cf-it", ov), cap = $(".cf-cap", ov);
    const loadBack = async k => {
      const a = items[k];
      const box = $(`.cf-tracks[data-aid="${CSS.escape(a.id)}"]`, ov);
      if (!box || box.dataset.loaded) return;
      box.dataset.loaded = "1";
      const data = await apiGet(`/api/album?id=${encodeURIComponent(a.id)}`).catch(() => ({ tracks: [] }));
      const tracks = data.tracks || [];
      this.trackLists["alb:" + a.id] = tracks;
      box.innerHTML = tracks.map((t, j) => `<div class="r" data-cf-play="${esc(a.id)}:${j}"><span>${t.no}</span><span>${esc(t.title)}</span><span>${fmt(t.duration)}</span></div>`).join("");
    };

    const lay = () => {
      its.forEach((el, k) => {
        const d = k - ci, ad = Math.abs(d), sg = Math.sign(d);
        el.style.transform = d
          ? `translate3d(${sg * (112 + (ad - 1) * 34)}px,0,-85px) rotateY(${-sg * 70}deg)`
          : `translate3d(0,0,${flip ? 90 : 30}px)`;
        el.style.opacity = ad > 8 ? 0 : 1;
        el.classList.toggle("flip", !d && flip);
      });
      $("b", cap).textContent = items[ci].title;
      $("span", cap).textContent = items[ci].artist;
      if (flip) loadBack(ci);
    };

    const cf = $(".cf", ov);
    let x0 = null, c0 = 0, moved = false, tgt = null;
    cf.addEventListener("pointerdown", e => {
      if (e.target.closest(".cf-i,.cf-close,[data-cf-play]")) return;
      x0 = e.clientX; c0 = ci; moved = false; tgt = e.target.closest(".cf-it");
      cf.setPointerCapture(e.pointerId);
    });
    cf.addEventListener("pointermove", e => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      if (Math.abs(dx) > 6) moved = true;
      if (!moved) return;
      const n = clamp(Math.round(c0 - dx / 36), 0, items.length - 1);
      if (n !== ci) { ci = n; flip = false; lay(); }
    });
    cf.addEventListener("pointerup", () => {
      if (!moved && tgt) {
        const k = +tgt.dataset.k;
        if (k === ci) flip = !flip;
        else { ci = k; flip = false; }
        lay();
      }
      x0 = null;
    });
    $(".cf-i", ov).addEventListener("click", e => { e.stopPropagation(); flip = !flip; lay(); });
    $("[data-cf-close]", ov).addEventListener("click", () => this.closeCoverFlow(true));
    ov.addEventListener("click", e => {
      const r = e.target.closest("[data-cf-play]");
      if (!r) return;
      const [aid, idx] = r.dataset.cfPlay.split(":");
      const list = this.trackLists["alb:" + aid];
      if (list) {
        this.p.load(list, +idx, "alb:" + aid);
        this.closeCoverFlow(true);
        this.push(this.viewNowPlaying());
      }
    });
    lay();
  }

  closeCoverFlow(userDismissed = false) {
    const ov = document.getElementById("cf-overlay");
    ov.hidden = true;
    ov.innerHTML = "";
    if (userDismissed) this.cfDismissedInLandscape = true;
  }
}

/* ============================================================ Boot + Android hooks */
const mobileApp = new SonicacheMobileApp(document.getElementById("app"));

window.sonicacheBack = () => {
  const ov = document.getElementById("cf-overlay");
  if (!ov.hidden) { mobileApp.closeCoverFlow(true); return true; }
  return mobileApp.pop();
};

window.sonicacheIncomingLink = url => {
  if (!url) return;
  mobileApp.switchTab("downloads");
  const inp = $("[data-dlin]", mobileApp.scr);
  if (inp) inp.value = url;
  mobileApp.startDownload(url);
};

window.sonicacheVolumeChanged = v => {
  mobileApp.paintVolume(v);
};
