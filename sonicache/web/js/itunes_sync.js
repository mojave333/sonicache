"use strict";

// Selective album synchronization with iTunes / Apple Music:
// tracks backend availability, per-album sync statuses (none / synced / outdated),
// renders badges in library & album page, and handles background progress events.

const itunesSyncState = {
  backend: "none",
  running: false,
  statuses: new Map(), // path -> "none" | "synced" | "outdated"
};

async function refreshItunesStatuses(paths = null) {
  const list = Array.isArray(paths)
    ? paths.filter(Boolean)
    : (state.library.items || []).map((it) => it.path).filter(Boolean);
  try {
    const res = await api().itunes_status(list);
    if (!res) return;
    itunesSyncState.backend = res.backend || "none";
    itunesSyncState.running = Boolean(res.running);
    for (const [p, st] of Object.entries(res.statuses || {})) {
      itunesSyncState.statuses.set(p, st);
    }
    renderItunesLibraryBadges();
    const top = state.library.pages?.[state.library.pages.length - 1];
    if (top?.kind === "album" && top.item?.path) {
      renderAlbumItunesButton(top.item.path);
    }
  } catch (err) {
    console.error(err);
  }
}

function itunesStatusOf(path) {
  return itunesSyncState.statuses.get(path) || "none";
}

function renderItunesLibraryBadges() {
  for (const el of $$("#library .library-row[data-path], #library-cards .card[data-path]")) {
    const path = el.dataset.path;
    const st = itunesStatusOf(path);
    const titleEl = $(".title, .card-title", el);
    if (!titleEl) continue;
    let badge = $(".itunes-sync-badge", titleEl);
    if (st === "none") {
      if (badge) badge.remove();
      continue;
    }
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "itunes-sync-badge";
      titleEl.append(badge);
    }
    badge.classList.toggle("is-synced", st === "synced");
    badge.classList.toggle("is-outdated", st === "outdated");
    badge.textContent = st === "outdated" ? `iTunes · ${t("Изменён")}` : "iTunes ✓";
    badge.title = st === "outdated" ? t("Обновить в iTunes") : t("В iTunes ✓");
  }
}

function renderAlbumItunesButton(albumPath) {
  const btn = $("#album-page [data-page-action='itunes-sync']");
  if (!btn) return;
  if (itunesSyncState.backend === "none") {
    btn.hidden = true;
    return;
  }
  btn.hidden = false;
  btn.disabled = itunesSyncState.running;
  const st = itunesStatusOf(albumPath);
  btn.classList.toggle("is-synced", st === "synced");
  btn.classList.toggle("is-outdated", st === "outdated");
  const label = st === "outdated" ? t("Обновить в iTunes")
    : st === "synced" ? t("В iTunes ✓")
    : t("В iTunes");
  const span = $("span", btn);
  if (span) span.textContent = label;
}

async function onAlbumItunesButtonClick(item) {
  if (!item?.path) return;
  const st = itunesStatusOf(item.path);
  if (st === "synced") {
    const force = await askConfirm(
      t("Обновить принудительно"),
      `${item.title}: ${t("В iTunes ✓")}`,
      t("Обновить принудительно"),
      t("Забыть статус синхронизации"),
    );
    if (force === true) {
      syncAlbumsToItunes([item.path], { force: true });
    } else if (force === false) {
      await api().itunes_forget_album(item.path);
      itunesSyncState.statuses.set(item.path, "none");
      renderAlbumItunesButton(item.path);
      renderItunesLibraryBadges();
      announce(t("Статус iTunes сброшен"));
    }
    return;
  }
  syncAlbumsToItunes([item.path], { force: false });
}

async function syncAlbumsToItunes(paths, { force = false } = {}) {
  const list = [...new Set((paths || []).filter(Boolean))];
  if (!list.length) return;
  if (itunesSyncState.backend === "none") {
    await refreshItunesStatuses(list);
    if (itunesSyncState.backend === "none") {
      announce(t("iTunes или Apple Music не найден на этом компьютере"));
      return;
    }
  }
  if (itunesSyncState.backend === "autoadd") {
    const already = list.some((p) => itunesStatusOf(p) !== "none");
    if (already) {
      const ok = typeof askConfirm === "function"
        ? await askConfirm(
            t("Отправить повторно"),
            t("Apple Music не поддерживает обновление тегов без дублей. Отправить файлы повторно?"),
            t("Отправить повторно"),
          )
        : true;
      if (!ok) return;
    }
  }
  const res = await api().itunes_sync_albums(list, Boolean(force));
  if (!res?.ok) {
    announce(res?.error || t("Синхронизация с iTunes уже выполняется"));
    return;
  }
  itunesSyncState.running = true;
  const top = state.library.pages?.[state.library.pages.length - 1];
  if (top?.kind === "album" && top.item?.path) renderAlbumItunesButton(top.item.path);
}

function handleItunesSyncEvent(event) {
  if (event.state === "running") {
    itunesSyncState.running = true;
    const msg = t("Синхронизация с iTunes: {done} из {total} · {title}", {
      done: (event.done || 0) + 1,
      total: event.total || 1,
      title: event.title || "",
    });
    const footer = $("#itunes-status");
    if (footer) footer.textContent = msg;
    return;
  }
  if (event.state === "done") {
    itunesSyncState.running = false;
    refreshItunesStatuses();
    if (event.failed?.length) {
      const firstErr = event.failed[0]?.error || "";
      announce(`${t("iTunes: ошибок {count}", { count: event.failed.length })}${firstErr ? ` — ${firstErr}` : ""}`);
    } else if ((event.added || 0) + (event.updated || 0) > 0) {
      announce(t("iTunes: добавлено {added}, обновлено {updated}", {
        added: event.added || 0,
        updated: event.updated || 0,
      }));
    } else {
      announce(t("iTunes: уже актуально"));
    }
  }
}

// Lightweight confirm helper using existing #confirm dialog when available
function askConfirm(title, body, okLabel, altCancelLabel = "") {
  const dlg = $("#confirm");
  if (!dlg) return Promise.resolve(window.confirm(body || title));
  return new Promise((resolve) => {
    const tEl = $("#confirm-title");
    const bEl = $("#confirm-body");
    const okBtn = $("#confirm-ok");
    const cancelBtn = $("#confirm-cancel");
    if (tEl) tEl.textContent = title;
    if (bEl) bEl.textContent = body;
    if (okBtn) okBtn.textContent = okLabel || t("Продолжить");
    const origCancel = cancelBtn?.textContent || "";
    if (cancelBtn && altCancelLabel) cancelBtn.textContent = altCancelLabel;

    let decided = null;
    const cleanup = () => {
      okBtn?.removeEventListener("click", onOk);
      cancelBtn?.removeEventListener("click", onCancel);
      dlg.removeEventListener("close", onClose);
      if (cancelBtn && altCancelLabel) cancelBtn.textContent = origCancel;
    };
    const onOk = () => { decided = true; dlg.close(); };
    const onCancel = () => { decided = altCancelLabel ? false : null; dlg.close(); };
    const onClose = () => { cleanup(); resolve(decided); };

    okBtn?.addEventListener("click", onOk);
    cancelBtn?.addEventListener("click", onCancel);
    dlg.addEventListener("close", onClose);
    if (!dlg.open) dlg.showModal();
  });
}
