// Crusade Overview: story, standings, and the crusade's shared resources
// (blessings, requisitions, and the special mechanics of this crusade type).
import { db } from "../db.js";
import { el, openModal, closeModal, toast } from "../ui.js";
import { state } from "../app.js";
import * as story from "./story.js";
import * as standings from "./standings.js";

const TABS = [
  ["story", "Story"],
  ["standings", "Standings"],
  ["blessings", "Blessings"],
  ["requisitions", "Requisitions"],
  ["mechanics", "Crusade mechanics"],
];

let tab = "story";
try { tab = localStorage.getItem("crusade.overviewTab") ?? "story"; } catch {}

export async function render(content) {
  if (!state.campaignId) {
    content.append(el("p", { class: "muted" }, "Select a crusade first."));
    return;
  }
  const setTab = (t) => {
    tab = t;
    try { localStorage.setItem("crusade.overviewTab", t); } catch {}
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  const bar = el("div", { class: "tab-bar" },
    ...TABS.map(([key, label]) => el("button", {
      class: `tab-btn${key === tab ? " active" : ""}`,
      onclick: () => setTab(key),
    }, label)));
  const pane = el("div", { class: "overview-pane" });
  content.append(el("h1", { class: "page-title" }, "Crusade Overview"), bar, pane);

  if (tab === "story") await story.render(pane);
  else if (tab === "standings") await standings.render(pane);
  else if (tab === "blessings") await blessingsTab(pane);
  else if (tab === "requisitions") await requisitionsTab(pane);
  else await mechanicsTab(pane);
}

// ------------------------------------------------------------- blessings
async function blessingsTab(pane) {
  const [rows, factions] = await Promise.all([
    db.select("blessings", { order: "name" }),
    db.select("factions", { order: "name" }),
  ]);
  const factionName = (id) => factions.find((f) => f.id === id)?.name ?? "Any army";
  const crusadeName = (t) =>
    ({ standard: "Standard", tyrannic_war: "Tyrannic War", pariah_nexus: "Pariah Nexus" }[t] ?? "Any crusade");
  const showInfo = (b) => openModal(b.name, el("div", { class: "agenda-info" },
    el("p", { class: "agenda-info-type" }, `${factionName(b.faction_id)} · ${crusadeName(b.crusade_type)}`),
    b.description ? el("p", {}, b.description) : null));

  pane.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Crusade Blessings"),
      state.isOrganizer
        ? el("button", {
            class: "btn btn-sm btn-primary", onclick: () => openBlessingModal(null),
          }, "+ Blessing")
        : null),
    el("p", { class: "muted" },
      "Blessings are picked before a battle by the team with fewer crusade points. They belong to the crusade, not to any one player."),
    rows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Name"), el("th", {}, "Army"), el("th", {}, "Crusade"), el("th", {}, ""))),
          el("tbody", {}, ...rows.map((b) => el("tr", {},
            el("td", { class: "td-lead" },
              el("span", { class: "res-name" }, b.name),
              b.description ? el("button", {
                class: "chip-info", type: "button", "aria-label": "Details",
                onclick: () => showInfo(b),
              }, "i") : null),
            el("td", {}, factionName(b.faction_id)),
            el("td", {}, crusadeName(b.crusade_type)),
            state.isOrganizer
              ? el("td", {}, el("button", {
                  class: "btn btn-sm btn-ghost", onclick: () => openBlessingModal(b),
                }, "Edit"))
              : null)))))
      : el("p", { class: "muted" }, "No blessings yet.")));
}

// Copied from the old Manage page: the blessing catalog editor.
function openBlessingModal(blessing) {
  const name = el("input", { class: "input", value: blessing?.name ?? "", placeholder: "Blessing name" });
  const desc = el("textarea", { class: "input", rows: 4 });
  desc.value = blessing?.description ?? "";
  const faction = el("select", { class: "select" },
    el("option", { value: "" }, "Any army"));
  db.select("factions", { order: "name" }).then((factions) => {
    for (const f of factions)
      faction.append(el("option", { value: f.id, selected: f.id === blessing?.faction_id }, f.name));
  });
  const crusade = el("select", { class: "select" },
    el("option", { value: "" }, "Any crusade"),
    el("option", { value: "standard", selected: blessing?.crusade_type === "standard" }, "Standard"),
    el("option", { value: "tyrannic_war", selected: blessing?.crusade_type === "tyrannic_war" }, "Tyrannic War"),
    el("option", { value: "pariah_nexus", selected: blessing?.crusade_type === "pariah_nexus" }, "Pariah Nexus"));
  const err = el("p", { class: "form-error", hidden: true });
  openModal(blessing ? "Edit blessing" : "New blessing", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Effect"), desc),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Army"), faction),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Crusade type"), crusade)),
    err,
    el("div", { class: "btn-row" },
      blessing ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!confirm("Delete this blessing? Battles that picked it keep their record, but it can no longer be chosen.")) return;
          try { await db.remove("blessings", { id: blessing.id }); closeModal(); toast("Blessing deleted", "ok"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
          catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const row = {
            name: name.value.trim(),
            description: desc.value.trim() || null,
            faction_id: faction.value || null,
            crusade_type: crusade.value || null,
          };
          try {
            if (blessing) await db.update("blessings", row, { id: blessing.id });
            else await db.insert("blessings", row);
            closeModal(); toast("Blessing saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, blessing ? "Save" : "Add"))));
}

// ---------------------------------------------------------- requisitions
async function requisitionsTab(pane) {
  const rows = await db.select("requisitions", { order: "name" });
  const showInfo = (r) => openModal(r.name, el("div", { class: "agenda-info" },
    el("p", { class: "agenda-info-type" }, `${r.type ?? "General"} · ${r.cost ?? 0} RP`),
    r.description ? el("p", {}, r.description) : null));

  pane.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Requisitions"),
      state.isOrganizer
        ? el("button", {
            class: "btn btn-sm btn-primary", onclick: () => openRequisitionModal(null),
          }, "+ Requisition")
        : null),
    el("p", { class: "muted" },
      "Requisitions are bought with requisition points, in the core rules. Every player starts each phase with a fresh allowance."),
    rows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Name"), el("th", {}, "Type"), el("th", {}, "Cost"), el("th", {}, ""))),
          el("tbody", {}, ...rows.map((r) => el("tr", {},
            el("td", { class: "td-lead" },
              el("span", { class: "res-name" }, r.name),
              r.description ? el("button", {
                class: "chip-info", type: "button", "aria-label": "Details",
                onclick: () => showInfo(r),
              }, "i") : null),
            el("td", {}, r.type ?? "General"),
            el("td", {}, `${r.cost ?? 0} RP`),
            state.isOrganizer
              ? el("td", {}, el("button", {
                  class: "btn btn-sm btn-ghost", onclick: () => openRequisitionModal(r),
                }, "Edit"))
              : null)))))
      : el("p", { class: "muted" }, "No requisitions yet.")));
}

function openRequisitionModal(req) {
  const name = el("input", { class: "input", value: req?.name ?? "", placeholder: "Requisition name" });
  const type = el("select", { class: "select" },
    el("option", { value: "General", selected: (req?.type ?? "General") === "General" }, "General"),
    el("option", { value: "Tyrannic War", selected: req?.type === "Tyrannic War" }, "Tyrannic War"),
    el("option", { value: "Faction", selected: req?.type === "Faction" }, "Faction"));
  const cost = el("input", { class: "input", type: "number", min: "0", value: req?.cost ?? 1 });
  const desc = el("textarea", { class: "input", rows: 4 });
  desc.value = req?.description ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal(req ? "Edit requisition" : "New requisition", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Type"), type),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Cost (RP)"), cost)),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Effect"), desc),
    err,
    el("div", { class: "btn-row" },
      req ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!confirm("Delete this requisition? Spends already recorded keep their record, but it can no longer be chosen.")) return;
          try { await db.remove("requisitions", { id: req.id }); closeModal(); toast("Requisition deleted", "ok"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
          catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const row = {
            name: name.value.trim(),
            type: type.value,
            cost: +cost.value || 0,
            description: desc.value.trim() || null,
          };
          try {
            if (req) await db.update("requisitions", row, { id: req.id });
            else await db.insert("requisitions", row);
            closeModal(); toast("Requisition saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, req ? "Save" : "Add"))));
}

// ------------------------------------------------------- crusade mechanics
async function mechanicsTab(pane) {
  const type = state.campaign?.scoring_type ?? "standard";
  const rows = await db.select("resource_rows", {
    eq: { crusade_type: type, tab: "mechanics" }, order: "name",
  });
  const typeName = ({ standard: "Standard", tyrannic_war: "Tyrannic War", pariah_nexus: "Pariah Nexus" }[type] ?? type);

  pane.append(el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, `${typeName} mechanics`)));

  if (type === "tyrannic_war") pane.append(tyrannicBlock());
  if (type === "pariah_nexus") pane.append(pariahBlock());

  pane.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "House rules and extra tables"),
      state.isLeader
        ? el("button", {
            class: "btn btn-sm btn-primary", onclick: () => openResourceModal(type, null),
          }, "+ Row")
        : null),
    rows.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "Name"), el("th", {}, "Detail"), el("th", {}, ""))),
          el("tbody", {}, ...rows.map((r) => el("tr", {},
            el("td", { class: "td-lead" },
              el("span", { class: "res-name" }, r.name),
              r.description ? el("button", {
                class: "chip-info", type: "button", "aria-label": "Details",
                onclick: () => openModal(r.name, el("div", { class: "agenda-info" },
                  el("p", {}, r.description))),
              }, "i") : null),
            el("td", {}, r.detail ?? ""),
            state.isLeader
              ? el("td", {}, el("button", {
                  class: "btn btn-sm btn-ghost", onclick: () => openResourceModal(type, r),
                }, "Edit"))
              : null)))))
      : el("p", { class: "muted" },
          state.isLeader
            ? "Nothing added yet. Use this table for house rules, custom charts or anything else this crusade needs."
            : "The crusade leader hasn't added any house rules yet.")));
}

// Tyrannic War: the veteran tally, in plain words. Units earn tally points
// for hunting the great beasts; enough points unlock a veteran upgrade path.
function tyrannicBlock() {
  return el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Tyrannic War Veterans"),
    el("div", { class: "agenda-info" },
      el("p", {},
        "In a Tyrannic War, every non-Tyranid unit keeps a Veteran Tally (shown on its unit card). Units earn tally points for fighting the Tyranid swarm's biggest creatures:"),
      el("ul", { class: "agenda-list" },
        el("li", {}, "+3 tally points when the unit destroys a Striding Behemoth unit"),
        el("li", {}, "+6 tally points when the unit destroys a Striding Behemoth that is also Titanic")),
      el("p", {},
        "At 10 or more tally points a unit can progress along one of its upgrade paths and gains a Tyrannic War Battle Honour, becoming a Tyrannic War Veteran. It gains the Tyrannic War Veteran keyword and the keyword of the path it chose, and unlocks that path's upgrades for the rest of the crusade."),
      el("p", {},
        "The tally is tracked per unit on the Order of Battle page, so record it after each battle against the swarm.")));
}

function pariahBlock() {
  return el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Pariah Nexus"),
    el("div", { class: "agenda-info" },
      el("p", {},
        "In the Pariah Nexus the alliances fight for control of necron tomb complexes. Each phase awards strategic points to the alliances that place highest, and the phase table on the Manage page records who won what.")));
}

function openResourceModal(crusadeType, row) {
  const name = el("input", { class: "input", value: row?.name ?? "", placeholder: "Row name" });
  const detail = el("input", { class: "input", value: row?.detail ?? "", placeholder: "Short detail shown in the table" });
  const desc = el("textarea", { class: "input", rows: 4 });
  desc.value = row?.description ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal(row ? "Edit row" : "Add row", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Detail"), detail),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Full description (shown in the info popup)"), desc),
    err,
    el("div", { class: "btn-row" },
      row ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!confirm("Delete this row?")) return;
          try { await db.remove("resource_rows", { id: row.id }); closeModal(); toast("Row deleted", "ok"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
          catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Delete") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const data = {
            name: name.value.trim(),
            detail: detail.value.trim() || null,
            description: desc.value.trim() || null,
          };
          try {
            if (row) await db.update("resource_rows", data, { id: row.id });
            else await db.insert("resource_rows", { ...data, crusade_type: crusadeType, tab: "mechanics" });
            closeModal(); toast("Row saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, row ? "Save" : "Add"))));
}
