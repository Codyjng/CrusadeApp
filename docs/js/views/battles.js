// Battles tab: every battle in the crusade, grouped by phase.
import { db } from "../db.js";
import { el, fmtDate } from "../ui.js";
import { state, loadAlliances } from "../app.js";
import { openBattleModal } from "./battle-modal.js";

// Battles view: "mine" (only battles my forces play) or "all", remembered per browser
let battleView = "mine";
try { battleView = localStorage.getItem("crusade.battleView") ?? "mine"; } catch {}

export async function render(content) {
  if (!state.campaignId) {
    content.append(el("p", { class: "muted" }, "Select a crusade first."));
    return;
  }
  const [phases, forces, factions, alliances, members] = await Promise.all([
    db.select("campaign_phases", { eq: { campaign_id: state.campaignId }, order: "phase" }),
    db.select("forces", { eq: { campaign_id: state.campaignId }, order: "name" }),
    db.select("factions"),
    loadAlliances(),
    db.select("campaign_members", { eq: { campaign_id: state.campaignId } }),
  ]);
  // battles belong to a campaign through their phase
  const battles = phases.length
    ? await db.select("battles", { in: { campaign_phase_id: phases.map((p) => p.id) }, order: "battle_date" })
    : [];
  forceById = Object.fromEntries(forces.map((f) => [f.id, f]));
  factionById = Object.fromEntries(factions.map((f) => [f.id, f]));
  allianceById = Object.fromEntries(alliances.map((a) => [a.id, a]));
  allianceOfForce = Object.fromEntries(forces.map((f) =>
    [f.id, members.find((m) => m.player_id === f.player_id)?.alliance_id ?? null]));
  const parts = battles.length
    ? await db.select("battle_participants", { in: { battle_id: battles.map((b) => b.id) } })
    : [];
  const partsByBattle = {};
  for (const p of parts) (partsByBattle[p.battle_id] ??= []).push(p);

  // "My battles" keeps only battles where one of my forces takes part
  const myForceIds = forces.filter((f) => f.player_id === state.me.id).map((f) => f.id);
  const shown = battleView === "mine" && myForceIds.length
    ? battles.filter((b) => (partsByBattle[b.id] ?? []).some((p) => myForceIds.includes(p.force_id)))
    : battles;
  const shownByPhase = {};
  for (const b of shown) (shownByPhase[b.campaign_phase_id] ??= []).push(b);

  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
  const setView = (v) => {
    battleView = v;
    try { localStorage.setItem("crusade.battleView", v); } catch {}
    rerender();
  };

  content.append(el("div", { class: "page-head" },
    el("h1", { class: "page-title" }, "Battles"),
    el("div", { class: "btn-row" },
      myForceIds.length
        ? el("div", { class: "view-toggle" },
            el("button", {
              class: `view-btn${battleView === "mine" ? " active" : ""}`,
              onclick: () => setView("mine"),
            }, "My battles"),
            el("button", {
              class: `view-btn${battleView === "all" ? " active" : ""}`,
              onclick: () => setView("all"),
            }, "All battles"))
        : null,
      el("button", {
        class: "btn btn-primary",
        onclick: () => openBattleModal({ mode: state.isLeader ? "leader" : "player" }),
      }, "+ New battle"))));

  if (!battles.length) {
    content.append(el("div", { class: "empty" },
      el("h3", {}, "No battles yet"),
      el("p", {}, "Record the first battle of the crusade."),
      el("button", {
        class: "btn btn-primary",
        onclick: () => openBattleModal({ mode: state.isLeader ? "leader" : "player" }),
      }, "+ New battle")));
    return;
  }
  if (!shown.length) {
    content.append(el("div", { class: "empty" },
      el("h3", {}, "No battles of yours yet"),
      el("p", {}, "Battles your forces take part in will show up here."),
      el("button", { class: "btn", onclick: () => setView("all") }, "Show all battles")));
    return;
  }

  for (const phase of phases) {
    const list = shownByPhase[phase.id] ?? [];
    if (!list.length) continue;
    content.append(el("section", { class: "phase-block" },
      el("h2", { class: "section-title" },
        phase.name,
        phase.winning_alliance_id
          ? el("span", { class: "tag tag-won" },
              `${allianceById[phase.winning_alliance_id]?.name ?? "Alliance"} won`)
          : null),
      el("div", { class: "battle-list" },
        ...list.map((b) => battleRow(b, partsByBattle[b.id] ?? [])))));
  }
}

let forceById = {}, factionById = {}, allianceById = {}, allianceOfForce = {};

function battleRow(b, parts) {
  const winners = parts.filter((p) => p.result === "win");
  // forces of the same alliance share a column; an unallied force stands alone
  const teams = [];
  for (const p of parts) {
    const key = allianceOfForce[p.force_id] ?? `solo:${p.force_id}`;
    let team = teams.find((t) => t.key === key);
    if (!team) { team = { key, parts: [] }; teams.push(team); }
    team.parts.push(p);
  }
  const open = () => openBattleModal({ mode: "edit", battleId: b.id });
  return el("div", {
    class: "battle-row", role: "button", tabindex: "0",
    "aria-label": `Open battle ${b.name || "Unnamed battle"}`,
    onclick: open,
    onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } },
  },
    el("div", { class: "battle-row-main" },
      el("span", { class: "battle-name" }, b.name || "Unnamed battle"),
      el("span", { class: "battle-meta" },
        [b.table_size, b.battle_date ? fmtDate(b.battle_date) : null].filter(Boolean).join(" · ") || "—")),
    el("div", { class: "battle-vs" },
      ...teams.flatMap((t, i) => [
        i > 0 ? el("span", { class: "vs" }, "vs") : null,
        el("div", { class: "battle-team" },
          ...t.parts.map((p) => {
            const f = forceById[p.force_id];
            return el("div", { class: "participant" },
              f?.name ?? "?",
              el("span", { class: "part-detail" },
                [allianceOfForce[p.force_id] ? allianceById[allianceOfForce[p.force_id]]?.name : "",
                 p.score_points != null ? `${p.score_points} VP` : ""].filter(Boolean).join(" · ") || "—"));
          })),
      ])),
    winners.length
      ? el("div", { class: "battle-winner" },
          el("span", { class: "battle-winner-label" }, "Winner:"),
          ...winners.map((w) => el("span", { class: "tag tag-won" }, forceById[w.force_id]?.name ?? "?")))
      : null);
}
