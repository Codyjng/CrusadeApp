// Faction objectives page: one force's crusade-specific tracking, reached
// from the "Faction objectives" section on the Order of Battle page.
// Plain tables first; graphics can come later.
import { db } from "../db.js";
import { el, openModal, closeModal, toast } from "../ui.js";
import { state } from "../app.js";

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
  const trackers = await db.select("faction_goal_trackers", { eq: { force_id: forceId } });
  const tracker = trackers[0];
  // the RLS policies enforce owner-or-leader writes; this only hides buttons
  const canEdit = state.isLeader || force.player_id === state.me.id;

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

  await currenciesBlock(content, tracker, canEdit);
  await objectivesBlock(content, tracker, canEdit);
  await factionBlock(content, force, faction, tracker, canEdit);
}

// ------------------------------------------------------- goal currencies
async function currenciesBlock(content, tracker, canEdit) {
  const rows = await db.select("goal_currencies", { eq: { tracker_id: tracker.id }, order: "name" });
  content.append(el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Goal currencies"),
    rows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Currency"), el("th", {}, "Value"), el("th", {}, "Notes"))),
          el("tbody", {}, ...rows.map((c) => el("tr", {},
            el("td", { class: "td-lead" }, c.name),
            el("td", {}, canEdit
              ? el("input", {
                  class: "input input-sm", type: "number", "aria-label": `${c.name} value`,
                  value: c.value ?? 0,
                  onchange: async (e) => {
                    try {
                      await db.update("goal_currencies", { value: +e.target.value || 0 }, { id: c.id });
                      toast("Saved", "ok");
                    } catch (err) { toast(err.message ?? "Could not save", "error"); }
                  },
                })
              : String(c.value ?? 0)),
            el("td", {}, c.notes ?? ""))))))
      : el("p", { class: "muted" }, "No goal currencies tracked yet.")));
}

// -------------------------------------------------- faction-specific tables
// Faction names in the database use curly apostrophes ("T’au Empire"), so
// matching is done on a normalized name, never on the raw string.
const normName = (s) => (s ?? "").replace(/[\u2018\u2019]/g, "'").trim().toLowerCase();

async function factionBlock(content, force, faction, tracker, canEdit) {
  const name = normName(faction?.name);
  if (name === "t'au empire") await tauBlock(content, tracker, canEdit);
  else if (name === "tyranids") await tyranidBlock(content, tracker, canEdit);
  else if (name === "necrons") await necronBlock(content, tracker, canEdit);
  else if (name === "adeptus custodes") await custodesBlock(content, tracker, canEdit);
  else if (name === "astra militarum") await amBlock(content, force, canEdit);
  else content.append(el("p", { class: "muted" },
    "This faction has no special crusade tracking yet, only its objectives and goal currencies above."));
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
async function tauBlock(content, tracker, canEdit) {
  const [planets, temperaments, templates, targeted, conquered] = await Promise.all([
    db.select("tau_planets", { order: "name" }),
    db.select("tau_system_temperaments", { order: "dice_roll" }),
    db.select("tau_planet_templates", { order: "name" }),
    db.select("tau_planets", { eq: { targeted_by_tracker: tracker.id } }),
    db.select("tau_planets", { eq: { conquered_by_tracker: tracker.id } }),
  ]);
  const rows = planets.filter((p) =>
    p.targeted_by_tracker === tracker.id || p.conquered_by_tracker === tracker.id);
  const tempName = (id) => temperaments.find((t) => t.id === id)?.name ?? "";
  const tmplName = (id) => templates.find((t) => t.id === id)?.name ?? "";
  const mark = (b) => (b ? "✓" : "");

  content.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "System war"),
      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openPlanetModal(null, temperaments, templates, tracker) }, "+ Planet")
        : null),
    rows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Planet"), el("th", {}, "System"), el("th", {}, "Temperament"),
            el("th", {}, "Class"), el("th", {}, "Mil"), el("th", {}, "Dip"),
            el("th", {}, "Assim."), el("th", {}, "Razed"), el("th", {}, "Supply"), el("th", {}, ""))),
          el("tbody", {}, ...rows.map((p) => el("tr", {},
            el("td", { class: "td-lead" }, p.name, p.is_core_world ? el("span", { class: "tag tag-honor" }, "core") : null),
            el("td", {}, p.system_name ?? ""),
            el("td", {}, tempName(p.temperament_id)),
            el("td", {}, tmplName(p.template_id)),
            el("td", {}, p.military_power ?? ""),
            el("td", {}, p.diplomat_power ?? ""),
            el("td", {}, mark(p.assimilated)),
            el("td", {}, mark(p.razed)),
            el("td", {}, mark(p.added_to_supply_line)),
            canEdit
              ? el("td", {}, el("button", {
                  class: "btn btn-sm btn-ghost",
                  onclick: () => openPlanetModal(p, temperaments, templates, tracker),
                }, "Edit"))
              : null)))))
      : el("p", { class: "muted" }, "No planets tracked yet.")));
}

function openPlanetModal(planet, temperaments, templates, tracker) {
  const name = el("input", { class: "input", value: planet?.name ?? "" });
  const system = el("input", { class: "input", value: planet?.system_name ?? "" });
  const core = el("input", { type: "checkbox", checked: !!planet?.is_core_world });
  const temperament = el("select", { class: "select" },
    el("option", { value: "" }, "—"),
    ...temperaments.map((t) => el("option", { value: t.id, selected: t.id === planet?.temperament_id }, t.name)));
  const template = el("select", { class: "select" },
    el("option", { value: "" }, "—"),
    ...templates.map((t) => el("option", { value: t.id, selected: t.id === planet?.template_id }, t.name)));
  const mil = el("input", { class: "input", value: planet?.military_power ?? "" });
  const dip = el("input", { class: "input", value: planet?.diplomat_power ?? "" });
  const assimilated = el("input", { type: "checkbox", checked: !!planet?.assimilated });
  const razed = el("input", { type: "checkbox", checked: !!planet?.razed });
  const supply = el("input", { type: "checkbox", checked: !!planet?.added_to_supply_line });
  const notes = el("textarea", { class: "input", rows: 2 });
  notes.value = planet?.notes ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal(planet ? "Edit planet" : "New planet", el("div", {},
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Planet"), name),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "System"), system)),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Temperament"), temperament),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Class"), template)),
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
    err,
    el("div", { class: "btn-row" },
      planet ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!confirm("Delete this planet?")) return;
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
          const row = {
            name: name.value.trim(),
            system_name: system.value.trim() || null,
            is_core_world: core.checked,
            temperament_id: temperament.value || null,
            template_id: template.value || null,
            military_power: mil.value.trim() || null,
            diplomat_power: dip.value.trim() || null,
            assimilated: assimilated.checked,
            razed: razed.checked,
            added_to_supply_line: supply.checked,
            notes: notes.value.trim() || null,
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

// ---- Tyranids: worlds moving through invasion, predation, consumption
async function tyranidBlock(content, tracker, canEdit) {
  const rows = await db.select("tyranid_worlds", { eq: { tracker_id: tracker.id }, order: "name" });
  content.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Devoured worlds"),
      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openWorldModal(null, tracker) }, "+ World")
        : null),
    rows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "World"), el("th", {}, "Stage"), el("th", {}, "Battles needed"),
            el("th", {}, "Biomass needed"), el("th", {}, "Devouring"), el("th", {}, "Devoured on"), el("th", {}, ""))),
          el("tbody", {}, ...rows.map((w) => el("tr", {},
            el("td", { class: "td-lead" }, w.name),
            el("td", {}, w.stage ?? ""),
            el("td", {}, String(w.battles_needed ?? "")),
            el("td", {}, String(w.biomass_needed ?? "")),
            el("td", {}, w.is_devouring ? "✓" : ""),
            el("td", {}, w.devoured_on ?? ""),
            canEdit
              ? el("td", {}, el("button", {
                  class: "btn btn-sm btn-ghost", onclick: () => openWorldModal(w, tracker),
                }, "Edit"))
              : null)))))
      : el("p", { class: "muted" }, "No worlds tracked yet.")));
}

function openWorldModal(world, tracker) {
  const name = el("input", { class: "input", value: world?.name ?? "" });
  const stage = el("select", { class: "select" },
    el("option", { value: "Invasion", selected: world?.stage === "Invasion" }, "Invasion"),
    el("option", { value: "Predation", selected: world?.stage === "Predation" }, "Predation"),
    el("option", { value: "Consumption", selected: world?.stage === "Consumption" }, "Consumption"));
  const battles = el("input", { class: "input", type: "number", value: world?.battles_needed ?? "" });
  const biomass = el("input", { class: "input", type: "number", value: world?.biomass_needed ?? "" });
  const devouring = el("input", { type: "checkbox", checked: !!world?.is_devouring });
  const devouredOn = el("input", { class: "input", type: "date", value: world?.devoured_on ?? "" });
  const notes = el("textarea", { class: "input", rows: 2 });
  notes.value = world?.notes ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal(world ? "Edit world" : "New world", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "World"), name),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Stage"), stage),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Battles needed"), battles),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Biomass needed"), biomass)),
    el("div", { class: "grid-2" },
      el("label", { class: "check" }, devouring, "The Devouring World"),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Devoured on"), devouredOn)),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Notes"), notes),
    err,
    el("div", { class: "btn-row" },
      world ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!confirm("Delete this world?")) return;
          try { await db.remove("tyranid_worlds", { id: world.id }); closeModal(); toast("World deleted", "ok"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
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
            stage: stage.value,
            battles_needed: battles.value === "" ? null : +battles.value,
            biomass_needed: biomass.value === "" ? null : +biomass.value,
            is_devouring: devouring.checked,
            devoured_on: devouredOn.value || null,
            notes: notes.value.trim() || null,
          };
          try {
            if (world) await db.update("tyranid_worlds", row, { id: world.id });
            else await db.insert("tyranid_worlds", { ...row, tracker_id: tracker.id });
            closeModal(); toast("World saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, world ? "Save" : "Add"))));
}

// ---- Necrons: system bonuses
async function necronBlock(content, tracker, canEdit) {
  const rows = await db.select("necron_system_bonuses", { eq: { tracker_id: tracker.id }, order: "name" });
  content.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "System bonuses"),
      canEdit
        ? el("button", { class: "btn btn-sm btn-primary", onclick: () => openBonusModal(null, tracker) }, "+ Bonus")
        : null),
    rows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Name"), el("th", {}, "System"), el("th", {}, "Type"), el("th", {}, "Description"), el("th", {}, ""))),
          el("tbody", {}, ...rows.map((b) => el("tr", {},
            el("td", { class: "td-lead" }, b.name),
            el("td", {}, b.system ?? ""),
            el("td", {}, b.bonus_type ?? ""),
            el("td", {}, b.description ?? ""),
            canEdit
              ? el("td", {}, el("button", {
                  class: "btn btn-sm btn-ghost", onclick: () => openBonusModal(b, tracker),
                }, "Edit"))
              : null)))))
      : el("p", { class: "muted" }, "No bonuses tracked yet.")));
}

function openBonusModal(bonus, tracker) {
  const name = el("input", { class: "input", value: bonus?.name ?? "" });
  const system = el("select", { class: "select" },
    el("option", { value: "Command", selected: bonus?.system === "Command" }, "Command"),
    el("option", { value: "Reanimation", selected: bonus?.system === "Reanimation" }, "Reanimation"),
    el("option", { value: "Translocation", selected: bonus?.system === "Translocation" }, "Translocation"));
  const type = el("select", { class: "select" },
    el("option", { value: "Basic", selected: bonus?.bonus_type === "Basic" }, "Basic"),
    el("option", { value: "Master", selected: bonus?.bonus_type === "Master" }, "Master"));
  const desc = el("textarea", { class: "input", rows: 3 });
  desc.value = bonus?.description ?? "";
  const notes = el("textarea", { class: "input", rows: 2 });
  notes.value = bonus?.notes ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal(bonus ? "Edit bonus" : "New bonus", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "System"), system),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Type"), type)),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Description"), desc),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Notes"), notes),
    err,
    el("div", { class: "btn-row" },
      bonus ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!confirm("Delete this bonus?")) return;
          try { await db.remove("necron_system_bonuses", { id: bonus.id }); closeModal(); toast("Bonus deleted", "ok"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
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
            system: system.value,
            bonus_type: type.value,
            description: desc.value.trim() || null,
            notes: notes.value.trim() || null,
          };
          try {
            if (bonus) await db.update("necron_system_bonuses", row, { id: bonus.id });
            else await db.insert("necron_system_bonuses", { ...row, tracker_id: tracker.id });
            closeModal(); toast("Bonus saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, bonus ? "Save" : "Add"))));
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
          if (!confirm("Delete this endeavour?")) return;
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
          if (!confirm("Delete this commendation?")) return;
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
          if (!confirm("Delete this entry?")) return;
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
          if (!confirm("Delete this objective?")) return;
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

