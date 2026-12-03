# Astra Militarum rework: tour-bound goal currency rows + Custodes-style collapsible tour rows.
# Byte-level splice on faction.js (mixed line endings): normalize to \n, edit, save back as CRLF.
import re, sys
from pathlib import Path

p = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\js\views\faction.js")
raw = p.read_bytes().decode("utf-8")
prep = re.sub("\r\n?", "\n", raw)
edits = []

def splice(tag, start_marker, end_marker, new_text, include_end=False):
    """Replace raw[start_marker .. end_marker) with new_text. Fails loudly if not found once."""
    global prep
    c = prep.count(start_marker)
    if c != 1:
        print(f"{tag}: start marker matched {c} times - FAILED")
        sys.exit(1)
    s = prep.index(start_marker)
    e = prep.index(end_marker, s + len(start_marker))
    prep = prep[:s] + new_text + (prep[e:] if include_end else prep[e + len(end_marker):])
    edits.append((tag, len(new_text)))

def replace_once(tag, old, new):
    global prep
    c = prep.count(old)
    if c != 1:
        print(f"{tag}: matched {c} times - FAILED")
        sys.exit(1)
    prep = prep.replace(old, new)
    edits.append((tag, len(new)))

# E1: pass canEdit + faction into currenciesBlock
replace_once("E1 call site",
    "    await currenciesBlock(content, tracker);",
    "    await currenciesBlock(content, tracker, canEdit, faction);")

# E2: rewrite currenciesBlock with AM tour-bound rows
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
  content.append(el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Goal currencies"),
    rows.length || amRows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Currency"), el("th", {}, "Value"))),
          el("tbody", {}, ...amRows, ...rows.map((c) => el("tr", {},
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
              }))))))
      : el("p", { class: "muted" }, "No goal currencies tracked yet."),
    !amTour && normName(faction?.name) === "astra militarum"
      ? el("p", { class: "muted" }, "Battles and victories left are tracked by the active Tour of Duty. Begin one under Tours of Duty below.")
      : null));
}'''
splice("E2 currenciesBlock",
    "async function currenciesBlock(content, tracker) {",
    "// -------------------------------------------------- faction-specific tables",
    NEW_CURR + "\n\n", include_end=True)

# E3: drop the now-unused past list
replace_once("E3 drop past",
    '  const active = tours.find((t) => t.status === "active");\n  const past = tours.filter((t) => t.status !== "active");',
    '  const active = tours.find((t) => t.status === "active");')

# E4: block head becomes manage-head with + New Tour (one active at a time)
replace_once("E4 block head",
    r'''  const block = el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Tours of Duty"),
    el("p", { class: "muted" },
      active
        ? `A Tour of Duty is in progress: ${active.battles_left ?? 0} battles and ${active.victories_left ?? 0} victories remaining.`
        : "No Tour of Duty is in progress. Begin one before the force's next battle."));''',
    r'''  const block = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Tours of Duty"),
      el("span", { class: "muted" },
        active ? "A Tour of Duty is in progress." : "No Tour of Duty is in progress."),
      canEdit && !active
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openAmTourModal(tracker) }, "+ New Tour")
        : null));''')

# E5: replace active card + past table with collapsible tour rows
NEW_TOURS = r'''  // --- tours as collapsible rows, Custodes style: the active tour starts
  // expanded, completed ones start collapsed but keep their final logistics
  const tourRow = (t) => {
    const isActive = t.status === "active";
    const body = el("div", { class: "tau-system-body" });
    const caret = el("span", { class: "tau-caret" }, "\u25BE");
    const logMeta = AM_LOGISTICS.map((c) => String(t[c.key] ?? 0)).join("/");
    const meta = isActive
      ? `${t.battles_left ?? 0} battles left \u00B7 ${t.victories_left ?? 0} victories left \u00B7 Logistics ${logMeta}`
      : `Logistics ${logMeta}${t.created_at ? ` \u00B7 begun ${fmtDate(t.created_at)}` : ""}`;
    const head = el("div", {
      class: "tau-system-head",
      onclick: () => { body.hidden = !body.hidden; caret.textContent = body.hidden ? "\u25B8" : "\u25BE"; },
    },
      caret,
      el("span", { class: "tau-system-name" }, "Tour of Duty"),
      el("span", { class: "tag" + (isActive ? " tag-honor" : "") }, isActive ? "Active" : "Completed"),
      el("span", { class: "tau-system-meta" }, meta));

    if (isActive) {
      const setLog = async (key, next) => {
        const v = Math.max(0, Math.round(next) || 0);
        if (v === (t[key] ?? 0)) return;
        t[key] = v;
        try { await db.update("am_tours", { [key]: v }, { id: t.id }); rerender(); }
        catch (e) { toast(e.message ?? "Could not save", "error"); }
      };
      body.append(el("div", { class: "am-log-rows" },
        ...AM_LOGISTICS.map((cat) => {
          const v = t[cat.key] ?? 0;
          const effect = v === 2 ? `Surplus: ${cat.surplus}`
            : v === 0 ? `Deficiency: ${cat.deficiency}`
            : "No effect this tour.";
          return el("div", { class: `am-log-row am-log-${v === 2 ? "surplus" : v === 0 ? "deficiency" : "even"}` },
            el("div", { class: "am-log-row-head" },
              canEdit
                ? el("span", { class: "cust-battles" },
                    el("button", { class: "step-btn", type: "button", "aria-label": `Remove a ${cat.label} point`, onclick: () => setLog(cat.key, v - 1) }, "\u2212"),
                    el("span", { class: "am-log-count" }, String(v)),
                    el("button", { class: "step-btn", type: "button", "aria-label": `Add a ${cat.label} point`, onclick: () => setLog(cat.key, v + 1) }, "+"))
                : el("span", { class: "am-log-count" }, String(v)),
              el("span", { class: "am-log-chip-name" }, cat.label),
              el("span", { class: `tag${v === 2 ? " tag-honor" : v === 0 ? " tag-scar" : ""}` }, amLogTag(v)),
              el("button", {
                class: "btn-link agenda-info-link", type: "button",
                "aria-label": `Details for ${cat.label} logistics`,
                onclick: () => amLogInfoModal(cat, v),
              }, "info")),
            el("p", { class: "am-log-effect" }, effect));
        })));
      if (canEdit && (t.battles_left ?? 0) === 0 && (t.victories_left ?? 0) === 0) {
        body.append(el("div", { class: "btn-row" },
          el("button", {
            class: "btn btn-primary",
            onclick: async () => {
              if (!(await confirmDelete("Complete this Tour of Duty? Any Commendation points not yet spent are lost."))) return;
              try {
                await db.update("am_tours", { status: "completed" }, { id: t.id });
                toast("Tour of Duty completed", "ok");
                rerender();
              } catch (e) { toast(e.message ?? "Could not save", "error"); }
            },
          }, "Complete Tour of Duty")));
      }
    }
    if (canEdit) {
      body.append(el("div", { class: "btn-row" },
        el("button", {
          class: "btn btn-sm btn-danger",
          onclick: async () => {
            if (!(await confirmDelete(isActive
              ? "Delete this Tour of Duty? Its remaining battles, victories and Logistics are lost."
              : "Delete this past Tour of Duty?"))) return;
            try {
              await db.remove("am_tours", { id: t.id });
              toast("Tour of Duty deleted", "ok");
              rerender();
            } catch (e) { toast(e.message ?? "Could not delete", "error"); }
          },
        }, "Delete")));
    }

    const row = el("div", { class: "tau-system-row" }, head, body);
    if (!isActive) { body.hidden = true; caret.textContent = "\u25B8"; }
    return row;
  };
  for (const t of tours) block.append(tourRow(t));
  if (!tours.length) {
    block.append(el("p", { class: "muted" }, "No Tours of Duty yet. Begin one before the force's next battle."));
  }
  content.append(block);
'''
splice("E5 tour rows",
    "  // --- active tour card",
    "  content.append(block);",
    NEW_TOURS)

p.write_bytes(prep.replace("\n", "\r\n").encode("utf-8"))
for tag, ln in edits:
    print(f"{tag}: ok len={ln}")
print("saved, crlf:", "\r\n" in prep.replace("\n", "\r\n"))
