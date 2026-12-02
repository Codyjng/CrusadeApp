// Faction objectives page: one force's crusade-specific tracking, reached
// from the "Faction objectives" section on the Order of Battle page.
// Plain tables first; graphics can come later.
import { db } from "../db.js";
import { el, openModal, closeModal, toast, confirmDelete } from "../ui.js";
import { state } from "../app.js";
import { ensureFactionTracking, loadCurrencies, NECRON_BONUS_CATALOG } from "./faction-setup.js";

export async function render(content, forceId) {
  if (!state.campaignId) {
    content.append(el("p", { class: "muted" }, "Select a crusade first."));
    return;
  }
  const forces = await db.select("forces", { eq: { id: forceId } });
  const force = forces[0];
  if (!force) {
    content.append(el("p", { class: "muted" }, "Force not found."));
    return;
  }
  const factions = await db.select("factions");
  const faction = factions.find((f) => f.id === force.faction_id);
  const canEdit = state.isLeader || force.player_id === state.me.id;
  let tracker = (await db.select("faction_goal_trackers", { eq: { force_id: forceId } }))[0];
  // catch-up: a force whose faction has catalog currencies gets its tracker
  // and currency rows automatically (owner or leader can create them)
  if (!tracker && canEdit) {
    try { tracker = await ensureFactionTracking(force, faction?.name); } catch {}
  }

  content.append(el("div", { class: "force-bar" },
    el("div", {},
      el("h1", { class: "page-title" }, `${faction?.name ?? "Faction"} objectives`),
      el("p", { class: "muted" }, force.name)),
    el("button", {
      class: "btn btn-ghost btn-sm",
      onclick: () => { location.hash = "#/oob"; },
    }, "Back to Order of Battle")));

  if (!tracker) {
    if (!canEdit) {
      content.append(el("p", { class: "muted" },
        "No faction tracker exists for this force yet."));
      return;
    }
    content.append(el("div", { class: "empty" },
      el("h3", {}, "No faction tracking yet"),
      el("p", {}, "Set up this force's faction objectives and goal currencies."),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          try {
            await db.insert("faction_goal_trackers", {
              label: `${faction?.name ?? "Faction"} objectives - ${force.name}`,
              faction_id: force.faction_id,
              player_id: force.player_id,
              force_id: forceId,
            });
            toast("Faction tracking set up", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { toast(e.message ?? "Could not set up", "error"); }
        },
      }, "Set up faction objectives")));
    return;
  }

  // T'au run the system war instead of generic objectives and currencies.
  // Factions with catalog currencies get a base page: just the currency
  // table, no generic objectives section.
  const catalog = await db.select("faction_currencies", { eq: { faction_id: force.faction_id } });
  const hasCurrencies = catalog.length > 0;
  if (normName(faction?.name) !== "t'au empire") {
    await currenciesBlock(content, tracker);
    if (!hasCurrencies) await objectivesBlock(content, tracker, canEdit);
  }
  await factionBlock(content, force, faction, tracker, canEdit, hasCurrencies);
}

// ------------------------------------------------------- goal currencies
async function currenciesBlock(content, tracker) {
  const rows = await loadCurrencies(tracker, tracker.faction_id);
  content.append(el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Goal currencies"),
    rows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Currency"), el("th", {}, "Value"))),
          el("tbody", {}, ...rows.map((c) => el("tr", {},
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
              })))))))
      : el("p", { class: "muted" }, "No goal currencies tracked yet.")));
}

// -------------------------------------------------- faction-specific tables
// Faction names in the database use curly apostrophes ("T’au Empire"), so
// matching is done on a normalized name, never on the raw string.
const normName = (s) => (s ?? "").replace(/[\u2018\u2019]/g, "'").trim().toLowerCase();

async function factionBlock(content, force, faction, tracker, canEdit, hasCurrencies) {
  const name = normName(faction?.name);
  if (name === "t'au empire") await tauBlock(content, tracker, canEdit, force);
  else if (name === "tyranids") await tyranidBlock(content, tracker, canEdit);
  else if (name === "necrons") await necronBlock(content, tracker, canEdit);
  else if (name === "adeptus custodes") await custodesBlock(content, tracker, canEdit);
  else if (name === "astra militarum") await amBlock(content, force, canEdit);
  else content.append(el("p", { class: "muted" },
    hasCurrencies
      ? "This faction has no special crusade tracking yet, only its goal currencies above."
      : "This faction has no special crusade tracking yet, only its objectives and goal currencies above."));
}

// ---------------------------------------------- generic objectives (any faction)
async function objectivesBlock(content, tracker, canEdit) {
  const rows = await db.select("faction_objectives", { eq: { tracker_id: tracker.id }, order: "sort" });
  content.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Objectives"),
      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openObjectiveModal(null, tracker) }, "+ Objective")
        : null),
    rows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Objective"), el("th", {}, "Target"), el("th", {}, "Progress"),
            el("th", {}, "Notes"), el("th", {}, ""))),
          el("tbody", {}, ...rows.map((o) => el("tr", {},
            el("td", { class: "td-lead" }, o.name),
            el("td", {}, o.detail ?? ""),
            el("td", {}, o.progress ?? ""),
            el("td", {}, o.notes ?? ""),
            canEdit
              ? el("td", {}, el("button", {
                  class: "btn btn-sm btn-ghost", onclick: () => openObjectiveModal(o, tracker),
                }, "Edit"))
              : null)))))
      : el("p", { class: "muted" },
          canEdit
            ? "No objectives yet. Add the goals this force is working towards, e.g. a system to conquer or a number of battles to win."
            : "No objectives tracked yet.")));
}

// ---- T'au Empire: the system war, planet by planet
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
const COMMON_PLANETS = ["Mining", "Civilian", "Military Base", "Agri", "Traders' Hub", "Shrine"];
const HIGH_VALUE_PLANETS = ["Research", "Fleet Installation", "Political Centre"];
const rollD6 = () => 1 + Math.floor(Math.random() * 6);
// template names in the database carry a "World" suffix the roll tables omit
// ("Mining" vs "Mining World"), so match either direction
const tmplMatch = (a, b) => {
  const x = normName(a);
  const y = normName(b);
  return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x));
};
// temperaments whose modifiers are not automated at generation time
const MANUAL_TEMPS = ["prideful", "trade contacts"];
const manualTemp = (t) => MANUAL_TEMPS.some((m) => (t?.name ?? "").toLowerCase().includes(m));

function rulesExplainer(items, subcard) {
  const list = el("ul", { class: "rules-explainer" },
    ...items.map((t) => el("li", {}, t)));
  if (subcard) {
    list.lastElementChild.append(el("div", { class: "rules-subcard" },
      el("div", { class: "rules-subcard-title" }, subcard.title),
      ...subcard.paras.map((p) => el("p", { class: "rules-subcard-text" }, p))));
  }
  const body = el("div", { class: "rules-explainer-body" }, list);
  const caret = el("span", { class: "tau-caret" }, "\u25B8");
  const head = el("button", {
    class: "rules-explainer-head",
    onclick: () => {
      const open = body.classList.toggle("open");
      caret.textContent = open ? "\u25BE" : "\u25B8";
    },
  }, caret, el("span", {}, "How it works"));
  return el("div", { class: "rules-explainer-wrap" }, head, body);
}
async function tauBlock(content, tracker, canEdit, force) {
  const [systems, temperaments, templates, targeted, conquered] = await Promise.all([
    db.select("tau_systems", { eq: { tracker_id: tracker.id }, order: "created_at" }),
    db.select("tau_system_temperaments", { order: "dice_roll" }),
    db.select("tau_planet_templates", { order: "name" }),
    db.select("tau_planets", { eq: { targeted_by_tracker: tracker.id }, order: "name" }),
    db.select("tau_planets", { eq: { conquered_by_tracker: tracker.id }, order: "name" }),
  ]);
  const mine = [...targeted, ...conquered.filter((p) => !targeted.some((t) => t.id === p.id))];
  const active = systems.find((s) => s.is_active) ?? null;
  const tmplName = (id) => templates.find((t) => t.id === id)?.name ?? "";
  const done = (p) => p.assimilated || p.razed || p.conquered_by_tracker;
  const truncLine = (text) => {
    const line = (text ?? "").split("\n").find((l) => l.trim()) ?? "";
    return line.length > 40 ? `${line.slice(0, 40)}…` : line;
  };
  const noteLine = (p) => truncLine(p.notes);



  // Faction currency — always the first section on the page
  content.append(el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Faction currency"),
    el("div", { class: "tau-points" },
      pointControl("Diplomat points", active?.dip_points ?? 0, "dip_points", canEdit, active),
      pointControl("Military points", active?.mil_points ?? 0, "mil_points", canEdit, active))));

  // How it works
  content.append(rulesExplainer([
    "Your force assimilates one star system at a time. Generate it by rolling the inhabitants' temperament on a D6, choosing 4, 6 or 8 planets, then rolling each planet's type (first D6: 1-4 Common planets, 5-6 High-value planets).",
    "The first planet you generate is the system's Core World: it cannot be attacked until every other planet in the system has been brought into the fold.",
    "Each time you win a battle you may take over one unconquered planet: a diplomatic takeover spends Diplomat points equal to the planet's Diplomat Power, a military takeover spends Military points equal to its Military Power.",
    "Agendas earn Diplomat and Military points. Both reset to 0 whenever you generate a new star system.",
    "Taking a planet triggers its Assimilation Abilities. On a military takeover roll a D6: on 1-3 the planet is razed and can never be selected for the Set Up Supply Lines Requisition.",
    "Once a whole system is assimilated, pick one of its planets and use Set Up Supply Lines to gain its Supply Line Effect while you assimilate the next system.",
  ], {
    title: "Set Up Supply Lines (1RP/2RP)",
    paras: [
      "The T\u2019au make little distinction between void fleets intended for military conquest and those set up for rapid colonisation. When an enemy world is brought to heel, all the necessary Earth, Air and Water caste assets are already on hand to establish new supply lines.",
      "Purchase this Requisition after your Crusade force takes over the Core World in your active star system. Select one of the planets in your active star system to incorporate into your supply lines. The Supply Line Effect of that planet takes effect.",
      "If you selected a Core World for this Requisition, this Requisition costs 1RP; otherwise, it costs 2RP.",
      "After purchasing this Requisition, generate a new active star system for your Crusade force.",
    ],
  }));

  // Systems — one collapsible row per system, planets inside the expanded row
  const systemsBlock = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Systems"),
      el("button", { class: "btn btn-sm btn-primary", onclick: () => openSystemModal(temperaments, templates, tracker, null) }, "+ System")));

  for (const s of systems) {
    const planets = mine.filter((p) => p.system_id === s.id);
    const conqueredCount = planets.filter(done).length;
    const coreTaken = planets.some((p) => p.is_core_world && done(p));
    const sTemp = temperaments.find((t) => t.id === s.temperament_id);
    // the active system starts expanded, the rest start collapsed
    const open = !!s.is_active;
    const body = el("div", { class: "tau-system-body", hidden: !open });

    const coreLocked = (p) => p.is_core_world && !planets.filter((q) => q.id !== p.id).every(done);
    // one planet per fully conquered system joins the supply lines; show its
    // effect on the collapsed row
    const inSupply = planets.find((p) => p.added_to_supply_line);
    const supplyText = inSupply
      ? inSupply.supply_line_effect
        ?? templates.find((t) => t.id === inSupply.template_id)?.supply_line_effect
        ?? ""
      : "";

    // collapsible row: caret + name + temperament + progress, Edit beside it
    const caret = el("span", { class: "tau-caret" }, open ? "▾" : "▸");
    const row = el("div", { class: "tau-system-row" },
      el("button", {
        class: "tau-system-head",
        onclick: () => { body.hidden = !body.hidden; caret.textContent = body.hidden ? "▸" : "▾"; },
      },
        caret,
        el("span", { class: "tau-system-name" }, s.name),
        sTemp ? el("span", { class: "tau-system-temp" }, sTemp.name) : null,
        el("span", { class: "tau-system-progress" }, `${conqueredCount} of ${s.planet_target} planets conquered`),
        supplyText ? el("span", { class: "tau-system-supply", title: supplyText }, truncLine(supplyText)) : null,
        s.is_active ? el("span", { class: "tag tag-honor" }, "active") : null),
      el("button", {
        class: "btn btn-sm btn-ghost",
        onclick: () => openSystemModal(temperaments, templates, tracker, null, s),
      }, "Edit"));

    const planetTable = el("div", { class: "table-wrap" }, el("table", { class: "table" },
      el("thead", {}, el("tr", {},
        el("th", {}, "Planet"), el("th", {}, "Class"), el("th", {}, "Mil"), el("th", {}, "Dip"),
        el("th", {}, "Status"), el("th", {}, "Assimilation"), el("th", {}, "Supply effect"), el("th", {}, "Notes"), el("th", {}, "Supply"), el("th", {}, ""))),
      el("tbody", {}, ...planets.map((p) => el("tr", {},
        el("td", { class: "td-lead" }, p.name, p.is_core_world ? el("span", { class: "tag tag-honor" }, "core") : null),
        el("td", {}, tmplName(p.template_id)),
        el("td", {}, p.military_power ?? ""),
        el("td", {}, p.diplomat_power ?? ""),
        el("td", {}, p.razed ? "Razed" : p.assimilated ? "Assimilated" : p.conquered_by_tracker ? "Conquered" : "Unconquered"),
        el("td", {}, truncLine(p.assimilation_abilities)),
        el("td", {}, truncLine(p.supply_line_effect)),
        el("td", {}, noteLine(p)),
        el("td", {}, p.added_to_supply_line ? "✓" : ""),        canEdit
          ? el("td", { class: "btn-row" },
              !done(p)
                ? el("button", {
                    class: "btn btn-sm btn-primary",
                    disabled: coreLocked(p),
                    title: coreLocked(p) ? "The Core World cannot be taken over until every other planet in the system has been brought into the fold." : "",
                    onclick: () => openTakeoverModal(p, s, tracker),
                  }, "Take over")
                : null,
              el("button", { class: "btn btn-sm btn-ghost", onclick: () => openPlanetModal(p, systems, templates, tracker, s) }, "Edit"))
          : null)))));

    const planetHead = el("div", { class: "manage-head" },
      el("h3", { class: "section-title" }, "Planets"),
      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openPlanetModal(null, systems, templates, tracker, s) }, "+ Planet")
        : null);

    body.append(
      el("p", { class: "muted" },
        sTemp ? `${sTemp.name}${sTemp.description ? ` — ${sTemp.description}` : ""}` : "No temperament set for this system.",
        sTemp && manualTemp(sTemp) ? el("br", {}) : null,
        sTemp && manualTemp(sTemp) ? "Note: Manually handle this effect" : null),
      planetHead,
      planets.length
        ? planetTable
        : el("p", { class: "muted" }, "No planets in this system yet."));
    if (canEdit && coreTaken) body.append(el("div", { class: "btn-row" },
      el("button", { class: "btn btn-sm btn-primary", onclick: () => openSupplyModal(planets, s, templates, tracker, force) }, "Set Up Supply Lines")));

    systemsBlock.append(row, body);
  }
  content.append(systemsBlock);
}


function pointControl(label, value, field, canEdit, system) {
  const num = el("span", { class: "tau-point-num" }, String(value ?? 0));
  const wrap = el("div", { class: "tau-point" },
    el("span", { class: "tau-point-label" }, label), num);
  if (!canEdit) return wrap;
  const set = async (next) => {
    next = Math.max(0, next);
    try {
      await db.update("tau_systems", { [field]: next }, { id: system.id });
      num.textContent = String(next);
    } catch (e) { toast(e.message ?? "Could not save", "error"); }
  };
  wrap.append(
    el("button", { class: "btn btn-sm", "aria-label": `decrease ${label}`, onclick: () => set((value ?? 0) - 1) }, "−"),
    el("button", { class: "btn btn-sm", "aria-label": `increase ${label}`, onclick: () => set((value ?? 0) + 1) }, "+"));
  return wrap;
}

function openWorldModal(tracker, biomassCur, battlesCur) {
  const name = el("input", { class: "input" });
  const type = el("select", { class: "select" },
    ...Object.keys(TYRANID_TYPE_DEFAULTS).map((t) => el("option", { value: t }, t)));
  const targets = {};
  for (const f of ["inv_biomass", "inv_battles", "pred_biomass", "pred_battles", "cons_biomass", "cons_battles"]) {
    targets[f] = el("input", { class: "input", type: "number", value: TYRANID_TYPE_DEFAULTS[type.value][f] });
  }
  const hint = el("p", { class: "muted", style: "font-size:12px;margin:4px 0 0" }, TYRANID_TYPE_DEFAULTS[type.value].hint);
  type.addEventListener("change", () => {
    for (const f of Object.keys(targets)) targets[f].value = TYRANID_TYPE_DEFAULTS[type.value][f];
    hint.textContent = TYRANID_TYPE_DEFAULTS[type.value].hint;
  });
  const notes = el("textarea", { class: "input", rows: 2 });
  const err = el("p", { class: "form-error", hidden: true });
  openModal("Generate a new world", el("div", {},
    el("p", { class: "muted" },
      "Roll a D6 for the world type (1-2 Industrial, 3-4 Rural, 5-6 Hive), then roll each stage's Biomass and Battles targets from the table. Biomass and Battles Played reset to 0 for the new world."),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "World name"), name),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "World type"), type),
    hint,
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Invasion biomass"), targets.inv_biomass),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Invasion battles"), targets.inv_battles)),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Predation biomass"), targets.pred_biomass),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Predation battles"), targets.pred_battles)),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Consumption biomass"), targets.cons_biomass),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Consumption battles"), targets.cons_battles)),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Notes"), notes),
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const row = {
            name: name.value.trim(),
            world_type: type.value,
            stage: "Invasion",
            status: "active",
            notes: notes.value.trim() || null,
            tracker_id: tracker.id,
          };
          for (const f of Object.keys(targets)) row[f] = targets[f].value === "" ? null : +targets[f].value;
          try {
            await db.insert("tyranid_worlds", row);
            if (biomassCur) await db.update("goal_currencies", { value: 0 }, { id: biomassCur.id });
            if (battlesCur) await db.update("goal_currencies", { value: 0 }, { id: battlesCur.id });
            closeModal();
            toast("New world generated - Biomass and Battles Played reset to 0", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Add world"))));
}

function openWorldEditModal(w) {
  const name = el("input", { class: "input", value: w.name ?? "" });
  const type = el("select", { class: "select" },
    ...Object.keys(TYRANID_TYPE_DEFAULTS).map((t) => el("option", { value: t, selected: w.world_type === t }, t)));
  const notes = el("textarea", { class: "input", rows: 2 });
  notes.value = w.notes ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal("Edit world", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "World name"), name),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "World type"), type),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Notes"), notes),
    err,
    el("div", { class: "btn-row" },
      el("button", {
        class: "btn btn-danger",
        onclick: async () => {
          if (!(await confirmDelete(`Delete ${w.name}? This removes its progress and Biogenesis record.`))) return;
          try {
            await db.remove("tyranid_worlds", { id: w.id });
            closeModal(); toast("World deleted", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete"),
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          try {
            await db.update("tyranid_worlds", { name: name.value.trim(), world_type: type.value, notes: notes.value.trim() || null }, { id: w.id });
            closeModal(); toast("World saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Save"))));
}

function openPlanetModal(planet, systems, templates, tracker, activeSystem) {
  const name = el("input", { class: "input", value: planet?.name ?? "" });
  const system = el("select", { class: "select" },
    el("option", { value: "" }, "—"),
    ...systems.map((s) => el("option", {
      value: s.id,
      selected: planet ? s.id === planet.system_id : s.id === activeSystem?.id,
    }, s.name + (s.is_active ? " (active)" : ""))));
  const core = el("input", { type: "checkbox", checked: !!planet?.is_core_world });
  const mil = el("input", { class: "input", value: planet?.military_power ?? "" });
  const dip = el("input", { class: "input", value: planet?.diplomat_power ?? "" });
  const template = el("select", { class: "select", onchange: () => {
    const t = templates.find((x) => x.id === template.value);
    if (!t) return;
    if (!mil.value.trim()) mil.value = t.military_power ?? "";
    if (!dip.value.trim()) dip.value = t.diplomat_power ?? "";
    if (!assimAbilities.value.trim()) assimAbilities.value = t.assimilation_abilities ?? "";
    if (!supplyEffect.value.trim()) supplyEffect.value = t.supply_line_effect ?? "";
  } },
    el("option", { value: "" }, "—"),
    ...templates.map((t) => el("option", { value: t.id, selected: t.id === planet?.template_id }, t.name)));
  const roll = el("button", { class: "btn btn-sm", type: "button", onclick: () => {
    const first = rollD6();
    const second = rollD6();
    const typeName = first <= 4
      ? COMMON_PLANETS[second - 1]
      : HIGH_VALUE_PLANETS[Math.ceil(second / 2) - 1];
    const t = templates.find((x) => tmplMatch(x.name, typeName));
    if (t) { template.value = t.id; template.dispatchEvent(new Event("change")); }
    toast(`Rolled ${first} + ${second}: ${t?.name ?? typeName}`, "ok");
  } }, "Roll D6");
  // read-only description of the selected planet class
  const classDesc = el("p", { class: "muted", style: "margin:5px 0 0;white-space:pre-line" });
  const updateClassDesc = () => {
    const t = templates.find((x) => x.id === template.value);
    const lines = [];
    if (t?.description) lines.push(t.description);
    if (t?.assimilation_abilities) lines.push(`Assimilation abilities: ${t.assimilation_abilities}`);
    if (t?.supply_line_effect) lines.push(`Supply line effect: ${t.supply_line_effect}`);
    classDesc.textContent = lines.join("\n");
    classDesc.hidden = lines.length === 0;
  };
  template.addEventListener("change", updateClassDesc);
  updateClassDesc();
  const assimilated = el("input", { type: "checkbox", checked: !!planet?.assimilated });
  const razed = el("input", { type: "checkbox", checked: !!planet?.razed });
  const supply = el("input", { type: "checkbox", checked: !!planet?.added_to_supply_line });
  const notes = el("textarea", { class: "input", rows: 2 });
  notes.value = planet?.notes ?? "";
  const assimAbilities = el("textarea", { class: "input", rows: 3, value: planet?.assimilation_abilities ?? "" });
  const supplyEffect = el("textarea", { class: "input", rows: 3, value: planet?.supply_line_effect ?? "" });
  const err = el("p", { class: "form-error", hidden: true });
  openModal(planet ? "Edit planet" : "New planet", el("div", {},
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Planet"), name),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "System"), system)),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Class"), template),
      el("div", { class: "field" }, el("span", { class: "field-label" }, "Roll"), roll)),
    classDesc,
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Military power"), mil),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Diplomat power"), dip)),
    el("div", { class: "grid-2" },
      el("label", { class: "check" }, core, "Core world"),
      el("label", { class: "check" }, assimilated, "Assimilated")),
    el("div", { class: "grid-2" },
      el("label", { class: "check" }, razed, "Razed"),
      el("label", { class: "check" }, supply, "In supply line")),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Notes"), notes),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Assimilation abilities"), assimAbilities),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Supply line effect"), supplyEffect)),
    err,
    el("div", { class: "btn-row" },
      planet ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!(await confirmDelete("Delete this planet?"))) return;
          try { await db.remove("tau_planets", { id: planet.id }); closeModal(); toast("Planet deleted", "ok"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
          catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const sys = systems.find((s) => s.id === system.value);
          const row = {
            name: name.value.trim(),
            system_id: system.value || null,
            system_name: sys?.name ?? null,
            is_core_world: core.checked,
            template_id: template.value || null,
            military_power: mil.value.trim() || null,
            diplomat_power: dip.value.trim() || null,
            assimilated: assimilated.checked,
            razed: razed.checked,
            added_to_supply_line: supply.checked,
            notes: notes.value.trim() || null,
            assimilation_abilities: assimAbilities.value.trim() || null,
            supply_line_effect: supplyEffect.value.trim() || null,
          };
          try {
            if (planet) await db.update("tau_planets", row, { id: planet.id });
            else await db.insert("tau_planets", { ...row, targeted_by_tracker: tracker.id });
            closeModal(); toast("Planet saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, planet ? "Save" : "Add"))));
}

function openSystemModal(temperaments, templates, tracker, active, editing) {
  const name = el("input", { class: "input", value: editing?.name ?? "New system" });
  const temperament = el("select", { class: "select" },
    el("option", { value: "" }, "—"),
    ...temperaments.map((t) => el("option", { value: t.id }, `${t.dice_roll ?? "?"}. ${t.name}`)));
  if (editing) temperament.value = editing.temperament_id ?? "";
  const roll = el("button", { class: "btn btn-sm", type: "button", onclick: () => {
    const r = rollD6();
    const t = temperaments.find((x) => x.dice_roll === r);
    if (t) temperament.value = t.id;
    toast(`Temperament roll: ${r}`, "ok");
  } }, "Roll D6");
  const tempNote = el("p", { class: "muted", style: "margin:5px 0 0", hidden: true });
  const updateTempNote = () => {
    const t = temperaments.find((x) => x.id === temperament.value);
    const manual = manualTemp(t);
    tempNote.textContent = manual ? "Note: Manually handle this effect" : "";
    tempNote.hidden = !manual;
  };
  temperament.addEventListener("change", updateTempNote);
  updateTempNote();
  const count = el("select", { class: "select" },
    el("option", { value: "4", selected: true }, "4 planets"),
    el("option", { value: "6" }, "6 planets"),
    el("option", { value: "8" }, "8 planets"));
  const auto = el("input", { type: "checkbox", checked: true });
  const err = el("p", { class: "form-error", hidden: true });
  if (editing) {
    count.value = String(editing.planet_target ?? 4);
    auto.checked = false;
  }
  openModal(editing ? "Edit system" : "Generate new system", el("div", {},
    el("p", { class: "muted" }, editing
      ? "Rename the system, change its temperament or adjust the planet target. Existing planets are not changed."
      : "Roll or pick the inhabitants' temperament, choose how many planets the system holds, and the planets are generated from the type tables with the Core World first. Deterministic temperament modifiers (Warlike, Ideologues, Corrupt, Dictatorship) are applied to the generated powers."),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "System name"), name),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Temperament"), temperament, tempNote),
      el("div", { class: "field" }, el("span", { class: "field-label" }, "Roll"), roll)),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Number of Planets"), count),
      editing ? null : el("label", { class: "check" }, auto, "Generate planets automatically")),
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          try {
            if (editing) {
              await db.update("tau_systems", {
                name: name.value.trim(),
                temperament_id: temperament.value || null,
                planet_target: +count.value,
              }, { id: editing.id });
              closeModal(); toast("System saved", "ok");
              window.dispatchEvent(new HashChangeEvent("hashchange"));
              return;
            }
            if (active) await db.update("tau_systems", { is_active: false }, { id: active.id });
            const created = await db.insert("tau_systems", {
              tracker_id: tracker.id,
              name: name.value.trim(),
              temperament_id: temperament.value || null,
              planet_target: +count.value,
              dip_points: 0,
              mil_points: 0,
              is_active: true,
            });
            const sys = created[0];
            if (auto.checked) {
              const t = temperaments.find((x) => x.id === temperament.value);
              const tname = (t?.name ?? "").toLowerCase();
              for (let i = 0; i < +count.value; i++) {
                const isCore = i === 0;
                const first = rollD6();
                const second = rollD6();
                const typeName = first <= 4
                  ? COMMON_PLANETS[second - 1]
                  : HIGH_VALUE_PLANETS[Math.ceil(second / 2) - 1];
                const tmpl = templates.find((x) => tmplMatch(x.name, typeName));
                let mil = tmpl?.military_power ?? null;
                let dip = tmpl?.diplomat_power ?? null;
                if (tname.includes("warlike") && mil != null) mil += 1;
                if (tname.includes("ideologues") && dip != null) dip += 1;
                if (isCore && tname.includes("corrupt") && dip != null) dip += 2;
                if (isCore && tname.includes("dictatorship") && mil != null) mil += 2;
                await db.insert("tau_planets", {
                  name: `${sys.name} ${ROMAN[i]}`,
                  system_id: sys.id,
                  system_name: sys.name,
                  is_core_world: isCore,
                  template_id: tmpl?.id ?? null,
                  military_power: mil != null ? String(mil) : null,
                  diplomat_power: dip != null ? String(dip) : null,
                  targeted_by_tracker: tracker.id,
                });
              }
            }
            closeModal(); toast(`System "${sys.name}" generated`, "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, editing ? "Save" : "Generate"))));
}

function openTakeoverModal(planet, system, tracker) {
  const dip = +planet.diplomat_power || 0;
  const mil = +planet.military_power || 0;
  const haveDip = system.dip_points ?? 0;
  const haveMil = system.mil_points ?? 0;
  const method = el("select", { class: "select" },
    el("option", { value: "diplomatic", selected: haveDip >= dip },
      `Diplomatic (needs ${dip} Dip, you have ${haveDip})`),
    el("option", { value: "military", selected: haveDip < dip && haveMil >= mil },
      `Military (needs ${mil} Mil, you have ${haveMil}; D6 1-3 razes the planet)`));
  const err = el("p", { class: "form-error", hidden: true });
  openModal(`Take over ${planet.name}`, el("div", {},
    el("p", { class: "muted" }, "A takeover spends the matching points from the active system. Remember to apply the planet's assimilation abilities."),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Method"), method),
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (method.value === "diplomatic") {
            if (haveDip < dip) { err.textContent = `You need ${dip} Diplomat points but have ${haveDip}.`; err.hidden = false; return; }
            try {
              await db.update("tau_systems", { dip_points: haveDip - dip }, { id: system.id });
              await db.update("tau_planets", { assimilated: true, conquered_by_tracker: tracker.id }, { id: planet.id });
              closeModal(); toast(`${planet.name} assimilated`, "ok");
              window.dispatchEvent(new HashChangeEvent("hashchange"));
            } catch (e) { err.textContent = e.message; err.hidden = false; }
          } else {
            if (haveMil < mil) { err.textContent = `You need ${mil} Military points but have ${haveMil}.`; err.hidden = false; return; }
            const roll = rollD6();
            const razed = roll <= 3;
            try {
              await db.update("tau_systems", { mil_points: haveMil - mil }, { id: system.id });
              await db.update("tau_planets", { assimilated: true, razed, conquered_by_tracker: tracker.id }, { id: planet.id });
              closeModal();
              toast(`${planet.name} taken over (D6 rolled ${roll}${razed ? ", planet razed" : ""})`, razed ? "error" : "ok");
              window.dispatchEvent(new HashChangeEvent("hashchange"));
            } catch (e) { err.textContent = e.message; err.hidden = false; }
          }
        },
      }, "Confirm"))));
}

function openSupplyModal(planets, system, templates, tracker, force) {
  const options = planets.filter((p) => !p.razed);
  if (!options.length) { toast("No planet can join the supply lines: razed worlds cannot be selected.", "error"); return; }
  const rp = force?.requisition_points ?? 0;
  const pick = el("select", { class: "select" },
    ...options.map((p) => el("option", { value: p.id, selected: p.is_core_world },
      `${p.name}${p.is_core_world ? " (core, 1RP)" : " (2RP)"}`)));
  const effect = el("p", { class: "muted", style: "margin:5px 0 0;white-space:pre-line" });
  const updateEffect = () => {
    const p = options.find((x) => x.id === pick.value);
    effect.textContent = p?.supply_line_effect
      ?? templates.find((t) => t.id === p?.template_id)?.supply_line_effect
      ?? "";
  };
  pick.addEventListener("change", updateEffect);
  updateEffect();
  const cost = () => (options.find((p) => p.id === pick.value)?.is_core_world ? 1 : 2);
  const err = el("p", { class: "form-error", hidden: true });
  openModal("Set Up Supply Lines", el("div", {},
    el("p", { class: "muted" }, `Select the planet to incorporate into your supply lines; its Supply Line Effect takes effect. You have ${rp}RP. After this purchase, generate a new system (points reset to 0).`),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Planet"), pick),
    effect,
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          const c = cost();
          if (rp < c) { err.textContent = `This costs ${c}RP but the force has ${rp}RP.`; err.hidden = false; return; }
          try {
            await db.update("forces", { requisition_points: rp - c }, { id: force.id });
            await db.update("tau_planets", { added_to_supply_line: true }, { id: pick.value });
            await db.update("tau_systems", { is_active: false }, { id: system.id });
            closeModal(); toast(`Supply lines set up for ${c}RP. Generate a new system.`, "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, `Purchase (${c}RP)`))));
}

// ---- Tyranids: Devouring Worlds
// One collapsible row per world; each row holds that world's stage stepper,
// progress, per-stage targets, stage requisition and (once devoured) its
// Biogenesis upgrades. When a world is devoured, a new world is added below.
// Biomass carries across stages; the Battles Played tally resets each stage.
const TYRANID_STAGES = [
  { key: "inv", name: "Invasion", requisition: "Vanguard Adaptation (1RP)",
    reqText: "Purchase before a battle, once per world. Select two VANGUARD INVADER units (excluding CHARACTERS and MONSTERS); for the next battle you can swap their Battle Traits (adjusting Crusade points), swapping them back after the battle." },
  { key: "pred", name: "Predation", requisition: "Infestation (1RP)",
    reqText: "Purchase before a battle, once per devoured world. Select one ENDLESS MULTITUDE unit; for the next battle only, that unit has the Infiltrators ability." },
  { key: "cons", name: "Consumption", requisition: "Guard and Consume (1RP)",
    reqText: "Purchase after a battle, once per devoured world. Choose a CHARACTER or MONSTER unit that was not destroyed in that battle; it immediately gains 5XP." },
];

async function tyranidBlock(content, tracker, canEdit) {
  const rows = await db.select("tyranid_worlds", { eq: { tracker_id: tracker.id } });
  rows.sort((a, b) =>
    ((a.status === "devoured" ? 1 : 0) - (b.status === "devoured" ? 1 : 0)) ||
    (a.name ?? "").localeCompare(b.name ?? ""));
  const devoured = rows.filter((w) => w.status === "devoured").length;
  const currencies = await loadCurrencies(tracker, tracker.faction_id);
  const biomassCur = currencies.find((c) => /biomass/i.test(c.name ?? ""));
  const battlesCur = currencies.find((c) => /battles played/i.test(c.name ?? ""));

  const block = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Devouring Worlds"),
      el("span", { class: "muted" }, `${devoured} world${devoured === 1 ? "" : "s"} devoured`),
      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openWorldModal(tracker, biomassCur, battlesCur) }, "+ New world")
        : null),
    rows.length
      ? null
      : el("p", { class: "muted" }, "No worlds tracked yet. Generate the first world to begin the devouring."));
  block.append(rulesExplainer([
    "The Swarm devours one world at a time. Generate a world by rolling its type on a D6 (1-2 Industrial, 3-4 Rural, 5-6 Hive); the type sets the Biomass and Battles Played targets for every stage.",
    "Devouring runs through three stages: Invasion, Predation, then Consumption. Biomass targets are cumulative across stages, while the Battles Played tally resets at each stage.",
    "Winning a battle earns 1 Biomass; losing one costs 1 (never below 0).",
    "Each stage has a Requisition you can buy once per world: Vanguard Adaptation, Infestation and Guard and Consume, at 1RP each.",
    "Completing Consumption devours the world. Spend the Biomass you harvested on Biogenesis upgrades, and earn Crusade Badges at 1, 3 and 5 worlds devoured.",
  ]));
  for (const w of rows) block.append(...tyranidWorldRow(w, tracker, canEdit, biomassCur, battlesCur));
  content.append(block);
}

// Dice-generated targets per world type. Biomass targets are cumulative
// (biomass carries over between stages); battles targets are per stage.
// Prefilled with the average roll - edit them to the actual dice results.
const TYRANID_TYPE_DEFAULTS = {
  Industrial: { inv_biomass: 3, inv_battles: 4, pred_biomass: 5, pred_battles: 4, cons_biomass: 8, cons_battles: 5,
    hint: "Invasion: 3 biomass, 2D3 battles. Predation: +D3 biomass, 4 battles. Consumption: +3 biomass, 5 battles." },
  Rural: { inv_biomass: 6, inv_battles: 2, pred_biomass: 10, pred_battles: 2, cons_biomass: 14, cons_battles: 2,
    hint: "Invasion: 3D3 biomass, 2 battles. Predation: +2D3 biomass, D3 battles. Consumption: +2D3 biomass, D3 battles." },
  Hive: { inv_biomass: 5, inv_battles: 4, pred_biomass: 9, pred_battles: 4, cons_biomass: 13, cons_battles: 4,
    hint: "Invasion: D3+3 biomass, D6 battles. Predation: +2D3 biomass, D6 battles. Consumption: +D6 biomass, D6 battles." },
};

const BIOGENESIS = [
  { name: "The Swarm Grows", cost: 2, text: "Increase your Crusade force's Supply Limit by 100 points." },
  { name: "Rare Biomorphs", cost: 4, text: "Select one TYRANIDS CHARACTER unit; reduce the cost of the Renowned Heroes Requisition by 1RP (minimum 0RP) and use it immediately to give a model in that unit an Enhancement." },
  { name: "Enhanced Organisms", cost: 5, text: "Select one TYRANIDS unit; it gains 5XP. Each unit can only be selected for this upgrade once per devoured world." },
  { name: "Rapid Adaptation", cost: 5, text: "You can use the Adapted Physiology Requisition once for 0RP." },
  { name: "Biological Resources", cost: 6, text: "Your Crusade force gains 1RP." },
];

function tyranidWorldRow(w, tracker, canEdit, biomassCur, battlesCur) {
  const isDone = w.status === "devoured";
  const stageIdx = Math.max(0, TYRANID_STAGES.findIndex((s) => s.name === w.stage));
  const stage = TYRANID_STAGES[stageIdx];
  const targets = { inv: [w.inv_biomass, w.inv_battles], pred: [w.pred_biomass, w.pred_battles], cons: [w.cons_biomass, w.cons_battles] };
  const biomass = biomassCur?.value ?? 0;
  const battles = battlesCur?.value ?? 0;
  const [bioTarget, batTarget] = isDone ? [0, 0] : targets[stage.key];

  // the world being devoured starts expanded; devoured worlds start collapsed
  const body = el("div", { class: "tau-system-body", hidden: isDone });
  const caret = el("span", { class: "tau-caret" }, isDone ? "▸" : "▾");
  const head = el("button", {
    class: "tau-system-head",
    onclick: () => { body.hidden = !body.hidden; caret.textContent = body.hidden ? "▸" : "▾"; },
  },
    caret,
    el("span", { class: "tau-system-name" }, w.name),
    el("span", { class: "tau-system-temp" }, w.world_type ?? ""),
    el("span", { class: "tau-system-progress" },
      isDone ? `Devoured ${w.devoured_on ?? ""}` : `Stage ${stageIdx + 1} of 3 · ${stage.name}`));

  body.append(el("div", { class: "tyr-stages" },
    ...TYRANID_STAGES.map((s, i) => el("span", {
      class: "tyr-stage"
        + (isDone || i < stageIdx ? " done" : "")
        + (!isDone && i === stageIdx ? " current" : ""),
    }, (isDone || i < stageIdx ? "✓ " : "") + s.name))));

  if (!isDone) {
    body.append(el("div", {},
      tyrProgressRow("Biomass (carries over)", biomass, bioTarget),
      tyrProgressRow("Battles Played (this stage)", battles, batTarget)));
    const reqUsed = (w.req_used ?? "").split(",").filter(Boolean);
    const reqOn = reqUsed.includes(stage.key);
    body.append(el("div", { class: "necron-bonus" },
      el("div", { class: "necron-bonus-head" },
        el("span", { class: "necron-bonus-name" }, stage.requisition),
        reqOn ? el("span", { class: "tag tag-honor" }, "Used") : null,
        canEdit
          ? el("button", {
              class: "necron-check" + (reqOn ? " on" : ""),
              title: reqOn ? "Used - click to unset" : "Mark this requisition as used for this world",
              "aria-pressed": reqOn ? "true" : "false",
              onclick: async () => {
                const next = reqUsed.filter((k) => k !== stage.key);
                if (!reqOn) next.push(stage.key);
                try {
                  await db.update("tyranid_worlds", { req_used: next.join(",") }, { id: w.id });
                  window.dispatchEvent(new HashChangeEvent("hashchange"));
                } catch (e) { toast(e.message ?? "Could not save", "error"); }
              },
            }, reqOn ? "\u2713" : "")
          : el("span", { class: "necron-check" + (reqOn ? " on" : "") }, reqOn ? "\u2713" : "")),
      el("p", { class: "necron-bonus-desc" }, stage.reqText)));
    body.append(tyrTargetsTable(w, canEdit));
    if (canEdit) body.append(el("div", { class: "btn-row" },
      el("button", {
        class: "btn btn-sm btn-primary",
        onclick: () => completeTyranidStage(w, stageIdx, biomass, bioTarget, battles, batTarget, battlesCur),
      }, "Complete stage"),
      el("button", { class: "btn btn-sm btn-ghost", onclick: () => openWorldEditModal(w) }, "Edit world")));
  } else {
    body.append(el("p", { class: "muted" }, `Devoured on ${w.devoured_on ?? "an unknown date"}.`));
    body.append(tyrBiogenesis(w, canEdit, biomassCur, biomass));
  }
  return [el("div", { class: "tau-system-row" }, head,
    isDone ? el("span", { class: "tag tag-honor" }, "Devoured") : null), body];
}

function tyrProgressRow(label, value, target) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return el("div", { class: "tyr-progress-row" },
    el("span", { class: "tyr-progress-label" }, label),
    el("div", { class: "tyr-bar" }, el("div", { class: "tyr-bar-fill", style: `width:${pct}%` })),
    el("span", { class: "tyr-progress-value" }, `${value} / ${target}`));
}

function tyrTargetsTable(w, canEdit) {
  const fields = [
    ["Invasion", "inv_biomass", "inv_battles"],
    ["Predation", "pred_biomass", "pred_battles"],
    ["Consumption", "cons_biomass", "cons_battles"],
  ];
  const save = async (field, v) => {
    try {
      await db.update("tyranid_worlds", { [field]: v === "" ? null : +v }, { id: w.id });
      toast("Target saved", "ok");
    } catch (e) { toast(e.message ?? "Could not save", "error"); }
  };
  return el("div", {},
    el("div", { class: "table-wrap" }, el("table", { class: "table" },
      el("thead", {}, el("tr", {},
        el("th", {}, "Stage"), el("th", {}, "Biomass target"), el("th", {}, "Battles target"))),
      el("tbody", {}, ...fields.map(([label, bio, bat]) => el("tr", {},
        el("td", { class: "td-lead" }, label),
        el("td", {}, canEdit
          ? el("input", {
              class: "input input-sm", type: "number", value: w[bio] ?? "",
              "aria-label": `${w.name} ${label} biomass target`,
              onchange: (e) => save(bio, e.target.value),
            })
          : String(w[bio] ?? "")),
        el("td", {}, canEdit
          ? el("input", {
              class: "input input-sm", type: "number", value: w[bat] ?? "",
              "aria-label": `${w.name} ${label} battles target`,
              onchange: (e) => save(bat, e.target.value),
            })
          : String(w[bat] ?? ""))))))),
    el("p", { class: "muted", style: "font-size:12px;margin:4px 0 0" },
      "Biomass targets are cumulative across stages; the Battles Played tally resets each stage."));
}

async function completeTyranidStage(w, stageIdx, biomass, bioTarget, battles, batTarget, battlesCur) {
  if (bioTarget == null || batTarget == null) {
    toast("Set this stage's Biomass and Battles targets first.", "error");
    return;
  }
  if (biomass < bioTarget || battles < batTarget) {
    toast(`Not yet: the ${TYRANID_STAGES[stageIdx].name} stage needs ${bioTarget} biomass and ${batTarget} battles (currently ${biomass} / ${battles}).`, "error");
    return;
  }
  const ok = await confirmDelete(`Complete the ${TYRANID_STAGES[stageIdx].name} stage of ${w.name}?`
    + (stageIdx === 2 ? " The world counts as devoured." : " The Battles Played tally resets to 0."));
  if (!ok) return;
  try {
    if (stageIdx === 2) {
      await db.update("tyranid_worlds", { status: "devoured", devoured_on: new Date().toISOString().slice(0, 10) }, { id: w.id });
      toast(`${w.name} devoured! Spend Biomass on Biogenesis, then generate a new world.`, "ok");
    } else {
      await db.update("tyranid_worlds", { stage: TYRANID_STAGES[stageIdx + 1].name }, { id: w.id });
      if (battlesCur) await db.update("goal_currencies", { value: 0 }, { id: battlesCur.id });
      toast(`Stage complete - on to ${TYRANID_STAGES[stageIdx + 1].name}. Battles Played reset to 0.`, "ok");
    }
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } catch (e) { toast(e.message ?? "Could not save", "error"); }
}

function tyrBiogenesis(w, canEdit, biomassCur, biomass) {
  const bought = (w.biogenesis ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const wrap = el("div", { class: "tyr-biogenesis" },
    el("div", { class: "necron-bonus-head" },
      el("span", { class: "necron-bonus-name" }, "Biogenesis"),
      el("span", { class: "muted" }, `${biomass} Biomass available`)));
  for (const u of BIOGENESIS) {
    const has = bought.includes(u.name);
    wrap.append(el("div", { class: "necron-bonus" + (has ? " allocated" : "") },
      el("div", { class: "necron-bonus-head" },
        el("span", { class: "necron-bonus-name" }, u.name),
        el("span", { class: "tag" }, `${u.cost} Biomass`),
        has ? el("span", { class: "tag tag-honor" }, "purchased") : null,
        canEdit && !has
          ? el("button", {
              class: "btn btn-sm btn-primary",
              onclick: async () => {
                if (biomass < u.cost) {
                  toast(`Needs ${u.cost} Biomass; the force has ${biomass}.`, "error");
                  return;
                }
                if (!(await confirmDelete(`Spend ${u.cost} Biomass on ${u.name}?`))) return;
                try {
                  await db.update("tyranid_worlds", { biogenesis: [...bought, u.name].join(", ") }, { id: w.id });
                  if (biomassCur) await db.update("goal_currencies", { value: biomass - u.cost }, { id: biomassCur.id });
                  toast(`${u.name} purchased`, "ok");
                  window.dispatchEvent(new HashChangeEvent("hashchange"));
                } catch (e) { toast(e.message ?? "Could not save", "error"); }
              },
            }, `Spend ${u.cost} BP`)
          : null),
      el("p", { class: "necron-bonus-desc" }, u.text)));
  }
  return wrap;
}

// ---- Necrons: Awakening a Tomb World
// The three Systems and their Awakening Agendas, hardcoded from the Crusade
// rules; the bonuses themselves live in necron_system_bonuses.
const NECRON_SYSTEMS = [
  {
    system: "Command",
    agenda: "Subjugation Decree",
    agendaText: "Each time your WARLORD's unit destroys an enemy unit, your WARLORD gains 1XP. If your WARLORD gains 3XP or more in a battle as a result of this Agenda, you can select a Command System bonus to activate and must allocate 1 Awakening point to do so.",
  },
  {
    system: "Reanimation",
    agenda: "Immortal Servitude",
    agendaText: "Keep a note of each wound recovered as a result of your Crusade army's Reanimation Protocols ability. For every 12 wounds recovered, your WARLORD gains 1XP (to a maximum of 3XP). If you recover 12 or more wounds, you can select a Reanimation System to activate and must allocate 1 Awakening point to do so.",
  },
  {
    system: "Translocation",
    agenda: "Relentless Expansion",
    agendaText: "At the end of the battle, you can select up to three NECRONS units from your Crusade army (excluding AIRCRAFT) that are wholly within 6\" of your opponent's battlefield edge. If your opponent does not have a battlefield edge in the mission being played, you can select up to three such units that are wholly within your opponent's deployment zone instead. Each of those units gains 3XP. If three or more units gain XP as a result of this Agenda, you may select a Translocation System to activate and must allocate 1 Awakening point to do so.",
  },
];

async function necronBlock(content, tracker, canEdit) {
  let rows = await db.select("necron_system_bonuses", { eq: { tracker_id: tracker.id }, order: "name" });
  // catch-up: make sure this tracker has the full bonus catalog (owner or
  // leader can insert; viewers just see what is already there)
  if (canEdit) {
    const have = new Set(rows.map((b) => b.name));
    const missing = NECRON_BONUS_CATALOG.filter((c) => !have.has(c.name));
    if (missing.length) {
      try {
        await db.insert("necron_system_bonuses", missing.map((c) => ({ ...c, tracker_id: tracker.id })));
        rows = await db.select("necron_system_bonuses", { eq: { tracker_id: tracker.id }, order: "name" });
      } catch (e) { toast(e.message ?? "Could not set up System bonuses", "error"); }
    }
  }
  const allocated = rows.filter((b) => b.is_allocated).length;
  const allIn = allocated >= 3;

  const block = el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Awakening a Tomb World"),
    el("p", { class: "muted" },
      `${allocated} of 3 Awakening points allocated. `,
      allIn
        ? "Master System abilities are available: using one removes D3 allocated points, which you can win back by completing Awakening Agendas again."
        : "Allocate all three to unlock the Master System abilities."));
  block.append(rulesExplainer([
    "Your force starts with 3 Awakening points. Each System (Command, Reanimation, Translocation) offers three bonuses.",
    "To activate a bonus you must complete that System's Awakening Agenda, then allocate one Awakening point to it.",
    "When all three points are allocated you gain access to the Master System abilities of every System you invested in.",
    "In a battle you may use one Master System ability, but doing so immediately removes D3 Awakening points, starting with the same System, and you lose those bonuses until you complete Awakening Agendas again to reallocate them.",
  ]));

  for (const sys of NECRON_SYSTEMS) {
    const basics = rows.filter((b) => b.system === sys.system && b.bonus_type !== "Master");
    const master = rows.find((b) => b.system === sys.system && b.bonus_type === "Master");
    const sysCount = basics.filter((b) => b.is_allocated).length;
    block.append(el("div", { class: "necron-system" },
      el("div", { class: "necron-system-head" },
        el("h3", { class: "necron-system-title" }, `${sys.system} System`),
        el("span", { class: "necron-system-count" }, `${sysCount} of 3 bonuses activated`)),
      el("p", { class: "necron-agenda" },
        el("strong", {}, `Awakening Agenda: ${sys.agenda}. `),
        sys.agendaText),
      el("div", { class: "necron-bonus-list" },
        ...basics.map((b) => necronBonusRow(b, canEdit, allocated))),
      master ? necronMasterRow(master, sysCount > 0 && allIn) : null));
  }
  content.append(block);
}

function necronBonusRow(b, canEdit, allocatedCount) {
  const mark = b.is_allocated ? "\u2713" : "";
  const check = canEdit
    ? el("button", {
        class: "necron-check" + (b.is_allocated ? " on" : ""),
        title: b.is_allocated ? "Activated - click to deactivate" : "Mark as Activated",
        "aria-pressed": b.is_allocated ? "true" : "false",
        onclick: async () => {
          if (!b.is_allocated && allocatedCount >= 3) {
            toast("All 3 Awakening points are allocated - deactivate one first", "error");
            return;
          }
          try {
            await db.update("necron_system_bonuses", { is_allocated: !b.is_allocated }, { id: b.id });
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { toast(e.message ?? "Could not save", "error"); }
        },
      }, mark)
    : el("span", { class: "necron-check" + (b.is_allocated ? " on" : "") }, mark);
  const head = el("div", { class: "necron-bonus-head" },
    el("span", { class: "necron-bonus-name" }, b.name),
    b.is_allocated ? el("span", { class: "tag tag-honor" }, "Activated") : null,
    check);
  return el("div", { class: "necron-bonus" + (b.is_allocated ? " allocated" : "") },
    head,
    el("p", { class: "necron-bonus-desc" }, b.description ?? ""));
}

function necronMasterRow(master, available) {
  return el("div", { class: "necron-master" },
    el("div", { class: "necron-bonus-head" },
      el("span", { class: "necron-bonus-name" }, master.name),
      el("span", { class: "tag" + (available ? " tag-honor" : "") }, available ? "Available" : "Locked")),
    el("p", { class: "necron-bonus-desc" }, master.description ?? ""),
    available
      ? null
      : el("p", { class: "muted" }, "Unlocks when all 3 Awakening points are allocated and at least one is in this System."));
}

// ---- Adeptus Custodes: endeavours (imperatives / rewards / dishonours)
async function custodesBlock(content, tracker, canEdit) {
  const rows = await db.select("custodes_endeavours", { eq: { tracker_id: tracker.id }, order: "name" });
  content.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Endeavours"),
      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openEndeavourModal(null, tracker) }, "+ Endeavour")
        : null),
    rows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Name"), el("th", {}, "Kind"), el("th", {}, "Description"), el("th", {}, "Active"), el("th", {}, ""))),
          el("tbody", {}, ...rows.map((e) => el("tr", {},
            el("td", { class: "td-lead" }, e.name),
            el("td", {}, e.kind ?? ""),
            el("td", {}, e.description ?? ""),
            el("td", {}, e.is_active ? "✓" : ""),
            canEdit
              ? el("td", {}, el("button", {
                  class: "btn btn-sm btn-ghost", onclick: () => openEndeavourModal(e, tracker),
                }, "Edit"))
              : null)))))
      : el("p", { class: "muted" }, "No endeavours tracked yet.")));
}

function openEndeavourModal(endeavour, tracker) {
  const name = el("input", { class: "input", value: endeavour?.name ?? "" });
  const kind = el("select", { class: "select" },
    el("option", { value: "imperative", selected: endeavour?.kind === "imperative" }, "Imperative"),
    el("option", { value: "reward", selected: endeavour?.kind === "reward" }, "Reward"),
    el("option", { value: "dishonour", selected: endeavour?.kind === "dishonour" }, "Dishonour"));
  const desc = el("textarea", { class: "input", rows: 3 });
  desc.value = endeavour?.description ?? "";
  const active = el("input", { type: "checkbox", checked: !!endeavour?.is_active });
  const err = el("p", { class: "form-error", hidden: true });
  openModal(endeavour ? "Edit endeavour" : "New endeavour", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Kind"), kind),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Description"), desc),
    el("label", { class: "check" }, active, "Active"),
    err,
    el("div", { class: "btn-row" },
      endeavour ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!(await confirmDelete("Delete this endeavour?"))) return;
          try { await db.remove("custodes_endeavours", { id: endeavour.id }); closeModal(); toast("Endeavour deleted", "ok"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
          catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const row = {
            name: name.value.trim(),
            kind: kind.value,
            description: desc.value.trim() || null,
            is_active: active.checked,
          };
          try {
            if (endeavour) await db.update("custodes_endeavours", row, { id: endeavour.id });
            else await db.insert("custodes_endeavours", { ...row, tracker_id: tracker.id });
            closeModal(); toast("Endeavour saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, endeavour ? "Save" : "Add"))));
}

// ---- Astra Militarum: commendations and logistics entries (force-scoped)
async function amBlock(content, force, canEdit) {
  const [comms, logistics] = await Promise.all([
    db.select("am_commendations", { eq: { force_id: force.id }, order: "name" }),
    db.select("am_logistics_entries", { eq: { force_id: force.id }, order: "name" }),
  ]);
  content.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Commendations"),
      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openCommModal(null, force) }, "+ Commendation")
        : null),
    comms.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Name"), el("th", {}, "Cost"), el("th", {}, "Notes"), el("th", {}, ""))),
          el("tbody", {}, ...comms.map((c) => el("tr", {},
            el("td", { class: "td-lead" }, c.name),
            el("td", {}, String(c.cost ?? "")),
            el("td", {}, c.notes ?? ""),
            canEdit
              ? el("td", {}, el("button", {
                  class: "btn btn-sm btn-ghost", onclick: () => openCommModal(c, force),
                }, "Edit"))
              : null)))))
      : el("p", { class: "muted" }, "No commendations yet.")));
  content.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Logistics"),
      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openLogModal(null, force) }, "+ Entry")
        : null),
    logistics.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {}, el("th", {}, "Name"), el("th", {}, "Notes"), el("th", {}, ""))),
          el("tbody", {}, ...logistics.map((l) => el("tr", {},
            el("td", { class: "td-lead" }, l.name),
            el("td", {}, l.notes ?? ""),
            canEdit
              ? el("td", {}, el("button", {
                  class: "btn btn-sm btn-ghost", onclick: () => openLogModal(l, force),
                }, "Edit"))
              : null)))))
      : el("p", { class: "muted" }, "No logistics entries yet.")));
}

function openCommModal(comm, force) {
  const name = el("input", { class: "input", value: comm?.name ?? "" });
  const cost = el("input", { class: "input", type: "number", value: comm?.cost ?? "" });
  const notes = el("textarea", { class: "input", rows: 2 });
  notes.value = comm?.notes ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal(comm ? "Edit commendation" : "New commendation", el("div", {},
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Cost"), cost)),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Notes"), notes),
    err,
    el("div", { class: "btn-row" },
      comm ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!(await confirmDelete("Delete this commendation?"))) return;
          try { await db.remove("am_commendations", { id: comm.id }); closeModal(); toast("Deleted", "ok"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
          catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const row = {
            name: name.value.trim(),
            cost: cost.value === "" ? null : +cost.value,
            notes: notes.value.trim() || null,
          };
          try {
            if (comm) await db.update("am_commendations", row, { id: comm.id });
            else await db.insert("am_commendations", { ...row, force_id: force.id });
            closeModal(); toast("Saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, comm ? "Save" : "Add"))));
}

function openLogModal(entry, force) {
  const name = el("input", { class: "input", value: entry?.name ?? "" });
  const notes = el("textarea", { class: "input", rows: 2 });
  notes.value = entry?.notes ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal(entry ? "Edit entry" : "New entry", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Notes"), notes),
    err,
    el("div", { class: "btn-row" },
      entry ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!(await confirmDelete("Delete this entry?"))) return;
          try { await db.remove("am_logistics_entries", { id: entry.id }); closeModal(); toast("Deleted", "ok"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
          catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const row = {
            name: name.value.trim(),
            notes: notes.value.trim() || null,
          };
          try {
            if (entry) await db.update("am_logistics_entries", row, { id: entry.id });
            else await db.insert("am_logistics_entries", { ...row, force_id: force.id });
            closeModal(); toast("Saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, entry ? "Save" : "Add"))));
}

// -------------------------------------------------- generic objective modal
function openObjectiveModal(objective, tracker) {
  const name = el("input", { class: "input", value: objective?.name ?? "", placeholder: "e.g. Conquer the Ides system" });
  const detail = el("input", { class: "input", value: objective?.detail ?? "", placeholder: "Target or what counts as done" });
  const progress = el("input", { class: "input", value: objective?.progress ?? "", placeholder: "Where it stands now" });
  const notes = el("textarea", { class: "input", rows: 2 });
  notes.value = objective?.notes ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal(objective ? "Edit objective" : "New objective", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Objective"), name),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Target"), detail),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Progress"), progress),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Notes"), notes),
    err,
    el("div", { class: "btn-row" },
      objective ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!(await confirmDelete("Delete this objective?"))) return;
          try { await db.remove("faction_objectives", { id: objective.id }); closeModal(); toast("Objective deleted", "ok"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
          catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const row = {
            name: name.value.trim(),
            detail: detail.value.trim() || null,
            progress: progress.value.trim() || null,
            notes: notes.value.trim() || null,
          };
          try {
            if (objective) await db.update("faction_objectives", row, { id: objective.id });
            else await db.insert("faction_objectives", { ...row, tracker_id: tracker.id });
            closeModal(); toast("Objective saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, objective ? "Save" : "Add"))));
}

