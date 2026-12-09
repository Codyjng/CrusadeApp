import re
from pathlib import Path

ROOT = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp")
C = ROOT / "docs" / "css" / "style.css"

def load(p):
    return re.sub("\r\n?", "\n", p.read_text(encoding="utf-8"))

def save(p, text):
    p.write_bytes(text.replace("\n", "\r\n").encode("utf-8"))

def rep(text, old, new, tag):
    n = text.count(old)
    if n != 1:
        raise SystemExit(f"FAIL {tag}: {n} matches")
    print("OK", tag)
    return text.replace(old, new)

raw = load(C)

raw = rep(raw,
'''.tau-point {
  display: flex;
  align-items: center;
  gap: 8px;
}''',
'''/* Shared stepper control (ui.js stepperControl): T'au points, goal
   currency trackers, OOB faction currency cards, AM logistics. */
.tau-point {
  display: flex;
  align-items: center;
  gap: 8px;
}''', "css-stepper-comment")

raw = rep(raw,
'''.step-btn {
  width: 26px; height: 26px; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--iron-2); border: 1px solid var(--line-soft); border-radius: var(--radius);
  color: var(--bone); font-size: 15px; line-height: 1; cursor: pointer; padding: 0;
}
.step-btn:hover { border-color: var(--brass-dim); }
.step-btn:focus-visible { outline: 2px solid var(--brass); outline-offset: 2px; }
.rp-balance''', ".rp-balance", "css-step-btn")

raw = rep(raw,
'''.tau-system-body {
  padding: 4px 12px 10px 24px;
  margin: -4px 0 10px;
}''',
'''.tau-system-body {
  padding: 10px 12px 12px 24px;
  margin: -4px 0 10px;
  background: var(--line-soft);
  border-radius: var(--radius);
}''', "css-body-bg")

save(C, raw)
print("DONE css")
