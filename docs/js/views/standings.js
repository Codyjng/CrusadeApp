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
  const memberByPlayer = Object.fromEntries(members.map((m) => [m.player_id, m]));
  const allianceOf = (p) => memberByPlayer[p.player_id]?.alliance_id ?? null;

  // ---- campaign points by phase: an alliance scores once per battle, even
  // when several of its members played. Result per battle: win if any member
  // won, else draw if any member drew, else loss.
  const scoringBySize = Object.fromEntries(scoring.map((s) => [s.battle_size, s]));
  const fallbackScoring = scoringBySize["Incursion"] ?? null;
  const phasePts = Object.fromEntries(alliances.map((a) => [a.id,
    { ...Object.fromEntries(phases.map((p) => [p.id, 0])), total: 0 }]));
  const phaseBattleWins = Object.fromEntries(alliances.map((a) => [a.id,
    Object.fromEntries(phases.map((p) => [p.id, 0]))]));
  for (const b of battles) {
    const sc = scoringBySize[b.table_size] ?? fallbackScoring;
    if (!sc) continue;
    const bp = parts.filter((p) => p.battle_id === b.id && p.result);
    for (const a of alliances) {
      const mine = bp.filter((p) => allianceOf(p) === a.id);
      if (!mine.length) continue;
      const result = mine.some((p) => p.result === "win") ? "win"
        : mine.some((p) => p.result === "draw") ? "draw" : "loss";
      const pts = result === "win" ? sc.points_win
        : result === "draw" ? sc.points_draw : sc.points_loss;
      phasePts[a.id][b.campaign_phase_id] += pts;
      phasePts[a.id].total += pts;
      if (result === "win") phaseBattleWins[a.id][b.campaign_phase_id] += 1;
    }
  }

  // ---- phase victors and strategic points (Tyrannic War rules): the victor
  // of a phase is the alliance with the most Campaign points; tied on points,
  // the one that won the most battles in the phase; still tied, no victor.
  // The victor gains Strategic points equal to the phase number.
  const phaseVictor = {};
  for (const p of phases) {
    if (!battles.some((b) => b.campaign_phase_id === p.id)) continue;
    const totals = alliances.map((a) => [a.id, phasePts[a.id]?.[p.id] ?? 0]);
    const max = Math.max(...totals.map(([, v]) => v));
    let tied = totals.filter(([, v]) => v === max).map(([id]) => id);
    if (tied.length > 1) {
      const bestWins = Math.max(...tied.map((id) => phaseBattleWins[id]?.[p.id] ?? 0));
      tied = tied.filter((id) => (phaseBattleWins[id]?.[p.id] ?? 0) === bestWins);
    }
    if (tied.length === 1) phaseVictor[p.id] = tied[0];
  }
  const strategic = Object.fromEntries(alliances.map((a) => [a.id, 0]));
  for (const p of phases) {
    const v = phaseVictor[p.id];
    if (v != null) strategic[v] += p.phase;
  }

  // ---- alliance table ----
  const aStats = Object.fromEntries(alliances.map((a) => [a.id,
    { id: a.id, name: a.name, phaseWins: 0, played: 0, won: 0, drawn: 0, lost: 0, vp: 0 }]));
  for (const p of phases) {
    if (p.winning_alliance_id && aStats[p.winning_alliance_id]) aStats[p.winning_alliance_id].phaseWins++;
  }
  // a battle counts once per alliance: the alliance's result is its best
  // outcome in that battle (win if any member won, else draw, else loss)
  const battleAlliance = {};
  for (const p of parts) {
    const a = allianceOf(p);
    if (!a || !p.result) continue;
    const key = `${p.battle_id}:${a}`;
    const cur = battleAlliance[key];
    if (!cur
      || (p.result === "win" && cur !== "win")
      || (p.result === "draw" && cur === "loss")) {
      battleAlliance[key] = p.result;
    }
  }
  for (const key of Object.keys(battleAlliance)) {
    const s = aStats[key.split(":")[1]];
    if (!s) continue;
    s.played++;
    if (battleAlliance[key] === "win") s.won++;
    else if (battleAlliance[key] === "loss") s.lost++;
    else s.drawn++;
  }
  for (const p of parts) {
    const s = aStats[allianceOf(p)];
    if (!s) continue;
    if (p.score_points != null) s.vp += p.score_points;
  }
  for (const a of alliances) if (aStats[a.id]) aStats[a.id].strategic = strategic[a.id] ?? 0;
  const aRows = Object.values(aStats).sort(
    (a, b) => b.strategic - a.strategic || b.phaseWins - a.phaseWins || b.won - a.won || b.vp - a.vp);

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
    ["Alliance", "Strategic pts", "Phases won", "Battles", "W", "D", "L", "Victory points"],
    aRows.map((a) => [
      a.name, a.strategic ?? 0, a.phaseWins, a.played, a.won, a.drawn, a.lost, a.vp,
    ]),
    "No alliances recorded."));

  content.append(el("h2", { class: "section-title" }, "Alliance points by phase"));
  content.append(table(
    ["Alliance", ...phases.map((p) => `Phase ${p.phase}`), "Total"],
    aRows.map((a) => [
      a.name,
      ...phases.map((p) => phaseVictor[p.id] === a.id
        ? el("span", { class: "phase-victor" }, `${phasePts[a.id]?.[p.id] ?? 0} ★`)
        : phasePts[a.id]?.[p.id] ?? 0),
      phasePts[a.id]?.total ?? 0,
    ]),
    "No alliances recorded."));
  if (scoring.length) {
    content.append(el("p", { class: "muted" },
      `Points per battle (win/draw/loss): ${scoring.map((s) => `${s.battle_size} ${s.points_win}/${s.points_draw}/${s.points_loss}`).join(", ")}. An alliance scores once per battle, even when several of its members played; its result comes from its participants.`));
  }
  content.append(el("p", { class: "muted" },
    "★ marks the victor of each phase: the alliance with the most Campaign points, or, when tied, the one that won the most battles in that phase (still tied means no victor). The victor gains Strategic points equal to the phase number (1/2/3), and the alliance with the most Strategic points at the end of the campaign wins."));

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
