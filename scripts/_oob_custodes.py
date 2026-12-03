from pathlib import Path

p = Path("docs/js/views/oob.js")
data = p.read_bytes().decode("utf-8")
nl = "\r\n" if "\r\n" in data else "\n"

def replace_once(s, old, new):
    c = s.count(old)
    if c != 1:
        raise SystemExit(f"expected 1 match, found {c}: {old[:70]!r}")
    return s.replace(old, new)

# 1) drop the special Custodes "Battles fought" card; the generic currency
#    stepper from the faction_currencies catalog now covers it
old = nl.join([
    '        const active = endeavours.find((e) => e.status === "active");',
    '        if (active) {',
    '          const val = el("input", {',
    '            class: "step-input", type: "number", min: 0, max: 9,',
    '            "aria-label": "Battles fought", value: Math.round(+active.battles_fought ?? 0),',
    '          });',
    '          const bumpBattles = async (delta) => {',
    '            const next = Math.max(0, Math.min(9, Math.round(+active.battles_fought ?? 0) + delta));',
    '            active.battles_fought = next;',
    '            val.value = String(next);',
    '            try { await db.update("custodes_endeavours", { battles_fought: next }, { id: active.id }); }',
    '            catch (e) { toast(e.message ?? "Could not save", "error"); }',
    '          };',
    '          val.addEventListener("change", () => bumpBattles(Math.round(+val.value || 0) - Math.round(+active.battles_fought ?? 0)));',
    '          custodesCard = el("div", { class: "stat-card currency-card" },',
    '            el("button", { class: "step-btn", type: "button", "aria-label": "Decrease Battles fought", onclick: () => bumpBattles(-1) }, "\\u2212"),',
    '            val,',
    '            el("button", { class: "step-btn", type: "button", "aria-label": "Increase Battles fought", onclick: () => bumpBattles(1) }, "+"),',
    '            el("span", { class: "stat-label" }, "Battles fought"));',
    '        }',
    '        let imps = [];',
])
new = nl.join([
    '        const active = endeavours.find((e) => e.status === "active");',
    '        let imps = [];',
])
data = replace_once(data, old, new)

data = replace_once(data,
    '    let custodesPanel = null;' + nl + '    let custodesCard = null;' + nl,
    '    let custodesPanel = null;' + nl)

# 2) info link on the right of the active Imperative line (necron pattern)
old = nl.join([
    '            ? el("ul", { class: "bonus-list" },',
    '                el("li", {},',
    '                  el("span", { class: "bonus-name" }, activeLine)),',
])
new = nl.join([
    '            ? el("ul", { class: "bonus-list" },',
    '                el("li", {},',
    '                  el("span", { class: "bonus-name" }, activeLine),',
    '                  el("span", { class: "bonus-right" },',
    '                    el("button", {',
    '                      class: "btn-link agenda-info-link", type: "button",',
    '                      "aria-label": "Details for the active Imperative",',
    '                      onclick: () => {',
    '                        const imp = imps.find((i) => !i.is_completed);',
    '                        openModal(imp?.name ?? "Imperative", el("div", { class: "agenda-info" },',
    '                          el("p", { class: "agenda-info-type" }, "Endeavour Imperative"),',
    '                          imp?.description ? el("p", {}, imp.description) : null,',
    '                          imp?.reward_text ? el("p", {}, `Reward: ${imp.reward_text}`) : null));',
    '                      },',
    '                    }, "info"))),',
])
data = replace_once(data, old, new)

# 3) the special card no longer exists anywhere in the cards row
data = replace_once(data,
    '    if (custodesCard) cardsEl.append(custodesCard);' + nl, '')
data = replace_once(data,
    '      (currencies.length || custodesCard || bonusPanel || custodesPanel || amPanel || orksPanel)',
    '      (currencies.length || bonusPanel || custodesPanel || amPanel || orksPanel)')
data = replace_once(data,
    '            ...(currencies.length || custodesCard ? [cardsEl] : []),',
    '            ...(currencies.length ? [cardsEl] : []),')

p.write_bytes(data.encode("utf-8"))
print("oob custodes spliced OK")
