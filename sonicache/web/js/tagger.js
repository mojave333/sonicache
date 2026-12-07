"use strict";

// Mp3tag-style batch tag editor overlay:
// Left tag panel with <keep> multi-select semantics + cover art controls,
// right track table with inline editing, and converter/action drawers with live preview.

const TAGGER_FIELDS = [
  "title", "artist", "album", "album_artist", "year", "genre",
  "track", "disc", "composer", "comment", "lyrics", "compilation",
];

const TAGGER_TABLE_COLS = [
  { key: "track", cls: "col-num" },
  { key: "disc", cls: "col-disc" },
  { key: "title", cls: "" },
  { key: "artist", cls: "" },
  { key: "album", cls: "" },
  { key: "year", cls: "col-year" },
  { key: "genre", cls: "" },
];

const taggerState = {
  bound: false,
  tracks: [],          // working copies of loaded tracks
  originals: new Map(),// path -> original snapshot
  patches: new Map(),  // path -> { field: value, cover?: {action, path?} }
  selected: new Set(), // selected track paths
  anchor: -1,
  presets: [],
  activeTool: "",
  preview: null,
  previewTimer: 0,
  coverPreviewUrl: new Map(), // path -> temporary preview URL for newly picked cover
};

function bindTagger() {
  if (taggerState.bound) return;
  taggerState.bound = true;
  const modal = $("#tag-editor");
  if (!modal) return;

  $("#tag-editor-close")?.addEventListener("click", closeTagEditor);
  $("#tag-editor-cancel")?.addEventListener("click", closeTagEditor);
  $("#tag-editor-save")?.addEventListener("click", saveTaggerChanges);

  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeTagEditor();
  });
  modal.addEventListener("close", () => {
    taggerState.activeTool = "";
    taggerState.preview = null;
    clearTimeout(taggerState.previewTimer);
  });
  modal.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === "s") {
      event.preventDefault();
      saveTaggerChanges();
    } else if ((event.ctrlKey || event.metaKey) && key === "a" && !event.target.matches("input, textarea, select")) {
      event.preventDefault();
      taggerState.selected = new Set(taggerState.tracks.map((tr) => tr.path));
      renderTaggerSelection();
      renderTaggerPanel();
    }
  });

  // Left panel inputs -> update all selected tracks
  for (const input of $$("[data-tag-field]", modal)) {
    const field = input.dataset.tagField;
    if (input.type === "checkbox") {
      input.addEventListener("change", () => {
        input.indeterminate = false;
        applyFieldToSelected(field, Boolean(input.checked));
      });
    } else {
      input.addEventListener("focus", () => {
        if (input.dataset.keep === "1") {
          input.value = "";
          input.dataset.keep = "0";
          input.placeholder = field === "track" ? "01/12" : field === "disc" ? "1/1" : "";
        }
      });
      input.addEventListener("input", () => {
        input.dataset.keep = "0";
        applyFieldToSelected(field, input.value);
      });
    }
  }

  // Cover controls
  $("#tag-cover-pick")?.addEventListener("click", async () => {
    if (!taggerState.selected.size) return;
    const picked = await api().choose_tag_cover();
    if (!picked) return;
    const url = await api().cover(picked);
    for (const path of taggerState.selected) {
      setTrackPatch(path, "cover", { action: "set", path: picked });
      if (url) taggerState.coverPreviewUrl.set(path, url);
    }
    renderTaggerDirty();
    renderTaggerPanel();
  });

  $("#tag-cover-remove")?.addEventListener("click", () => {
    if (!taggerState.selected.size) return;
    for (const path of taggerState.selected) {
      setTrackPatch(path, "cover", { action: "remove" });
      taggerState.coverPreviewUrl.set(path, "");
    }
    renderTaggerDirty();
    renderTaggerPanel();
  });

  // Toolbar tools
  for (const btn of $$("[data-tagger-tool]", modal)) {
    btn.addEventListener("click", () => {
      const tool = btn.dataset.taggerTool;
      if (taggerState.activeTool === tool) closeTaggerDrawer();
      else openTaggerDrawer(tool);
    });
  }
  $("#tagger-drawer-close")?.addEventListener("click", closeTaggerDrawer);
  $("#tagger-drawer-apply")?.addEventListener("click", applyTaggerDrawer);

  // Select-all checkbox
  $("#tagger-select-all")?.addEventListener("change", (event) => {
    if (event.target.checked) {
      taggerState.selected = new Set(taggerState.tracks.map((tr) => tr.path));
    } else {
      taggerState.selected.clear();
    }
    renderTaggerSelection();
    renderTaggerPanel();
    if (taggerState.activeTool) scheduleTaggerPreview();
  });

  // Table selection & inline editing
  const tbody = $("#tagger-tbody");
  tbody?.addEventListener("click", (event) => {
    if (event.target.matches("input.tagger-inline-input")) return;
    const tr = event.target.closest("tr[data-path]");
    if (!tr) return;
    const path = tr.dataset.path;
    const idx = Number(tr.dataset.index);

    if (event.target.matches("input[type=checkbox]")) {
      if (event.target.checked) taggerState.selected.add(path);
      else taggerState.selected.delete(path);
      taggerState.anchor = idx;
    } else if (event.shiftKey && taggerState.anchor >= 0) {
      const lo = Math.min(taggerState.anchor, idx);
      const hi = Math.max(taggerState.anchor, idx);
      if (!event.ctrlKey && !event.metaKey) taggerState.selected.clear();
      for (let i = lo; i <= hi; i++) taggerState.selected.add(taggerState.tracks[i].path);
    } else if (event.ctrlKey || event.metaKey) {
      if (taggerState.selected.has(path)) taggerState.selected.delete(path);
      else taggerState.selected.add(path);
      taggerState.anchor = idx;
    } else {
      taggerState.selected = new Set([path]);
      taggerState.anchor = idx;
    }
    renderTaggerSelection();
    renderTaggerPanel();
    if (taggerState.activeTool) scheduleTaggerPreview();
  });

  tbody?.addEventListener("dblclick", (event) => {
    const td = event.target.closest("td[data-field]");
    const tr = event.target.closest("tr[data-path]");
    if (!td || !tr || td.querySelector("input")) return;
    startInlineCellEdit(tr.dataset.path, td.dataset.field, td);
  });
}

async function openTagEditor(pathsOrPath) {
  const list = Array.isArray(pathsOrPath) ? pathsOrPath.filter(Boolean) : (pathsOrPath ? [pathsOrPath] : []);
  if (!list.length) {
    announce(t("Выберите альбом или трек"));
    return;
  }
  bindTagger();
  const modal = $("#tag-editor");
  if (!modal) return;

  const res = await api().tagger_load(list);
  if (!res?.ok || !res.tracks?.length) {
    announce(res?.error || t("Аудиофайлы не найдены"));
    return;
  }

  taggerState.tracks = res.tracks.map((tr) => ({ ...tr }));
  taggerState.originals = new Map(res.tracks.map((tr) => [tr.path, { ...tr }]));
  taggerState.patches = new Map();
  taggerState.coverPreviewUrl = new Map();
  taggerState.selected = new Set(res.tracks.map((tr) => tr.path));
  taggerState.anchor = 0;
  taggerState.presets = res.presets || ["%track% - %title%"];
  taggerState.activeTool = "";
  taggerState.preview = null;

  const uniqueAlbums = [...new Set(res.tracks.map((tr) => tr.album).filter(Boolean))];
  $("#tagger-sub").textContent = uniqueAlbums.length === 1
    ? `${uniqueAlbums[0]} · ${res.tracks.length} ${plural(res.tracks.length, "трек", "трека", "треков")}`
    : `${res.tracks.length} ${plural(res.tracks.length, "трек", "трека", "треков")}`;
  $("#tag-editor-error").hidden = true;
  $("#tag-cover-folder").checked = res.tracks.length > 1;
  closeTaggerDrawer();

  renderTaggerTable();
  renderTaggerSelection();
  renderTaggerPanel();
  renderTaggerDirty();

  if (!modal.open) modal.showModal();
}

function closeTagEditor() {
  const modal = $("#tag-editor");
  if (modal?.open) modal.close();
}

function selectedTaggerTracks() {
  return taggerState.tracks.filter((tr) => taggerState.selected.has(tr.path));
}

function setTrackPatch(path, field, value) {
  const tr = taggerState.tracks.find((item) => item.path === path);
  const orig = taggerState.originals.get(path);
  if (!tr || !orig) return;

  if (field !== "cover") tr[field] = value;
  const patch = taggerState.patches.get(path) || {};
  if (field === "cover") {
    patch.cover = value;
  } else if (orig[field] === value) {
    delete patch[field];
  } else {
    patch[field] = value;
  }
  if (Object.keys(patch).length) taggerState.patches.set(path, patch);
  else taggerState.patches.delete(path);
}

function applyFieldToSelected(field, value) {
  for (const path of taggerState.selected) {
    setTrackPatch(path, field, value);
    updateTaggerRowCells(path);
  }
  renderTaggerDirty();
}

function renderTaggerTable() {
  const tbody = $("#tagger-tbody");
  if (!tbody) return;
  const frag = document.createDocumentFragment();
  taggerState.tracks.forEach((tr, idx) => {
    const row = document.createElement("tr");
    row.dataset.path = tr.path;
    row.dataset.index = String(idx);

    const tdChk = document.createElement("td");
    tdChk.className = "col-chk";
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = taggerState.selected.has(tr.path);
    tdChk.append(chk);

    const tdDot = document.createElement("td");
    tdDot.className = "col-dot";

    row.append(tdChk, tdDot);

    for (const col of TAGGER_TABLE_COLS) {
      const td = document.createElement("td");
      td.dataset.field = col.key;
      if (col.cls) td.className = col.cls;
      td.textContent = String(tr[col.key] || "");
      td.title = td.textContent;
      row.append(td);
    }

    const tdFile = document.createElement("td");
    tdFile.className = "col-file dim";
    tdFile.textContent = tr.filename || "";
    tdFile.title = tr.path;
    row.append(tdFile);

    frag.append(row);
  });
  tbody.replaceChildren(frag);
}

function updateTaggerRowCells(path) {
  const tr = taggerState.tracks.find((item) => item.path === path);
  const row = $(`#tagger-tbody tr[data-path="${CSS.escape(path)}"]`);
  if (!tr || !row) return;
  for (const col of TAGGER_TABLE_COLS) {
    const td = $(`td[data-field="${col.key}"]`, row);
    if (td && !td.querySelector("input")) {
      td.textContent = String(tr[col.key] || "");
      td.title = td.textContent;
    }
  }
  const fileCell = $(".col-file", row);
  if (fileCell) {
    fileCell.textContent = tr.filename || "";
    fileCell.title = tr.path;
  }
  row.classList.toggle("is-dirty", taggerState.patches.has(path));
}

function renderTaggerSelection() {
  const total = taggerState.tracks.length;
  const count = taggerState.selected.size;
  const allChk = $("#tagger-select-all");
  if (allChk) {
    allChk.checked = total > 0 && count === total;
    allChk.indeterminate = count > 0 && count < total;
  }
  const badge = $("#tagger-sel-count");
  if (badge) badge.textContent = t("Выбрано {count} из {total}", { count, total });
  for (const row of $$("#tagger-tbody tr[data-path]")) {
    const on = taggerState.selected.has(row.dataset.path);
    row.classList.toggle("sel", on);
    const chk = $("input[type=checkbox]", row);
    if (chk) chk.checked = on;
  }
}

function renderTaggerDirty() {
  const dirtyCount = taggerState.patches.size;
  const badge = $("#tagger-dirty-badge");
  if (badge) badge.hidden = dirtyCount === 0;
  for (const row of $$("#tagger-tbody tr[data-path]")) {
    row.classList.toggle("is-dirty", taggerState.patches.has(row.dataset.path));
  }
}

function renderTaggerPanel() {
  const modal = $("#tag-editor");
  if (!modal) return;
  const picked = selectedTaggerTracks();
  const disabled = picked.length === 0;

  for (const input of $$("[data-tag-field]", modal)) {
    const field = input.dataset.tagField;
    input.disabled = disabled;
    if (disabled) {
      if (input.type === "checkbox") {
        input.checked = false;
        input.indeterminate = false;
      } else {
        input.value = "";
        input.dataset.keep = "0";
      }
      continue;
    }
    if (input.type === "checkbox") {
      const vals = new Set(picked.map((tr) => Boolean(tr[field])));
      if (vals.size === 1) {
        input.indeterminate = false;
        input.checked = [...vals][0];
      } else {
        input.checked = false;
        input.indeterminate = true;
      }
    } else {
      const vals = new Set(picked.map((tr) => String(tr[field] || "")));
      if (vals.size === 1) {
        input.dataset.keep = "0";
        input.value = [...vals][0];
        input.placeholder = field === "track" ? "01/12" : field === "disc" ? "1/1" : "";
      } else {
        input.dataset.keep = "1";
        input.value = "";
        input.placeholder = t("<оставить>");
      }
    }
  }

  // Cover preview & metadata
  const img = $("#tag-cover-img");
  const meta = $("#tagger-cover-meta");
  if (!picked.length) {
    img.hidden = true;
    img.removeAttribute("src");
    meta.textContent = "";
    return;
  }
  const coverSrcs = picked.map((tr) => (
    taggerState.coverPreviewUrl.has(tr.path) ? taggerState.coverPreviewUrl.get(tr.path) : (tr.cover || "")
  ));
  const uniqueSrcs = new Set(coverSrcs);
  const firstSrc = coverSrcs[0];
  if (firstSrc) {
    img.src = firstSrc;
    img.hidden = false;
  } else {
    img.hidden = true;
    img.removeAttribute("src");
  }
  if (uniqueSrcs.size > 1) {
    meta.textContent = t("Разные обложки");
  } else if (!firstSrc) {
    meta.textContent = t("Нет обложки");
  } else {
    const ci = picked[0].cover_info;
    if (ci?.present && ci.width && ci.height && !taggerState.coverPreviewUrl.has(picked[0].path)) {
      meta.textContent = `${ci.width}×${ci.height} · ${formatSize(ci.bytes)}`;
    } else if (taggerState.coverPreviewUrl.has(picked[0].path)) {
      meta.textContent = t("Новая обложка (не сохранена)");
    } else {
      meta.textContent = t("Обложка папки");
    }
  }
}

function startInlineCellEdit(path, field, td) {
  const tr = taggerState.tracks.find((item) => item.path === path);
  if (!tr) return;
  const oldVal = String(tr[field] || "");
  const input = document.createElement("input");
  input.type = "text";
  input.className = "tagger-inline-input";
  input.value = oldVal;
  td.textContent = "";
  td.append(input);
  input.focus();
  input.select();

  const finish = (commit) => {
    const nextVal = commit ? input.value : oldVal;
    input.remove();
    if (commit && nextVal !== oldVal) {
      setTrackPatch(path, field, nextVal);
      renderTaggerDirty();
      renderTaggerPanel();
    }
    updateTaggerRowCells(path);
  };

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      finish(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    } else if (e.key === "Tab") {
      e.preventDefault();
      finish(true);
      const nextTd = e.shiftKey ? td.previousElementSibling : td.nextElementSibling;
      if (nextTd?.dataset.field) startInlineCellEdit(path, nextTd.dataset.field, nextTd);
    }
  });
  input.addEventListener("blur", () => finish(true), { once: true });
}

/* ---------- Converter & Action Drawers ---------- */

function openTaggerDrawer(tool) {
  taggerState.activeTool = tool;
  taggerState.preview = null;
  const drawer = $("#tagger-drawer");
  const controls = $("#tagger-drawer-controls");
  const title = $("#tagger-drawer-title");
  const hint = $("#tagger-drawer-hint");
  const applyBtn = $("#tagger-drawer-apply");
  $("#tagger-drawer-error").hidden = true;

  for (const btn of $$("#tag-editor [data-tagger-tool]")) {
    btn.classList.toggle("on", btn.dataset.taggerTool === tool);
  }

  if (tool === "filename_to_tag") {
    title.textContent = t("Имя файла → Теги");
    hint.textContent = t("Плейсхолдеры: %track%, %title%, %artist%, %album%, %year%, %genre%, %discnumber%, %dummy%");
    applyBtn.textContent = t("Применить к таблице");
    controls.innerHTML = `
      <label class="tagger-ctl"><span>${t("Шаблон")}</span><input id="tg-pattern" type="text" value="%track% - %title%" autocomplete="off"></label>
      <label class="tagger-ctl"><span>${t("Пресет")}</span><select id="tg-preset">${taggerState.presets.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("")}</select></label>`;
    $("#tg-preset")?.addEventListener("change", (e) => {
      $("#tg-pattern").value = e.target.value;
      scheduleTaggerPreview();
    });
    $("#tg-pattern")?.addEventListener("input", scheduleTaggerPreview);
  } else if (tool === "tag_to_filename") {
    title.textContent = t("Теги → Имя файла");
    hint.textContent = t("Переименует файлы на диске (включая .lrc) и обновит плейлисты");
    applyBtn.textContent = t("Переименовать файлы");
    const filePresets = taggerState.presets.filter((p) => !p.includes("\\") && !p.includes("/"));
    controls.innerHTML = `
      <label class="tagger-ctl"><span>${t("Шаблон")}</span><input id="tg-pattern" type="text" value="%track% - %title%" autocomplete="off"></label>
      <label class="tagger-ctl"><span>${t("Пресет")}</span><select id="tg-preset">${filePresets.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("")}</select></label>`;
    $("#tg-preset")?.addEventListener("change", (e) => {
      $("#tg-pattern").value = e.target.value;
      scheduleTaggerPreview();
    });
    $("#tg-pattern")?.addEventListener("input", scheduleTaggerPreview);
  } else if (tool === "autonumber") {
    title.textContent = t("Автонумерация треков");
    hint.textContent = t("Нумерует выбранные треки в текущем порядке таблицы");
    applyBtn.textContent = t("Применить к таблице");
    controls.innerHTML = `
      <label class="tagger-ctl tagger-ctl-sm"><span>${t("Начать с")}</span><input id="tg-start" type="number" min="1" value="1"></label>
      <label class="tagger-check"><input type="checkbox" id="tg-zeros" checked><span>${t("Ведущие нули (01, 02)")}</span></label>
      <label class="tagger-check"><input type="checkbox" id="tg-total" checked><span>${t("Записать общее число (01/12)")}</span></label>
      <label class="tagger-check"><input type="checkbox" id="tg-per-disc" checked><span>${t("Сбрасывать по дискам")}</span></label>`;
    controls.addEventListener("input", scheduleTaggerPreview);
    controls.addEventListener("change", scheduleTaggerPreview);
  } else if (tool === "action") {
    title.textContent = t("Быстрые действия");
    hint.textContent = t("Применяется к выбранным трекам в таблице до нажатия «Сохранить»");
    applyBtn.textContent = t("Применить к таблице");
    controls.innerHTML = `
      <label class="tagger-ctl"><span>${t("Действие")}</span>
        <select id="tg-act-kind">
          <option value="case">${t("Смена регистра")}</option>
          <option value="replace">${t("Поиск и замена")}</option>
          <option value="trim">${t("Убрать лишние пробелы")}</option>
          <option value="strip_fields">${t("Очистить выбранные поля")}</option>
        </select>
      </label>
      <div id="tg-act-sub" class="tagger-act-sub"></div>`;
    $("#tg-act-kind")?.addEventListener("change", () => {
      renderActionSubControls();
      scheduleTaggerPreview();
    });
    renderActionSubControls();
  }

  drawer.hidden = false;
  scheduleTaggerPreview();
}

function renderActionSubControls() {
  const kind = $("#tg-act-kind")?.value || "case";
  const box = $("#tg-act-sub");
  if (!box) return;
  if (kind === "case") {
    box.innerHTML = `
      <label class="tagger-ctl"><span>${t("Регистр")}</span>
        <select id="tg-case-mode">
          <option value="title">Title Case</option>
          <option value="sentence">Sentence case</option>
          <option value="upper">UPPERCASE</option>
          <option value="lower">lowercase</option>
        </select>
      </label>
      <label class="tagger-ctl"><span>${t("Поле")}</span>
        <select id="tg-case-field">
          <option value="title">${t("Название")}</option>
          <option value="artist">${t("Исполнитель")}</option>
          <option value="album">${t("Альбом")}</option>
          <option value="album_artist">${t("Исполнитель альбома")}</option>
          <option value="all">${t("Все текстовые поля")}</option>
        </select>
      </label>`;
  } else if (kind === "replace") {
    box.innerHTML = `
      <label class="tagger-ctl"><span>${t("Найти")}</span><input id="tg-find" type="text" autocomplete="off"></label>
      <label class="tagger-ctl"><span>${t("Заменить на")}</span><input id="tg-repl" type="text" autocomplete="off"></label>
      <label class="tagger-ctl"><span>${t("Поле")}</span>
        <select id="tg-rep-field">
          <option value="all">${t("Все текстовые поля")}</option>
          <option value="title">${t("Название")}</option>
          <option value="artist">${t("Исполнитель")}</option>
          <option value="album">${t("Альбом")}</option>
          <option value="comment">${t("Комментарий")}</option>
        </select>
      </label>
      <label class="tagger-check"><input type="checkbox" id="tg-regex"><span>Regex</span></label>
      <label class="tagger-check"><input type="checkbox" id="tg-cs"><span>${t("Учитывать регистр")}</span></label>`;
  } else if (kind === "trim") {
    box.innerHTML = `<span class="tagger-drawer-hint">${t("Удалит пробелы по краям и двойные пробелы во всех текстовых полях")}</span>`;
  } else if (kind === "strip_fields") {
    box.innerHTML = `
      <label class="tagger-ctl"><span>${t("Очистить поле")}</span>
        <select id="tg-strip-field">
          <option value="comment">${t("Комментарий")}</option>
          <option value="lyrics">${t("Текст песни")}</option>
          <option value="composer">${t("Композитор")}</option>
          <option value="genre">${t("Жанр")}</option>
          <option value="year">${t("Год")}</option>
          <option value="album_artist">${t("Исполнитель альбома")}</option>
          <option value="disc">${t("Диск")}</option>
        </select>
      </label>`;
  }
  box.oninput = scheduleTaggerPreview;
  box.onchange = scheduleTaggerPreview;
}

function closeTaggerDrawer() {
  taggerState.activeTool = "";
  taggerState.preview = null;
  const drawer = $("#tagger-drawer");
  if (drawer) drawer.hidden = true;
  for (const btn of $$("#tag-editor [data-tagger-tool]")) btn.classList.remove("on");
}

function scheduleTaggerPreview() {
  clearTimeout(taggerState.previewTimer);
  taggerState.previewTimer = setTimeout(runTaggerPreview, 120);
}

function collectDrawerParams() {
  const tool = taggerState.activeTool;
  if (tool === "filename_to_tag" || tool === "tag_to_filename") {
    return { pattern: $("#tg-pattern")?.value || "" };
  }
  if (tool === "autonumber") {
    return {
      start: Number($("#tg-start")?.value || 1),
      leading_zeros: Boolean($("#tg-zeros")?.checked),
      save_total: Boolean($("#tg-total")?.checked),
      reset_per_disc: Boolean($("#tg-per-disc")?.checked),
      reset_per_folder: true,
    };
  }
  if (tool === "action") {
    const kind = $("#tg-act-kind")?.value || "case";
    if (kind === "case") {
      const f = $("#tg-case-field")?.value || "title";
      return {
        action: "case",
        mode: $("#tg-case-mode")?.value || "title",
        fields: f === "all" ? ["title", "artist", "album", "album_artist", "genre", "comment", "composer"] : [f],
      };
    }
    if (kind === "replace") {
      return {
        action: "replace",
        find: $("#tg-find")?.value || "",
        replace: $("#tg-repl")?.value || "",
        field: $("#tg-rep-field")?.value || "all",
        regex: Boolean($("#tg-regex")?.checked),
        case_sensitive: Boolean($("#tg-cs")?.checked),
      };
    }
    if (kind === "trim") return { action: "trim" };
    if (kind === "strip_fields") return { action: "strip_fields", fields: [$("#tg-strip-field")?.value || "comment"] };
  }
  return {};
}

async function runTaggerPreview() {
  const tool = taggerState.activeTool;
  if (!tool) return;
  const items = selectedTaggerTracks();
  const err = $("#tagger-drawer-error");
  const wrap = $("#tagger-preview-wrap");
  const tbody = $("#tagger-preview-tbody");
  const applyBtn = $("#tagger-drawer-apply");

  if (!items.length) {
    wrap.hidden = true;
    err.textContent = t("Выберите хотя бы один трек");
    err.hidden = false;
    applyBtn.disabled = true;
    return;
  }

  const params = collectDrawerParams();
  const res = await api().tagger_preview(tool, items, params);
  taggerState.preview = res;

  if (!res?.ok) {
    wrap.hidden = true;
    err.textContent = res?.error || t("Ошибка шаблона");
    err.hidden = false;
    applyBtn.disabled = true;
    return;
  }

  err.hidden = true;
  wrap.hidden = false;
  const rows = (res.rows || []).slice(0, 40);
  tbody.innerHTML = rows.map((row) => {
    const name = escapeHtml((row.old_name || row.path?.split(/[\\/]/).pop() || ""));
    if (tool === "tag_to_filename") {
      const cls = row.collision ? "is-collision" : row.changed ? "is-changed" : "dim";
      const label = row.collision ? `${escapeHtml(row.new_name)} (${escapeHtml(row.error)})` : escapeHtml(row.new_name);
      return `<tr class="${cls}"><td>${name}</td><td>${label}</td></tr>`;
    }
    const pairs = Object.entries(row.fields || {}).map(([k, v]) => `<b>${escapeHtml(k)}:</b> ${escapeHtml(String(v))}`).join(" · ");
    const txt = pairs || `<span class="dim">${t("Без изменений")}</span>`;
    return `<tr><td>${name}</td><td>${txt}</td></tr>`;
  }).join("");

  if (tool === "tag_to_filename") {
    const hasChanges = (res.rows || []).some((r) => r.changed);
    if (res.has_collisions) {
      err.textContent = t("Найдены конфликты имён файлов — уточните шаблон");
      err.hidden = false;
    }
    applyBtn.disabled = Boolean(res.has_collisions) || !hasChanges;
  } else {
    const anyField = (res.rows || []).some((r) => Object.keys(r.fields || {}).length > 0);
    applyBtn.disabled = !anyField;
  }
}

async function applyTaggerDrawer() {
  const tool = taggerState.activeTool;
  const preview = taggerState.preview;
  if (!tool || !preview?.ok) return;

  if (tool === "tag_to_filename") {
    const toRename = (preview.rows || [])
      .filter((r) => r.changed && !r.collision)
      .map((r) => ({ old_path: r.path, new_path: r.new_path }));
    if (!toRename.length) return;

    const btn = $("#tagger-drawer-apply");
    btn.disabled = true;
    const oldPaths = toRename.map((r) => r.old_path);
    const res = await withReleasedAudio(
      oldPaths,
      () => api().tagger_rename(toRename),
      (cur, out) => (out?.renamed || []).find((r) => pathKey(r.old_path) === pathKey(cur))?.new_path || cur,
    );
    btn.disabled = false;

    if (res?.renamed?.length) {
      const map = new Map(res.renamed.map((r) => [r.old_path, r.new_path]));
      for (const tr of taggerState.tracks) {
        const nextPath = map.get(tr.path);
        if (!nextPath) continue;
        const oldPath = tr.path;
        tr.path = nextPath;
        tr.filename = nextPath.split(/[\\/]/).pop() || tr.filename;
        if (taggerState.originals.has(oldPath)) {
          const orig = taggerState.originals.get(oldPath);
          orig.path = nextPath;
          orig.filename = tr.filename;
          taggerState.originals.delete(oldPath);
          taggerState.originals.set(nextPath, orig);
        }
        if (taggerState.patches.has(oldPath)) {
          taggerState.patches.set(nextPath, taggerState.patches.get(oldPath));
          taggerState.patches.delete(oldPath);
        }
        if (taggerState.selected.has(oldPath)) {
          taggerState.selected.delete(oldPath);
          taggerState.selected.add(nextPath);
        }
      }
      renderTaggerTable();
      renderTaggerSelection();
      renderTaggerDirty();
      state.library.stale = true;
      loadLibrary();
      announce(t("Переименовано файлов: {count}", { count: res.renamed.length }));
    }
    if (res?.failed?.length) {
      const err = $("#tagger-drawer-error");
      err.textContent = res.failed.map((f) => `${f.path.split(/[\\/]/).pop()}: ${f.error}`).join("; ");
      err.hidden = false;
    } else {
      closeTaggerDrawer();
    }
    return;
  }

  // Non-rename tools apply changes into the in-editor buffer (undoable until Save)
  for (const row of preview.rows || []) {
    for (const [field, value] of Object.entries(row.fields || {})) {
      setTrackPatch(row.path, field, value);
    }
    updateTaggerRowCells(row.path);
  }
  renderTaggerPanel();
  renderTaggerDirty();
  closeTaggerDrawer();
}

async function saveTaggerChanges() {
  if (!taggerState.patches.size) {
    closeTagEditor();
    return;
  }
  const btn = $("#tag-editor-save");
  const err = $("#tag-editor-error");
  btn.disabled = true;
  err.hidden = true;

  const changes = [...taggerState.patches.entries()].map(([path, patch]) => ({ path, patch }));
  const affectedPaths = changes.map((c) => c.path);
  const updateFolderCover = Boolean($("#tag-cover-folder")?.checked);

  const res = await withReleasedAudio(
    affectedPaths,
    () => api().tagger_save(changes, { update_folder_cover: updateFolderCover }),
  );
  btn.disabled = false;

  if (!res) {
    err.textContent = t("Не удалось сохранить теги");
    err.hidden = false;
    return;
  }

  // Sync currently playing track metadata and lyrics if it was edited
  if (player.info?.path && res.tracks) {
    const curKey = pathKey(player.info.path);
    const savedEntry = Object.entries(res.tracks).find(([p]) => pathKey(p) === curKey);
    if (savedEntry) {
      const saved = savedEntry[1];
      Object.assign(player.info, {
        title: saved.title || player.info.title,
        artists: saved.artist,
        album: saved.album,
        album_artist: saved.album_artist,
        genre: saved.genre,
        year: saved.year,
        cover: saved.cover || player.info.cover,
      });
      renderPlayer();
      if (typeof renderNowPlaying === "function") renderNowPlaying();
      if (typeof loadLyrics === "function") loadLyrics(player.info.path, player.token);
    }
  }

  if (res.failed?.length) {
    // Keep only failed items dirty so user sees what failed
    for (const okPath of res.saved || []) {
      taggerState.patches.delete(okPath);
      if (res.tracks?.[okPath]) taggerState.originals.set(okPath, { ...res.tracks[okPath] });
    }
    renderTaggerDirty();
    err.textContent = res.failed.map((f) => `${f.path.split(/[\\/]/).pop()}: ${f.error}`).join("; ");
    err.hidden = false;
    return;
  }

  const syncedAlbums = res.synced_albums || [];
  closeTagEditor();
  state.library.stale = true;
  state.covers.clear();
  await loadLibrary();

  // Refresh open album page if one is visible
  const top = state.library.pages[state.library.pages.length - 1];
  if (top?.kind === "album" && !$("#library-page")?.hidden) {
    const freshItem = state.library.items.find((it) => it.path === top.item.path) || top.item;
    openAlbum(freshItem);
  }

  if (syncedAlbums.length && typeof syncAlbumsToItunes === "function") {
    showToast(
      t("Теги сохранены ({count})", { count: (res.saved || []).length }),
      t("Обновить в iTunes"),
      () => syncAlbumsToItunes(syncedAlbums, { force: false }),
    );
  } else {
    announce(t("Теги сохранены ({count})", { count: (res.saved || []).length }));
  }
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
