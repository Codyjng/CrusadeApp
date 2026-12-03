# Fix the currenciesBlock paren nesting: build currency rows in a variable first.
import re, sys
from pathlib import Path

p = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\js\views\faction.js")
raw = p.read_bytes().decode("utf-8")
prep = re.sub("\r\n?", "\n", raw)

NEW_CURR = r'''async function currenciesBlock(content, tracker, canEdit, faction) {
  const rows = await loadCurrencies(tracker, tracker.faction_id);
  // Astra Militarum: Battles left and Victories left are tracked by the
  // active Tour of Duty, so they render here bound to that tour instead of
  // being goal_currencies rows of their own.
  let amTour = null;
  if (normName(faction?.name) === "astra militarum") {
    amTour = (await db.select("am_tours", { eq: { tracker_id: tracker.id, status: "active" } }))[0] ?? null;
  }
  const amRow = (name, field) => el("tr", {},
    el("td", { class: "td-lead" }, name),
    el("td", {},
      canEdit
        ? el("input", {
            class: "input input-sm", type: "number", "aria-label": `${name} value`,
            value: amTour[field] ?? 0,
            onchange: async (e) => {
              const v = Math.max(0, Math.round(+e.target.value) || 0);
              e.target.value = String(v);
              try { await db.update("am_tours", { [field]: v }, { id: amTour.id }); toast("Saved", "ok"); }
              catch (err) { toast(err.message ?? "Could not save", "error"); }
            },
          })
        : el("span", {}, String(amTour[field] ?? 0))));
  const amRows = amTour
    ? [amRow("Battles left", "battles_left"), amRow("Victories left", "victories_left")]
    : [];
  const currRows = rows.map((c) => el("tr", {},
    el("td", { class: "td-lead" }, c.name),
    el("td", {},
      el("input", {
        class: "input input-sm", type: "number", "aria-label": `${c.name} value`,
        value: c.value ?? 0,
        onchange: async (e) => {
          try {
            await db.update("goal_currencies", { value: +e.target.value || 0 }, { id: c.id });
            toast("Saved", "ok");
          } catch (err) { toast(err.message ?? "Could not save", "error"); }
        },
      })));
  content.append(el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Goal currencies"),
    rows.length || amRows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Currency"), el("th", {}, "Value"))),
          el("tbody", {}, ...amRows, ...currRows)))
      : el("p", { class: "muted" }, "No goal currencies tracked yet."),
    !amTour && normName(faction?.name) === "astra militarum"
      ? el("p", { class: "muted" }, "Battles and victories left are tracked by the active Tour of Duty. Begin one under Tours of Duty below.")
      : null));
}'''

start_marker = "async function currenciesBlock(content, tracker, canEdit, faction) {"
end_marker = "// -------------------------------------------------- faction-specific tables"
c = prep.count(start_marker)
if c != 1:
    print(f"start marker matched {c} times - FAILED")
    sys.exit(1)
s = prep.index(start_marker)
e = prep.index(end_marker, s)
prep = prep[:s] + NEW_CURR + "\n\n" + prep[e:]
p.write_bytes(prep.replace("\n", "\r\n").encode("utf-8"))
print("currenciesBlock rewritten ok")
