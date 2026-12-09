import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

p = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\js\views\standings.js")
data = p.read_bytes()

old = (
    b"  for (const p of parts) {\n"
    b"    const s = aStats[allianceOf(p)];\n"
    b"    if (!s) continue;\n"
    b"    if (p.result) s.played++;\n"
    b"    if (p.result === \"win\") s.won++;\n"
    b"    else if (p.result === \"loss\") s.lost++;\n"
    b"    else if (p.result === \"draw\") s.drawn++;\n"
    b"    if (p.score_points != null) s.vp += p.score_points;\n"
    b"  }\n"
)

new = (
    b"  // a battle counts once per alliance: the alliance's result is its best\n"
    b"  // outcome in that battle (win if any member won, else draw, else loss)\n"
    b"  const battleAlliance = {};\n"
    b"  for (const p of parts) {\n"
    b"    const a = allianceOf(p);\n"
    b"    if (!a || !p.result) continue;\n"
    b"    const key = `${p.battle_id}:${a}`;\n"
    b"    const cur = battleAlliance[key];\n"
    b"    if (!cur\n"
    b"      || (p.result === \"win\" && cur !== \"win\")\n"
    b"      || (p.result === \"draw\" && cur === \"loss\")) {\n"
    b"      battleAlliance[key] = p.result;\n"
    b"    }\n"
    b"  }\n"
    b"  for (const key of Object.keys(battleAlliance)) {\n"
    b"    const s = aStats[key.split(\":\")[1]];\n"
    b"    if (!s) continue;\n"
    b"    s.played++;\n"
    b"    if (battleAlliance[key] === \"win\") s.won++;\n"
    b"    else if (battleAlliance[key] === \"loss\") s.lost++;\n"
    b"    else s.drawn++;\n"
    b"  }\n"
    b"  for (const p of parts) {\n"
    b"    const s = aStats[allianceOf(p)];\n"
    b"    if (!s) continue;\n"
    b"    if (p.score_points != null) s.vp += p.score_points;\n"
    b"  }\n"
)

count = data.count(old)
print("matches:", count)
if count != 1:
    sys.exit("expected exactly 1 match, aborting")
p.write_bytes(data.replace(old, new))
print("patched OK")
