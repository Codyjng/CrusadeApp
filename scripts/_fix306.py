import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

P = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\js\views\faction.js")
raw = P.read_bytes()

needle = b'}, "Delete"));'
idxs = []
start = 0
while True:
    i = raw.find(needle, start)
    if i < 0:
        break
    idxs.append(i)
    start = i + 1

occ_lines = sorted({raw[:i].count(b"\n") + 1 for i in idxs})
print("occurrences:", len(idxs), "on lines:", occ_lines)

target = next((i for i in idxs if raw[:i].count(b"\n") + 1 == 306), None)
if target is None:
    raise SystemExit("FAIL: no occurrence on line 306")

fixed = raw[:target] + b'}, "Delete") : null);' + raw[target + len(needle):]
P.write_bytes(fixed)
print("OK: line 306 fixed -> }, \"Delete\") : null);")
