import sys, re
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp")

def load(p):
    raw = p.read_bytes().decode("utf-8")
    return re.sub(r"\r\n?", "\n", raw), ("\r\n" in raw)

def save(p, text, crlf):
    p.write_bytes((text.replace("\n", "\r\n") if crlf else text).encode("utf-8"))

def rep(text, old, new, tag):
    n = text.count(old)
    if n != 1:
        sys.exit(f"FAIL {tag}: {n} matches")
    return text.replace(old, new, 1)

# 1. ui.js: append the shared stepper control
ui = ROOT / "docs" / "js" / "ui.js"
text, crlf = load(ui)
if "stepperControl" in text:
    sys.exit("FAIL ui.js: stepperControl already present")
STEPPER = '''
// Shared stepper control: the standard -/+ number control used everywhere
// (T'au point trackers, goal currencies, OOB currency cards, AM logistics).
// The caller supplies the save logic via onChange(next); the display updates
// immediately and a rejected onChange promise is ignored (the caller toasts
// its own errors). Values clamp at 0.
export function stepperControl({ label, value = 0, canEdit, onChange, showLabel = true, wrapClass = "tau-point", inputClass = "input input-sm step-input", numClass = "tau-point-num" }) {
  const num = el("span", { class: numClass }, String(Math.round(+value || 0)));
  const input = el("input", {
    class: inputClass, type: "number", min: 0,
    "aria-label": label, value: Math.round(+value || 0),
  });
  const apply = (next) => {
    next = Math.max(0, Math.round(+next || 0));
    if (canEdit) input.value = String(next);
    else num.textContent = String(next);
    try {
      const r = onChange?.(next);
      if (r && typeof r.catch === "function") r.catch(() => {});
    } catch {}
  };
  if (canEdit) input.addEventListener("change", () => apply(+input.value));
  const kids = showLabel ? [el("span", { class: "tau-point-label" }, label)] : [];
  kids.push(canEdit ? input : num);
  const wrap = el("div", { class: wrapClass }, ...kids);
  if (canEdit) wrap.append(
    el("button", { class: "btn btn-sm", type: "button", "aria-label": `decrease ${label}`, onclick: () => apply((+input.value || 0) - 1) }, "\\u2212"),
    el("button", { class: "btn btn-sm", type: "button", "aria-label": `increase ${label}`, onclick: () => apply((+input.value || 0) + 1) }, "+"));
  return wrap;
}
'''
text = text.rstrip("\n") + "\n" + STEPPER
save(ui, text, crlf)

# 2. faction.js import
fj = ROOT / "docs" / "js" / "views" / "faction.js"
text, crlf = load(fj)
text = rep(text,
  'import { el, openModal, closeModal, toast, confirmDelete, fmtDate } from "../ui.js";',
  'import { el, openModal, closeModal, toast, confirmDelete, fmtDate, stepperControl } from "../ui.js";',
  "faction import")
save(fj, text, crlf)

# 3. oob.js import
oj = ROOT / "docs" / "js" / "views" / "oob.js"
text, crlf = load(oj)
text = rep(text,
  'import { el, $, esc, toast, fmtDate, openModal, closeModal } from "../ui.js";',
  'import { el, $, esc, toast, fmtDate, openModal, closeModal, stepperControl } from "../ui.js";',
  "oob import")
save(oj, text, crlf)
print("OK _stepper_ui")
