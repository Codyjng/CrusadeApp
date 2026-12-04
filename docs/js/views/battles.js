// Battles tab: every battle in the crusade, grouped by collapsible phases.
import { db } from "../db.js";
import { el, fmtDate, toast, confirmDelete } from "../ui.js";
import { state, loadAlliances } from "../app.js";
import { openBattleModal } from "./battle-modal.js";

// Battles view: "mine" (only battles my forces play) or "all", remembered per browser
let battleView = "mine";
try { battleView = localStorage.getItem("crusade.battleView") ?? "mine"; } catch {}

// phase filter ("all" or a phase id) and per-phase collapse state, remembered per browser
let phaseFilter = "all";
try { phaseFilter = localStorage.getItem("crusade.battlePhaseFilter") ?? "all"; } catch {}
let collapsedPhases = new Set();
try { collapsedPhases = new Set(JSON.parse(localStorage.getItem("crusade.battlesCollapsed") ?? "[]")); } catch {}

// multi-select across the whole tab; survives a rerender so the bar stays usable
const selected = new Set();
let onSelectionChange = null;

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
  // then the phase filter narrows which phases show at all
  const filtered = phaseFilter === "all"
    ? shown
    : shown.filter((b) => b.campaign_phase_id === phaseFilter);
  const shownByPhase = {};
  for (const b of filtered) (shownByPhase[b.campaign_phase_id] ??= []).push(b);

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
      el("select", {
        class: "select select-sm", "aria-label": "Filter by phase",
        onchange: (e) => {
          phaseFilter = e.target.value;
          try { localStorage.setItem("crusade.battlePhaseFilter", phaseFilter); } catch {}
          rerender();
        },
      },
        el("option", { value: "all", selected: phaseFilter === "all" }, "All phases"),
        ...phases.map((p) => el("option", { value: p.id, selected: phaseFilter === p.id }, p.name))),
      el("button", {
        class: "btn btn-primary",
        onclick: () => openBattleModal({ mode: state.isLeader ? "leader" : "player" }),
      }, "+ New battle"))));

  // bulk action bar: hidden until at least one battle is checked
  const bulkCount = el("span", { class: "bulk-count" });
  const bulkDeleteBtn = el("button", { class: "btn btn-danger", onclick: bulkDelete }, "Delete");
  const bulkBar = el("div", { class: "bulk-bar", hidden: true },
    bulkCount,
    el("button", { class: "btn", onclick: bulkDuplicate }, "Duplicate"),
    bulkDeleteBtn,
    el("button", { class: "btn", onclick: () => { selected.clear(); updateBar(); } }, "Clear"));
  const updateBar = () => {
    bulkCount.textContent = `${selected.size} selected`;
    bulkBar.hidden = selected.size === 0;
    // deleting is leader-only, or the battle's own creator (same rule as the edit popup)
    bulkDeleteBtn.hidden = selected.size === 0 || !(state.isLeader
      || [...selected].every((id) => battles.find((b) => b.id === id)?.created_by === state.me.id));
  };
  onSelectionChange = updateBar;
  content.append(bulkBar);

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
  if (!filtered.length) {
    content.append(el("div", { class: "empty" },
      el("h3", {}, "No battles in this phase"),
      el("button", {
        class: "btn",
        onclick: () => {
          phaseFilter = "all";
          try { localStorage.setItem("crusade.battlePhaseFilter", "all"); } catch {}
          rerender();
        },
      }, "Show all phases")));
    return;
  }

  for (const phase of phases) {
    const list = shownByPhase[phase.id] ?? [];
    if (!list.length) continue;
    const isCollapsed = collapsedPhases.has(phase.id);
    // head row on top, body below: the standard collapsible-section pattern
    const body = el("div", { class: "battle-list", hidden: isCollapsed },
      ...list.map((b) => battleRow(b, partsByBattle[b.id] ?? [])));
    const head = el("button", {
      class: `phase-head${isCollapsed ? " is-collapsed" : ""}`, type: "button",
      "aria-expanded": String(!isCollapsed),
      onclick: () => {
        const nowCollapsed = !body.hidden;
        body.hidden = nowCollapsed;
        head.classList.toggle("is-collapsed", nowCollapsed);
        head.setAttribute("aria-expanded", String(!nowCollapsed));
        if (nowCollapsed) collapsedPhases.add(phase.id);
        else collapsedPhases.delete(phase.id);
        try { localStorage.setItem("crusade.battlesCollapsed", JSON.stringify([...collapsedPhases])); } catch {}
      },
    },
      el("span", { class: "phase-caret", "aria-hidden": "true" }, "▾"),
      el("span", { class: "section-title phase-title" }, phase.name,
        phase.winning_alliance_id
          ? el("span", { class: "tag tag-won" },
              `${allianceById[phase.winning_alliance_id]?.name ?? "Alliance"} won`)
          : null),
      el("span", { class: "phase-count" }, `${list.length} battle${list.length === 1 ? "" : "s"}`));
    content.append(el("section", { class: "phase-block" }, head, body));
  }

  // duplicate every selected battle as a fresh copy: same phase, size, date,
  // notes and participants (same teams), name suffixed " (copy)". Results, VP,
  // agendas, blessings and requisition spends are NOT copied.
  async function bulkDuplicate() {
    const ids = [...selected];
    try {
      for (const id of ids) {
        const b = battles.find((x) => x.id === id);
        if (!b) continue;
        const created = await db.insert("battles", {
          campaign_phase_id: b.campaign_phase_id, table_size: b.table_size,
          name: `${b.name || "Unnamed battle"} (copy)`,
          battle_date: b.battle_date, notes: b.notes, created_by: state.me.id,
        });
        const bid = created[0].id;
        const ps = (partsByBattle[id] ?? [])
          .map((p) => ({ battle_id: bid, force_id: p.force_id, team: p.team }));
        if (ps.length) await db.insert("battle_participants", ps);
      }
      selected.clear();
      updateBar();
      toast(`Duplicated ${ids.length} battle${ids.length === 1 ? "" : "s"}`, "ok");
      document.dispatchEvent(new CustomEvent("data-changed"));
      rerender();
    } catch (e) { toast(e.message, "err"); }
  }

  // delete every selected battle, refunding each one's requisition spends the
  // same way the edit popup's Delete does, behind the standard warning popup
  async function bulkDelete() {
    const ids = [...selected];
    const label = ids.length === 1
      ? `"${battles.find((b) => b.id === ids[0])?.name || "this battle"}"`
      : `${ids.length} battles`;
    const ok = await confirmDelete(
      `Delete ${label}? Their participants, agendas, blessings and requisition spends are removed, and spent requisition points are refunded.`);
    if (!ok) return;
    try {
      for (const id of ids) {
        const spends = await db.select("requisition_spends", { eq: { battle_id: id } });
        const refunds = {};
        for (const s of spends)
          if (s.force_id && s.amount) refunds[s.force_id] = (refunds[s.force_id] ?? 0) + s.amount;
        for (const s of spends) {
          if (s.unit_id && s.requisition_id) {
            try { await db.remove("unit_requisitions", { unit_id: s.unit_id, requisition_id: s.requisition_id }); } catch { /* link already gone */ }
          }
        }
        for (const [fid, amt] of Object.entries(refunds)) {
          const f = (await db.select("forces", { eq: { id: fid } }))[0];
          if (f) await db.update("forces", { requisition_points: (f.requisition_points ?? 0) + amt }, { id: fid });
        }
        await db.remove("battles", { id });
      }
      selected.clear();
      updateBar();
      toast(`Deleted ${ids.length} battle${ids.length === 1 ? "" : "s"}`, "ok");
      document.dispatchEvent(new CustomEvent("data-changed"));
      rerender();
    } catch (e) { toast(e.message, "err"); }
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
    el("input", {
      type: "checkbox", class: "battle-check",
      "aria-label": `Select battle ${b.name || "Unnamed battle"}`,
      checked: selected.has(b.id),
      onclick: (e) => {
        e.stopPropagation();
        if (e.target.checked) selected.add(b.id); else selected.delete(b.id);
        onSelectionChange?.();
      },
      // space/enter on the checkbox must not also open the battle
      onkeydown: (e) => e.stopPropagation(),
    }),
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
