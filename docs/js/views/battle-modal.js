// Shared battle form: the same popup for players and the crusade leader.
// mode: "player" (my force pre-seeded), "leader" (any forces), "edit".
import { db } from "../db.js";
import { el, openModal, closeModal, toast, fmtDate } from "../ui.js";
import { state } from "../app.js";

const TRASH_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

// Lightweight popup layered on top of the battle modal. openModal would wipe
// the unsaved battle form, so secondary popups use this instead.
function overlayModal(title, bodyNode) {
  const overlay = el("div", {
    class: "overlay-backdrop",
    onclick: (e) => { if (e.target === overlay) overlay.remove(); },
  },
    el("div", { class: "modal-box" },
      el("div", { class: "modal-head" },
        el("h2", {}, title),
        el("button", { class: "icon-btn", "aria-label": "Close", onclick: () => overlay.remove() }, "✕")),
      el("div", { class: "modal-body" }, bodyNode)));
  document.body.append(overlay);
  return overlay;
}

const SIZES = ["Incursion", "Strike Force", "Onslaught"];
const RESULTS = ["win", "loss", "draw"];

export async function openBattleModal({ mode = "player", battleId = null } = {}) {
  const [phases, forces, members, agendas, blessings] = await Promise.all([
    db.select("campaign_phases", { eq: { campaign_id: state.campaignId }, order: "phase" }),
    db.select("forces", { eq: { campaign_id: state.campaignId }, order: "name" }),
    db.select("campaign_members", { eq: { campaign_id: state.campaignId } }),
    db.select("agendas", { order: "name" }),
    db.select("blessings", { order: "name" }),
  ]);
  const allianceOfForce = Object.fromEntries(
    forces.map((f) => [f.id, members.find((m) => m.player_id === f.player_id)?.alliance_id ?? null]));

  let battle = null, existingParts = [], existingAgendas = [], existingBlessings = [], existingSpends = [];
  if (battleId) {
    battle = (await db.select("battles", { eq: { id: battleId } }))[0];
    existingParts = await db.select("battle_participants", { eq: { battle_id: battleId } });
    existingAgendas = existingParts.length
      ? await db.select("participant_agendas", { in: { participant_id: existingParts.map((p) => p.id) } })
      : [];
    existingBlessings = existingParts.length
      ? await db.select("participant_blessings", { in: { participant_id: existingParts.map((p) => p.id) } })
      : [];
    existingSpends = await db.select("requisition_spends", { eq: { battle_id: battleId } });
  }
  const reqs = await db.select("requisitions", { order: "name" });
  const units = forces.length
    ? await db.select("units", { in: { force_id: forces.map((f) => f.id) } })
    : [];
  const unitReqs = units.length
    ? await db.select("unit_requisitions", { in: { unit_id: units.map((u) => u.id) } })
    : [];

  const isLeaderMode = mode === "leader" || state.isLeader;
  const rows = []; // {forceSel, resultSel, vp, agendaChecks, spends, existing, removed}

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
    const agendaChecks = agendas.map((a) => ({
      id: a.id, name: a.name, faction_id: a.faction_id,
      crusade_type: a.crusade_type,
      type: a.type, description: a.description, scoring: a.scoring,
      checked: !!(part && existingAgendas.some((ea) => ea.participant_id === part.id && ea.agenda_id === a.id)),
    }));
    // searchable agenda picker under the participant row: search results toggle
    // selection (the force's faction agendas plus the general crusade ones),
    // and only the selected agendas stay listed, each with an info link
    const agendaSearch = el("input", {
      class: "input agenda-search", type: "search",
      placeholder: "Search agendas…",
      oninput: () => drawAgendas(),
    });
    const agendaList = el("div", { class: "agenda-list" });
    const showAgendaInfo = (a) => overlayModal(a.name, el("div", { class: "agenda-info" },
      a.type ? el("p", { class: "agenda-info-type" }, a.type) : null,
      a.description ? el("p", {}, a.description) : null,
      a.scoring ? el("div", { class: "agenda-info-scoring" },
        el("strong", {}, "Scoring"), el("p", {}, a.scoring)) : null));
    const agendaRow = (a, selected) => el("div", { class: `agenda-row${selected ? " is-selected" : ""}` },
      el("button", {
        class: "agenda-row-name", type: "button",
        title: selected ? "Click to remove" : "Click to add",
        onclick: () => { a.checked = !a.checked; drawAgendas(); },
      }, selected ? "✓ " : "+ ", a.name),
      el("button", {
        class: "btn-link agenda-info-link", type: "button",
        onclick: () => showAgendaInfo(a),
      }, "info"));
    const drawAgendas = () => {
      const force = forces.find((f) => f.id === forceSel.value);
      const q = agendaSearch.value.trim().toLowerCase();
      // an agenda applies when it is general (no faction, no crusade scope),
      // matches the force's faction, or matches this crusade's type
      const allowed = (c) => (!c.faction_id || c.faction_id === force?.faction_id)
        && (!c.crusade_type || c.crusade_type === state.campaign?.scoring_type);
      agendaList.innerHTML = "";
      const selected = agendaChecks.filter((c) => c.checked);
      agendaList.append(...selected.map((c) => agendaRow(c, true)));
      const shown = agendaChecks.filter((c) => !c.checked && allowed(c)
        && (!q || c.name.toLowerCase().includes(q)));
      if (shown.length) {
        agendaList.append(el("div", { class: "agenda-results-label" },
          q ? "Search results" : "All agendas"));
        agendaList.append(...shown.map((c) => agendaRow(c, false)));
      } else if (!selected.length) {
        agendaList.append(el("p", { class: "muted agenda-empty" },
          force ? "No agendas available for this force." : "Select a force to see its agendas."));
      }
    };
    forceSel.addEventListener("change", drawAgendas);
    drawAgendas();

    // searchable blessing picker: same pattern as agendas, scoped to the
    // force's faction (null = any army) and this crusade's type (null = any)
    const blessingChecks = blessings.map((b) => ({
      id: b.id, name: b.name, faction_id: b.faction_id, crusade_type: b.crusade_type,
      description: b.description,
      checked: !!(part && existingBlessings.some((eb) => eb.participant_id === part.id && eb.blessing_id === b.id)),
    }));
    const blessingSearch = el("input", {
      class: "input agenda-search", type: "search",
      placeholder: "Search blessings…",
      oninput: () => drawBlessings(),
    });
    const blessingList = el("div", { class: "agenda-list" });
    const blessingRow = (b, selected) => el("div", { class: `agenda-row${selected ? " is-selected" : ""}` },
      el("button", {
        class: "agenda-row-name", type: "button",
        title: selected ? "Click to remove" : "Click to add",
        onclick: () => { b.checked = !b.checked; drawBlessings(); },
      }, selected ? "✓ " : "+ ", b.name),
      b.description
        ? el("button", {
            class: "btn-link agenda-info-link", type: "button",
            onclick: () => overlayModal(b.name, el("div", { class: "agenda-info" }, el("p", {}, b.description))),
          }, "info")
        : null);
    const drawBlessings = () => {
      const force = forces.find((f) => f.id === forceSel.value);
      const q = blessingSearch.value.trim().toLowerCase();
      const allowed = (c) => (!c.faction_id || c.faction_id === force?.faction_id)
        && (!c.crusade_type || c.crusade_type === state.campaign?.scoring_type);
      blessingList.innerHTML = "";
      const selected = blessingChecks.filter((c) => c.checked);
      blessingList.append(...selected.map((c) => blessingRow(c, true)));
      const shown = blessingChecks.filter((c) => !c.checked && allowed(c)
        && (!q || c.name.toLowerCase().includes(q)));
      if (shown.length) {
        blessingList.append(el("div", { class: "agenda-results-label" },
          q ? "Search results" : "All blessings"));
        blessingList.append(...shown.map((c) => blessingRow(c, false)));
      } else if (!selected.length) {
        blessingList.append(el("p", { class: "muted agenda-empty" },
          force ? "No blessings available for this force." : "Select a force to see its blessings."));
      }
    };
    forceSel.addEventListener("change", drawBlessings);
    drawBlessings();

    // requisition points: the force's current balance, this battle's spends
    // as removable chips (removing one refunds the RP), and a builder for new
    // spends that can attach the requisition to a unit from the force's OoB
    const spends = existingSpends
      .filter((s) => s.force_id === part?.force_id)
      .map((s) => ({ ...s, existing: true }));
    const rpDelta = () => spends.reduce((n, s) =>
      n + (s._removed ? (s._new ? 0 : s.amount) : (s._new ? -s.amount : 0)), 0);
    const rpBalance = el("span", { class: "rp-balance" });
    const spendChips = el("div", { class: "spend-chips" });
    const drawRp = () => {
      const f = forces.find((x) => x.id === forceSel.value);
      rpBalance.textContent = `${(f?.requisition_points ?? 0) + rpDelta()} RP`;
      spendChips.innerHTML = "";
      for (const s of spends) {
        if (s._removed) continue;
        const r = reqs.find((x) => x.id === s.requisition_id);
        const u = units.find((x) => x.id === s.unit_id);
        spendChips.append(el("span", { class: "chip", title: s.note ?? "" },
          `${r?.name ?? s.note ?? "Custom spend"} (${s.amount} RP)${u ? ` → ${u.name}` : ""}`,
          el("button", {
            class: "chip-x", type: "button", "aria-label": "Remove spend",
            title: "Remove and refund the RP",
            onclick: () => { s._removed = true; drawRp(); },
          }, "×")));
      }
    };
    forceSel.addEventListener("change", drawRp);
    const openSpendBuilder = () => {
      const f = forces.find((x) => x.id === forceSel.value);
      if (!f) return;
      const balance = (f.requisition_points ?? 0) + rpDelta();
      const reqSel = el("select", { class: "select" },
        el("option", { value: "" }, "Custom spend (set the amount)…"),
        ...reqs.map((r) => el("option", { value: r.id }, `${r.name} (${r.cost} RP)`)));
      const amount = el("input", { class: "input", type: "number", min: "1", placeholder: "RP cost" });
      // info link for the selected requisition, same as the agenda info links
      const reqInfoBtn = el("button", {
        class: "btn-link agenda-info-link", type: "button", hidden: true,
        onclick: () => {
          const r = reqs.find((x) => x.id === reqSel.value);
          if (r) overlayModal(r.name, el("div", { class: "agenda-info" },
            el("p", { class: "agenda-info-type" }, `${r.cost} RP`),
            r.description ? el("p", {}, r.description) : null));
        },
      }, "info");
      reqSel.addEventListener("change", () => {
        const r = reqs.find((x) => x.id === reqSel.value);
        if (r) amount.value = r.cost;
        reqInfoBtn.hidden = !r;
      });
      const unitSel = el("select", { class: "select" },
        el("option", { value: "" }, "Attach to unit (optional)…"),
        ...units.filter((u) => u.force_id === f.id).map((u) => el("option", { value: u.id }, u.name)));
      const note = el("input", { class: "input", placeholder: "Note (optional)" });
      const berr = el("p", { class: "form-error", hidden: true });
      const ov = overlayModal("Spend requisition points", el("div", {},
        el("p", { class: "muted" }, `${f.name} has ${balance} RP to spend.`),
        field("Requisition", el("div", { class: "field-inline" }, reqSel, reqInfoBtn)),
        el("div", { class: "grid-2" }, field("Cost (RP)", amount), field("Unit", unitSel)),
        field("Note", note),
        berr,
        el("div", { class: "btn-row" },
          el("button", { class: "btn", type: "button", onclick: () => ov.remove() }, "Cancel"),
          el("button", {
            class: "btn btn-primary", type: "button",
            onclick: () => {
              berr.hidden = true;
              const amt = +amount.value || 0;
              if (amt <= 0) { berr.textContent = "Enter an RP cost."; berr.hidden = false; return; }
              if (amt > balance) { berr.textContent = `Only ${balance} RP available.`; berr.hidden = false; return; }
              if (unitSel.value && reqSel.value) {
                const dup = spends.some((s) => !s._removed
                  && s.unit_id === unitSel.value && s.requisition_id === reqSel.value)
                  || unitReqs.some((ur) => ur.unit_id === unitSel.value && ur.requisition_id === reqSel.value);
                if (dup) { berr.textContent = "That unit already has that requisition."; berr.hidden = false; return; }
              }
              spends.push({
                requisition_id: reqSel.value || null, unit_id: unitSel.value || null,
                amount: amt, note: note.value.trim() || null, _new: true,
              });
              drawRp();
              ov.remove();
            },
          }, "Add spend"))));
    };
    const rpRow = el("div", { class: "rp-row" },
      el("span", { class: "rp-label" }, "Requisition points: ", rpBalance),
      el("button", { class: "btn btn-sm", type: "button", onclick: openSpendBuilder }, "+ Spend RP"),
      spendChips);
    drawRp();

    const row = { forceSel, resultSel, vp, agendaChecks, blessingChecks, spends, existing: part, removed: false };
    rows.push(row);
    const removeBtn = el("button", {
      class: "icon-btn", type: "button", "aria-label": "Remove participant",
      onclick: () => {
        const ov = overlayModal("Remove participant", el("div", {},
          el("p", {}, "Are you sure you want to delete this participant?"),
          el("div", { class: "btn-row" },
            el("button", { class: "btn", type: "button", onclick: () => ov.remove() }, "Cancel"),
            el("button", { class: "btn btn-danger", type: "button", onclick: () => { ov.remove(); row.removed = true; rowEl.remove(); } }, "Delete"))));
      },
    });
    removeBtn.innerHTML = TRASH_ICON;
    const rowEl = el("div", { class: "part-row" },
      el("div", { class: "part-main" }, forceSel, resultSel, vp,
        (!battleId || isLeaderMode) ? removeBtn : null),
      agendaSearch, agendaList, blessingSearch, blessingList, rpRow);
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
      .filter((r) => !r.removed)
      .map((r) => ({
        force_id: r.forceSel.value,
        result: r.resultSel.value || null,
        score_points: r.vp.value === "" ? null : +r.vp.value,
        agendaIds: r.agendaChecks.filter((c) => c.checked).map((c) => c.id),
        blessingIds: r.blessingChecks.filter((c) => c.checked).map((c) => c.id),
        existing: r.existing,
      }))
      .filter((p) => p.force_id);
    if (!parts.length) { err.textContent = "Add at least one participant."; err.hidden = false; return; }
    const dupes = parts.map((p) => p.force_id).filter((v, i, a) => a.indexOf(v) !== i);
    if (dupes.length) { err.textContent = "Each force can appear only once."; err.hidden = false; return; }

    // requisition points: the net change per force from this battle's spends
    // (a removed participant's saved spends are deleted and refunded)
    const rpDeltas = {};
    for (const r of rows) {
      if (!r.forceSel.value) continue;
      const d = r.spends.reduce((n, s) => {
        if (r.removed) return s._removed && !s._new ? n + s.amount : n;
        return n + (s._removed ? (s._new ? 0 : s.amount) : (s._new ? -s.amount : 0));
      }, 0);
      if (d) rpDeltas[r.forceSel.value] = (rpDeltas[r.forceSel.value] ?? 0) + d;
    }
    for (const [fid, d] of Object.entries(rpDeltas)) {
      const f = forces.find((x) => x.id === fid);
      if (d < 0 && (f?.requisition_points ?? 0) + d < 0) {
        err.textContent = `${f?.name ?? "That force"} doesn't have enough requisition points.`;
        err.hidden = false; return;
      }
    }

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
        const { agendaIds, blessingIds, existing, ...clean } = p;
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
        await db.remove("participant_blessings", { participant_id: pid });
        if (blessingIds.length)
          await db.insert("participant_blessings", blessingIds.map((b) => ({ participant_id: pid, blessing_id: b })));
      }
      // write the spends, then move each force's requisition_points by its
      // delta; a unit-attached spend also writes the unit_requisitions link
      for (const r of rows) {
        if (!r.forceSel.value) continue;
        for (const s of r.spends) {
          if (s._removed && !s._new) {
            await db.remove("requisition_spends", { id: s.id });
            if (s.unit_id && s.requisition_id) {
              try { await db.remove("unit_requisitions", { unit_id: s.unit_id, requisition_id: s.requisition_id }); } catch { /* link already gone */ }
            }
          } else if (!s._removed && s._new && !r.removed) {
            await db.insert("requisition_spends", {
              force_id: r.forceSel.value, battle_id: bid,
              unit_id: s.unit_id || null, requisition_id: s.requisition_id || null,
              amount: s.amount, note: s.note || null,
              spent_on: battleRow.battle_date || null, created_by: state.me.id,
            });
            if (s.unit_id && s.requisition_id) {
              try {
                await db.insert("unit_requisitions", {
                  unit_id: s.unit_id, requisition_id: s.requisition_id,
                  purchased_on: battleRow.battle_date || null,
                });
              } catch { /* unit already has it */ }
            }
          }
        }
      }
      for (const [fid, d] of Object.entries(rpDeltas)) {
        const f = (await db.select("forces", { eq: { id: fid } }))[0];
        await db.update("forces", { requisition_points: (f.requisition_points ?? 0) + d }, { id: fid });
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
