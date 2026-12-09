import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

BASE = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp")

def edit(path, pairs, label):
    p = BASE / path
    data = p.read_bytes()
    for old, new in pairs:
        n = data.count(old)
        if n == 0 and new in data:
            continue  # already applied
        assert n == 1, f"{label}: expected 1 match, got {n} for {old[:60]!r}"
        data = data.replace(old, new)
    p.write_bytes(data)
    print("OK", label)

CRLF = b"\r\n"
LF = b"\n"

# ---- oob.js ----
oob_old_block = (
    b'    grid.replaceChildren();' + CRLF +
    b'    const groups = {};' + CRLF +
    b'    for (const u of shown) (groups[u.battlefield_role ?? "Units"] ??= []).push(u);' + CRLF +
    b'    let togglePlaced = false;' + CRLF +
    b'    for (const role of roleOrder.concat(Object.keys(groups).filter((g) => !roleOrder.includes(g)))) {' + CRLF +
    b'      if (!groups[role]) continue;' + CRLF +
    b'      // the Cards/List toggle sits on the right side of the "Units" heading' + CRLF +
    b'      // (or the first heading when every unit carries a battlefield role)' + CRLF +
    b'      const showToggle = role === "Units" || (!togglePlaced && !groups.Units);' + CRLF +
    b'      if (showToggle) togglePlaced = true;' + CRLF +
    b'      grid.append(el("div", { class: "unit-role-head" },' + CRLF +
    b'        el("h3", { class: "unit-role" }, role),' + CRLF +
    b'        showToggle ? headActions : null));' + CRLF +
    b'      grid.append(unitView === "list"' + CRLF +
    b'        ? unitList(groups[role], honorLinks, scarLinks, honorById, scarById)' + CRLF +
    b'        : el("div", { class: "unit-cards" },' + CRLF +
    b'            ...groups[role].map((u) => unitCard(u, honorLinks, scarLinks, honorById, scarById))));' + CRLF +
    b'    }' + CRLF +
    b'    if (Object.keys(groups).length === 0)' + CRLF +
    b'      grid.append(el("p", { class: "muted" }, "No units match the current filters."));' + CRLF
)
oob_new_block = (
    b'    grid.replaceChildren();' + CRLF +
    b'    if (!shown.length)' + CRLF +
    b'      grid.append(el("p", { class: "muted" }, "No units match the current filters."));' + CRLF +
    b'    else {' + CRLF +
    b'      grid.append(el("div", { class: "unit-role-head" },' + CRLF +
    b'        el("h3", { class: "unit-role" }, "Units"), headActions));' + CRLF +
    b'      grid.append(unitView === "list"' + CRLF +
    b'        ? unitList(shown, honorLinks, scarLinks, honorById, scarById)' + CRLF +
    b'        : el("div", { class: "unit-cards" },' + CRLF +
    b'            ...shown.map((u) => unitCard(u, honorLinks, scarLinks, honorById, scarById))));' + CRLF +
    b'    }' + CRLF
)
edit("docs/js/views/oob.js", [
    (b'  const roleOrder = ["Character", "Battleline", "Troops", "Elite", "Fast Attack", "Heavy Support", "Units"];' + CRLF, b""),
    (b'        u.name, u.battlefield_role, u.enhancements, u.unit_composition, u.notes,' + CRLF,
     b'        u.name, u.enhancements, u.unit_composition, u.notes,' + CRLF),
    (oob_old_block, oob_new_block),
], "oob.js")

# ---- all-units.js ----
au_old_block = (
    b'    grid.replaceChildren();' + CRLF +
    b'    const groups = {};' + CRLF +
    b'    for (const u of shown) (groups[u.battlefield_role ?? "Units"] ??= []).push(u);' + CRLF +
    b'    for (const role of roleOrder.concat(Object.keys(groups).filter((g) => !roleOrder.includes(g)))) {' + CRLF +
    b'      if (!groups[role]) continue;' + CRLF +
    b'      grid.append(el("div", { class: "unit-role-head" },' + CRLF +
    b'        el("h3", { class: "unit-role" }, role)));' + CRLF +
    b'      grid.append(allView === "list"' + CRLF +
    b'        ? unitList(groups[role])' + CRLF +
    b'        : el("div", { class: "unit-cards" },' + CRLF +
    b'            ...groups[role].map((u) => unitCard(u))));' + CRLF +
    b'    }' + CRLF +
    b'    if (!Object.keys(groups).length)' + CRLF +
    b'      grid.append(el("p", { class: "muted" }, "No units match the current filters."));' + CRLF
)
au_new_block = (
    b'    grid.replaceChildren();' + CRLF +
    b'    if (!shown.length)' + CRLF +
    b'      grid.append(el("p", { class: "muted" }, "No units match the current filters."));' + CRLF +
    b'    else {' + CRLF +
    b'      grid.append(el("div", { class: "unit-role-head" },' + CRLF +
    b'        el("h3", { class: "unit-role" }, "Units")));' + CRLF +
    b'      grid.append(allView === "list"' + CRLF +
    b'        ? unitList(shown)' + CRLF +
    b'        : el("div", { class: "unit-cards" },' + CRLF +
    b'            ...shown.map((u) => unitCard(u))));' + CRLF +
    b'    }' + CRLF
)
edit("docs/js/views/all-units.js", [
    (b'  const roleOrder = ["Character", "Battleline", "Troops", "Elite", "Fast Attack", "Heavy Support", "Units"];' + LF, b""),
    (b'        u.name, u.battlefield_role, u.enhancements, u.unit_composition, u.notes,' + LF,
     b'        u.name, u.enhancements, u.unit_composition, u.notes,' + LF),
    (au_old_block.replace(CRLF, LF), au_new_block.replace(CRLF, LF)),
], "all-units.js")

# ---- copy-units.js ----
edit("docs/js/views/copy-units.js", [
    (b'`${u.battlefield_role ?? ""}${u.points ? ` \xc2\xb7 ${u.points} pts` : ""} \xc2\xb7 ${u.xp ?? 0} XP`',
     b'`${u.points ? `${u.points} pts \xc2\xb7 ` : ""}${u.xp ?? 0} XP`'),
    (b'          name: u.name, battlefield_role: u.battlefield_role, points: u.points ?? 0,' + LF,
     b'          name: u.name, points: u.points ?? 0,' + LF),
], "copy-units.js")

# ---- mock-data.js (fixture only, keep it matching the schema) ----
import re
p = BASE / "docs/js/mock-data.js"
data = p.read_bytes()
data, n = re.subn(rb' battlefield_role: "[^"]*",', b"", data)
p.write_bytes(data)
print("OK mock-data.js:", n, "fields removed")
