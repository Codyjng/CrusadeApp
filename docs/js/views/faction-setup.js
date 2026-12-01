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
