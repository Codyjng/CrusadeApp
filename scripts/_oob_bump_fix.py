import re
from pathlib import Path

ROOT = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp")
O = ROOT / "docs" / "js" / "views" / "oob.js"

def load(p):
    return re.sub("\r\n?", "\n", p.read_text(encoding="utf-8"))

raw = load(O)
old = '''  if (tracker || currencies.length) {
    const valEls = new Map();
    const bump = async (c, delta) => {
      const next = Math.max(0, Math.round(+c.value ?? 0) + delta);
      c.value = next;
      const val = valEls.get(c.id);
      if (val) val.value = String(next);
      try { await db.update("goal_currencies", { value: next }, { id: c.id }); }
      catch (e) { toast(e.message ?? "Could not save", "error"); }
    };
'''
new = '''  if (tracker || currencies.length) {
'''
n = raw.count(old)
if n != 1:
    raise SystemExit(f"FAIL bump-block: {n} matches")
O.write_bytes(raw.replace(old, new).replace("\n", "\r\n").encode("utf-8"))
print("OK bump-block removed")
