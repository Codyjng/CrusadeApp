// Copy units from one of my forces in another crusade into the current force.
import { db } from "../db.js";
import { el, openModal, closeModal, toast } from "../ui.js";
import { state } from "../app.js";

export async function openCopyUnits(targetForce) {
  // my forces everywhere, excluding the target crusade itself
  const allForces = await db.select("forces", { eq: { player_id: state.me.id }, order: "name" });
  const sources = allForces.filter((f) => f.campaign_id !== state.campaignId);
  if (!sources.length) {
    openModal("Copy units", el("div", {},
      el("p", { class: "muted" }, "You have no forces in other crusades to copy from."),
      el("div", { class: "btn-row" },
        el("button", { class: "btn", onclick: () => closeModal() }, "Close"))));
    return;
  }
  const byCampaign = {};
  for (const f of sources) (byCampaign[f.campaign_id] ??= []).push(f);
  const campaigns = await db.select("campaigns", { in: { id: Object.keys(byCampaign) }, order: "name" });

  const err = el("p", { class: "form-error", hidden: true });
  const picked = new Set(); // unit ids
  const unitLists = el("div", { class: "copy-list" });

  const drawUnits = async () => {
    unitLists.innerHTML = "";
    const forceId = forceSel.value;
    if (!forceId) return;
    const units = await db.select("units", { eq: { force_id: forceId }, order: "name" });
    if (!units.length) {
      unitLists.append(el("p", { class: "muted" }, "That force has no units."));
      return;
    }
    for (const u of units) {
      const cb = el("input", {
        type: "checkbox",
        onchange: () => cb.checked ? picked.add(u.id) : picked.delete(u.id),
      });
      unitLists.append(el("label", { class: "check copy-row" }, cb,
        el("span", { class: "copy-name" }, u.name),
        el("span", { class: "copy-meta" },
          `${u.battlefield_role ?? ""}${u.points ? ` · ${u.points} pts` : ""} · ${u.xp ?? 0} XP`,
          u.destroyed ? el("span", { class: "tag tag-dead" }, "Destroyed") : null)));
    }
  };

  let forceSel = null;
  const campSel = el("select", {
    class: "select",
    onchange: () => {
      const list = byCampaign[campSel.value] ?? [];
      forceSel.innerHTML = "";
      for (const f of list) forceSel.append(el("option", { value: f.id }, f.name));
      drawUnits();
    },
  },
    ...campaigns.map((c, i) => el("option", { value: c.id, selected: i === 0 }, c.name)));
  forceSel = el("select", { class: "select", onchange: drawUnits });
  // seed the first campaign's forces
  {
    const list = byCampaign[campSel.value] ?? [];
    for (const f of list) forceSel.append(el("option", { value: f.id }, f.name));
  }
  drawUnits();

  const body = el("div", {},
    el("p", { class: "muted" },
      `Bring units from another crusade into ${targetForce.name}. Honors, scars and requisitions come with them.`),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "From crusade"), campSel),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "From force"), forceSel),
    el("div", { class: "field" }, el("span", { class: "field-label" }, "Units"), unitLists),
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", { class: "btn btn-primary", onclick: copy }, "Copy selected")));

  openModal("Copy units from another crusade", body, { wide: true });

  async function copy() {
    err.hidden = true;
    if (!picked.size) { err.textContent = "Select at least one unit."; err.hidden = false; return; }
    try {
      const sourceForceId = forceSel.value;
      const [units, honors, scars, reqs, hLinks, sLinks, rLinks] = await Promise.all([
        db.select("units", { in: { id: [...picked] } }),
        db.select("unit_battle_honors", { in: { unit_id: [...picked] } }),
        db.select("unit_battle_scars", { in: { unit_id: [...picked] } }),
        db.select("unit_requisitions", { in: { unit_id: [...picked] } }),
        db.select("battle_honors"), db.select("battle_scars"), db.select("requisitions"),
      ]);
      for (const u of units) {
        const created = await db.insert("units", {
          name: u.name, battlefield_role: u.battlefield_role, points: u.points ?? 0,
          xp: u.xp ?? 0, tyrannic_war_vet_tally: u.tyrannic_war_vet_tally ?? 0,
          unit_composition: u.unit_composition, enhancements: u.enhancements,
          notes: u.notes,
          battles_played: 0, battles_survived: 0,
          is_destroyed: u.is_destroyed ?? false, is_active: u.is_active !== false,
          is_titanic: u.is_titanic ?? false,
          imported_from: u.id,
          force_id: targetForce.id, player_id: targetForce.player_id, faction_id: targetForce.faction_id,
        });
        const nid = created[0].id;
        for (const l of honors.filter((h) => h.unit_id === u.id))
          await db.insert("unit_battle_honors", { unit_id: nid, honor_id: l.honor_id });
        for (const l of scars.filter((s) => s.unit_id === u.id))
          await db.insert("unit_battle_scars", { unit_id: nid, scar_id: l.scar_id });
        for (const l of reqs.filter((r) => r.unit_id === u.id))
          await db.insert("unit_requisitions", { unit_id: nid, requisition_id: l.requisition_id });
      }
      closeModal();
      toast(`Copied ${units.length} unit${units.length > 1 ? "s" : ""}`, "ok");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } catch (e) { err.textContent = e.message; err.hidden = false; }
  }
}
