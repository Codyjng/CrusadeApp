// Shared battle form: the same popup for players and the crusade leader.
// mode: "player" (my force pre-seeded), "leader" (any forces), "edit".
import { db } from "../db.js";
import { el, openModal, closeModal, toast, fmtDate } from "../ui.js";
import { state } from "../app.js";

const SIZES = ["Incursion", "Strike Force", "Onslaught"];
const RESULTS = ["win", "loss", "draw"];

export async function openBattleModal({ mode = "player", battleId = null } = {}) {
  const [phases, forces, members, agendas] = await Promise.all([
    db.select("campaign_phases", { eq: { campaign_id: state.campaignId }, order: "phase" }),
    db.select("forces", { eq: { campaign_id: state.campaignId }, order: "name" }),
    db.select("campaign_members", { eq: { campaign_id: state.campaignId } }),
    db.select("agendas", { order: "name" }),
  ]);
  const allianceOfForce = Object.fromEntries(
    forces.map((f) => [f.id, members.find((m) => m.player_id === f.player_id)?.alliance_id ?? null]));

  let battle = null, existingParts = [], existingAgendas = [];
  if (battleId) {
    battle = (await db.select("battles", { eq: { id: battleId } }))[0];
    existingParts = await db.select("battle_participants", { eq: { battle_id: battleId } });
    existingAgendas = existingParts.length
      ? await db.select("participant_agendas", { in: { participant_id: existingParts.map((p) => p.id) } })
      : [];
  }

  const isLeaderMode = mode === "leader" || state.isLeader;
  const rows = []; // {forceSel, resultSel, vp, agendaChecks, existing}

  const name = el("input", { class: "input", value: battle?.name ?? "", placeholder: "Battle name (optional)" });
  const phase = el("select", { class: "select" },
    ...phases.map((p) => el("option", { value: p.id, selected: p.id === battle?.campaign_phase_id },
      `${p.name}${p.winning_alliance_id ? " (complete)" : ""}`)));
  const size = el("select", { class: "select" },
    ...SIZES.map((s) => el("option", { value: s, selected: s === battle?.battle_size }, s)));
  const date = el("input", { class: "input", type: "date", value: battle?.battle_date ?? "" });
  const notes = el("textarea", { class: "input", rows: 2 });
  notes.value = battle?.notes ?? "";
  const err = el("p", { class: "form-error", hidden: true });

  const addRow = (part = null) => {
    const forceSel = el("select", { class: "select" },
      ...forces.map((f) => el("option", { value: f.id, selected: f.id === part?.force_id },
        `${f.name}${allianceOfForce[f.id] ? "" : " (no alliance)"}`)));
    const resultSel = el("select", { class: "select" },
      el("option", { value: "" }, "Not played yet"),
      ...RESULTS.map((r) => el("option", { value: r, selected: r === part?.result },
        r[0].toUpperCase() + r.slice(1))));
    const vp = el("input", { class: "input input-sm", type: "number", value: part?.score_points ?? "" });
    const agendaChecks = agendas.map((a) => {
      const on = part && existingAgendas.some((ea) => ea.participant_id === part.id && ea.agenda_id === a.id);
      return { id: a.id, name: a.name, faction_id: a.faction_id, checked: on, node: el("input", { type: "checkbox", checked: on }) };
    });
    // searchable agenda picker under the participant row: only the selected
    // force's faction agendas plus the general (faction-less) crusade agendas
    const agendaSearch = el("input", {
      class: "input input-sm agenda-search", type: "search",
      placeholder: "Search agendas…",
      oninput: () => drawAgendas(),
    });
    const agendaList = el("div", { class: "agenda-list" });
    const drawAgendas = () => {
      const force = forces.find((f) => f.id === forceSel.value);
      const q = agendaSearch.value.trim().toLowerCase();
      const shown = agendaChecks.filter((c) =>
        (!c.faction_id || c.faction_id === force?.faction_id)
        && (!q || c.name.toLowerCase().includes(q)));
      agendaList.innerHTML = "";
      agendaList.append(...shown.map((c) => el("label", { class: "check" }, c.node, c.name)));
      if (!shown.length)
        agendaList.append(el("p", { class: "muted agenda-empty" },
          force ? "No matching agendas for this force." : "Select a force to see its agendas."));
    };
    forceSel.addEventListener("change", drawAgendas);
    drawAgendas();
    const removeBtn = el("button", {
      class: "icon-btn", type: "button", "aria-label": "Remove participant",
      onclick: () => rowEl.remove(),
    }, "✕");
    const rowEl = el("div", { class: "part-row" },
      el("div", { class: "part-main" }, forceSel, resultSel, vp,
        (!battleId || isLeaderMode) ? removeBtn : null),
      agendaSearch, agendaList);
    rows.push({ forceSel, resultSel, vp, agendaChecks, existing: part });
    partRows.append(rowEl);
  };

  const partRows = el("div", { class: "part-rows" });
  const addPartBtn = el("button", {
    class: "btn btn-sm", type: "button",
    onclick: () => addRow(),
  }, "+ Add participant");

  const body = el("div", {},
    field("Name", name), field("Phase", phase), field("Battle size", size), field("Date", date),
    field("Notes", notes),
    el("h3", { class: "form-section" }, "Participants"),
    partRows,
    isLeaderMode || !battleId ? addPartBtn : null,
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", { class: "btn btn-primary", onclick: save }, battleId ? "Save battle" : "Create battle")));

  // seed rows
  if (existingParts.length) existingParts.forEach((p) => addRow(p));
  else if (mode === "player") {
    const mine = forces.find((f) => f.player_id === state.me.id);
    if (mine) addRow({ force_id: mine.id });
  }

  openModal(battleId ? "Edit battle" : "New battle", body, { wide: true });

  async function save() {
    err.hidden = true;
    const parts = rows
      .map((r) => ({
        force_id: r.forceSel.value,
        result: r.resultSel.value || null,
        score_points: r.vp.value === "" ? null : +r.vp.value,
        agendaIds: r.agendaChecks.filter((c) => c.node.checked).map((c) => c.id),
        existing: r.existing,
      }))
      .filter((p) => p.force_id);
    if (!parts.length) { err.textContent = "Add at least one participant."; err.hidden = false; return; }
    const dupes = parts.map((p) => p.force_id).filter((v, i, a) => a.indexOf(v) !== i);
    if (dupes.length) { err.textContent = "Each force can appear only once."; err.hidden = false; return; }

    const battleRow = {
      campaign_phase_id: phase.value, table_size: size.value,
      name: name.value.trim() || "Unnamed battle",
      battle_date: date.value || null,
      notes: notes.value.trim() || null,
    };
    try {
      let bid = battleId;
      if (battleId) await db.update("battles", battleRow, { id: battleId });
      else {
        const created = await db.insert("battles", { ...battleRow, created_by: state.me.id });
        bid = created[0].id;
      }
      for (const p of parts) {
        const { agendaIds, existing, ...clean } = p;
        let pid;
        if (existing) {
          await db.update("battle_participants", clean, { id: existing.id });
          pid = existing.id;
        } else {
          const created = await db.insert("battle_participants", { battle_id: bid, ...clean });
          pid = created[0].id;
        }
        await db.remove("participant_agendas", { participant_id: pid });
        if (agendaIds.length)
          await db.insert("participant_agendas", agendaIds.map((a) => ({ participant_id: pid, agenda_id: a, completed: true })));
      }
      closeModal();
      toast(battleId ? "Battle saved" : "Battle created", "ok");
      document.dispatchEvent(new CustomEvent("data-changed"));
      rerender();
    } catch (e) { err.textContent = e.message; err.hidden = false; }
  }
}

function rerender() {
  import("../app.js").then((m) => m.state && window.dispatchEvent(new HashChangeEvent("hashchange")));
}

function field(label, node) {
  return el("label", { class: "field" }, el("span", { class: "field-label" }, label), node);
}
