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

# 1. shared rowEditModal helper before openSystemModal
HELPER = '''// Shared row-management popup for faction objective rows (Custodes
// Endeavours and AM Tours of Duty; T'au systems keep their richer modal).
// Rename, toggle Active (the only place that checks for another active row)
// and Delete, so faction code supplies only the row display and expanded body.
function rowEditModal({ title, name, isActive, deleteMessage, onSave, onDelete }) {
  const nameInput = el("input", { class: "input", value: name ?? "", "aria-label": "Name" });
  const activeCheck = el("input", { type: "checkbox", "aria-label": "Active" });
  activeCheck.checked = !!isActive;
  const err = el("p", { class: "form-error", hidden: true });
  openModal(title, el("div", {},
    el("label", { class: "field" },
      el("span", { class: "field-label" }, "Name"),
      nameInput),
    el("label", { class: "check" }, activeCheck,
      "Active (turning this on deactivates the current active row)"),
    err,
    el("div", { class: "btn-row" },
      el("button", {
        class: "btn btn-danger",
        onclick: async () => {
          if (!(await confirmDelete(deleteMessage))) return;
          try { await onDelete(); closeModal(); }
          catch (e) { err.textContent = e.message ?? "Could not delete"; err.hidden = false; }
        },
      }, "Delete"),
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          const nextName = nameInput.value.trim();
          if (!nextName) { err.textContent = "Name cannot be empty."; err.hidden = false; return; }
          try { await onSave({ name: nextName, isActive: activeCheck.checked }); closeModal(); }
          catch (e) { err.textContent = e.message ?? "Could not save"; err.hidden = false; }
        },
      }, "Save"))));
}

function openSystemModal(temperaments, templates, tracker, active, editing) {'''

raw = rep(raw, "function openSystemModal(temperaments, templates, tracker, active, editing) {", HELPER, "helper")

# 2. active-first sort for tau systems
raw = rep(raw,
'''  const active = systems.find((s) => s.is_active) ?? null;
''',
'''  const active = systems.find((s) => s.is_active) ?? null;
  systems.sort((a, b) => (b.is_active ? 1 : 0) - (a.is_active ? 1 : 0));
''', "tau-sort")

# 3. tau row: drop Make active + Delete, keep Edit
raw = rep(raw,
'''      canEdit && !s.is_active
        ? el("button", {
            class: "btn btn-sm btn-ghost",
            onclick: async () => {
              try {
                for (const other of systems) {
                  if (other.is_active) await db.update("tau_systems", { is_active: false }, { id: other.id });
                }
                await db.update("tau_systems", { is_active: true }, { id: s.id });
                toast(`${s.name} is now the active system`, "ok");
                window.dispatchEvent(new HashChangeEvent("hashchange"));
              } catch (e) { toast(e.message ?? "Could not save", "error"); }
            },
          }, "Make active")
        : null,
      el("button", {
        class: "btn btn-sm btn-ghost",
        onclick: () => openSystemModal(temperaments, templates, tracker, null, s),
      }, "Edit"),
      canEdit
        ? el("button", {
            class: "btn btn-sm btn-danger",
            onclick: async () => {
              if (!(await confirmDelete(`Delete the ${s.name} system? Its planets are deleted with it.`))) return;
              try {
                await db.remove("tau_planets", { system_id: s.id });
                await db.remove("tau_systems", { id: s.id });
                toast("System deleted", "ok");
                window.dispatchEvent(new HashChangeEvent("hashchange"));
              } catch (e) { toast(e.message ?? "Could not delete", "error"); }
            },
          }, "Delete") : null);
''',
'''      el("button", {
        class: "btn btn-sm btn-ghost",
        onclick: () => openSystemModal(temperaments, templates, tracker, null, s),
      }, "Edit"));
''', "tau-row-buttons")

# 4. openSystemModal: active checkbox setup
raw = rep(raw,
'''  const err = el("p", { class: "form-error", hidden: true });
  if (editing) {
    count.value = String(editing.planet_target ?? 4);
    auto.checked = false;
  }
''',
'''  const activeCheck = el("input", { type: "checkbox" });
  if (editing) activeCheck.checked = !!editing.is_active;
  const err = el("p", { class: "form-error", hidden: true });
  if (editing) {
    count.value = String(editing.planet_target ?? 4);
    auto.checked = false;
  }
''', "sysmodal-check")

# 5. openSystemModal: active checkbox + Delete in edit mode
raw = rep(raw,
'''      editing ? null : el("label", { class: "check" }, auto, "Generate planets automatically")),
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
''',
'''      editing ? null : el("label", { class: "check" }, auto, "Generate planets automatically")),
    editing ? el("label", { class: "check" }, activeCheck,
      "Active (turning this on deactivates the current active system)") : null,
    err,
    el("div", { class: "btn-row" },
      editing ? el("button", {
        class: "btn btn-danger",
        onclick: async () => {
          if (!(await confirmDelete(`Delete the ${editing.name} system? Its planets are deleted with it.`))) return;
          try {
            await db.remove("tau_planets", { system_id: editing.id });
            await db.remove("tau_systems", { id: editing.id });
            closeModal(); toast("System deleted", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message ?? "Could not delete"; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
''', "sysmodal-content")

# 6. openSystemModal: edit save with is_active, creation lands inactive
raw = rep(raw,
'''            if (editing) {
              await db.update("tau_systems", {
                name: name.value.trim(),
                temperament_id: temperament.value || null,
                planet_target: +count.value,
              }, { id: editing.id });
              closeModal(); toast("System saved", "ok");
              window.dispatchEvent(new HashChangeEvent("hashchange"));
              return;
            }
            if (active) await db.update("tau_systems", { is_active: false }, { id: active.id });
            const created = await db.insert("tau_systems", {
              tracker_id: tracker.id,
              name: name.value.trim(),
              temperament_id: temperament.value || null,
              planet_target: +count.value,
              dip_points: 0,
              mil_points: 0,
              is_active: true,
            });
''',
'''            if (editing) {
              if (activeCheck.checked && !editing.is_active) {
                const all = await db.select("tau_systems", { eq: { tracker_id: tracker.id } });
                for (const o of all) {
                  if (o.is_active && o.id !== editing.id) await db.update("tau_systems", { is_active: false }, { id: o.id });
                }
              }
              await db.update("tau_systems", {
                name: name.value.trim(),
                temperament_id: temperament.value || null,
                planet_target: +count.value,
                is_active: activeCheck.checked,
              }, { id: editing.id });
              closeModal(); toast("System saved", "ok");
              window.dispatchEvent(new HashChangeEvent("hashchange"));
              return;
            }
            const created = await db.insert("tau_systems", {
              tracker_id: tracker.id,
              name: name.value.trim(),
              temperament_id: temperament.value || null,
              planet_target: +count.value,
              dip_points: 0,
              mil_points: 0,
              is_active: false,
            });
''', "sysmodal-save")

save(P, raw)
print("DONE _rows_tau")
