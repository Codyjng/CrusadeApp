import sys
from pathlib import Path

p = Path("docs/js/views/faction.js")
data = p.read_bytes().decode("utf-8")
nl = "\r\n" if "\r\n" in data else "\n"

NEW = '''async function custodesBlock(content, tracker, canEdit) {
  const endeavours = await db.select("custodes_endeavours", { eq: { tracker_id: tracker.id }, order: "created_at" });
  const active = endeavours.find((e) => e.status === "active");
  const allImps = endeavours.length
    ? await db.select("custodes_imperatives", { in: { endeavour_id: endeavours.map((e) => e.id) }, order: "position" })
    : [];
  const dishonours = await db.select("custodes_dishonours", { eq: { tracker_id: tracker.id }, order: "created_at" });

  const block = el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Magisterium Lex Ultima"),
    el("p", { class: "muted" },
      active
        ? `An Endeavour is in progress: ${allImps.filter((i) => i.endeavour_id === active.id && i.is_completed).length} of 3 Imperatives complete.`
        : "No Endeavour is in progress. The force may claim the Magisterium Lex Ultima before its next battle."));
  block.append(rulesExplainer([
    "If your force includes Trajann Valoris or any SHIELD-CAPTAIN and you are not on an Endeavour, you can claim the Magisterium Lex Ultima before a battle.",
    "Claiming commences an Endeavour: roll three Imperatives (a D6 of 1-3 uses the Emperor's Domain table, 4-6 the Shadow of the Throne table, then a second D6 picks within it) and complete them in sequence, one at a time.",
    "At the end of a battle, mark the active Imperative complete if you achieved it; the next Imperative then becomes active.",
    "Complete all three to claim an Endeavour Reward: with all three done you choose which of the three rewards to take. Instant rewards apply immediately; Persistent rewards are noted on the Endeavour and you can select one to be active each battle, adding 1 to your Crusade points for that battle.",
    "You can abandon an Endeavour at the end of a battle, and an Endeavour not finished within nine battles is abandoned. Abandoning means selecting a Dishonour, which stays with the force; if two of the three Imperatives were complete, one of their two rewards is claimed at random and the other is lost.",
  ]));

  block.append(el("div", { class: "manage-head" },
    el("h3", { class: "cust-sub-title" }, "Endeavours"),
    canEdit && !active
      ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openCustodesRollModal(tracker, endeavours) }, "+ Endeavour")
      : null));

  if (!endeavours.length) {
    block.append(el("p", { class: "muted" }, "No Endeavours yet."));
  } else {
    for (const e of endeavours) {
      block.append(custodesEndeavourRow(
        e,
        allImps.filter((i) => i.endeavour_id === e.id),
        dishonours.filter((d) => d.endeavour_id === e.id),
        canEdit));
    }
  }
  content.append(block);
}

// one Endeavour as a collapsible row, tau-systems style: the active Endeavour
// starts expanded, completed and abandoned ones start collapsed but keep their
// claimed rewards and any lasting Dishonours visible on the row and in the body
function custodesEndeavourRow(e, imps, dishs, canEdit) {
  const isActive = e.status === "active";
  const doneCount = imps.filter((i) => i.is_completed).length;
  const claimedImps = imps.filter((i) => i.is_claimed);
  const atLimit = (e.battles_fought ?? 0) >= CUSTODES_BATTLE_LIMIT;

  const body = el("div", { class: "tau-system-body" });
  const caret = el("span", { class: "tau-caret" }, "\\u25BE");

  const meta = [`${e.battles_fought ?? 0} battle${(e.battles_fought ?? 0) === 1 ? "" : "s"}`];
  if (claimedImps.length) meta.push(claimedImps.map((i) => i.name).join(" / "));
  if (dishs.length) meta.push(`Dishonour: ${dishs.map((d) => d.name).join(", ")}`);

  const head = el("div", {
    class: "tau-system-head",
    onclick: () => { body.hidden = !body.hidden; caret.textContent = body.hidden ? "\\u25B8" : "\\u25BE"; },
  },
    caret,
    el("span", { class: "tau-system-name" }, "Endeavour"),
    el("span", { class: "tag" + (isActive ? " tag-honor" : "") },
      isActive ? "Active" : e.status === "completed" ? "Completed" : "Abandoned"),
    el("span", { class: "tau-system-meta" }, meta.join(" \\u00B7 ")));

  if (isActive) {
    const battlesInput = el("input", { class: "step-input", type: "number", min: 0, max: CUSTODES_BATTLE_LIMIT, "aria-label": "Battles fought", value: e.battles_fought ?? 0 });
    const setBattles = async (next) => {
      const v = Math.max(0, Math.min(CUSTODES_BATTLE_LIMIT, Math.round(next) || 0));
      if (v === (e.battles_fought ?? 0)) { battlesInput.value = String(v); return; }
      e.battles_fought = v;
      battlesInput.value = String(v);
      try { await db.update("custodes_endeavours", { battles_fought: v }, { id: e.id }); rerender(); }
      catch (err) { toast(err.message ?? "Could not save", "error"); }
    };
    battlesInput.addEventListener("change", () => setBattles(+battlesInput.value));
    const battles = el("span", { class: "cust-battles-num" }, `${e.battles_fought ?? 0} of ${CUSTODES_BATTLE_LIMIT}`);
    body.append(el("div", { class: "cust-endeavour-head" },
      canEdit
        ? el("span", { class: "cust-battles" },
            el("button", { class: "step-btn", type: "button", "aria-label": "Remove a battle", onclick: () => setBattles((+battlesInput.value || 0) - 1) }, "\\u2212"),
            battlesInput,
            el("button", { class: "step-btn", type: "button", "aria-label": "Add a battle", onclick: () => setBattles((+battlesInput.value || 0) + 1) }, "+"),
            el("span", { class: "cust-battles-label" }, "battles fought"))
        : battles));
    if (atLimit) {
      body.append(el("p", { class: "cust-warning" },
        "The Endeavour has reached its nine-battle limit and is abandoned. Select a Dishonour to close it out."));
    }
    const activeImp = imps.find((i) => !i.is_completed);
    body.append(el("div", { class: "cust-imp-list" },
      ...imps.map((imp) => custodesImpRow(imp, activeImp, atLimit, canEdit))));
    const actions = el("div", { class: "btn-row" });
    if (canEdit && doneCount === 3) {
      actions.append(el("button", { class: "btn btn-primary", onclick: () => openCustodesClaimModal(e, imps) }, "Claim Endeavour Reward"));
    }
    if (canEdit) {
      actions.append(el("button", { class: "btn btn-danger", onclick: () => openCustodesAbandonModal(e, imps) }, "Abandon Endeavour"));
    }
    if (actions.children.length) body.append(actions);
  } else {
    if (e.outcome) body.append(el("p", { class: "muted" }, e.outcome));
    if (claimedImps.length) {
      body.append(el("ul", { class: "bonus-list" },
        ...claimedImps.map((c) => el("li", {},
          el("span", { class: "bonus-name" }, c.name),
          el("span", { class: "bonus-right" },
            el("span", { class: "bonus-system" }, c.reward_kind === "persistent" ? "Persistent" : "Instant"),
            el("button", {
              class: "btn-link agenda-info-link", type: "button",
              "aria-label": `Details for ${c.name} reward`,
              onclick: () => openModal(`${c.name} reward`, el("div", { class: "agenda-info" },
                el("p", { class: "agenda-info-type" }, c.reward_kind === "persistent" ? "Persistent Endeavour Reward" : "Instant Endeavour Reward"),
                c.reward_text ? el("p", {}, c.reward_text) : null)),
            }, "info"))))));
      if (claimedImps.some((c) => c.reward_kind === "persistent")) {
        body.append(el("p", { class: "muted" }, "Before each battle, select one Persistent reward to be active for that battle."));
      }
    }
    for (const d of dishs) {
      body.append(el("div", { class: "necron-bonus cust-imp" },
        el("div", { class: "necron-bonus-head" },
          el("span", { class: "necron-bonus-name" }, d.name),
          el("span", { class: "tag tag-scar" }, "Dishonour"),
          el("span", { class: "bonus-system" }, d.created_at ? fmtDate(d.created_at) : ""),
          el("button", {
            class: "btn-link agenda-info-link", type: "button", "aria-label": `Details for ${d.name}`,
            onclick: () => openModal(d.name, el("div", { class: "agenda-info" },
              el("p", { class: "agenda-info-type" }, "Dishonour"),
              d.description ? el("p", {}, d.description) : null)),
          }, "info")),
        d.description ? el("p", { class: "necron-bonus-desc" }, d.description) : null));
    }
  }

  const row = el("div", { class: "tau-system-row" }, head, body);
  if (!isActive) { body.hidden = true; caret.textContent = "\\u25B8"; }
  return row;
}
'''

# the JS escapes above were written as Python escapes; fix them back to JS source
NEW = NEW.replace("\\u25BE", "\\u25BE")  # no-op guard
NEW = NEW.replace('caret.textContent = body.hidden ? "\\u25B8" : "\\u25BE";',
                  'caret.textContent = body.hidden ? "\\u25B8" : "\\u25BE";')

start_marker = "async function custodesBlock(content, tracker, canEdit) {"
end_marker = "function custodesImpRow(imp, activeImp, atLimit, canEdit) {"
i = data.index(start_marker)
j = data.index(end_marker)
new_code = NEW.replace("\n", nl).rstrip(nl)
data = data[:i] + new_code + nl + nl + data[j:]

# 2) the abandon flow now records which Endeavour the Dishonour came from
old_ins = nl.join([
    '            await db.insert("custodes_dishonours", {',
    '              tracker_id: active.tracker_id,',
    '              name: dish.name,',
    '              description: dish.description,',
    '            });',
])
new_ins = nl.join([
    '            await db.insert("custodes_dishonours", {',
    '              tracker_id: active.tracker_id,',
    '              endeavour_id: active.id,',
    '              name: dish.name,',
    '              description: dish.description,',
    '            });',
])
if data.count(old_ins) != 1:
    raise SystemExit(f"abandon insert: expected 1 match, found {data.count(old_ins)}")
data = data.replace(old_ins, new_ins)

# 3) the standalone Dishonours log modal goes away with the log
d_start = "function openCustodesDishonourModal(tracker) {"
d_end = "// ---- Astra Militarum: tours of duty, logistics and commendations (tracker-scoped)"
di = data.index(d_start)
dj = data.index(d_end)
data = data[:di] + data[dj:]

p.write_bytes(data.encode("utf-8"))
print("custodes rework spliced OK")
