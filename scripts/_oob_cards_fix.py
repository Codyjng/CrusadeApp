import re
from pathlib import Path

ROOT = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp")
O = ROOT / "docs" / "js" / "views" / "oob.js"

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

raw = load(O)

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
          }, "−"),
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
print("DONE oob-cards fixup")
