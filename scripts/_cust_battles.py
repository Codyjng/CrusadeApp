import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
p = Path(__file__).resolve().parent.parent / "docs" / "js" / "views" / "faction.js"
raw = p.read_bytes().decode("utf-8")
text = re.sub("\r\n?", "\n", raw)


def rep(tag, old, new):
    global text
    n = text.count(old)
    if n != 1:
        print(f"{tag}: matched {n} times - FAILED")
        sys.exit(1)
    text = text.replace(old, new)
    print(f"{tag}: ok")


# --- Custodes: battles fought leaves the Endeavours area ---

# 1. drop the now-unused battle limit constant
rep("E1 limit const",
    "const CUSTODES_BATTLE_LIMIT = 9;\nconst rerender",
    "const rerender")

# 2. drop the atLimit calculation
rep("E2 atLimit",
    "  const atLimit = (e.battles_fought ?? 0) >= CUSTODES_BATTLE_LIMIT;\n",
    "")

# 3. row meta no longer leads with the battle count
rep("E3 meta",
    '  const meta = [`${e.battles_fought ?? 0} battle${(e.battles_fought ?? 0) === 1 ? "" : "s"}`];',
    "  const meta = [];")

# 4. remove the whole battles stepper / read-only / warning block from the
#    active Endeavour body (line-range delete: battlesInput line up to but not
#    including the activeImp line, avoiding unicode escapes in anchors)
lines = text.split("\n")
i1 = next(i for i, l in enumerate(lines) if 'const battlesInput = el("input"' in l)
i2 = next(i for i, l in enumerate(lines)
          if "const activeImp = imps.find((i) => !i.is_completed);" in l and i > i1)
removed = len(lines[i1:i2])
del lines[i1:i2]
text = "\n".join(lines)
print(f"E4 battles block: removed {removed} lines")

# 5. imperative rows no longer take atLimit
rep("E5 imps map",
    "imps.map((imp) => custodesImpRow(imp, activeImp, atLimit, canEdit))",
    "imps.map((imp) => custodesImpRow(imp, activeImp, canEdit))")
rep("E6 imp signature",
    "function custodesImpRow(imp, activeImp, atLimit, canEdit)",
    "function custodesImpRow(imp, activeImp, canEdit)")
rep("E7 imp gate",
    "if (canEdit && isActive && !atLimit) {",
    "if (canEdit && isActive) {")

# --- Astra Militarum: tour head row on top, body below (tau/custodes pattern) ---

rep("E8 tour row",
    'const row = el("div", { class: "tau-system-row" }, head, body);',
    'const row = el("div", { class: "tau-system-row" }, head);')
rep("E9 tour return",
    "    return row;\n  };\n  for (const t of tours) block.append(tourRow(t));",
    "    return [row, body];\n  };\n  for (const t of tours) block.append(...tourRow(t));")

p.write_bytes(text.replace("\n", "\r\n").encode("utf-8"))
print("saved CRLF")
