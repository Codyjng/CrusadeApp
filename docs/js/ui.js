// Small DOM helpers, modal and toast.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  const boolProps = ["checked", "selected", "disabled", "readonly", "multiple", "required", "hidden"];
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === "class") node.className = v;
    else if (k === "html") node.innerHTML = v; // only ever fed our own markup
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "value") node.value = v;
    else if (boolProps.includes(k)) { if (v) node[k] = true; }
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null) continue;
    node.append(c.nodeType ? c : document.createTextNode(c));
  }
  return node;
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function toast(message, kind = "info") {
  const root = $("#toast-root");
  const t = el("div", { class: `toast toast-${kind}` }, message);
  root.append(t);
  setTimeout(() => t.classList.add("show"), 10);
  setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 300); }, 3800);
}

export function openModal(title, contentNode, { wide = false } = {}) {
  const root = $("#modal-root");
  root.innerHTML = "";
  const box = el("div", { class: `modal-box${wide ? " modal-wide" : ""}` },
    el("div", { class: "modal-head" },
      el("h2", {}, title),
      el("button", { class: "icon-btn", "aria-label": "Close", onclick: closeModal }, "✕")),
    el("div", { class: "modal-body" }, contentNode));
  const backdrop = el("div", { class: "modal-backdrop", onclick: (e) => { if (e.target === backdrop) closeModal(); } }, box);
  root.append(backdrop);
  for (const t of box.querySelectorAll("table")) makeSortable(t);
  document.body.classList.add("modal-open");
  escListener = (e) => { if (e.key === "Escape") closeModal(); };
  document.addEventListener("keydown", escListener);
  const focusable = box.querySelector("input, select, textarea, button");
  focusable?.focus();
  return box;
}

let escListener = null;

export function closeModal() {
  $("#modal-root").innerHTML = "";
  document.body.classList.remove("modal-open");
  if (escListener) {
    document.removeEventListener("keydown", escListener);
    escListener = null;
  }
}

// promise-based confirmation for destructive actions; every delete button
// must route through this so the warning is consistent app-wide
// Confirmation popup for destructive actions. opts.overlay renders it as a
// second popup layered on top of the current one (used inside the battle
// form, where openModal would wipe the unsaved form underneath).
export function confirmDelete(message, opts = {}) {
  return new Promise((resolve) => {
    let finish;
    const box = el("div", {},
      el("p", {}, message),
      el("p", { class: "muted" }, "This is permanent and cannot be undone."),
      el("div", { class: "btn-row" },
        el("button", { class: "btn", onclick: () => finish(false) }, "Cancel"),
        el("button", { class: "btn btn-danger", onclick: () => finish(true) }, "Delete")));
    if (opts.overlay) {
      const overlay = el("div", {
        class: "overlay-backdrop",
        onclick: (e) => { if (e.target === overlay) finish(false); },
      },
        el("div", { class: "modal-box" },
          el("div", { class: "modal-head" },
            el("h2", {}, "Confirm deletion"),
            el("button", { class: "icon-btn", "aria-label": "Close", onclick: () => finish(false) }, "✕")),
          el("div", { class: "modal-body" }, box)));
      document.body.append(overlay);
      finish = (ok) => { overlay.remove(); resolve(ok); };
    } else {
      openModal("Confirm deletion", box);
      finish = (ok) => { closeModal(); resolve(ok); };
    }
  });
}

export function confirmModal(message, onYes) {
  confirmDelete(message).then((ok) => { if (ok) onYes(); });
}

export function fmtDate(d) {
  if (!d) return "—";
  return new Date(d + (d.length === 10 ? "T12:00:00" : "")).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

// Click a column title to sort a table by it; click again to flip the
// direction. Numeric sort when every value in the column parses as a
// number, otherwise a natural text sort. Cells holding inputs sort by the
// input's value instead of its (empty) text.
export function makeSortable(table) {
  if (table.dataset.sortable) return;
  table.dataset.sortable = "1";
  const head = table.tHead, body = table.tBodies[0];
  if (!head || !body || !head.rows.length) return;
  const cellKey = (cell) => {
    if (!cell) return "";
    const input = cell.querySelector("input, select, textarea");
    if (input && !["checkbox", "button", "submit"].includes(input.type))
      return String(input.value ?? "");
    return (cell.innerText ?? cell.textContent ?? "").trim();
  };
  for (const th of head.rows[0].cells) {
    th.classList.add("sortable");
    th.addEventListener("click", () => {
      const dir = th.dataset.sortDir === "asc" ? "desc" : "asc";
      for (const c of head.rows[0].cells) {
        delete c.dataset.sortDir;
        c.classList.remove("sort-asc", "sort-desc");
      }
      th.dataset.sortDir = dir;
      th.classList.add(dir === "asc" ? "sort-asc" : "sort-desc");
      const rows = [...body.rows];
      const keys = rows.map((tr) => cellKey(tr.cells[th.cellIndex]));
      const numeric = keys.every((k) => k !== "" && !isNaN(Number(k.replace(/[,\s$]/g, ""))));
      const norm = (k) => (numeric ? Number(k.replace(/[,\s$]/g, "")) : k.toLowerCase());
      const order = rows.map((_, i) => i).sort((a, b) => {
        const ka = norm(keys[a]), kb = norm(keys[b]);
        const cmp = typeof ka === "number" && typeof kb === "number"
          ? ka - kb
          : String(ka).localeCompare(String(kb), undefined, { numeric: true });
        return dir === "asc" ? cmp : -cmp;
      });
      for (const i of order) body.append(rows[i]);
    });
  }
}

// Shared stepper control: the standard -/+ number control used everywhere
// (T'au point trackers, goal currencies, OOB currency cards, AM logistics).
// The caller supplies the save logic via onChange(next); the display updates
// immediately and a rejected onChange promise is ignored (the caller toasts
// its own errors). Values clamp at 0.
export function stepperControl({ label, value = 0, canEdit, onChange, showLabel = true, wrapClass = "tau-point", inputClass = "input input-sm step-input", numClass = "tau-point-num" }) {
  const num = el("span", { class: numClass }, String(Math.round(+value || 0)));
  const input = el("input", {
    class: inputClass, type: "number", min: 0,
    "aria-label": label, value: Math.round(+value || 0),
  });
  const apply = (next) => {
    next = Math.max(0, Math.round(+next || 0));
    if (canEdit) input.value = String(next);
    else num.textContent = String(next);
    try {
      const r = onChange?.(next);
      if (r && typeof r.catch === "function") r.catch(() => {});
    } catch {}
  };
  if (canEdit) input.addEventListener("change", () => apply(+input.value));
  const kids = showLabel ? [el("span", { class: "tau-point-label" }, label)] : [];
  kids.push(canEdit ? input : num);
  const wrap = el("div", { class: wrapClass }, ...kids);
  if (canEdit) wrap.append(
    el("button", { class: "btn btn-sm", type: "button", "aria-label": `decrease ${label}`, onclick: () => apply((+input.value || 0) - 1) }, "\u2212"),
    el("button", { class: "btn btn-sm", type: "button", "aria-label": `increase ${label}`, onclick: () => apply((+input.value || 0) + 1) }, "+"));
  return wrap;
}
