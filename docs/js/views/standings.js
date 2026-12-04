// Standings tab: alliance and force records computed from battle results
// and completed phases.
import { db } from "../db.js";
import { el } from "../ui.js";
import { state, loadAlliances } from "../app.js";

export async function render(content) {
  if (!state.campaignId) {
    content.append(el("p", { class: "muted" }, "Select a crusade first."));
    return;
  }
  const [phases, forces, alliances, members, players, scoring] = await Promise.all([
    db.select("campaign_phases", { eq: { campaign_id: state.campaignId }, order: "phase" }),
    db.select("forces", { eq: { campaign_id: state.campaignId }, order: "name" }),
    loadAlliances(),
    db.select("campaign_members", { eq: { campaign_id: state.campaignId } }),
    db.select("players"),
    db.select("campaign_scoring", { eq: { campaign_id: state.campaignId } }),
  ]);
  const battles = phases.length
    ? await db.select("battles", { in: { campaign_phase_id: phases.map((p) => p.id) } })
    : [];

  const parts = battles.length
    ? await db.select("battle_participants", { in: { battle_id: battles.map((b) => b.id) } })
    : [];
  const playerById = Object.fromEntries(players.map((p) => [p.id, p]));
  const forceById = Object.fromEntries(forces.map((f) => [f.id, f]));
  const allianceName = (id) => alliances.find((a) => a.id === id)?.name ?? "—";

  // ---- alliance table ----
  const aStats = Object.fromEntries(alliances.map((a) => [a.id,
    { name: a.name, phaseWins: 0, played: 0, won: 0, drawn: 0, lost: 0, vp: 0 }]));
  for (const p of phases) {
    if (p.winning_alliance_id && aStats[p.winning_alliance_id]) aStats[p.winning_alliance_id].phaseWins++;
  }
  for (const p of parts) {
    const s = aStats[p.alliance_id];
    if (!s) continue;
    if (p.result) s.played++;
    if (p.result === "win") s.won++;
    else if (p.result === "loss") s.lost++;
    else if (p.result === "draw") s.drawn++;
    if (p.score_points != null) s.vp += p.score_points;
  }
  const aRows = Object.values(aStats).sort(
    (a, b) => b.phaseWins - a.phaseWins || b.won - a.won || b.vp - a.vp);

  // ---- force table ----
  const fStats = forces.map((f) => {
    const m = members.find((mm) => mm.player_id === f.player_id);
    return {
      name: f.name,
      player: playerById[f.player_id]?.name ?? "—",
      alliance: allianceName(m?.alliance_id ?? null),
      played: 0, won: 0, drawn: 0, lost: 0, vp: 0, ooa: 0, xp: 0,
    };
  }).map((s, i) => ({ ...s, force: forces[i] }));
  const fByForceId = Object.fromEntries(fStats.map((s) => [s.force.id, s]));
  for (const p of parts) {
    const s = fByForceId[p.force_id];
    if (!s) continue;
    if (p.result) s.played++;
    if (p.result === "win") s.won++;
    else if (p.result === "loss") s.lost++;
    else if (p.result === "draw") s.drawn++;
    if (p.score_points != null) s.vp += p.score_points;
  }
  const units = forces.length
    ? await db.select("units", { in: { force_id: forces.map((f) => f.id) } })
    : [];
  for (const u of units) {
    const s = fByForceId[u.force_id];
    if (!s) continue;
    s.ooa += Math.max(0, (u.battles_played ?? 0) - (u.battles_survived ?? 0));
    s.xp += Math.min(u.xp ?? 0, 50);
  }
  fStats.sort((a, b) => b.won - a.won || b.vp - a.vp || a.name.localeCompare(b.name));

  content.append(el("h1", { class: "page-title" }, "Standings"));

  content.append(el("h2", { class: "section-title" }, "Alliances"));
  content.append(table(
    ["Alliance", "Phases won", "Battles", "W", "D", "L", "Victory points"],
    aRows.map((a) => [
      a.name, a.phaseWins, a.played, a.won, a.drawn, a.lost, a.vp,
    ]),
    "No alliances recorded."));

  // ---- alliance points by phase: an alliance scores once per battle, even
  // when several of its members played. Result per battle: win if any member
  // won, else draw if any member drew, else loss.
  const scoringBySize = Object.fromEntries(scoring.map((s) => [s.battle_size, s]));
  const fallbackScoring = scoringBySize["Incursion"] ?? null;
  const phasePts = Object.fromEntries(alliances.map((a) => [a.id,
    { ...Object.fromEntries(phases.map((p) => [p.id, 0])), total: 0 }]));
  for (const b of battles) {
    const sc = scoringBySize[b.table_size] ?? fallbackScoring;
    if (!sc) continue;
    const bp = parts.filter((p) => p.battle_id === b.id && p.result);
    for (const a of alliances) {
      const mine = bp.filter((p) => p.alliance_id === a.id);
      if (!mine.length) continue;
      const result = mine.some((p) => p.result === "win") ? "win"
        : mine.some((p) => p.result === "draw") ? "draw" : "loss";
      const pts = result === "win" ? sc.points_win
        : result === "draw" ? sc.points_draw : sc.points_loss;
      phasePts[a.id][b.campaign_phase_id] += pts;
      phasePts[a.id].total += pts;
    }
  }
  content.append(el("h2", { class: "section-title" }, "Alliance points by phase"));
  content.append(table(
    ["Alliance", ...phases.map((p) => `Phase ${p.phase}`), "Total"],
    aRows.map((a) => [
      a.name,
      ...phases.map((p) => phasePts[a.id]?.[p.id] ?? 0),
      phasePts[a.id]?.total ?? 0,
    ]),
    "No alliances recorded."));
  if (scoring.length) {
    content.append(el("p", { class: "muted" },
      `Points per battle (win/draw/loss): ${scoring.map((s) => `${s.battle_size} ${s.points_win}/${s.points_draw}/${s.points_loss}`).join(", ")}. An alliance scores once per battle, even when several of its members played; its result comes from its participants.`));
  }

  content.append(el("h2", { class: "section-title" }, "Forces"));
  const showScars = state.campaign?.show_ooa_scars !== false;
  content.append(table(
    ["Force", "Player", "Alliance", "Battles", "W", "D", "L", "VP",
      ...(showScars ? ["Out of action"] : []), "Total XP"],
    fStats.map((f) => [
      f.name, f.player, f.alliance, f.played, f.won, f.drawn, f.lost, f.vp,
      ...(showScars ? [f.ooa] : []), f.xp,
    ]),
    "No forces in this crusade yet."));
}

function table(headers, rows, emptyText) {
  if (!rows.length) return el("p", { class: "muted" }, emptyText);
  return el("div", { class: "table-wrap" },
    el("table", { class: "table" },
      el("thead", {}, el("tr", {}, ...headers.map((h) => el("th", {}, h)))),
      el("tbody", {}, ...rows.map((r) =>
        el("tr", {}, ...r.map((c, i) => el("td", { class: i === 0 ? "td-lead" : "" }, c)))))));
}
