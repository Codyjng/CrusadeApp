import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

p = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\js\views\standings.js")
data = p.read_bytes()
i = data.find(b"const aStats")
print(repr(data[i-40:i+700]))
