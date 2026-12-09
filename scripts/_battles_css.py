import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

p = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\css\style.css")
data = p.read_bytes()
assert b"phase-head" not in data, "CSS block already present"
block = (
    "\r\n/* ---- Battles: collapsible phases, phase filter, multi-select ---- */\r\n"
    ".phase-head {\r\n"
    "  width: 100%; display: flex; align-items: center; gap: 10px;\r\n"
    "  background: none; border: none; padding: 0; margin: 0;\r\n"
    "  cursor: pointer; color: var(--bone); font: inherit; text-align: left;\r\n"
    "}\r\n"
    ".phase-head .phase-title { display: inline-flex; align-items: center; gap: 10px; }\r\n"
    ".phase-caret { color: var(--brass-dim); font-size: 14px; transition: transform 0.15s ease; }\r\n"
    ".phase-head.is-collapsed .phase-caret { transform: rotate(-90deg); }\r\n"
    ".phase-count { margin-left: auto; color: var(--muted); font-size: 13px; white-space: nowrap; }\r\n"
    ".battle-check { flex: none; width: 16px; height: 16px; accent-color: var(--brass-bright); cursor: pointer; margin-top: 2px; }\r\n"
    ".bulk-bar {\r\n"
    "  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;\r\n"
    "  background: var(--iron-2); border: 1px solid var(--brass-dim);\r\n"
    "  border-radius: var(--radius); padding: 8px 14px; margin-bottom: 18px;\r\n"
    "}\r\n"
    ".bulk-count { color: var(--muted); font-size: 13px; margin-right: auto; }\r\n"
).encode("utf-8")
if not data.endswith(b"\r\n"):
    data += b"\r\n"
p.write_bytes(data + block)
print("OK css appended")
