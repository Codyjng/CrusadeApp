# Fix two paren-count errors in currenciesBlock (unique anchors this time).
import re, sys
from pathlib import Path

p = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\js\views\faction.js")
raw = p.read_bytes().decode("utf-8")
prep = re.sub("\r\n?", "\n", raw)

pairs = [
    # amRow: drop one extra close paren
    ('        : el("span", {}, String(amTour[field] ?? 0))));',
     '        : el("span", {}, String(amTour[field] ?? 0)));'),
    # currRows: add the missing map close paren (anchored by the following line)
    ('        },\n      })));\n  content.append(el("section", { class: "manage-block" },',
     '        },\n      }))));\n  content.append(el("section", { class: "manage-block" },'),
]
for old, new in pairs:
    c = prep.count(old)
    if c != 1:
        print(f"anchor matched {c} times: {old[:60]!r} - FAILED")
        sys.exit(1)
    prep = prep.replace(old, new)
p.write_bytes(prep.replace("\n", "\r\n").encode("utf-8"))
print("paren fixes applied")
