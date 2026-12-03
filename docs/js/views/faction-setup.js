// Shared faction-tracking setup. Makes sure a force whose faction has
// catalog currencies (faction_currencies) ends up with a goal tracker and
// one goal_currencies row per catalog currency. Safe to call on every
// render: existing rows are left alone, only missing ones are created.
// RLS restricts tracker/currency inserts to the force owner, force leaders
// or the organizer, so callers should only invoke this for users who can
// write, and tolerate a failure.
import { db } from "../db.js";

export async function ensureFactionTracking(force, factionName) {
  if (!force?.id || !force.faction_id) return null;
  const catalog = await db.select("faction_currencies", {
    eq: { faction_id: force.faction_id }, order: "sort",
  });
  if (!catalog.length) return null;
  let tracker = (await db.select("faction_goal_trackers", { eq: { force_id: force.id } }))[0];
  if (!tracker) {
    const created = await db.insert("faction_goal_trackers", {
      label: `${factionName ?? "Faction"} objectives - ${force.name}`,
      faction_id: force.faction_id,
      player_id: force.player_id,
      force_id: force.id,
    });
    tracker = created[0];
  }
  const existing = await db.select("goal_currencies", { eq: { tracker_id: tracker.id } });
  const have = new Set(existing.map((c) => c.name));
  const missing = catalog.filter((c) => !have.has(c.name));
  if (missing.length) {
    await db.insert("goal_currencies", missing.map((c) => ({
      tracker_id: tracker.id,
      force_id: force.id,
      name: c.name,
      value: 0,
    })));
  }
  return tracker;
}

// Necron Awakening catalog: the 12 System bonuses of "Awakening a Tomb
// World" (3 per System plus each System's Master ability). Used to seed a
// new Necron tracker with its full set of bonus rows; allocation is tracked
// on each row's is_allocated flag.
export const NECRON_BONUS_CATALOG = [
  { name: "HARMONISED DYNASTIC HYPERDERMIS", system: "Command", bonus_type: "Basic",
    description: "At the start of the battle, select one CHARACTER unit and add 1 to the Toughness characteristic of models in that unit until the end of the battle." },
  { name: "SERVILE PRESERVATION PROTOCOLS", system: "Command", bonus_type: "Basic",
    description: "At the start of the battle, select one CHARACTER unit. Each time a Bodyguard model in that unit is destroyed by a melee attack, if that model has not fought that phase, roll one D6: on a 3+, do not remove it from play. The destroyed model can fight after the attacking model's unit has finished making its attacks, and is then removed from play." },
  { name: "REMASTERED DEFICIENCY", system: "Command", bonus_type: "Basic",
    description: "Once per battle round, you can target a NECRONS CHARACTER unit from your army with the Command Re-roll Stratagem for 0CP and can do so even if you have already targeted a different unit with that Stratagem this phase." },
  { name: "DIRECTIVE OVERRIDE", system: "Command", bonus_type: "Master",
    description: "If you have access to this Master System ability, you can use it in one of the following ways:\nOnce per battle, at the start of your Command phase, you can use this ability. If you do, until the end of the phase, you can re-roll Battle-shock tests taken for NECRONS units from your Crusade army.\nOR\nOnce per battle, at the start of your Command phase, you can use this ability. If you do, until the end of the phase, add 1 to the Objective Control characteristic of NECRONS units from your Crusade army." },
  { name: "RAPID REANIMATION", system: "Reanimation", bonus_type: "Basic",
    description: "Once per battle round, you can re-roll the roll for one unit in your Crusade army's Reanimation Protocols ability." },
  { name: "RESURRECTION FLUX", system: "Reanimation", bonus_type: "Basic",
    description: "While a unit is Below Half-strength, add 1 to the result of that unit's Reanimation Protocols roll." },
  { name: "ANASTASIC CONTINGENCY", system: "Reanimation", bonus_type: "Basic",
    description: "Once per battle, after an enemy unit has caused a unit from your Crusade army to go below its Starting Strength, that unit can use its Reanimation Protocols ability." },
  { name: "CONTRA-MORTIS PROTOCOL", system: "Reanimation", bonus_type: "Master",
    description: "If you have access to this Master System ability, you can use it in one of the following ways:\nOnce per battle, when a NECRONS unit uses its Reanimation Protocols ability, you can use this ability. If you do, that NECRONS unit can immediately use its Reanimation Protocols ability a second time.\nOR\nOnce per battle, at the start of your Command phase, you can use this ability. If you do, until the end of the phase, each time a NECRONS unit from your Crusade army uses its Reanimation Protocols ability, add 1 to the result." },
  { name: "ASTROMANTIC PERCEPTION PORTAL", system: "Translocation", bonus_type: "Basic",
    description: "Once per turn, select one NECRONS unit that was set up on the battlefield using the Deep Strike ability this turn. Until the end of the turn, each time a model in that unit makes an attack, you can re-roll the Hit roll." },
  { name: "DIMENSIONAL CATACOMBS", system: "Translocation", bonus_type: "Basic",
    description: "Before the start of the battle, select up to three NECRONS INFANTRY units from your Crusade army. Those units have the Scouts 6\" ability, and while using that ability, they can FLY." },
  { name: "TRANSTEMPORAL ACCELERATION", system: "Translocation", bonus_type: "Basic",
    description: "Once per battle, in your Command phase, select one NECRONS unit from your Crusade army. Until the end of the turn, add 2 to Advance and Charge rolls made for that unit." },
  { name: "SPECTRAL RELOCATION", system: "Translocation", bonus_type: "Master",
    description: "If you have access to this Master System ability, you can use it in one of the following ways:\nOnce per battle, at the end of your Movement phase, select one NECRONS INFANTRY unit from your Crusade army and remove it from the battlefield and place it into Reserves. You can select another NECRONS INFANTRY unit from your Crusade army that is in Reserves and set it up as close as possible to where the previous unit was and not within Engagement Range of any enemy units. Until the end of the battle, the unit placed into Reserves has the Deep Strike ability if it did not already have it.\nOR\nOnce per battle, after both players have deployed their armies and determined who has the first turn, you can select up to three NECRONS INFANTRY units from your Crusade army and redeploy all of those units. When doing so, any of those units can be placed into Strategic Reserves, regardless of how many units are already in Strategic Reserves." },
];

// Load a tracker's currencies sorted into their faction catalog order
// (fallback: alphabetical by name).
export async function loadCurrencies(tracker, factionId) {
  const rows = await db.select("goal_currencies", { eq: { tracker_id: tracker.id } });
  let catalog = [];
  if (factionId) {
    try {
      catalog = await db.select("faction_currencies", { eq: { faction_id: factionId }, order: "sort" });
    } catch {}
  }
  const orderOf = new Map(catalog.map((c, i) => [c.name, c.sort ?? i]));
  rows.sort((a, b) =>
    ((orderOf.get(a.name) ?? 9999) - (orderOf.get(b.name) ?? 9999)) ||
    (a.name ?? "").localeCompare(b.name ?? ""));
  return rows;
}

// Astra Militarum logistics categories: 0 points = deficiency, 1 = no effect,
// 2 = surplus. Shared by the faction page and the order-of-battle panel.
export const AM_LOGISTICS = [
  { key: "lexmechanicus", label: "Lexmechanicus",
    blurb: "The communications infrastructure and planning resources the Departmento Munitorum can bring to bear.",
    surplus: "When selecting Agendas for a battle, you can select one additional Astra Militarum Agenda to be active for that battle in addition to any others selected.",
    deficiency: "Each time an OFFICER from your army issues an Order, roll one D6: on a 1, that Order is not issued." },
  { key: "materiel", label: "Materiel",
    blurb: "How much ammunition and fuel you can call upon to replenish your army.",
    surplus: "Each time an ASTRA MILITARUM unit from your army is selected to shoot, you can re-roll one Hit roll when resolving that unit's attacks.",
    deficiency: "Subtract 2\" from the Move characteristic of ASTRA MILITARUM VEHICLE models from your Crusade force." },
  { key: "tithe_pool", label: "Tithe Pool",
    blurb: "How many fresh recruits you have access to, a crucial resource for replacing those lost in the toughest battles.",
    surplus: "In your Command phase, 1 destroyed model (excluding CHARACTERS) is returned to each REGIMENT INFANTRY unit from your army that is on the battlefield and not at its Starting Strength.",
    deficiency: "In your Command phase, if your WARLORD is not on the battlefield, you do not gain a Command point." },
  { key: "morale", label: "Morale",
    blurb: "Everything from access to inspiring propaganda to how many rations each soldier receives.",
    surplus: "Improve the Leadership characteristic of ASTRA MILITARUM models in your Crusade force by 1.",
    deficiency: "You cannot use the Insane Bravery Stratagem." },
];
export const amLogTag = (n) => (n === 2 ? "Surplus" : n === 0 ? "Deficiency" : "No effect");
