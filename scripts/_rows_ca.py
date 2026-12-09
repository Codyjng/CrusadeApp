import re
from pathlib import Path

ROOT = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp")
P = ROOT / "docs" / "js" / "views" / "faction.js"

def load(p):
    return re.sub("\r\n?", "\n", p.read_text(encoding="utf-8"))

def save(p, text):
    p.write_bytes(text.replace("\n", "\r\n").encode("utf-8"))

def rep(text, old, new, tag):
    n = text.count(old)
    if n != 1:
        raise SystemExit(f"FAIL {tag}: {n} matches")
    print("OK", tag)
    return text.replace(old, new)

raw = load(P)

# --- custodes: active-first sort
raw = rep(raw,
'''  const endeavours = await db.select("custodes_endeavours", { eq: { tracker_id: tracker.id }, order: "created_at", asc: false });
''',
'''  const endeavours = await db.select("custodes_endeavours", { eq: { tracker_id: tracker.id }, order: "created_at", asc: false });
  const statusRank = (s) => (s === "active" ? 0 : s === "planned" ? 1 : 2);
  endeavours.sort((a, b) => statusRank(a.status) - statusRank(b.status));
''', "cust-sort")

# --- custodes: pass endeavours list into the row builder
raw = rep(raw,
"function custodesEndeavourRow(e, imps, dishs, canEdit, vaultBlock) {",
"function custodesEndeavourRow(e, imps, dishs, canEdit, vaultBlock, endeavours) {", "cust-sig")

raw = rep(raw,
'''        canEdit,
        e.id === active?.id ? vaultBlock : null));
''',
'''        canEdit,
        e.id === active?.id ? vaultBlock : null,
        endeavours));
''', "cust-call")

# --- custodes: row name from e.name, planned tag
raw = rep(raw,
'''    el("span", { class: "tau-system-name" }, "Endeavour"),
    el("span", { class: "tag" + (isActive ? " tag-honor" : "") },
      isActive ? "Active" : e.status === "completed" ? "Completed" : "Abandoned"),
''',
'''    el("span", { class: "tau-system-name" }, e.name ?? "Endeavour"),
    el("span", { class: "tag" + (isActive ? " tag-honor" : "") },
      isActive ? "Active" : e.status === "completed" ? "Completed" : e.status === "planned" ? "Planned" : "Abandoned"),
''', "cust-head")

# --- custodes: body Delete -> head Edit via rowEditModal
raw = rep(raw,
'''  if (vaultBlock) body.append(vaultBlock);
  if (canEdit) {
    body.append(el("div", { class: "btn-row" },
      el("button", {
        class: "btn btn-sm btn-danger",
        onclick: async () => {
          if (!(await confirmDelete("Delete this Endeavour? Its Imperatives are deleted with it."))) return;
          try {
            await db.remove("custodes_imperatives", { endeavour_id: e.id });
            await db.remove("custodes_endeavours", { id: e.id });
            toast("Endeavour deleted", "ok");
            rerender();
          } catch (err) { toast(err.message ?? "Could not delete", "error"); }
        },
      }, "Delete Endeavour")));
  }
  const row = el("div", { class: "tau-system-row" }, head);
''',
'''  if (vaultBlock) body.append(vaultBlock);
  const row = el("div", { class: "tau-system-row" }, head,
    canEdit
      ? el("button", {
          class: "btn btn-sm btn-ghost",
          onclick: () => rowEditModal({
            title: "Edit Endeavour",
            name: e.name ?? "Endeavour",
            isActive,
            deleteMessage: "Delete this Endeavour? Its Imperatives are deleted with it.",
            onSave: async ({ name, isActive: nextActive }) => {
              const other = (endeavours ?? []).find((o) => o.status === "active" && o.id !== e.id);
              if (nextActive && other) await db.update("custodes_endeavours", { status: "planned" }, { id: other.id });
              const status = nextActive ? "active" : isActive ? "planned" : e.status;
              await db.update("custodes_endeavours", { name, status }, { id: e.id });
              toast("Endeavour saved", "ok");
              rerender();
            },
            onDelete: async () => {
              await db.remove("custodes_imperatives", { endeavour_id: e.id });
              await db.remove("custodes_endeavours", { id: e.id });
              toast("Endeavour deleted", "ok");
              rerender();
            },
          }),
        }, "Edit")
      : null);
''', "cust-row")

# --- custodes roll modal: name field
raw = rep(raw,
'''  const err = el("p", { class: "form-error", hidden: true });
  openModal("Claim the Magisterium Lex Ultima", el("div", {},
    el("p", { class: "muted" }, "Three Imperatives have been rolled. They must be completed in this order."),
    list,
''',
'''  const nameInput = el("input", { class: "input", value: "Endeavour", "aria-label": "Endeavour name" });
  const err = el("p", { class: "form-error", hidden: true });
  openModal("Claim the Magisterium Lex Ultima", el("div", {},
    el("label", { class: "field" },
      el("span", { class: "field-label" }, "Name"),
      nameInput),
    el("p", { class: "muted" }, "Three Imperatives have been rolled. They must be completed in this order."),
    list,
''', "cust-modal-name")

# --- custodes roll modal: no active gate, lands planned
raw = rep(raw,
'''            const endeavours2 = await db.select("custodes_endeavours", { eq: { tracker_id: tracker.id } });
            if (endeavours2.some((e) => e.status === "active")) {
              err.textContent = "An Endeavour is already in progress.";
              err.hidden = false;
              return;
            }
            const created = await db.insert("custodes_endeavours", { tracker_id: tracker.id, status: "active", battles_fought: 0 });
''',
'''            const created = await db.insert("custodes_endeavours", { tracker_id: tracker.id, status: "planned", name: nameInput.value.trim() || "Endeavour" });
''', "cust-insert")

# --- AM: + New Tour never gated
raw = rep(raw,
'''      canEdit && !active
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openAmTourModal(tracker) }, "+ New Tour")
        : null));
''',
'''      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openAmTourModal(tracker) }, "+ New Tour")
        : null));
''', "am-gate")

# --- AM: active-first sort
raw = rep(raw,
'''  const active = tours.find((t) => t.status === "active");
  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
''',
'''  const active = tours.find((t) => t.status === "active");
  const statusRank = (s) => (s === "active" ? 0 : s === "planned" ? 1 : 2);
  tours.sort((a, b) => statusRank(a.status) - statusRank(b.status));
  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
''', "am-sort")

# --- AM: row name from t.name, planned tag
raw = rep(raw,
'''      el("span", { class: "tau-system-name" }, "Tour of Duty"),
      el("span", { class: "tag" + (isActive ? " tag-honor" : "") }, isActive ? "Active" : "Completed"),
''',
'''      el("span", { class: "tau-system-name" }, t.name ?? "Tour of Duty"),
      el("span", { class: "tag" + (isActive ? " tag-honor" : "") },
        isActive ? "Active" : t.status === "planned" ? "Planned" : "Completed"),
''', "am-head")

# --- AM: body Delete -> head Edit via rowEditModal
raw = rep(raw,
'''    if (canEdit) {
      body.append(el("div", { class: "btn-row" },
        el("button", {
          class: "btn btn-sm btn-danger",
          onclick: async () => {
            if (!(await confirmDelete(isActive
              ? "Delete this Tour of Duty? Its remaining battles, victories and Logistics are lost."
              : "Delete this past Tour of Duty?"))) return;
            try {
              await db.remove("am_tours", { id: t.id });
              toast("Tour of Duty deleted", "ok");
              rerender();
            } catch (e) { toast(e.message ?? "Could not delete", "error"); }
          },
        }, "Delete")));
    }

    const row = el("div", { class: "tau-system-row" }, head);
''',
'''    const row = el("div", { class: "tau-system-row" }, head,
      canEdit
        ? el("button", {
            class: "btn btn-sm btn-ghost",
            onclick: () => rowEditModal({
              title: "Edit Tour of Duty",
              name: t.name ?? "Tour of Duty",
              isActive,
              deleteMessage: isActive
                ? "Delete this Tour of Duty? Its remaining battles, victories and Logistics are lost."
                : "Delete this past Tour of Duty?",
              onSave: async ({ name, isActive: nextActive }) => {
                const other = tours.find((o) => o.status === "active" && o.id !== t.id);
                if (nextActive && other) await db.update("am_tours", { status: "planned" }, { id: other.id });
                const status = nextActive ? "active" : isActive ? "planned" : t.status;
                await db.update("am_tours", { name, status }, { id: t.id });
                toast("Tour of Duty saved", "ok");
                rerender();
              },
              onDelete: async () => {
                await db.remove("am_tours", { id: t.id });
                toast("Tour of Duty deleted", "ok");
                rerender();
              },
            }),
          }, "Edit")
        : null);
''', "am-row")

# --- AM tour modal: name field
raw = rep(raw,
'''function openAmTourModal(tracker) {
  const battles = el("input", { class: "input input-sm", type: "number", min: 1, value: 5, "aria-label": "Battles to fight" });
''',
'''function openAmTourModal(tracker) {
  const nameInput = el("input", { class: "input", value: "Tour of Duty", "aria-label": "Tour name" });
  const battles = el("input", { class: "input input-sm", type: "number", min: 1, value: 5, "aria-label": "Battles to fight" });
''', "am-modal-name")

raw = rep(raw,
'''  openModal("Begin Tour of Duty", el("div", {},
    el("div", { class: "grid-2" },
''',
'''  openModal("Begin Tour of Duty", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), nameInput),
    el("div", { class: "grid-2" },
''', "am-modal-content")

raw = rep(raw,
'''            await db.insert("am_tours", {
              tracker_id: tracker.id,
              battles_left: b,
              victories_left: v,
              status: "active",
''',
'''            await db.insert("am_tours", {
              tracker_id: tracker.id,
              name: nameInput.value.trim() || "Tour of Duty",
              battles_left: b,
              victories_left: v,
              status: "planned",
''', "am-insert")

save(P, raw)
print("DONE _rows_ca")
