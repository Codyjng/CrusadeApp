import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

P = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\js\views\faction.js")
raw = P.read_bytes().decode("utf-8")
crlf = "\r\n" in raw
NL = "\r\n" if crlf else "\n"
# work in \n-normalized text (the file has mixed endings); write back with NL
import re as _re
text = _re.sub("\r\n?", "\n", raw)

def prep(s):
    return s

edits = []

# E1: Custodes endeavours newest-first
edits.append((
'''  const endeavours = await db.select("custodes_endeavours", { eq: { tracker_id: tracker.id }, order: "created_at" });''',
'''  const endeavours = await db.select("custodes_endeavours", { eq: { tracker_id: tracker.id }, order: "created_at", asc: false });'''))

# E2: + Endeavour always visible + one-active note
edits.append((
'''  block.append(el("div", { class: "manage-head" },
    el("h3", { class: "cust-sub-title" }, "Endeavours"),
    canEdit && !active
      ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openCustodesRollModal(tracker, endeavours) }, "+ Endeavour")
      : null));''',
'''  block.append(el("div", { class: "manage-head" },
    el("h3", { class: "cust-sub-title" }, "Endeavours"),
    el("span", { class: "muted" }, "Only one Endeavour can be active at a time."),
    canEdit
      ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openCustodesRollModal(tracker, endeavours) }, "+ Endeavour")
      : null));'''))

# E3: move vault computation before the loop; loop passes vaultBlock to the
# active Endeavour row; standalone vault section when nothing is active
OLD_VAULT = '''  if (!endeavours.length) {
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
  // --- Artefacts of the Vaults
  const vaultReqId = "628f8803-63d5-564a-90b7-6da28ad08e8f";
  const [vaultSpends, vaultUnits] = await Promise.all([
    db.select("requisition_spends", { eq: { force_id: tracker.force_id, requisition_id: vaultReqId } }),
    db.select("units", { eq: { force_id: tracker.force_id } }),
  ]);
  const [vaultHonors, vaultHonorLinks] = await Promise.all([
    db.select("battle_honors"),
    db.select("unit_battle_honors", { in: { unit_id: vaultUnits.map((u) => u.id) } }),
  ]);
  const vaultHonorMap = Object.fromEntries(vaultHonors.filter((h) => h.relic_category === "Artefacts of the Vaults").map((h) => [h.id, h]));
  const vaultAttached = vaultHonorLinks
    .map((l) => ({ unit: vaultUnits.find((u) => u.id === l.unit_id), honor: vaultHonorMap[l.honor_id] }))
    .filter((a) => a.honor);
  let vaultWins = 0;
  if (vaultSpends.length) {
    const vaultParts = await db.select("battle_participants", { eq: { force_id: tracker.force_id } });
    const vaultBIds = [...new Set([...vaultSpends.map((s) => s.battle_id), ...vaultParts.map((pp) => pp.battle_id)])].filter(Boolean);
    if (vaultBIds.length) {
      try {
        const vaultBattles = await db.select("battles", { in: { id: vaultBIds }, order: "battle_date" });
        const vaultDateById = Object.fromEntries(vaultBattles.map((b) => [b.id, b.battle_date ?? ""]));
        const gained = vaultSpends.map((s) => vaultDateById[s.battle_id]).filter(Boolean).sort()[0];
        if (gained) vaultWins = vaultParts.filter((pp) => pp.result === "win" && (vaultDateById[pp.battle_id] ?? "") >= gained).length;
      } catch {}
    }
  }
  const vaultBlock = el("div", { class: "cust-vaults" },
    el("h3", { class: "cust-sub-title" }, "Artefacts of the Vaults"),
    el("p", { class: "muted" },
      `The Artefacts of the Vaults requisition has been used ${vaultSpends.length} time${vaultSpends.length === 1 ? "" : "s"}, and the force has ${vaultWins} win${vaultWins === 1 ? "" : "s"} with an artefact-equipped model. Each artefact gained adds +1 Crusade points to its bearer until the Imperative completes or the Endeavour is abandoned.`));
  if (vaultAttached.length) {
    vaultBlock.append(el("ul", { class: "bonus-list" },
      ...vaultAttached.map((a) => el("li", {},
        el("span", { class: "bonus-name" }, a.honor.name),
        el("span", { class: "bonus-right" },
          el("span", { class: "bonus-system" }, a.unit?.name ?? "Unknown unit"),
          el("button", {
            class: "btn-link agenda-info-link", type: "button",
            "aria-label": `Details for ${a.honor.name}`,
            onclick: () => openModal(a.honor.name, el("div", { class: "agenda-info" },
              el("p", { class: "agenda-info-type" }, "Artefact of the Vaults"),
              a.honor.description ? el("p", {}, a.honor.description) : null,
              a.honor.effect ? el("p", {}, a.honor.effect) : null)),
          }, "info"))))));
  } else {
    vaultBlock.append(el("p", { class: "muted" }, "No Artefacts of the Vaults attached to units."));
  }
  block.append(vaultBlock);'''

NEW_VAULT = '''  // --- Artefacts of the Vaults
  const vaultReqId = "628f8803-63d5-564a-90b7-6da28ad08e8f";
  const [vaultSpends, vaultUnits] = await Promise.all([
    db.select("requisition_spends", { eq: { force_id: tracker.force_id, requisition_id: vaultReqId } }),
    db.select("units", { eq: { force_id: tracker.force_id } }),
  ]);
  const [vaultHonors, vaultHonorLinks] = await Promise.all([
    db.select("battle_honors"),
    db.select("unit_battle_honors", { in: { unit_id: vaultUnits.map((u) => u.id) } }),
  ]);
  const vaultHonorMap = Object.fromEntries(vaultHonors.filter((h) => h.relic_category === "Artefacts of the Vaults").map((h) => [h.id, h]));
  const vaultAttached = vaultHonorLinks
    .map((l) => ({ unit: vaultUnits.find((u) => u.id === l.unit_id), honor: vaultHonorMap[l.honor_id] }))
    .filter((a) => a.honor);
  let vaultWins = 0;
  if (vaultSpends.length) {
    const vaultParts = await db.select("battle_participants", { eq: { force_id: tracker.force_id } });
    const vaultBIds = [...new Set([...vaultSpends.map((s) => s.battle_id), ...vaultParts.map((pp) => pp.battle_id)])].filter(Boolean);
    if (vaultBIds.length) {
      try {
        const vaultBattles = await db.select("battles", { in: { id: vaultBIds }, order: "battle_date" });
        const vaultDateById = Object.fromEntries(vaultBattles.map((b) => [b.id, b.battle_date ?? ""]));
        const gained = vaultSpends.map((s) => vaultDateById[s.battle_id]).filter(Boolean).sort()[0];
        if (gained) vaultWins = vaultParts.filter((pp) => pp.result === "win" && (vaultDateById[pp.battle_id] ?? "") >= gained).length;
      } catch {}
    }
  }
  const vaultBlock = el("div", { class: "cust-vaults" },
    el("h3", { class: "cust-sub-title" }, "Artefacts of the Vaults"),
    el("p", { class: "muted" },
      `The Artefacts of the Vaults requisition has been used ${vaultSpends.length} time${vaultSpends.length === 1 ? "" : "s"}, and the force has ${vaultWins} win${vaultWins === 1 ? "" : "s"} with an artefact-equipped model. Each artefact gained adds +1 Crusade points to its bearer until the Imperative completes or the Endeavour is abandoned.`));
  if (vaultAttached.length) {
    vaultBlock.append(el("ul", { class: "bonus-list" },
      ...vaultAttached.map((a) => el("li", {},
        el("span", { class: "bonus-name" }, a.honor.name),
        el("span", { class: "bonus-right" },
          el("span", { class: "bonus-system" }, a.unit?.name ?? "Unknown unit"),
          el("button", {
            class: "btn-link agenda-info-link", type: "button",
            "aria-label": `Details for ${a.honor.name}`,
            onclick: () => openModal(a.honor.name, el("div", { class: "agenda-info" },
              el("p", { class: "agenda-info-type" }, "Artefact of the Vaults"),
              a.honor.description ? el("p", {}, a.honor.description) : null,
              a.honor.effect ? el("p", {}, a.honor.effect) : null)),
          }, "info"))))));
  } else {
    vaultBlock.append(el("p", { class: "muted" }, "No Artefacts of the Vaults attached to units."));
  }

  if (!endeavours.length) {
    block.append(el("p", { class: "muted" }, "No Endeavours yet."));
  } else {
    for (const e of endeavours) {
      block.append(...custodesEndeavourRow(
        e,
        allImps.filter((i) => i.endeavour_id === e.id),
        dishonours.filter((d) => d.endeavour_id === e.id),
        canEdit,
        e.id === active?.id ? vaultBlock : null));
    }
  }
  if (!active) block.append(vaultBlock);'''

edits.append((OLD_VAULT, NEW_VAULT))

# E4: custodesEndeavourRow signature gains vaultBlock param
edits.append((
'''function custodesEndeavourRow(e, imps, dishs, canEdit) {''',
'''function custodesEndeavourRow(e, imps, dishs, canEdit, vaultBlock) {'''))

# E5: row/body siblings, vault subcard, delete button
edits.append((
'''  const row = el("div", { class: "tau-system-row" }, head, body);
  if (!isActive) { body.hidden = true; caret.textContent = "\\u25B8"; }
  return row;
}''',
'''  if (vaultBlock) body.append(vaultBlock);
  if (canEdit) {
    body.append(el("div", { class: "btn-row" },
      el("button", {
        class: "btn btn-sm btn-danger",
        onclick: async () => {
          if (!(await confirmDelete("Delete this Endeavour? Its Imperatives are deleted with it."))) return;
          try {
            await db.remove("custodes_imperatives", { endeavour_id: e.id });
            await db.remove("custodes_endeavours", { id: e.id });
            toast("Endeavour deleted", "ok");
            rerender();
          } catch (err) { toast(err.message ?? "Could not delete", "error"); }
        },
      }, "Delete Endeavour")));
  }
  const row = el("div", { class: "tau-system-row" }, head);
  if (!isActive) { body.hidden = true; caret.textContent = "\\u25B8"; }
  return [row, body];
}'''))

# E6: T'au systems newest-first
edits.append((
'''    db.select("tau_systems", { eq: { tracker_id: tracker.id }, order: "created_at" }),''',
'''    db.select("tau_systems", { eq: { tracker_id: tracker.id }, order: "created_at", asc: false }),'''))

# E7: one-active note on Systems heading
edits.append((
'''  const systemsBlock = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Systems"),
      el("button", { class: "btn btn-sm btn-primary", onclick: () => openSystemModal(temperaments, templates, tracker, null) }, "+ System")));''',
'''  const systemsBlock = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Systems"),
      el("span", { class: "muted" }, "Only one system can be active at a time."),
      el("button", { class: "btn btn-sm btn-primary", onclick: () => openSystemModal(temperaments, templates, tracker, null) }, "+ System")));'''))

# E8: Make active + Delete on each T'au system row
edits.append((
'''      el("button", {
        class: "btn btn-sm btn-ghost",
        onclick: () => openSystemModal(temperaments, templates, tracker, null, s),
      }, "Edit"));''',
'''      canEdit && !s.is_active
        ? el("button", {
            class: "btn btn-sm btn-ghost",
            onclick: async () => {
              try {
                for (const other of systems) {
                  if (other.is_active) await db.update("tau_systems", { is_active: false }, { id: other.id });
                }
                await db.update("tau_systems", { is_active: true }, { id: s.id });
                toast(`${s.name} is now the active system`, "ok");
                window.dispatchEvent(new HashChangeEvent("hashchange"));
              } catch (e) { toast(e.message ?? "Could not save", "error"); }
            },
          }, "Make active")
        : null,
      el("button", {
        class: "btn btn-sm btn-ghost",
        onclick: () => openSystemModal(temperaments, templates, tracker, null, s),
      }, "Edit"),
      canEdit
        ? el("button", {
            class: "btn btn-sm btn-danger",
            onclick: async () => {
              if (!(await confirmDelete(`Delete the ${s.name} system? Its planets are deleted with it.`))) return;
              try {
                await db.remove("tau_planets", { system_id: s.id });
                await db.remove("tau_systems", { id: s.id });
                toast("System deleted", "ok");
                window.dispatchEvent(new HashChangeEvent("hashchange"));
              } catch (e) { toast(e.message ?? "Could not delete", "error"); }
            },
          }, "Delete"));'''))

# E9: Remove link on each T'au planet row
edits.append((
'''              el("button", { class: "btn btn-sm btn-ghost", onclick: () => openPlanetModal(p, systems, templates, tracker, s) }, "Edit"))''',
'''              el("button", { class: "btn btn-sm btn-ghost", onclick: () => openPlanetModal(p, systems, templates, tracker, s) }, "Edit"),
              el("button", {
                class: "btn btn-sm btn-danger",
                onclick: async () => {
                  if (!(await confirmDelete(`Remove ${p.name} from this system?`))) return;
                  try {
                    await db.remove("tau_planets", { id: p.id });
                    toast(`${p.name} removed`, "ok");
                    window.dispatchEvent(new HashChangeEvent("hashchange"));
                  } catch (e) { toast(e.message ?? "Could not delete", "error"); }
                },
              }, "Remove"))'''))

# E10: Tyranid worlds newest-first (devoured still sink to the bottom)
edits.append((
'''  rows.sort((a, b) =>
    ((a.status === "devoured" ? 1 : 0) - (b.status === "devoured" ? 1 : 0)) ||
    (a.name ?? "").localeCompare(b.name ?? ""));''',
'''  rows.sort((a, b) =>
    ((a.status === "devoured" ? 1 : 0) - (b.status === "devoured" ? 1 : 0)) ||
    ((b.created_at ?? "").localeCompare(a.created_at ?? "")));'''))

# E11: AM tours and commendations newest-first
edits.append((
'''    db.select("am_tours", { eq: { tracker_id: tracker.id }, order: "created_at" }),
    db.select("am_commendations", { eq: { tracker_id: tracker.id }, order: "created_at" }),''',
'''    db.select("am_tours", { eq: { tracker_id: tracker.id }, order: "created_at", asc: false }),
    db.select("am_commendations", { eq: { tracker_id: tracker.id }, order: "created_at", asc: false }),'''))

# E12a: past tours table gains an actions column
edits.append((
'''el("th", {}, "Logistics (L/M/T/M)")))''',
'''el("th", {}, "Logistics (L/M/T/M)"), el("th", {}, {})))'''))

# E13a: Orks How it works becomes its own section right after Goal currencies
edits.append((
'''  const boss = units.find((u) => u.id === tracker.boss_unit_id) ?? null;

  const block = el("section", { class: "manage-block" },''',
'''  const boss = units.find((u) => u.id === tracker.boss_unit_id) ?? null;

  // How it works — its own section, directly after Goal currencies
  content.append(rulesExplainer([
    "When you create your Order of Battle, select one WARBOSS unit from your Crusade force to be your Waaagh!Boss using the selector in the Launching the Waaagh! section below. That unit gains the WAAAGH!BOSS keyword, which allows it to take unique upgrades and interact with other Ork Crusade rules.",
    "If your Waaagh!Boss is removed from your Order of Battle (for example after receiving too many Battle Scars), your force loses 20 Stompin' points and you must select another WARBOSS unit as the new Waaagh!Boss.",
    "Stompin' points are gained by: each increase of your Supply Limit (+1), each battle you win (+2), each time you destroy the enemy WARLORD (+2), and each time an ORKS CHARACTER unit reaches Legendary rank (+5).",
    "At Stage 2 or higher you must take a Ruction test after each battle: a Leadership test using your Waaagh!Boss' Leadership characteristic, with the modifier for your current stage (see the stage table below).",
    "If the test is failed without rolling doubles, choose either a Minor Ruction (roll on the Minor Ructions table below) or lose 10 Stompin' points. If it is failed on a double, choose either a Major Ruction or lose 15 Stompin' points.",
    "Each Major Ruction can only occur once per Waaagh! stage, but if you regress to an earlier stage in which one previously occurred, it can occur again.",
  ]));

  const block = el("section", { class: "manage-block" },'''))

# E13b: remove the old explainer from inside the Waaagh block
edits.append((
'''  block.append(rulesExplainer([
    "When you create your Order of Battle, select one WARBOSS unit from your Crusade force to be your Waaagh!Boss using the selector above. That unit gains the WAAAGH!BOSS keyword, which allows it to take unique upgrades and interact with other Ork Crusade rules.",
    "If your Waaagh!Boss is removed from your Order of Battle (for example after receiving too many Battle Scars), your force loses 20 Stompin' points and you must select another WARBOSS unit as the new Waaagh!Boss.",
    "Stompin' points are gained by: each increase of your Supply Limit (+1), each battle you win (+2), each time you destroy the enemy WARLORD (+2), and each time an ORKS CHARACTER unit reaches Legendary rank (+5).",
    "At Stage 2 or higher you must take a Ruction test after each battle: a Leadership test using your Waaagh!Boss' Leadership characteristic, with the modifier for your current stage (see the table above).",
    "If the test is failed without rolling doubles, choose either a Minor Ruction (roll on the table below) or lose 10 Stompin' points. If it is failed on a double, choose either a Major Ruction or lose 15 Stompin' points.",
    "Each Major Ruction can only occur once per Waaagh! stage, but if you regress to an earlier stage in which one previously occurred, it can occur again.",
  ]));
  content.append(block);''',
'''  content.append(block);'''))

fails = []
for i, (old, new) in enumerate(edits):
    if i == 2:
        continue  # handled line-based after E12b (anchor whitespace differs)
    o = prep(old)
    c = text.count(o)
    if c != 1:
        fails.append((i, c))
        continue
    text = text.replace(o, prep(new))

if fails:
    for i, c in fails:
        print(f"EDIT {i}: matched {c} times - FAILED")
    sys.exit(1)

# E12b: line-based edit for the past-tours last cell (paren count kept intact)
lines = text.split("\n")
idx = None
for i, l in enumerate(lines):
    if l.strip().startswith('el("td", {}, AM_LOGISTICS.map((c) => String(t[c.key] ?? 0)).join(" / ")'):
        idx = i
        break
if idx is None:
    print("EDIT 12b: anchor line not found - FAILED")
    sys.exit(1)
line = lines[idx]
prefix = 'el("td", {}, AM_LOGISTICS.map((c) => String(t[c.key] ?? 0)).join(" / ")'
j = line.index(prefix) + len(prefix)
tail = line[j:]  # closing parens + ';'
indent = line[:len(line) - len(line.lstrip())]
newtd = [
    indent + 'el("td", {}, AM_LOGISTICS.map((c) => String(t[c.key] ?? 0)).join(" / ")),',
    indent + 'canEdit',
    indent + '  ? el("td", {}, el("button", {',
    indent + '      class: "btn btn-sm btn-danger",',
    indent + '      onclick: async () => {',
    indent + '        if (!(await confirmDelete("Delete this past Tour of Duty?"))) return;',
    indent + '        try {',
    indent + '          await db.remove("am_tours", { id: t.id });',
    indent + '          toast("Tour of Duty deleted", "ok");',
    indent + '          rerender();',
    indent + '        } catch (e) { toast(e.message ?? "Could not delete", "error"); }',
    indent + '      },',
    indent + '    }, "Delete"))',
    indent + '  : null' + (tail[1:] if tail.startswith(")") else tail),
]
lines[idx:idx + 1] = newtd
text = NL.join(lines)

# E3 (vault move): relocate the Artefacts of the Vaults computation before the
# Endeavours loop, pass it into the active Endeavour row, keep a fallback append
text = text.replace("\r\n", "\n")  # E12b rejoined with NL; match in \n again
old_loop = (
    '  if (!endeavours.length) {\n'
    '    block.append(el("p", { class: "muted" }, "No Endeavours yet."));\n'
    '  } else {\n'
    '    for (const e of endeavours) {\n'
    '      block.append(custodesEndeavourRow(\n'
    '        e,\n'
    '        allImps.filter((i) => i.endeavour_id === e.id),\n'
    '        dishonours.filter((d) => d.endeavour_id === e.id),\n'
    '        canEdit));\n'
    '    }\n'
    '  }'
)
new_loop = (
    '  if (!endeavours.length) {\n'
    '    block.append(el("p", { class: "muted" }, "No Endeavours yet."));\n'
    '  } else {\n'
    '    for (const e of endeavours) {\n'
    '      block.append(...custodesEndeavourRow(\n'
    '        e,\n'
    '        allImps.filter((i) => i.endeavour_id === e.id),\n'
    '        dishonours.filter((d) => d.endeavour_id === e.id),\n'
    '        canEdit,\n'
    '        e.id === active?.id ? vaultBlock : null));\n'
    '    }\n'
    '  }\n'
    '  if (!active) block.append(vaultBlock);'
)
c = text.count(old_loop)
if c != 1:
    print(f"EDIT 2 (loop): matched {c} times - FAILED")
    sys.exit(1)
text = text.replace(old_loop, new_loop)

vlines = text.split("\n")
start = next((i for i, l in enumerate(vlines) if l == "  // --- Artefacts of the Vaults"), None)
end = None
if start is not None:
    end = next((i for i in range(start + 1, len(vlines)) if vlines[i] == "  block.append(vaultBlock);"), None)
ins = next((i for i, l in enumerate(vlines) if l == "  if (!endeavours.length) {"), None)
if start is None or end is None or ins is None:
    print("EDIT 2 (vault move): anchors not found - FAILED")
    sys.exit(1)
vault = vlines[start:end]
del vlines[start:end + 1]
ins = next(i for i, l in enumerate(vlines) if l == "  if (!endeavours.length) {")
vlines[ins:ins] = vault + [""]
text = "\n".join(vlines)

P.write_bytes(text.replace("\n", NL).encode("utf-8"))
print(f"OK: all {len(edits)} edits + past-tours cell applied (crlf={crlf})")
