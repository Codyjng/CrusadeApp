// Unit create/edit with crusade rules enforced: XP cap, honor and
// scar limits, out-of-action tracking.
import { db } from "../db.js";
import { el, openModal, closeModal, toast, confirmDelete } from "../ui.js";
import { LIMITS } from "../config.js";
import { state } from "../app.js";
import { rankName } from "./oob.js";

// Lightweight popup layered on top of the unit modal: openModal would wipe
// the unsaved unit form, so secondary popups use this instead.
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

export async function openUnitModal({ unit = null, force = null, readOnly = false } = {}) {
  // callers opening a unit from a card or list row may not know the force;
  // fetch it so the RP balance and the RP refund/deduct on save always work
  if (!force && unit)
    force = (await db.select("forces", { eq: { id: unit.force_id } }))[0] ?? null;
  const [honors, scars, reqs, myHonors, myScars, myReqs] = await Promise.all([
    db.select("battle_honors", { order: "name" }),
    db.select("battle_scars", { order: "name" }),
    db.select("requisitions", { order: "name" }),
    unit ? db.select("unit_battle_honors", { eq: { unit_id: unit.id } }) : Promise.resolve([]),
    unit ? db.select("unit_battle_scars", { eq: { unit_id: unit.id } }) : Promise.resolve([]),
    unit ? db.select("unit_requisitions", { eq: { unit_id: unit.id } }) : Promise.resolve([]),
  ]);

  const name = el("input", { class: "input", value: unit?.name ?? "", placeholder: "Unit name" });
  const pts = el("input", { class: "input", type: "number", value: unit?.points ?? "" });
  const xp = el("input", { class: "input", type: "number", value: unit?.xp ?? 0 });
  const tally = el("input", { class: "input", type: "number", value: unit?.tyrannic_war_vet_tally ?? 0 });
  const comp = el("textarea", { class: "input", rows: 6 });
  comp.value = unit?.unit_composition ?? "";
  const enhance = el("input", { class: "input", value: unit?.enhancements ?? "" });
  const notes = el("textarea", { class: "input", rows: 6 });
  notes.value = unit?.notes ?? "";
  const played = el("input", { class: "input", type: "number", value: unit?.battles_played ?? 0 });
  const survived = el("input", { class: "input", type: "number", value: unit?.battles_survived ?? 0 });
  const kills = el("input", { class: "input", type: "number", value: unit?.units_destroyed_total ?? 0 });
  const destroyed = el("input", { type: "checkbox", checked: !!unit?.is_destroyed });
  const active = el("input", { type: "checkbox", checked: unit?.is_active !== false });
  const titanic = el("input", { type: "checkbox", checked: !!unit?.is_titanic });
  if (readOnly) {
    for (const input of [name, pts, xp, tally, comp, enhance, notes, played, survived, kills, destroyed, active, titanic]) {
      input.disabled = true;
    }
  }

  const xpWarn = el("p", { class: "rule-warn", hidden: true });
  const syncXp = () => {
    const v = +xp.value || 0;
    if (v > LIMITS.MAX_XP) {
      xpWarn.textContent = `Core rules cap XP at ${LIMITS.MAX_XP}. Values above this are ignored when awarding XP.`;
      xpWarn.hidden = false;
    } else xpWarn.hidden = true;
  };
  xp.addEventListener("input", syncXp); syncXp();

  // rank is derived from XP and updates as XP is typed
  const rankOut = el("div", { class: "input input-readonly" }, rankName(unit?.xp ?? 0));
  xp.addEventListener("input", () => { rankOut.textContent = rankName(+xp.value || 0); });
  const rankLabel = el("span", { class: "field-label" },
    "Rank (from XP)",
    el("span", { class: "help-tip", tabindex: "0", "aria-label": "Rank thresholds" }, "?",
      el("span", { class: "help-tip-text" },
        el("strong", {}, "Ranks by XP"),
        ...[["Battle Ready", "0"], ["Blooded", "6"], ["Veteran", "16"], ["Heroic", "30"], ["Legendary", "40"]]
          .map(([name, xp]) => el("span", { class: "help-tip-row" },
            el("span", {}, name), el("span", { class: "help-tip-xp" }, xp))))));

  const err = el("p", { class: "form-error", hidden: true });

  // catalogs with add/remove; addFilter limits what the picker offers
  // (existing chips stay visible even if they no longer pass the filter)
  const chipList = (catalog, links, key, table, limit, warnText, onChange, addFilter, showInfo) => {
    const keep = addFilter ?? (() => true);
    const wrap = el("div", { class: "chip-list" });
    const count = () => links.filter((l) => !l._removed).length;
    const warn = el("p", { class: "rule-warn", hidden: count() > limit }, warnText);
    const redraw = () => {
      wrap.innerHTML = "";
      for (const l of links) {
        if (l._removed) continue;
        const item = catalog.find((c) => c.id === l[key]);
        wrap.append(el("span", { class: "chip" },
          item?.name ?? "?",
          ...(showInfo && item?.description ? [el("button", {
            class: "chip-info", type: "button", "aria-label": "Details",
            onclick: () => overlayModal(item.name, el("div", { class: "agenda-info" },
              el("p", {}, item.description))),
          }, "i")] : []),
          ...(readOnly ? [] : [el("button", {
            class: "chip-x", type: "button", "aria-label": "Remove",
            onclick: () => { l._removed = true; redraw(); onChange?.(); },
          }, "×")])));
      }
      if (!count()) wrap.append(el("span", { class: "muted" }, "None yet"));
      warn.hidden = count() <= limit;
    };
    const addSel = el("select", { class: "select select-sm" },
      el("option", { value: "" }, `Add ${key === "honor_id" ? "battle honor" : key === "scar_id" ? "battle scar" : "requisition"}…`),
      ...catalog.filter(keep).map((c) => el("option", { value: c.id }, c.name)));
    const addBtn = el("button", {
      class: "btn btn-sm", type: "button",
      onclick: () => {
        if (!addSel.value) return;
        if (links.some((l) => !l._removed && l[key] === addSel.value)) return;
        links.push({ [key]: addSel.value, _new: true });
        addSel.value = "";
        redraw();
        onChange?.();
      },
    }, "Add");
    // info button beside the picker: shows the selected item's details
    // before it is added (requisition picker only, via showInfo)
    const infoBtn = showInfo ? el("button", {
      class: "chip-info", type: "button", "aria-label": "Details",
      onclick: () => {
        const item = catalog.find((c) => c.id === addSel.value);
        if (!item) return;
        overlayModal(item.name, el("div", { class: "agenda-info" },
          ...(item.cost != null ? [el("p", {}, `Cost: ${item.cost} RP`)] : []),
          ...(item.description ? [el("p", {}, item.description)] : [])));
      },
    }, "i") : null;
    redraw();
    return { node: el("div", {}, wrap, ...(readOnly ? [] : [el("div", { class: "chip-add" }, addSel, ...(infoBtn ? [infoBtn] : []), addBtn)]), warn), links, key, table };
  };
  // honors apply when they are core rules (no scope), belong to this
  // crusade's type, or belong to the force's faction
  const honorApplies = (h) => (!h.faction_id || h.faction_id === force?.faction_id)
    && (!h.crusade_type || h.crusade_type === state.campaign?.scoring_type);
  const honorCtl = chipList(honors, [...myHonors], "honor_id", "unit_battle_honors", LIMITS.MAX_HONORS,
    `Core rules allow up to ${LIMITS.MAX_HONORS} battle honors per unit.`, () => updateCp(), honorApplies);
  const scarCtl = chipList(scars, [...myScars], "scar_id", "unit_battle_scars", LIMITS.MAX_SCARS,
    `Core rules allow up to ${LIMITS.MAX_SCARS} battle scars per unit.`, () => updateCp());
  // attaching a requisition costs the force RP; removing one refunds it
  const reqCost = (id) => reqs.find((r) => r.id === id)?.cost ?? 0;
  const reqDelta = () => reqCtl.links.reduce((n, l) =>
    n + (l._removed ? (l._new ? 0 : reqCost(l.requisition_id))
        : (l._new ? -reqCost(l.requisition_id) : 0)), 0);
  const rpOut = el("span", { class: "rp-balance" }, `${force?.requisition_points ?? 0} RP`);
  const updateRp = () => { rpOut.textContent = `${(force?.requisition_points ?? 0) + reqDelta()} RP`; };
  const reqCtl = chipList(reqs, [...myReqs], "requisition_id", "unit_requisitions", 99, "", updateRp, null, true);

  // read-only crusade points: honor CP − scar CP (titanic units use the
  // titanic values; honors are +1, relics +2/+3, scars −1, all doubled if titanic)
  const cpValue = el("div", { class: "input input-readonly cp-value" }, "0");
  const cpField = el("div", { class: "field" },
    el("span", { class: "field-label" }, "Crusade points (calculated)"),
    el("div", { class: "cp-field" },
      cpValue,
      el("button", {
        class: "btn btn-sm btn-ghost", type: "button",
        onclick: () => showCpBreakdown(),
      }, "How is this calculated?")));
  function cpParts() {
    const isTitanic = titanic.checked;
    const honorRows = honorCtl.links.filter((l) => !l._removed).map((l) => {
      const h = honors.find((x) => x.id === l.honor_id);
      return { name: h?.name ?? "Unknown honor", v: (isTitanic ? h?.crusade_points_titanic : h?.crusade_points) ?? 0 };
    });
    const scarRows = scarCtl.links.filter((l) => !l._removed).map((l) => {
      const s = scars.find((x) => x.id === l.scar_id);
      return { name: s?.name ?? "Unknown scar", v: (isTitanic ? s?.crusade_points_titanic : s?.crusade_points) ?? 0 };
    });
    return {
      honorRows, scarRows, isTitanic,
      honorCp: honorRows.reduce((n, r) => n + r.v, 0),
      scarCp: scarRows.reduce((n, r) => n + r.v, 0),
    };
  }
  function updateCp() {
    cpValue.textContent = String(cpParts().honorCp + cpParts().scarCp);
  }
  function showCpBreakdown() {
    const { honorRows, scarRows, honorCp, scarCp, isTitanic } = cpParts();
    const total = honorCp + scarCp;
    const row = (r) => el("li", {}, `${r.name}: ${r.v > 0 ? "+" : ""}${r.v} CP`);
    openModal("How crusade points are calculated", el("div", { class: "cp-breakdown" },
      el("p", {}, "A unit's crusade points come from its battle honors and battle scars."),
      isTitanic
        ? el("p", {}, "This unit is titanic, so every honor and scar counts at double value. The values below already include that.")
        : null,
      el("h3", { class: "form-section" }, "Battle honors"),
      honorRows.length
        ? el("ul", {}, ...honorRows.map(row))
        : el("p", { class: "muted" }, "This unit has no battle honors yet."),
      el("h3", { class: "form-section" }, "Battle scars"),
      scarRows.length
        ? el("ul", {}, ...scarRows.map(row))
        : el("p", { class: "muted" }, "This unit has no battle scars yet."),
      el("p", { class: "cp-total" },
        scarCp < 0
          ? `Total: ${total} crusade points (${honorCp} from honors, ${-scarCp} lost to scars).`
          : `Total: ${total} crusade points, all from honors.`)));
  }
  titanic.addEventListener("change", updateCp);
  updateCp();

  const showTally = state.campaign?.scoring_type === "tyrannic_war";
  const showScars = state.campaign?.show_ooa_scars !== false;

  const body = el("div", {},
    field("Name", name), field("Notes", notes),
    el("div", { class: "grid-2" },
      field(`XP (cap ${LIMITS.MAX_XP})`, xp),
      el("label", { class: "field" }, rankLabel, rankOut)),
    xpWarn, cpField,
    ...(showTally ? [field("Veteran tally", tally)] : []),
    field("Unit composition", comp), field("Points", pts), field("Enhancements", enhance),
    el("h3", { class: "form-section" }, "Record"),
    el("div", { class: "grid-2" }, field("Battles played", played), field("Battles survived", survived)),
    el("div", { class: "grid-2" }, field("Kills", kills)),
    el("div", { class: "check-row" },
      el("label", { class: "check" }, destroyed, "Destroyed"),
      el("label", { class: "check" }, active, "Active (on the roster)"),
      el("label", { class: "check" }, titanic, "Titanic")),
    el("h3", { class: "form-section" }, "Battle honors"), honorCtl.node,
    ...(showScars ? [el("h3", { class: "form-section" }, "Battle scars"), scarCtl.node] : []),
    el("h3", { class: "form-section" }, "Requisitions spent"),
    el("p", { class: "rp-field" }, "Force requisition points: ", rpOut),
    reqCtl.node,
    err,
    el("div", { class: "btn-row" },
      ...(readOnly ? [el("button", { class: "btn", onclick: () => closeModal() }, "Close")] : [
      unit ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!(await confirmDelete("Delete this unit permanently? Its honors, scars and battle record are removed with it."))) return;
          try { await db.remove("units", { id: unit.id }); closeModal(); toast("Unit deleted", "ok"); rerender(); }
          catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", { class: "btn btn-primary", onclick: save }, unit ? "Save unit" : "Add unit"),
      ])));

  openModal(unit ? unit.name : "New unit", body, { wide: true });

  async function save() {
    err.hidden = true;
    if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
    const row = {
      name: name.value.trim(),
      points: +pts.value || 0, xp: +xp.value || 0, tyrannic_war_vet_tally: +tally.value || 0,
      unit_composition: comp.value.trim() || null, enhancements: enhance.value.trim() || null,
      notes: notes.value.trim() || null,
      battles_played: +played.value || 0, battles_survived: +survived.value || 0,
      units_destroyed_total: +kills.value || 0,
      is_destroyed: destroyed.checked, is_active: active.checked, is_titanic: titanic.checked,
    };
    if ((+played.value || 0) < (+survived.value || 0)) {
      err.textContent = "Battles survived can't exceed battles played.";
      err.hidden = false; return;
    }
    try {
      // requisition points: deduct for newly attached requisitions, refund
      // removed ones, checked against the force's current balance first
      let freshForce = null;
      const dRp = reqDelta();
      if (dRp !== 0) {
        freshForce = (await db.select("forces", { eq: { id: force.id } }))[0];
        if ((freshForce.requisition_points ?? 0) + dRp < 0)
          throw new Error(`${freshForce.name} doesn't have enough requisition points for that.`);
      }
      let uid = unit?.id;
      if (unit) await db.update("units", row, { id: unit.id });
      else {
        const created = await db.insert("units", {
          ...row, force_id: force.id, player_id: force.player_id, faction_id: force.faction_id,
          is_character: false, can_gain_xp: true,
        });
        uid = created[0].id;
      }
      for (const ctl of [honorCtl, scarCtl, reqCtl]) {
        for (const l of ctl.links) {
          if (l._removed && !l._new) await db.remove(ctl.table, { unit_id: uid, [ctl.key]: l[ctl.key] });
          else if (!l._removed && l._new) await db.insert(ctl.table, { unit_id: uid, [ctl.key]: l[ctl.key] });
        }
      }
      if (dRp !== 0)
        await db.update("forces", { requisition_points: (freshForce.requisition_points ?? 0) + dRp }, { id: force.id });
      closeModal();
      toast(unit ? "Unit saved" : "Unit added", "ok");
      rerender();
    } catch (e) { err.textContent = e.message; err.hidden = false; }
  }
}

function rerender() {
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function field(label, node) {
  return el("label", { class: "field" }, el("span", { class: "field-label" }, label), node);
}
