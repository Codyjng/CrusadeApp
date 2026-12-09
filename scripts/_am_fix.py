import re, sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

ROOT = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp")
FAC = ROOT / "docs" / "js" / "views" / "faction.js"
OOB = ROOT / "docs" / "js" / "views" / "oob.js"
SETUP = ROOT / "docs" / "js" / "views" / "faction-setup.js"
CSS = ROOT / "docs" / "css" / "style.css"
NL = "\r\n"

def norm(p):
    raw = p.read_bytes().decode("utf-8")
    return re.sub("\r\n?", "\n", raw)

def save(p, text):
    p.write_bytes(text.replace("\n", NL).encode("utf-8"))

def check(cond, msg):
    if not cond:
        raise SystemExit("FAIL: " + msg)

# ================= faction.js =================
text = norm(FAC)

# A1: import AM_LOGISTICS + amLogTag from faction-setup
old = 'import { ensureFactionTracking, loadCurrencies, NECRON_BONUS_CATALOG } from "./faction-setup.js";'
check(text.count(old) == 1, "faction.js faction-setup import anchor")
text = text.replace(old, 'import { ensureFactionTracking, loadCurrencies, NECRON_BONUS_CATALOG, AM_LOGISTICS, amLogTag } from "./faction-setup.js";')

# A2: cut the local AM_LOGISTICS const and amLogTag line (moved to faction-setup)
lines = text.split("\n")
start = next(i for i, l in enumerate(lines) if l.startswith("const AM_LOGISTICS = ["))
end = next(i for i in range(start, len(lines)) if lines[i] == "];")
am_logistics = lines[start:end + 1]
del lines[start:end + 1]
tidx = next(i for i, l in enumerate(lines) if l.startswith("const amLogTag = "))
tagline = lines[tidx]
del lines[tidx]
text = "\n".join(lines)

# A3: "How it works" becomes its own section appended to content,
#     i.e. the second section directly under Goal currencies
old = ('        : "No Tour of Duty is in progress. Begin one before the force\'s next battle."));\n'
       '  block.append(rulesExplainer([')
check(text.count(old) == 1, "AM explainer anchor")
text = text.replace(old, old.replace("block.append(rulesExplainer([", "content.append(rulesExplainer(["))

# A4: chips -> editable logistics rows (steppers, effect text under each category)
lines = text.split("\n")
cstart = next(i for i, l in enumerate(lines) if 'card.append(el("div", { class: "am-log-chips" },' in l)
cend = next(i for i in range(cstart, len(lines)) if lines[i] == "      })));")
new_rows = [
    '    const setLog = async (key, next) => {',
    '      const v = Math.max(0, Math.round(next) || 0);',
    '      if (v === (active[key] ?? 0)) return;',
    '      active[key] = v;',
    '      try { await db.update("am_tours", { [key]: v }, { id: active.id }); rerender(); }',
    '      catch (e) { toast(e.message ?? "Could not save", "error"); }',
    '    };',
    '',
    '    card.append(el("div", { class: "am-log-rows" },',
    '      ...AM_LOGISTICS.map((cat) => {',
    '        const v = active[cat.key] ?? 0;',
    '        const effect = v === 2 ? `Surplus: ${cat.surplus}`',
    '          : v === 0 ? `Deficiency: ${cat.deficiency}`',
    '          : "No effect this tour.";',
    '        return el("div", { class: `am-log-row am-log-${v === 2 ? "surplus" : v === 0 ? "deficiency" : "even"}` },',
    '          el("div", { class: "am-log-row-head" },',
    '            canEdit',
    '              ? el("span", { class: "cust-battles" },',
    '                  el("button", { class: "step-btn", type: "button", "aria-label": `Remove a ${cat.label} point`, onclick: () => setLog(cat.key, v - 1) }, "\\u2212"),',
    '                  el("span", { class: "am-log-count" }, String(v)),',
    '                  el("button", { class: "step-btn", type: "button", "aria-label": `Add a ${cat.label} point`, onclick: () => setLog(cat.key, v + 1) }, "+"))',
    '              : el("span", { class: "am-log-count" }, String(v)),',
    '            el("span", { class: "am-log-chip-name" }, cat.label),',
    '            el("span", { class: `tag${v === 2 ? " tag-honor" : v === 0 ? " tag-scar" : ""}` }, amLogTag(v)),',
    '            el("button", {',
    '              class: "btn-link agenda-info-link", type: "button",',
    '              "aria-label": `Details for ${cat.label} logistics`,',
    '              onclick: () => amLogInfoModal(cat, v),',
    '            }, "info")),',
    '          el("p", { class: "am-log-effect" }, effect));',
    '      })));',
]
lines[cstart:cend + 1] = new_rows
text = "\n".join(lines)
save(FAC, text)
print("faction.js: 4 edits applied")

# ================= faction-setup.js =================
setup = norm(SETUP)
exports = ["", "// Astra Militarum logistics categories: 0 points = deficiency, 1 = no effect,",
           "// 2 = surplus. Shared by the faction page and the order-of-battle panel.",
           "export " + am_logistics[0]] + am_logistics[1:] + ["export " + tagline, ""]
setup = setup.rstrip("\n") + "\n" + "\n".join(exports)
save(SETUP, setup)
print("faction-setup.js: AM_LOGISTICS + amLogTag exported")

# ================= oob.js =================
text = norm(OOB)
old = 'import { ensureFactionTracking, loadCurrencies } from "./faction-setup.js";'
check(text.count(old) == 1, "oob.js faction-setup import anchor")
text = text.replace(old, 'import { ensureFactionTracking, loadCurrencies, AM_LOGISTICS, amLogTag } from "./faction-setup.js";')

lines = text.split("\n")
# drop the AM-only tag/cats helpers (only used by the panel being replaced)
before = len(lines)
lines = [l for l in lines if not (l.strip().startswith("const tag = (v) =>") or l.strip().startswith("const cats = [["))]
check(before - len(lines) == 2, "oob tag/cats removal")
pstart = next(i for i, l in enumerate(lines) if 'amPanel = el("div", { class: "bonus-panel" },' in l)
pend = next(i for i in range(pstart, len(lines)) if lines[i].strip() == ': el("p", { class: "muted" }, "No Tour of Duty in progress."));')
new_panel = [
    '        amPanel = el("div", { class: "bonus-panel" },',
    '          el("h3", { class: "bonus-panel-title" }, "Tour of Duty"),',
    '          active',
    '            ? el("ul", { class: "bonus-list" },',
    '                el("li", {},',
    '                  el("span", { class: "bonus-name" }, "Tour in progress"),',
    '                  el("span", { class: "bonus-right" },',
    '                    el("span", { class: "bonus-system" },',
    '                      `${active.battles_left ?? 0} battles left, ${active.victories_left ?? 0} victories left`))),',
    '                ...AM_LOGISTICS.map((cat) => {',
    '                  const v = active[cat.key] ?? 0;',
    '                  const effect = v === 2 ? `Surplus: ${cat.surplus}`',
    '                    : v === 0 ? `Deficiency: ${cat.deficiency}`',
    '                    : "No effect";',
    '                  return el("li", {},',
    '                    el("span", { class: "bonus-name" }, cat.label),',
    '                    el("span", { class: "bonus-right" },',
    '                      el("span", { class: "bonus-system" }, `${v} \\u00b7 ${amLogTag(v)}`)),',
    '                    el("span", { class: "am-log-oob-effect" }, effect));',
    '                }))',
    '            : el("p", { class: "muted" }, "No Tour of Duty in progress."));',
]
lines[pstart:pend + 1] = new_panel
text = "\n".join(lines)
save(OOB, text)
print("oob.js: AM panel restructured to one row per category")

# ================= style.css =================
text = norm(CSS)
old = (".am-log-chips { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }\n"
       ".am-log-chip { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--line-soft); border-radius: var(--radius); padding: 4px 8px; font-size: 13px; background: var(--iron-1); }\n"
       ".am-log-chip-name { font-family: var(--font-display); color: var(--bone); }\n"
       ".am-log-chip-value { color: var(--muted); }\n")
check(text.count(old) == 1, "css chips anchor")
new = (".am-log-rows { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }\n"
       ".am-log-row { border: 1px solid var(--line-soft); border-radius: var(--radius); padding: 8px 10px; background: var(--iron-1); }\n"
       ".am-log-chip-name { font-family: var(--font-display); color: var(--bone); }\n"
       ".am-log-row-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }\n"
       ".am-log-count { min-width: 20px; text-align: center; font-weight: 500; color: var(--bone); }\n"
       ".am-log-effect { margin: 6px 0 0; font-size: 13px; color: var(--muted); overflow-wrap: anywhere; }\n"
       ".am-log-oob-effect { display: block; margin-top: 2px; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }\n")
text = text.replace(old, new)
save(CSS, text)
print("style.css: chip rules replaced with row/effect rules")

print("OK: all AM edits applied")
