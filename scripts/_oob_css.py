import re
from pathlib import Path

ROOT = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp")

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

# ------------------------------------------------ oob.js currency cards
O = ROOT / "docs" / "js" / "views" / "oob.js"
raw = load(O)

raw = rep(raw,
'''  if (tracker || currencies.length) {
    const valEls = new Map();
    const bump = async (c, delta) => {
      const next = Math.max(0, Math.round(+c.value ?? 0) + delta);
      c.value = next;
      const val = valEls.get(c.id);
      if (val) val.value = String(next);
      try { await db.update("goal_currencies", { value: next }, { id: c.id }); }
      catch (e) { toast(e.message ?? "Could not save", "error"); }
    };
''',
'''  if (tracker || currencies.length) {
''', "oob-drop-bump")

raw = rep(raw,
'''    const cardsEl = el("div", { class: "stat-cards" },
      ...currencies.map((c) => {
        const val = el("input", {
          class: "step-input", type: "number", min: 0,
          "aria-label": c.name ?? "Objective", value: Math.round(+c.value ?? 0),
        });
        valEls.set(c.id, val);
        val.addEventListener("change", () => bump(c, Math.round(+val.value || 0) - Math.round(+c.value ?? 0)));
        return el("div", { class: "stat-card currency-card" },
          el("button", {
            class: "step-btn", type: "button",
            "aria-label": `Decrease ${c.name}`,
            onclick: () => bump(c, -1),
          }, "\\u2212"),
          val,
          el("button", {
            class: "step-btn", type: "button",
            "aria-label": `Increase ${c.name}`,
            onclick: () => bump(c, 1),
          }, "+"),
          el("span", { class: "stat-label" }, c.name ?? "Objective"));
      }));
''',
'''    const cardsEl = el("div", { class: "stat-cards" },
      ...currencies.map((c) => el("div", { class: "stat-card currency-card" },
        stepperControl({
          label: c.name ?? "Objective",
          value: c.value ?? 0,
          canEdit: true,
          showLabel: false,
          onChange: async (next) => {
            c.value = next;
            try { await db.update("goal_currencies", { value: next }, { id: c.id }); }
            catch (e) { toast(e.message ?? "Could not save", "error"); }
          },
        }),
        el("span", { class: "stat-label" }, c.name ?? "Objective"))));
''', "oob-cards")

save(O, raw)

# ------------------------------------------------ style.css
C = ROOT / "docs" / "css" / "style.css"
raw = load(C)

# shared stepper block comment
raw = rep(raw,
'''.tau-point {
  display: flex;
  align-items: center;
  gap: 8px;
}''',
'''/* Shared stepper control (ui.js stepperControl): T'au points, goal
   currency trackers, OOB faction currency cards, AM logistics. */
.tau-point {
  display: flex;
  align-items: center;
  gap: 8px;
}''', "css-stepper-comment")

# remove .step-btn rules (unused after conversion)
raw = rep(raw,
'''.step-btn {
  width: 26px; height: 26px; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--iron-2); border: 1px solid var(--line-soft); border-radius: var(--radius);
  color: var(--bone); font-size: 15px; line-height: 1; cursor: pointer; padding: 0;
}
.step-btn:hover { border-color: var(--brass-dim); }
.step-btn:focus-visible { outline: 2px solid var(--brass); outline-offset: 2px; }
.rp-balance''', ".rp-balance", "css-step-btn")

# expanded row body reads as part of the row
raw = rep(raw,
'''.tau-system-body {
  padding: 4px 12px 10px 24px;
  margin: -4px 0 10px;
}''',
'''.tau-system-body {
  padding: 10px 12px 12px 24px;
  margin: -4px 0 10px;
  background: var(--line-soft);
  border-radius: var(--radius);
}''', "css-body-bg")

save(C, raw)
print("DONE _oob_css")
