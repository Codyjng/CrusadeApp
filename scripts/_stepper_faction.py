import sys, re
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
P = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\js\views\faction.js")
raw = P.read_bytes().decode("utf-8")
crlf = "\r\n" in raw
text = re.sub(r"\r\n?", "\n", raw)

def rep(text, old, new, tag):
    n = text.count(old)
    if n != 1:
        sys.exit(f"FAIL {tag}: {n} matches")
    return text.replace(old, new, 1)

# 1. pointControl -> shared stepperControl
OLD_PC = '''function pointControl(label, value, field, canEdit, system) {
  const set = async (next) => {
    next = Math.max(0, Math.round(next));
    try {
      await db.update("tau_systems", { [field]: next }, { id: system.id });
      if (canEdit) input.value = String(next);
      else num.textContent = String(next);
    } catch (e) { toast(e.message ?? "Could not save", "error"); }
  };
  const num = el("span", { class: "tau-point-num" }, String(value ?? 0));
  const input = el("input", {
    class: "input input-sm step-input", type: "number", min: 0,
    "aria-label": label, value: value ?? 0,
  });
  if (canEdit) input.addEventListener("change", () => set(+input.value));
  const wrap = el("div", { class: "tau-point" },
    el("span", { class: "tau-point-label" }, label),
    canEdit ? input : num);
  if (!canEdit) return wrap;
  wrap.append(
    el("button", { class: "btn btn-sm", "aria-label": `decrease ${label}`, onclick: () => set((+input.value || 0) - 1) }, "\\u2212"),
    el("button", { class: "btn btn-sm", "aria-label": `increase ${label}`, onclick: () => set((+input.value || 0) + 1) }, "+"));
  return wrap;
}'''
NEW_PC = '''function pointControl(label, value, field, canEdit, system) {
  return stepperControl({
    label, value, canEdit,
    onChange: async (next) => {
      if (!system) return;
      try { await db.update("tau_systems", { [field]: next }, { id: system.id }); }
      catch (e) { toast(e.message ?? "Could not save", "error"); }
    },
  });
}'''
text = rep(text, OLD_PC, NEW_PC, "pointControl")

# 2. currenciesBlock: AM tour rows
OLD_AM = '''  const amRow = (name, field) => el("tr", {},
    el("td", { class: "td-lead" }, name),
    el("td", {},
      canEdit
        ? el("input", {
            class: "input input-sm", type: "number", "aria-label": `${name} value`,
            value: amTour[field] ?? 0,
            onchange: async (e) => {
              const v = Math.max(0, Math.round(+e.target.value) || 0);
              e.target.value = String(v);
              try { await db.update("am_tours", { [field]: v }, { id: amTour.id }); toast("Saved", "ok"); }
              catch (err) { toast(err.message ?? "Could not save", "error"); }
            },
          })
        : el("span", {}, String(amTour[field] ?? 0))));'''
NEW_AM = '''  const amRow = (name, field) => el("tr", {},
    el("td", { class: "td-lead" }, name),
    el("td", {},
      stepperControl({
        label: `${name} value`, value: amTour?.[field] ?? 0, canEdit, showLabel: false,
        onChange: async (next) => {
          if (!amTour) return;
          try { await db.update("am_tours", { [field]: next }, { id: amTour.id }); toast("Saved", "ok"); }
          catch (err) { toast(err.message ?? "Could not save", "error"); }
        },
      })));'''
text = rep(text, OLD_AM, NEW_AM, "amRow")

# 3. currenciesBlock: goal currency rows
OLD_CUR = '''  const currRows = rows.map((c) => el("tr", {},
    el("td", { class: "td-lead" }, c.name),
    el("td", {},
      el("input", {
        class: "input input-sm", type: "number", "aria-label": `${c.name} value`,
        value: c.value ?? 0,
        onchange: async (e) => {
          try {
            await db.update("goal_currencies", { value: +e.target.value || 0 }, { id: c.id });
            toast("Saved", "ok");
          } catch (err) { toast(err.message ?? "Could not save", "error"); }
        },
      }))));'''
NEW_CUR = '''  const currRows = rows.map((c) => el("tr", {},
    el("td", { class: "td-lead" }, c.name),
    el("td", {},
      stepperControl({
        label: `${c.name} value`, value: c.value ?? 0, canEdit, showLabel: false,
        onChange: async (next) => {
          try { await db.update("goal_currencies", { value: next }, { id: c.id }); toast("Saved", "ok"); }
          catch (err) { toast(err.message ?? "Could not save", "error"); }
        },
      }))));'''
text = rep(text, OLD_CUR, NEW_CUR, "currRows")

# 4. AM logistics steppers in tourRow
OLD_LOG = '''              canEdit
                ? el("span", { class: "cust-battles" },
                    el("button", { class: "step-btn", type: "button", "aria-label": `Remove a ${cat.label} point`, onclick: () => setLog(cat.key, v - 1) }, "\\u2212"),
                    el("span", { class: "am-log-count" }, String(v)),
                    el("button", { class: "step-btn", type: "button", "aria-label": `Add a ${cat.label} point`, onclick: () => setLog(cat.key, v + 1) }, "+"))
                : el("span", { class: "am-log-count" }, String(v)),'''
NEW_LOG = '''              canEdit
                ? stepperControl({
                    label: `${cat.label} logistics`, value: v, canEdit: true,
                    showLabel: false, wrapClass: "cust-battles", numClass: "am-log-count",
                    onChange: (next) => setLog(cat.key, next),
                  })
                : el("span", { class: "am-log-count" }, String(v)),'''
text = rep(text, OLD_LOG, NEW_LOG, "amLogistics")

P.write_bytes((text.replace("\n", "\r\n") if crlf else text).encode("utf-8"))
print("OK _stepper_faction")
