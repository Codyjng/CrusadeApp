import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

BASE = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp")
CRLF = b"\r\n"
DOT = "\u00b7".encode("utf-8")  # ·

def edit(path, pairs, label):
    p = BASE / path
    data = p.read_bytes()
    for old, new in pairs:
        n = data.count(old)
        if n == 0 and new in data:
            continue  # already applied
        assert n == 1, f"{label}: expected 1 match, got {n} for {old[:70]!r}"
        data = data.replace(old, new)
    p.write_bytes(data)
    print("OK", label)

# ---- unit-modal.js: Units destroyed input in the Record section + save ----
edit("docs/js/views/unit-modal.js", [
    (b'  const played = el("input", { class: "input", type: "number", value: unit?.battles_played ?? 0 });' + CRLF,
     b'  const played = el("input", { class: "input", type: "number", value: unit?.battles_played ?? 0 });' + CRLF +
     b'  const kills = el("input", { class: "input", type: "number", value: unit?.units_destroyed_total ?? 0 });' + CRLF),
    (b'    el("div", { class: "grid-2" }, field("Battles played", played), field("Battles survived", survived)),' + CRLF,
     b'    el("div", { class: "grid-2" }, field("Battles played", played), field("Battles survived", survived), field("Units destroyed", kills)),' + CRLF),
    (b'battles_played: +played.value || 0, battles_survived: +survived.value || 0,',
     b'battles_played: +played.value || 0, battles_survived: +survived.value || 0, units_destroyed_total: +kills.value || 0,'),
], "unit-modal.js")

# ---- oob.js: kills on the unit card and in the list table ----
oob_card_old = (b'`${u.xp ?? 0} XP ' + DOT + b' ${cp} CP${showTally ? ` ' + DOT +
                b' tally ${u.tyrannic_war_vet_tally ?? 0}` : ""}`')
oob_card_new = (b'`${u.xp ?? 0} XP ' + DOT + b' ${cp} CP ' + DOT +
                b' ${u.units_destroyed_total ?? 0} kills${showTally ? ` ' + DOT +
                b' tally ${u.tyrannic_war_vet_tally ?? 0}` : ""}`')
edit("docs/js/views/oob.js", [
    (oob_card_old, oob_card_new),
    (b'      el("th", {}, "Points"),' + CRLF + b'      el("th", {}, "Honors"),',
     b'      el("th", {}, "Points"),' + CRLF + b'      el("th", {}, "Kills"),' + CRLF + b'      el("th", {}, "Honors"),'),
    (b'        el("td", {}, String(u.points ?? 0)),' + CRLF + b'        el("td", {}, String(hCount)),',
     b'        el("td", {}, String(u.points ?? 0)),' + CRLF + b'        el("td", {}, String(u.units_destroyed_total ?? 0)),' + CRLF + b'        el("td", {}, String(hCount)),'),
], "oob.js")

# ---- all-units.js: same card line and table column ----
au_card_old = (b'`${u.xp ?? 0} XP ' + DOT + b' ${unitCp(u)} CP${showTally ? ` ' + DOT +
               b' tally ${u.tyrannic_war_vet_tally ?? 0}` : ""}`')
au_card_new = (b'`${u.xp ?? 0} XP ' + DOT + b' ${unitCp(u)} CP ' + DOT +
               b' ${u.units_destroyed_total ?? 0} kills${showTally ? ` ' + DOT +
               b' tally ${u.tyrannic_war_vet_tally ?? 0}` : ""}`')
edit("docs/js/views/all-units.js", [
    (au_card_old, au_card_new),
    (b'        el("th", {}, "Points"),' + CRLF + b'        el("th", {}, "Honors"),',
     b'        el("th", {}, "Points"),' + CRLF + b'        el("th", {}, "Kills"),' + CRLF + b'        el("th", {}, "Honors"),'),
    (b'          el("td", {}, String(u.points ?? 0)),' + CRLF + b'          el("td", {}, String(hCount)),',
     b'          el("td", {}, String(u.points ?? 0)),' + CRLF + b'          el("td", {}, String(u.units_destroyed_total ?? 0)),' + CRLF + b'          el("td", {}, String(hCount)),'),
], "all-units.js")
