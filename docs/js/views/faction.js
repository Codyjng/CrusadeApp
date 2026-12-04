// Faction objectives page: one force's crusade-specific tracking, reached
// from the "Faction objectives" section on the Order of Battle page.
// Plain tables first; graphics can come later.
import { db } from "../db.js";
import { el, openModal, closeModal, toast, confirmDelete, fmtDate, stepperControl } from "../ui.js";
import { state } from "../app.js";
import { ensureFactionTracking, loadCurrencies, NECRON_BONUS_CATALOG, AM_LOGISTICS, amLogTag } from "./faction-setup.js";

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
    await currenciesBlock(content, tracker, canEdit, faction);
    if (!hasCurrencies) await objectivesBlock(content, tracker, canEdit);
  }
  await factionBlock(content, force, faction, tracker, canEdit, hasCurrencies);
}

// ------------------------------------------------------- goal currencies
async function currenciesBlock(content, tracker, canEdit, faction) {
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
      stepperControl({
        label: `${name} value`, value: amTour?.[field] ?? 0, canEdit, showLabel: false,
        onChange: async (next) => {
          if (!amTour) return;
          try { await db.update("am_tours", { [field]: next }, { id: amTour.id }); toast("Saved", "ok"); }
          catch (err) { toast(err.message ?? "Could not save", "error"); }
        },
      })));
  const amRows = amTour
    ? [amRow("Battles left", "battles_left"), amRow("Victories left", "victories_left")]
    : [];
  const currRows = rows.map((c) => el("tr", {},
    el("td", { class: "td-lead" }, c.name),
    el("td", {},
      stepperControl({
        label: `${c.name} value`, value: c.value ?? 0, canEdit, showLabel: false,
        onChange: async (next) => {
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
        },
      }))));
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
  else if (name === "astra militarum") await amBlock(content, tracker, canEdit);
  else if (name === "orks") await orksBlock(content, tracker, canEdit, force.id);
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
    db.select("tau_systems", { eq: { tracker_id: tracker.id }, order: "created_at", asc: false }),
    db.select("tau_system_temperaments", { order: "dice_roll" }),
    db.select("tau_planet_templates", { order: "name" }),
    db.select("tau_planets", { eq: { targeted_by_tracker: tracker.id }, order: "name" }),
    db.select("tau_planets", { eq: { conquered_by_tracker: tracker.id }, order: "name" }),
  ]);
  const mine = [...targeted, ...conquered.filter((p) => !targeted.some((t) => t.id === p.id))];
  const active = systems.find((s) => s.is_active) ?? null;
  systems.sort((a, b) => (b.is_active ? 1 : 0) - (a.is_active ? 1 : 0));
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
      el("span", { class: "muted" }, "Only one system can be active at a time."),
      el("button", { class: "btn btn-sm btn-primary", onclick: () => openSystemModal(temperaments, templates, tracker, null) }, "+ System")));

  for (const s of systems) {
    const planets = mine.filter((p) => p.system_id === s.id);
    const conqueredCount = planets.filter(done).length;
    const coreTaken = planets.some((p) => p.is_core_world && done(p));
    const sTemp = temperaments.find((t) => t.id === s.temperament_id);
    // the active system starts expanded, the rest start collapsed
    const open = !!s.is_active;
    const body = el("div", { class: "tau-system-body", hidden: !open });

    // the core stays locked until the system has all its planets generated
    // AND every other planet has been brought into the fold
    const coreLocked = (p) => p.is_core_world
      && ((s.planet_target && planets.length < s.planet_target)
        || !planets.filter((q) => q.id !== p.id).every(done));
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
                    title: coreLocked(p) ? "The Core World cannot be taken over until the system has its full complement of planets and every other planet has been brought into the fold." : "",
                    onclick: () => openTakeoverModal(p, s, tracker),
                  }, "Take over")
                : null,
              done(p)
                ? el("button", {
                    class: "btn btn-sm btn-ghost",
                    onclick: async () => {
                      try {
                        await db.update("tau_planets", { assimilated: false, razed: false, conquered_by_tracker: null, added_to_supply_line: false }, { id: p.id });
                        toast(`${p.name} released`, "ok");
                        window.dispatchEvent(new HashChangeEvent("hashchange"));
                      } catch (e) { toast(e.message ?? "Could not save", "error"); }
                    },
                  }, "Release")
                : null,
              el("button", { class: "btn btn-sm btn-ghost", onclick: () => openPlanetModal(p, systems, templates, tracker, s) }, "Edit"),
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
              }, "Remove"))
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
  return stepperControl({
    label, value, canEdit,
    onChange: async (next) => {
      if (!system) return;
      try { await db.update("tau_systems", { [field]: next }, { id: system.id }); }
      catch (e) { toast(e.message ?? "Could not save", "error"); }
    },
  });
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

// Shared row-management popup for faction objective rows (Custodes
// Endeavours and AM Tours of Duty; T'au systems keep their richer modal).
// Rename, toggle Active (the only place that checks for another active row)
// and Delete, so faction code supplies only the row display and expanded body.
function rowEditModal({ title, name, isActive, deleteMessage, onSave, onDelete }) {
  const nameInput = el("input", { class: "input", value: name ?? "", "aria-label": "Name" });
  const activeCheck = el("input", { type: "checkbox", "aria-label": "Active" });
  activeCheck.checked = !!isActive;
  const err = el("p", { class: "form-error", hidden: true });
  openModal(title, el("div", {},
    el("label", { class: "field" },
      el("span", { class: "field-label" }, "Name"),
      nameInput),
    el("label", { class: "check" }, activeCheck,
      "Active (turning this on deactivates the current active row)"),
    err,
    el("div", { class: "btn-row" },
      el("button", {
        class: "btn btn-danger",
        onclick: async () => {
          if (!(await confirmDelete(deleteMessage))) return;
          try { await onDelete(); closeModal(); }
          catch (e) { err.textContent = e.message ?? "Could not delete"; err.hidden = false; }
        },
      }, "Delete"),
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          const nextName = nameInput.value.trim();
          if (!nextName) { err.textContent = "Name cannot be empty."; err.hidden = false; return; }
          try { await onSave({ name: nextName, isActive: activeCheck.checked }); closeModal(); }
          catch (e) { err.textContent = e.message ?? "Could not save"; err.hidden = false; }
        },
      }, "Save"))));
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
  const activeCheck = el("input", { type: "checkbox" });
  if (editing) activeCheck.checked = !!editing.is_active;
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
    editing ? el("label", { class: "check" }, activeCheck,
      "Active (turning this on deactivates the current active system)") : null,
    err,
    el("div", { class: "btn-row" },
      editing ? el("button", {
        class: "btn btn-danger",
        onclick: async () => {
          if (!(await confirmDelete(`Delete the ${editing.name} system? Its planets are deleted with it.`))) return;
          try {
            await db.remove("tau_planets", { system_id: editing.id });
            await db.remove("tau_systems", { id: editing.id });
            closeModal(); toast("System deleted", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message ?? "Could not delete"; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          try {
            if (editing) {
              if (activeCheck.checked && !editing.is_active) {
                const all = await db.select("tau_systems", { eq: { tracker_id: tracker.id } });
                for (const o of all) {
                  if (o.is_active && o.id !== editing.id) await db.update("tau_systems", { is_active: false }, { id: o.id });
                }
              }
              await db.update("tau_systems", {
                name: name.value.trim(),
                temperament_id: temperament.value || null,
                planet_target: +count.value,
                is_active: activeCheck.checked,
              }, { id: editing.id });
              closeModal(); toast("System saved", "ok");
              window.dispatchEvent(new HashChangeEvent("hashchange"));
              return;
            }
            const created = await db.insert("tau_systems", {
              tracker_id: tracker.id,
              name: name.value.trim(),
              temperament_id: temperament.value || null,
              planet_target: +count.value,
              dip_points: 0,
              mil_points: 0,
              is_active: false,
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
    ((b.created_at ?? "").localeCompare(a.created_at ?? "")));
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

// ---- Adeptus Custodes: Magisterium Lex Ultima (Endeavours / Imperatives / Dishonours)

const CUSTODES_IMPERATIVE_CATALOG = [
  { table: "Emperor's Domain", roll: 1, name: "Emperor's Domain", description: "Some crucial heartland territories must be kept free of foes at any cost. Complete two battles where, at the end of the battle, you have more friendly units wholly within your deployment zone than enemy units (excluding AIRCRAFT).", rewardKind: "instant", rewardText: "Gain 3RP." },
  { table: "Emperor's Domain", roll: 2, name: "Wrath of the Emperor", description: "You must embody the Emperor's fury in your wholesale destruction of the foe. Complete two battles in which you have destroyed four or more units by the start of the third battle round.", rewardKind: "instant", rewardText: "You can select two additional units to be Marked for Greatness after the battle in which you completed your final Imperative." },
  { table: "Emperor's Domain", roll: 3, name: "Make an Example", description: "So absolute must your victory be that it sends a message to any who threaten Terra. Win a battle by more than 10 Victory points.", rewardKind: "instant", rewardText: "Every unit from your Crusade force gains 1XP." },
  { table: "Emperor's Domain", roll: 4, name: "Vital Targets", description: "Priority threats to the Throne must be eliminated. Complete two battles in which you destroy the three units from your opponent's army with the highest points values (if one or more units are tied in this way, then the destruction of any of them counts towards this Imperative).", rewardKind: "instant", rewardText: "Gain 1RP. The unit from your Crusade army that earned the most XP from an Agenda in the battle in which you completed your final Imperative gains 5XP." },
  { table: "Emperor's Domain", roll: 5, name: "Shadowed Directive", description: "Sometimes the Custodians must work secretly and to hidden agendas. Complete two battles in which you earned XP from an Adeptus Custodes Agenda.", rewardKind: "instant", rewardText: "Every unit in your Crusade force gains 1XP. If that unit earned XP from an Agenda in the battle in which you completed your final Imperative, it gains 2XP." },
  { table: "Emperor's Domain", roll: 6, name: "Absolute Mastery", description: "You must display excellence in every theatre of strategy and tactics. Complete two battles in which you earned XP from non-ADEPTUS CUSTODES Agendas (such as those found in the main Crusade rules).", rewardKind: "instant", rewardText: "Your WARLORD from the battle in which you completed your final Imperative gains 5XP." },
  { table: "Shadow of the Throne", roll: 1, name: "Shadow of the Throne", description: "Those territories claimed by the Emperor must be irrefutably uncontested. At the end of the battle both of the following are satisfied: you control three or more objective markers, and you control at least double the number of objective markers that your opponent does.", rewardKind: "persistent", rewardText: "Once per battle, you can target a friendly unit with an Adeptus Custodes Stratagem for 0CP." },
  { table: "Shadow of the Throne", roll: 2, name: "Martial Supremacy", description: "The blood-price of defying Terra must be rendered insupportable. At the end of a battle, at least twice as many enemy units were destroyed in that battle than units from your Crusade army.", rewardKind: "persistent", rewardText: "Once per battle, you can target a friendly unit with the Fire Overwatch Stratagem or the Heroic Intervention Stratagem for 0CP." },
  { table: "Shadow of the Throne", roll: 3, name: "Alpha Threat Confirmed", description: "Augury suggests this fiend is a direct threat to the Throne and must be destroyed! At the end of the battle, the enemy WARLORD is destroyed.", rewardKind: "instant", rewardText: "If the enemy WARLORD was destroyed in the battle in which you completed your final Imperative, the friendly unit that destroyed it gains a Battle Honour. If no friendly unit achieved this, claim the Endeavour Reward from the Wrath of the Emperor Imperative instead." },
  { table: "Shadow of the Throne", roll: 4, name: "Annihilation", description: "Shatter this danger before it can develop. At the end of a battle, every enemy unit is destroyed, or is Below Half-strength.", rewardKind: "persistent", rewardText: "Once per battle, you can target a friendly unit with the Counter-offensive Stratagem or the Epic Challenge Stratagem for 0CP." },
  { table: "Shadow of the Throne", roll: 5, name: "Emperor's Will Be Done", description: "Sweep the enemy aside and reclaim that which is the Emperor's. Complete two battles where, at the end of the battle, you have more friendly units wholly within your opponent's deployment zone than enemy units (excluding AIRCRAFT).", rewardKind: "persistent", rewardText: "Once per battle, you can target a friendly unit with the Command Re-roll Stratagem or the Rapid Ingress Stratagem for 0CP." },
  { table: "Shadow of the Throne", roll: 6, name: "Inspirational Example", description: "Fight as the Emperor's true champions. At the end of the battle, two or more enemy units were destroyed by melee attacks made by an ADEPTUS CUSTODES CHARACTER model from your Crusade army.", rewardKind: "instant", rewardText: "The ADEPTUS CUSTODES CHARACTER that completed this Imperative gains a Battle Honour." },
];

const CUSTODES_DISHONOUR_CATALOG = [
  { name: "Command in Question", description: "Select one SHIELD-CAPTAIN unit from your Crusade force. That unit gains the Disgraced Battle Scar and the Mark of Shame Battle Scar from the main Crusade rules. If your Crusade force does not contain any SHIELD-CAPTAIN units, re-roll this result." },
  { name: "Damage Limitation", description: "Halve the XP (rounding down) that units in your Crusade force earn for a number of battles equivalent to the number of your Endeavour's Imperatives that were not completed (the previous battle counts as the first of such battles)." },
  { name: "Petition the Tower of Hegemon", description: "Reduce your Requisition points to 0. You cannot gain Requisition points for a number of battles equivalent to the number of Imperatives of your Endeavour that were not completed (the previous battle counts as the first of such battles)." },
];

const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));

async function custodesBlock(content, tracker, canEdit) {
  const endeavours = await db.select("custodes_endeavours", { eq: { tracker_id: tracker.id }, order: "created_at", asc: false });
  const statusRank = (s) => (s === "active" ? 0 : s === "planned" ? 1 : 2);
  endeavours.sort((a, b) => statusRank(a.status) - statusRank(b.status));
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
    el("span", { class: "muted" }, "Only one Endeavour can be active at a time."),
    canEdit
      ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openCustodesRollModal(tracker, endeavours) }, "+ Endeavour")
      : null));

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


  if (!endeavours.length) {
    block.append(el("p", { class: "muted" }, "No Endeavours yet."));
  } else {
    for (const e of endeavours) {
      block.append(...custodesEndeavourRow(
        e,
        allImps.filter((i) => i.endeavour_id === e.id),
        dishonours.filter((d) => d.endeavour_id === e.id),
        canEdit,
        e.id === active?.id ? vaultBlock : null,
        endeavours));
    }
  }
  if (!active) block.append(vaultBlock);

  content.append(block);
}

// one Endeavour as a collapsible row, tau-systems style: the active Endeavour
// starts expanded, completed and abandoned ones start collapsed but keep their
// claimed rewards and any lasting Dishonours visible on the row and in the body
function custodesEndeavourRow(e, imps, dishs, canEdit, vaultBlock, endeavours) {
  const isActive = e.status === "active";
  const doneCount = imps.filter((i) => i.is_completed).length;
  const claimedImps = imps.filter((i) => i.is_claimed);

  const body = el("div", { class: "tau-system-body" });
  const caret = el("span", { class: "tau-caret" }, "\u25BE");

  const meta = [];
  if (claimedImps.length) meta.push(claimedImps.map((i) => i.name).join(" / "));
  if (dishs.length) meta.push(`Dishonour: ${dishs.map((d) => d.name).join(", ")}`);

  const head = el("div", {
    class: "tau-system-head",
    onclick: () => { body.hidden = !body.hidden; caret.textContent = body.hidden ? "\u25B8" : "\u25BE"; },
  },
    caret,
    el("span", { class: "tau-system-name" }, e.name ?? "Endeavour"),
    el("span", { class: "tag" + (isActive ? " tag-honor" : "") },
      isActive ? "Active" : e.status === "completed" ? "Completed" : e.status === "planned" ? "Planned" : "Abandoned"),
    el("span", { class: "tau-system-meta" }, meta.join(" \u00B7 ")));

  if (isActive) {
    const activeImp = imps.find((i) => !i.is_completed);
    body.append(el("div", { class: "cust-imp-list" },
      ...imps.map((imp) => custodesImpRow(imp, activeImp, canEdit))));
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

  if (vaultBlock) body.append(vaultBlock);
  const row = el("div", { class: "tau-system-row" }, head,
    canEdit
      ? el("button", {
          class: "btn btn-sm btn-ghost",
          onclick: () => rowEditModal({
            title: "Edit Endeavour",
            name: e.name ?? "Endeavour",
            isActive,
            deleteMessage: "Delete this Endeavour? Its Imperatives are deleted with it.",
            onSave: async ({ name, isActive: nextActive }) => {
              const other = (endeavours ?? []).find((o) => o.status === "active" && o.id !== e.id);
              if (nextActive && other) await db.update("custodes_endeavours", { status: "planned" }, { id: other.id });
              const status = nextActive ? "active" : isActive ? "planned" : e.status;
              await db.update("custodes_endeavours", { name, status }, { id: e.id });
              toast("Endeavour saved", "ok");
              rerender();
            },
            onDelete: async () => {
              await db.remove("custodes_imperatives", { endeavour_id: e.id });
              await db.remove("custodes_endeavours", { id: e.id });
              toast("Endeavour deleted", "ok");
              rerender();
            },
          }),
        }, "Edit")
      : null);
  if (!isActive) { body.hidden = true; caret.textContent = "\u25B8"; }
  return [row, body];
}

function custodesImpRow(imp, activeImp, canEdit) {
  const isActive = activeImp && activeImp.id === imp.id;
  const tag = imp.is_completed
    ? el("span", { class: "tag tag-honor" }, "Complete")
    : isActive
      ? el("span", { class: "tag" }, "Active")
      : el("span", { class: "tag" }, "Waiting");
  const head = el("div", { class: "necron-bonus-head" },
    el("span", { class: "cust-imp-pos" }, `${imp.position}`),
    el("span", { class: "necron-bonus-name" }, imp.name),
    tag,
    el("span", { class: "bonus-system" }, imp.reward_kind === "persistent" ? "Persistent reward" : "Instant reward"));
  const row = el("div", { class: "necron-bonus cust-imp" + (imp.is_completed ? " allocated" : "") + (isActive ? " cust-imp-active" : "") },
    head,
    el("p", { class: "necron-bonus-desc" }, imp.description ?? ""),
    imp.reward_text
      ? el("p", { class: "cust-imp-reward" }, el("strong", {}, "Reward: "), imp.reward_text)
      : null);
  if (canEdit && isActive) {
    row.append(el("div", { class: "btn-row" },
      el("button", {
        class: "btn btn-sm btn-primary",
        onclick: async () => {
          try { await db.update("custodes_imperatives", { is_completed: true }, { id: imp.id }); rerender(); }
          catch (e) { toast(e.message ?? "Could not save", "error"); }
        },
      }, "Mark complete")));
  }
  return row;
}

async function openCustodesRollModal(tracker, endeavours) {
  // the same Imperative cannot be determined for more than one Endeavour;
  // exclude everything already rolled, unless too few Imperatives would remain
  let usedNames = new Set();
  if (endeavours.length) {
    try {
      const past = await db.select("custodes_imperatives", { in: { endeavour_id: endeavours.map((e) => e.id) } });
      usedNames = new Set(past.map((i) => i.name));
    } catch {}
  }
  const canExclude = CUSTODES_IMPERATIVE_CATALOG.filter((c) => !usedNames.has(c.name)).length >= 3;
  const roll = () => {
    const picked = [];
    let guard = 0;
    while (picked.length < 3 && guard < 500) {
      guard++;
      const tableRoll = 1 + Math.floor(Math.random() * 6);
      const tableName = tableRoll <= 3 ? "Emperor's Domain" : "Shadow of the Throne";
      const roll6 = 1 + Math.floor(Math.random() * 6);
      const entry = CUSTODES_IMPERATIVE_CATALOG.find((c) => c.table === tableName && c.roll === roll6);
      if (!entry) continue;
      if (picked.some((p) => p.name === entry.name)) continue;
      if (canExclude && usedNames.has(entry.name)) continue;
      picked.push(entry);
    }
    return picked;
  };

  let picked = roll();
  const list = el("div", { class: "cust-imp-list" });
  const renderPicked = () => {
    list.replaceChildren(...picked.map((imp, i) => el("div", { class: "necron-bonus cust-imp" },
      el("div", { class: "necron-bonus-head" },
        el("span", { class: "cust-imp-pos" }, `${i + 1}`),
        el("span", { class: "necron-bonus-name" }, imp.name),
        el("span", { class: "bonus-system" }, imp.table)),
      el("p", { class: "necron-bonus-desc" }, imp.description),
      el("p", { class: "cust-imp-reward" },
        el("strong", {}, `${imp.reward_kind === "persistent" ? "Persistent" : "Instant"} reward: `),
        imp.rewardText))));
  };
  renderPicked();

  const nameInput = el("input", { class: "input", value: "Endeavour", "aria-label": "Endeavour name" });
  const err = el("p", { class: "form-error", hidden: true });
  openModal("Claim the Magisterium Lex Ultima", el("div", {},
    el("label", { class: "field" },
      el("span", { class: "field-label" }, "Name"),
      nameInput),
    el("p", { class: "muted" }, "Three Imperatives have been rolled. They must be completed in this order."),
    list,
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => { picked = roll(); renderPicked(); } }, "Roll again"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          try {
            const created = await db.insert("custodes_endeavours", { tracker_id: tracker.id, status: "planned", name: nameInput.value.trim() || "Endeavour" });
            const endeavour = Array.isArray(created) ? created[0] : created;
            await db.insert("custodes_imperatives", picked.map((imp, i) => ({
              endeavour_id: endeavour.id,
              position: i + 1,
              name: imp.name,
              description: imp.description,
              is_completed: false,
              reward_kind: imp.rewardKind,
              reward_text: imp.rewardText,
              is_claimed: false,
            })));
            closeModal();
            toast("Endeavour commenced", "ok");
            rerender();
          } catch (e) { err.textContent = e.message ?? "Could not save"; err.hidden = false; }
        },
      }, "Commence Endeavour"))));
}

function openCustodesClaimModal(active, imps) {
  const done = imps.filter((i) => i.is_completed);
  const err = el("p", { class: "form-error", hidden: true });
  let chosen = done[0]?.id ?? null;
  const options = done.map((imp) => {
    const radio = el("input", { type: "radio", name: "custodes-reward", checked: imp.id === chosen });
    radio.addEventListener("change", () => { chosen = imp.id; });
    return el("div", { class: "necron-bonus cust-imp" },
      el("label", { class: "cust-reward-pick" },
        radio,
        el("span", {},
          el("span", { class: "necron-bonus-name" }, imp.name),
          el("span", { class: "bonus-system" }, imp.reward_kind === "persistent" ? "Persistent" : "Instant")),
        el("p", { class: "cust-imp-reward" }, imp.reward_text ?? "")));
  });
  openModal("Claim Endeavour Reward", el("div", {},
    el("p", { class: "muted" }, "All three Imperatives are complete: choose which reward to claim."),
    ...options,
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          const imp = done.find((i) => i.id === chosen);
          if (!imp) { err.textContent = "Select a reward."; err.hidden = false; return; }
          try {
            await db.update("custodes_imperatives", { is_claimed: true }, { id: imp.id });
            await db.update("custodes_endeavours", {
              status: "completed",
              outcome: `Completed all 3 Imperatives - claimed the ${imp.name} reward`,
            }, { id: active.id });
            closeModal();
            toast("Endeavour Reward claimed", "ok");
            rerender();
          } catch (e) { err.textContent = e.message ?? "Could not save"; err.hidden = false; }
        },
      }, "Claim reward"))));
}

function openCustodesAbandonModal(active, imps) {
  const done = imps.filter((i) => i.is_completed);
  const err = el("p", { class: "form-error", hidden: true });
  let chosen = CUSTODES_DISHONOUR_CATALOG[0].name;
  const options = CUSTODES_DISHONOUR_CATALOG.map((d) => {
    const radio = el("input", { type: "radio", name: "custodes-dishonour", checked: d.name === chosen });
    radio.addEventListener("change", () => { chosen = d.name; });
    return el("div", { class: "necron-bonus cust-imp" },
      el("label", { class: "cust-reward-pick" },
        radio,
        el("span", { class: "necron-bonus-name" }, d.name)),
      el("p", { class: "necron-bonus-desc" }, d.description));
  });
  const note = done.length === 2
    ? el("p", { class: "muted" }, "Two of three Imperatives were completed: one of their two rewards is claimed at random, the other is lost.")
    : null;
  openModal("Abandon Endeavour", el("div", {},
    el("p", { class: "muted" }, "Abandoning an Endeavour brings Dishonour. Select the Dishonour your force suffers:"),
    ...options,
    note,
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-danger",
        onclick: async () => {
          err.hidden = true;
          const dish = CUSTODES_DISHONOUR_CATALOG.find((d) => d.name === chosen);
          try {
            let outcome = `Abandoned with ${done.length} of 3 Imperatives complete - Dishonour: ${dish.name}`;
            if (done.length === 2) {
              const kept = done[Math.floor(Math.random() * done.length)];
              const lost = done.find((i) => i.id !== kept.id);
              await db.update("custodes_imperatives", { is_claimed: true }, { id: kept.id });
              outcome += ` - kept the ${kept.name} reward, lost the ${lost.name} reward`;
            }
            await db.insert("custodes_dishonours", {
              tracker_id: active.tracker_id,
              endeavour_id: active.id,
              name: dish.name,
              description: dish.description,
            });
            await db.update("custodes_endeavours", { status: "abandoned", outcome }, { id: active.id });
            closeModal();
            toast("Endeavour abandoned", "ok");
            rerender();
          } catch (e) { err.textContent = e.message ?? "Could not save"; err.hidden = false; }
        },
      }, "Abandon Endeavour"))));
}

// ---- Astra Militarum: tours of duty, logistics and commendations (tracker-scoped)

const AM_PERSONAL_COMMENDATIONS = [
  { name: "Sacrificus Tempestus", cost: 1, units: "TEMPESTUS SCIONS unit only",
    effect: "If this unit is destroyed while within range of an objective marker that you control, that objective marker remains under your control, even if you have no models within range of it, until your opponent controls it at the start or end of any turn." },
  { name: "Steel Armorial", cost: 1, units: "ASTRA MILITARUM VEHICLE or ASTRA MILITARUM TECH-PRIEST ENGINSEER unit only",
    effect: "At the end of the battle, if this unit is part of your Crusade army and was not destroyed during the battle, you can re-roll one failed Out of Action test taken for a friendly ASTRA MILITARUM VEHICLE unit." },
  { name: "Diamantine Star", cost: 1, units: "REGIMENT unit only",
    effect: "When this unit arrives from Strategic Reserves, it can be set up within your opponent's deployment zone (all other restrictions still apply)." },
  { name: "Bastion Honour", cost: 1, units: "REGIMENT unit only",
    effect: "Once per battle, at the start of your opponent's Fight phase, this unit can use this ability. If it does, until the end of the phase, this unit has the Fights First ability." },
  { name: "Order of the Adamantine Chain", cost: 2,
    effect: "Each time this unit is Marked for Greatness, it gains an additional 2XP." },
  { name: "Merit of the Strategium", cost: 2,
    effect: "After both players have deployed their armies, you can redeploy this unit. When doing so, this unit can be placed into Strategic Reserves, regardless of how many units are already in Strategic Reserves." },
  { name: "Honourifica Imperialis", cost: 2,
    effect: "If an Order is issued to this unit, instead of applying until the start of your next Command phase, that Order will apply to it until the end of the battle, until a new Order is issued to it or until that unit becomes Battle-shocked (whichever happens first)." },
  { name: "Celeris Heart", cost: 2, units: "REGIMENT unit only",
    effect: "Once per turn, when an enemy unit ends a Normal, Advance or Fall Back move within 9\" of this unit, if this unit is not within Engagement Range of one or more enemy units, it can make a Normal move of up to D6\"." },
  { name: "Star of Fidelity", cost: 2,
    effect: "Each time you select this unit as the target of a Stratagem, roll one D6: on a 5+, you gain 1CP." },
  { name: "Decree of Dispensation", cost: 3, units: "OFFICER model only",
    effect: "Once per Tour of Duty, if this unit is your WARLORD, you can select one deficiency effect that currently applies to your Crusade force. Until the end of your next battle, that effect does not apply to your Crusade force." },
  { name: "Auxila Golden Star", cost: 3, units: "CAVALRY or OGRYN unit only",
    effect: "You can target this unit with the Heroic Intervention Stratagem for 0CP, and can do so even if you have already used that Stratagem on a different unit this phase." },
  { name: "Departmento Salvage Award", cost: 3, units: "REGIMENT or RATLING unit only",
    effect: "At the end of the battle, if this unit is on the battlefield, roll one D6, adding 1 to the result if this unit is within range of an objective marker that you control. On a 6+, you gain 1 Requisition point." },
  { name: "Laurels of Purity", cost: 3, units: "OFFICER or MINISTORUM PRIEST unit only",
    effect: "While the bearer is leading a unit, models in that unit have the Feel No Pain 4+ ability against Psychic Attacks." },
  { name: "Lord Commander's Sigilum", cost: 3,
    effect: "At the end of the battle, if this unit destroyed one or more enemy units during that battle, you gain 1 Commendation point." },
  { name: "Medallion Resolute", cost: 3,
    effect: "While this unit is within range of an Objective marker that you control, models in this unit have a 5+ invulnerable save." },
  { name: "Medal of Laudable Service", cost: 3,
    effect: "At the start of every Tour of Duty, you can select one Battle Honour this unit has (excluding Personal Commendations), and replace it with a new Battle Honour of your choosing (excluding Personal Commendations)." },
  { name: "Oculus Laureate", cost: 4, units: "OFFICER unit only",
    effect: "If this unit is your WARLORD, you can use one Crusade Blessing even if you are not the Underdog." },
  { name: "Auramite Aquila", cost: 5, units: "Unit with the Battle-hardened rank or higher only",
    effect: "This unit gains one Battle Trait of your choice. This must be a Battle Trait it can have, and does not count towards the maximum number of Battle Traits that a unit can have. If the Legendary Veterans Requisition is used on this unit, that Requisition only costs you 1RP." },
];

const AM_REGIMENTAL_COMMENDATIONS = [
  { name: "Expert Bombardiers", cost: 8,
    effect: "While a unit from your Crusade army is under the effects of the Take Aim! Order, each time a model in that unit makes an attack with a Blast weapon, if a Critical Wound is scored, improve the Armour Penetration characteristic of that attack by 1.",
    extra: "Surplus (Morale): ARTILLERY units gain 2XP from Dealers of Death instead of 1XP. Deficiency (Lexmechanicus): each time you gain a CP, roll one D6: on a 1, that CP is lost." },
  { name: "Paragons of Drill Discipline", cost: 8,
    effect: "While a unit in your Crusade army is under the effects of the First Rank, Fire! Second Rank, Fire! Order, if that unit Remains Stationary, its Rapid Fire weapons have the [sustained hits 1] ability.",
    extra: "Surplus (Materiel): re-roll Hit rolls of 1 for ARTILLERY ranged attacks. Deficiency (Tithe Pool): Increase Supply Limit, Repair and Recuperate and Fresh Recruits each cost 1RP more." },
  { name: "Veteran Crew", cost: 8,
    effect: "While a SQUADRON unit from your Crusade army is under the effects of the Duty and Honour! Order, ignore all Damaged effects that currently apply to that unit.",
    extra: "Surplus (Materiel): add 3 to the Objective Control characteristic of SQUADRON models. Deficiency (Tithe Pool): subtract 1 from ASTRA MILITARUM Out of Action tests." },
  { name: "Vanguard Honours", cost: 8,
    effect: "While a SQUADRON unit from your Crusade army is under the effects of the Move! Move! Move! Order, if that unit Advances, its ranged weapons have the [ASSAULT] ability.",
    extra: "Surplus (Lexmechanicus): at the start of your Command phase, if one or more SQUADRON units are wholly within your opponent's deployment zone, you gain 1CP. Deficiency (Morale): each time you gain a Commendation point, roll one D6: on a 1, you lose 1 Commendation point." },
  { name: "Preservation Commendation", cost: 8,
    effect: "While an INFANTRY unit in your Crusade army is under the effects of the Take Cover! Order, if that unit is within 3\" of one or more friendly TRANSPORT models, each time a ranged attack targets that INFANTRY unit, models in that unit have the Benefit of Cover against that attack.",
    extra: "Surplus (Tithe Pool): add 1 to the Wounds characteristic of TRANSPORT models. Deficiency (Lexmechanicus): if you are the Underdog you can use 1 fewer Crusade Blessing; if your opponent is the Underdog, they can use one extra." },
  { name: "Mechanised Assault Merit", cost: 8,
    effect: "While a TRANSPORT unit from your Crusade army is under the effects of the First Rank, Fire! Second Rank, Fire! Order, any units that disembark from that TRANSPORT are also considered to have had that Order issued to them that turn.",
    extra: "Surplus (Morale): REGIMENT units can disembark from TRANSPORT models even after that model has Advanced (they cannot charge that turn). Deficiency (Materiel): subtract 4\" from the Move characteristic of a TRANSPORT model that is Below Half-strength." },
  { name: "Cavalry Aquila", cost: 8,
    effect: "While a REGIMENT unit in your Crusade army is under the effects of the Move! Move! Move! Order, if that unit Advances, add 2 to the Advance roll.",
    extra: "Surplus (Lexmechanicus): at the start of the battle, select up to 3 REGIMENT units; until the end of the battle they have the Infiltrators ability. Deficiency (Morale): units cannot be Marked for Greatness and cannot be given Crusade Relics." },
  { name: "Veteran Guerrillas", cost: 8,
    effect: "While a REGIMENT unit in your Crusade army is under the effects of the Fix Bayonets! Order, melee weapons equipped by models in that unit have the [precision] ability.",
    extra: "Surplus (Tithe Pool): REGIMENT units gain 2XP from Battle Experience instead of 1XP. Deficiency (Morale): at the end of the battle, unless you are the victor, you do not receive a Requisition point for playing a battle." },
];


function amLogInfoModal(cat, value) {
  openModal(`${cat.label} logistics`, el("div", { class: "agenda-info" },
    el("p", { class: "agenda-info-type" }, `${value} point${value === 1 ? "" : "s"} assigned: ${amLogTag(value)}`),
    el("p", {}, cat.blurb),
    el("p", {}, `Surplus: ${cat.surplus}`),
    el("p", {}, `Deficiency: ${cat.deficiency}`)));
}

function amCommInfoModal(kind, cat) {
  openModal(cat.name, el("div", { class: "agenda-info" },
    el("p", { class: "agenda-info-type" },
      kind === "regimental" ? `Regimental Commendation, ${cat.cost} CP` : `Personal Commendation, ${cat.cost} CP`),
    cat.units ? el("p", { class: "am-comm-units" }, cat.units) : null,
    el("p", {}, cat.effect),
    cat.extra ? el("p", {}, cat.extra) : null));
}

async function amBlock(content, tracker, canEdit) {
  const [tours, comms] = await Promise.all([
    db.select("am_tours", { eq: { tracker_id: tracker.id }, order: "created_at", asc: false }),
    db.select("am_commendations", { eq: { tracker_id: tracker.id }, order: "created_at", asc: false }),
  ]);
  const active = tours.find((t) => t.status === "active");
  const statusRank = (s) => (s === "active" ? 0 : s === "planned" ? 1 : 2);
  tours.sort((a, b) => statusRank(a.status) - statusRank(b.status));
  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));

  const block = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Tours of Duty"),
      el("span", { class: "muted" },
        active ? "A Tour of Duty is in progress." : "No Tour of Duty is in progress."),
      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openAmTourModal(tracker) }, "+ New Tour")
        : null));
  content.append(rulesExplainer([
    "Each Tour of Duty lasts a rolled number of battles (D6+4) and requires a number of victories (D3+2). After each battle, reduce the battles remaining by 1, and the victories remaining by 1 as well if you won.",
    "When both counts reach 0 the tour is complete: spend Commendation points on the force (any left unspent are lost), then begin a new tour.",
    "Each battle fought earns 1 Commendation point, or D3 if you won it. Agendas can earn more.",
    "At the start of each tour, assign 4 Logistics points across Lexmechanicus, Materiel, Tithe Pool and Morale, with no more than 2 in any one category. The Commit Everything Requisition grants a 5th point for that tour, but after each battle you do not win you lose 1 Commendation point.",
    "A category with 0 points suffers a deficiency, 1 point has no effect and 2 points grants a surplus. Surpluses reward the army and deficiencies penalise it for as long as the tour lasts; tap the info link on each category to read its effects.",
    "Commendations are bought when a tour completes: Personal Commendations go on individual units (an OFFICER can hold at most 2, other units at most 1, and no unit may hold the same one twice in a tour), while Regimental Commendations apply to all ASTRA MILITARUM units and each adds +3 to the Crusade army's points (at most 2, never the same one twice).",
  ]));

  // --- tours as collapsible rows, Custodes style: the active tour starts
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
      el("span", { class: "tau-system-name" }, t.name ?? "Tour of Duty"),
      el("span", { class: "tag" + (isActive ? " tag-honor" : "") },
        isActive ? "Active" : t.status === "planned" ? "Planned" : "Completed"),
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
                ? stepperControl({
                    label: `${cat.label} logistics`, value: v, canEdit: true,
                    showLabel: false, wrapClass: "cust-battles", numClass: "am-log-count",
                    onChange: (next) => setLog(cat.key, next),
                  })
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
    const row = el("div", { class: "tau-system-row" }, head,
      canEdit
        ? el("button", {
            class: "btn btn-sm btn-ghost",
            onclick: () => rowEditModal({
              title: "Edit Tour of Duty",
              name: t.name ?? "Tour of Duty",
              isActive,
              deleteMessage: isActive
                ? "Delete this Tour of Duty? Its remaining battles, victories and Logistics are lost."
                : "Delete this past Tour of Duty?",
              onSave: async ({ name, isActive: nextActive }) => {
                const other = tours.find((o) => o.status === "active" && o.id !== t.id);
                if (nextActive && other) await db.update("am_tours", { status: "planned" }, { id: other.id });
                const status = nextActive ? "active" : isActive ? "planned" : t.status;
                await db.update("am_tours", { name, status }, { id: t.id });
                toast("Tour of Duty saved", "ok");
                rerender();
              },
              onDelete: async () => {
                await db.remove("am_tours", { id: t.id });
                toast("Tour of Duty deleted", "ok");
                rerender();
              },
            }),
          }, "Edit")
        : null);
    if (!isActive) { body.hidden = true; caret.textContent = "\u25B8"; }
    return [row, body];
  };
  for (const t of tours) block.append(...tourRow(t));
  if (!tours.length) {
    block.append(el("p", { class: "muted" }, "No Tours of Duty yet. Begin one before the force's next battle."));
  }
  content.append(block);


  // --- commendations
  const commBlock = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Commendations"),
      canEdit
        ? el("div", { class: "btn-row" },
            el("button", { class: "btn btn-sm btn-primary", onclick: () => openAmCommModal(tracker, "personal") }, "+ Personal"),
            el("button", { class: "btn btn-sm btn-primary", onclick: () => openAmCommModal(tracker, "regimental") }, "+ Regimental"))
        : null));
  if (comms.length) {
    commBlock.append(el("div", { class: "table-wrap" }, el("table", { class: "table" },
      el("thead", {}, el("tr", {},
        el("th", {}, "Kind"), el("th", {}, "Name"), el("th", {}, "Unit"), el("th", {}, "Cost"), el("th", {}, ""))),
      el("tbody", {}, ...comms.map((c) => {
        const cat = (c.kind === "regimental" ? AM_REGIMENTAL_COMMENDATIONS : AM_PERSONAL_COMMENDATIONS)
          .find((x) => normName(x.name) === normName(c.name));
        return el("tr", {},
          el("td", {}, c.kind === "regimental" ? "Regimental" : "Personal"),
          el("td", { class: "td-lead" },
            c.name,
            cat ? el("button", {
              class: "btn-link agenda-info-link", type: "button",
              "aria-label": `Details for ${c.name}`,
              onclick: () => amCommInfoModal(c.kind, cat),
            }, "info") : null),
          el("td", {}, c.unit_name ?? (c.kind === "regimental" ? "All ASTRA MILITARUM units" : "")),
          el("td", {}, String(c.cost ?? "")),
          canEdit
            ? el("td", {}, el("button", {
                class: "btn btn-sm btn-ghost",
                onclick: async () => {
                  if (!(await confirmDelete(`Remove the ${c.name} commendation?`))) return;
                  try {
                    await db.remove("am_commendations", { id: c.id });
                    toast("Commendation removed", "ok");
                    rerender();
                  } catch (e) { toast(e.message ?? "Could not save", "error"); }
                },
              }, "Remove"))
            : null);
      })))));
  } else {
    commBlock.append(el("p", { class: "muted" },
      "No commendations awarded yet. They are bought with Commendation points when a Tour of Duty completes."));
  }
  content.append(commBlock);
}

function openAmTourModal(tracker) {
  const nameInput = el("input", { class: "input", value: "Tour of Duty", "aria-label": "Tour name" });
  const battles = el("input", { class: "input input-sm", type: "number", min: 1, value: 5, "aria-label": "Battles to fight" });
  const victories = el("input", { class: "input input-sm", type: "number", min: 0, value: 3, "aria-label": "Victories required" });
  const commit = el("input", { type: "checkbox", "aria-label": "Commit Everything Requisition" });
  const cats = AM_LOGISTICS.map((cat) => ({
    cat,
    input: el("input", { class: "input input-sm step-input", type: "number", min: 0, max: 2, value: 1, "aria-label": cat.label }),
  }));
  const totalEl = el("span", { class: "am-log-total" });
  const updateTotal = () => {
    const total = cats.reduce((s, c) => s + (Math.round(+c.input.value) || 0), 0);
    const max = commit.checked ? 5 : 4;
    totalEl.textContent = `${total} of ${max} Logistics points assigned`;
    totalEl.classList.toggle("am-log-bad",
      total !== max || cats.some((c) => (Math.round(+c.input.value) || 0) > 2));
  };
  commit.addEventListener("change", updateTotal);
  cats.forEach((c) => c.input.addEventListener("input", updateTotal));
  updateTotal();
  const err = el("p", { class: "form-error", hidden: true });
  openModal("Begin Tour of Duty", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), nameInput),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Battles to fight (D6+4)"),
        el("span", { class: "btn-row" }, battles,
          el("button", {
            class: "btn btn-sm", type: "button",
            onclick: () => { battles.value = String(4 + (1 + Math.floor(Math.random() * 6))); },
          }, "Roll"))),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Victories required (D3+2)"),
        el("span", { class: "btn-row" }, victories,
          el("button", {
            class: "btn btn-sm", type: "button",
            onclick: () => { victories.value = String(2 + (1 + Math.floor(Math.random() * 3))); },
          }, "Roll")))),
    el("p", { class: "field-label" }, "Logistics points"),
    el("div", { class: "am-log-grid" },
      ...cats.map((c) => el("label", { class: "field" },
        el("span", { class: "field-label" }, c.cat.label), c.input))),
    el("label", { class: "am-check" }, commit,
      el("span", {}, "Commit Everything Requisition: +1 Logistics point this tour (after each battle you do not win, lose 1 Commendation point)")),
    totalEl, err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          const b = Math.max(1, Math.round(+battles.value) || 1);
          const v = Math.max(0, Math.round(+victories.value) || 0);
          const values = cats.map((c) => Math.max(0, Math.min(2, Math.round(+c.input.value) || 0)));
          const total = values.reduce((s, n) => s + n, 0);
          const max = commit.checked ? 5 : 4;
          if (total !== max) { err.textContent = `Assign exactly ${max} Logistics points.`; err.hidden = false; return; }
          try {
            await db.insert("am_tours", {
              tracker_id: tracker.id,
              name: nameInput.value.trim() || "Tour of Duty",
              battles_left: b,
              victories_left: v,
              status: "planned",
              lexmechanicus: values[0],
              materiel: values[1],
              tithe_pool: values[2],
              morale: values[3],
              logistics_total: max,
            });
            closeModal();
            toast("Tour of Duty begun", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message ?? "Could not save"; err.hidden = false; }
        },
      }, "Begin"))));
}

function openAmCommModal(tracker, kind) {
  const catalog = kind === "regimental" ? AM_REGIMENTAL_COMMENDATIONS : AM_PERSONAL_COMMENDATIONS;
  const pick = el("select", { class: "select" },
    ...catalog.map((c) => el("option", { value: c.name }, `${c.name} (${c.cost} CP)`)));
  const unit = kind === "personal" ? el("input", { class: "input", placeholder: "Unit this is awarded to" }) : null;
  const notes = el("textarea", { class: "input", rows: 2 });
  const preview = el("div", { class: "am-comm-preview" });
  const showPreview = () => {
    const cat = catalog.find((c) => c.name === pick.value);
    preview.replaceChildren(cat
      ? el("div", { class: "agenda-info" },
          cat.units ? el("p", { class: "am-comm-units" }, cat.units) : null,
          el("p", {}, cat.effect),
          cat.extra ? el("p", {}, cat.extra) : null)
      : el("div", {}));
  };
  pick.addEventListener("change", showPreview);
  showPreview();
  const err = el("p", { class: "form-error", hidden: true });
  openModal(kind === "regimental" ? "Award Regimental Commendation" : "Award Personal Commendation", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Commendation"), pick),
    unit ? el("label", { class: "field" }, el("span", { class: "field-label" }, "Unit"), unit) : null,
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Notes"), notes),
    preview, err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          const cat = catalog.find((c) => c.name === pick.value);
          if (!cat) { err.textContent = "Select a commendation."; err.hidden = false; return; }
          if (kind === "personal" && !unit.value.trim()) {
            err.textContent = "Name the unit receiving this commendation."; err.hidden = false; return;
          }
          try {
            await db.insert("am_commendations", {
              tracker_id: tracker.id,
              kind,
              name: cat.name,
              cost: cat.cost,
              unit_name: kind === "personal" ? unit.value.trim() : null,
              notes: notes.value.trim() || null,
            });
            closeModal();
            toast("Commendation awarded", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message ?? "Could not save"; err.hidden = false; }
        },
      }, "Award"))));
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

// ------------------------------------------------------------------ orks
const ORK_STAGES = [
  {
    name: "Stage 1: Gathering Waaagh!",
    range: "0-9",
    gain: "After each battle, gain 1 Stompin' point.",
    ruction: "You cannot suffer Orky Ructions.",
    unlocks: "None yet",
  },
  {
    name: "Stage 2: Escalating Waaagh!",
    range: "10-24",
    gain: "After each battle, gain 1 Stompin' point.",
    ruction: "Ruction test after each battle, subtract 1 from the result if you lost it.",
    unlocks: "Kustom Jobs",
  },
  {
    name: "Stage 3: Thunderous Waaagh!",
    range: "25-49",
    gain: "After each battle, gain 2 Stompin' points.",
    ruction: "Ruction test after each battle, subtract 1 from the result if you lost it.",
    unlocks: "Kustom Jobs, Bestest Bossloot",
  },
  {
    name: "Stage 4: All-Conquering Waaagh!",
    range: "50+",
    gain: "No more Stompin' points are gained. The Waaagh! is as big as it gets.",
    ruction: "Ruction test after each battle, subtract 2 from the result if you lost it.",
    unlocks: "Kustom Jobs, Bestest Bossloot, Massive Waaagh! (2 Requisition points per battle and one extra Marked for Greatness pick)",
  },
];
const ORK_MINOR_RUCTIONS = [
  ["UNRULY MOBS", "Select two ORKS INFANTRY units from your Order of Battle with the lowest XP, then roll one D6 for each of those units (re-rolling duplicate results): the unit you roll higher for gains 2XP; the other unit must take an Out of Action test."],
  ["RECKLESS MEKS", "Select one ORKS VEHICLE unit from your Order of Battle. Treat that unit as if it had just failed an Out of Action test. You can then select one MEK unit from your Order of Battle to gain 2XP."],
  ["IMPATIENT IRRITABILITY", "During your next battle, until you use the Waaagh! army rule, reduce the Leadership characteristic of ORKS units from your Crusade army by 1."],
  ["THIEVIN' GITS", "Select one ORKS CHARACTER model from your Order of Battle that has an Enhancement or Crusade Relic, then select one of those Enhancements or Crusade Relics. Until the end of the next battle, that model cannot use that Enhancement or Crusade Relic. If you win the battle, that CHARACTER model gains 3XP."],
  ["ROWDY YOOFS", "The next time you purchase the Increase Supply Limit Requisition, it costs 1 additional Requisition point."],
  ["CONFRAZZLED BY MIND MONSTERS", "During your next battle, at the start of the battle round, ORKS PSYKER units from your Crusade army that start your Command phase on the battlefield must take a Battle-shock test, even if their unit is not Below Half-strength. After the battle, each ORKS PSYKER unit from your Crusade army that is not destroyed gains 3XP."],
];
const ORK_MAJOR_RUCTIONS = [
  ["RUCKUS IN DA RANKS", "Select one ORKS INFANTRY unit from your Order of Battle; that unit gains one Battle Scar."],
  ["EXTERNAL COMBUSTION TEST", "Select one ORKS VEHICLE unit from your Order of Battle; that unit gains one Battle Scar."],
  ["LAST BOSS STANDIN'", "Select two ORKS CHARACTER units from your Order of Battle, then roll one D6 for each of those units, adding 2 to the result if the unit being rolled for is your Waaagh!Boss (re-rolling duplicate results): the unit you roll higher for gains 3XP; the other unit gains D3 Battle Scars."],
  ["UNSTABLE DISCHARGE", "Select one of the following to apply: reduce your Stompin' points by 10, or select one WEIRDBOY or WURRBOY model from your Order of Battle; that model gains one Battle Scar."],
  ["FIZZLIN' MOMENTUM", "During your next battle, you cannot use the Waaagh! army rule in the first or second battle rounds."],
  ["LOST IN DA WARP", "Reduce your Requisition points to 0. If your number of Requisition points is already 0, reduce your Stompin' points by 10 instead."],
];

async function orksBlock(content, tracker, canEdit, forceId) {
  const [currencies, units] = await Promise.all([
    loadCurrencies(tracker, tracker.faction_id),
    db.select("units", { eq: { force_id: forceId }, order: "name" }),
  ]);
  const spCur = currencies.find((c) => normName(c.name) === "stompin' points");
  const sp = Math.round(+spCur?.value ?? 0);
  const stageIdx = sp >= 50 ? 3 : sp >= 25 ? 2 : sp >= 10 ? 1 : 0;
  const boss = units.find((u) => u.id === tracker.boss_unit_id) ?? null;

  // How it works — its own section, directly after Goal currencies
  content.append(rulesExplainer([
    "When you create your Order of Battle, select one WARBOSS unit from your Crusade force to be your Waaagh!Boss using the selector in the Launching the Waaagh! section below. That unit gains the WAAAGH!BOSS keyword, which allows it to take unique upgrades and interact with other Ork Crusade rules.",
    "If your Waaagh!Boss is removed from your Order of Battle (for example after receiving too many Battle Scars), your force loses 20 Stompin' points and you must select another WARBOSS unit as the new Waaagh!Boss.",
    "Stompin' points are gained by: each increase of your Supply Limit (+1), each battle you win (+2), each time you destroy the enemy WARLORD (+2), and each time an ORKS CHARACTER unit reaches Legendary rank (+5).",
    "At Stage 2 or higher you must take a Ruction test after each battle: a Leadership test using your Waaagh!Boss' Leadership characteristic, with the modifier for your current stage (see the stage table below).",
    "If the test is failed without rolling doubles, choose either a Minor Ruction (roll on the Minor Ructions table below) or lose 10 Stompin' points. If it is failed on a double, choose either a Major Ruction or lose 15 Stompin' points.",
    "Each Major Ruction can only occur once per Waaagh! stage, but if you regress to an earlier stage in which one previously occurred, it can occur again.",
  ]));

  const block = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Launching the Waaagh!"),
      canEdit
        ? el("select", {
            class: "select", "aria-label": "Waaagh!Boss",
            onchange: async (e) => {
              try {
                await db.update("faction_goal_trackers", { boss_unit_id: e.target.value || null }, { id: tracker.id });
                toast("Waaagh!Boss saved", "ok");
              } catch (err) { toast(err.message ?? "Could not save", "error"); }
            },
          },
            el("option", { value: "", selected: !tracker.boss_unit_id }, "No Waaagh!Boss selected"),
            ...units.map((u) => el("option", { value: u.id, selected: u.id === tracker.boss_unit_id }, u.name)))
        : el("span", { class: "muted" }, boss ? `Waaagh!Boss: ${boss.name}` : "No Waaagh!Boss selected")));

  block.append(el("p", { class: "muted" },
    "Current stage: ",
    el("strong", {}, ORK_STAGES[stageIdx].name),
    ` (${ORK_STAGES[stageIdx].range} Stompin' points)`));

  block.append(el("div", { class: "table-wrap" }, el("table", { class: "table" },
    el("thead", {}, el("tr", {},
      el("th", {}, "Stage"), el("th", {}, "Stompin' points"), el("th", {}, "After each battle"),
      el("th", {}, "Orky Ruction"), el("th", {}, "Unlocks"))),
    el("tbody", {}, ...ORK_STAGES.map((s, i) => el("tr", {},
      el("td", { class: "td-lead" }, i === stageIdx ? `${s.name} (current)` : s.name),
      el("td", {}, s.range),
      el("td", {}, s.gain),
      el("td", {}, s.ruction),
      el("td", {}, s.unlocks)))))));

  content.append(block);

  const ructionTable = (title, rows) => el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, title),
    el("div", { class: "table-wrap" }, el("table", { class: "table" },
      el("thead", {}, el("tr", {},
        el("th", {}, "D6"), el("th", {}, "Ruction"), el("th", {}, "Effect"))),
      el("tbody", {}, ...rows.map((r, i) => el("tr", {},
        el("td", {}, String(i + 1)),
        el("td", { class: "td-lead" }, r[0]),
        el("td", {}, r[1])))))));
  content.append(ructionTable("Minor Ructions", ORK_MINOR_RUCTIONS));
  content.append(ructionTable("Major Ructions", ORK_MAJOR_RUCTIONS));
}
