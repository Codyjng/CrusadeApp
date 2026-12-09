# -*- coding: utf-8 -*-
# Rerender the page when a Stompin' points change crosses a WAAAGH! stage threshold.
import sys, io
sys.stdout.reconfigure(encoding="utf-8")

BASE = r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp"

def rep(path, old, new, label):
    with io.open(path, "r", encoding="utf-8", newline="") as f:
        text = f.read()
    eol = "\r\n" if "\r\n" in text else "\n"
    o = old.replace("\n", eol)
    n = new.replace("\n", eol)
    count = text.count(o)
    if count != 1:
        print(f"FAIL {label}: {count} matches")
        sys.exit(1)
    with io.open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text.replace(o, n))
    print(f"OK {label}")

FACTION = BASE + r"\docs\js\views\faction.js"
OOB = BASE + r"\docs\js\views\oob.js"

rep(FACTION, """        onChange: async (next) => {
          try { await db.update("goal_currencies", { value: next }, { id: c.id }); toast("Saved", "ok"); }
          catch (err) { toast(err.message ?? "Could not save", "error"); }
        },""", """        onChange: async (next) => {
          try {
            await db.update("goal_currencies", { value: next }, { id: c.id });
            toast("Saved", "ok");
            if (normName(c.name) === "stompin' points") {
              const stage = (v) => (v >= 50 ? 3 : v >= 25 ? 2 : v >= 10 ? 1 : 0);
              if (stage(Math.round(+c.value ?? 0)) !== stage(Math.round(+next ?? 0))) {
                window.dispatchEvent(new HashChangeEvent("hashchange"));
              }
            }
          }
          catch (err) { toast(err.message ?? "Could not save", "error"); }
        },""", "faction-currRows")

rep(OOB, """          onChange: async (next) => {
            c.value = next;
            try { await db.update("goal_currencies", { value: next }, { id: c.id }); }
            catch (e) { toast(e.message ?? "Could not save", "error"); }
          },""", """          onChange: async (next) => {
            const prev = c.value;
            c.value = next;
            try {
              await db.update("goal_currencies", { value: next }, { id: c.id });
              const nm = (c.name ?? "").replace(/[\\u2018\\u2019]/g, "'").trim().toLowerCase();
              if (nm === "stompin' points") {
                const stage = (v) => (v >= 50 ? 3 : v >= 25 ? 2 : v >= 10 ? 1 : 0);
                if (stage(Math.round(+prev ?? 0)) !== stage(Math.round(+next ?? 0))) {
                  window.dispatchEvent(new HashChangeEvent("hashchange"));
                }
              }
            }
            catch (e) { toast(e.message ?? "Could not save", "error"); }
          },""", "oob-cards")
