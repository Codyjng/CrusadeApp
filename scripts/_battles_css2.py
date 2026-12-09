import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

p = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\css\style.css")
data = p.read_bytes()
old = b".bulk-count { color: var(--muted); font-size: 13px; margin-right: auto; }\r\n"
assert data.count(old) == 1, "anchor not unique"
new = old + b".battle-list[hidden] { display: none; }\r\n"
p.write_bytes(data.replace(old, new))
print("OK hidden rule added")
