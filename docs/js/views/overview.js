// Crusade Overview: story, standings, and the crusade's shared resources
// (blessings, requisitions, and the special mechanics of this crusade type).
import { db } from "../db.js";
import { el, openModal, closeModal, toast, confirmDelete } from "../ui.js";
import { state } from "../app.js";
import * as story from "./story.js";
import * as standings from "./standings.js";
import * as allUnits from "./all-units.js";

const TABS = [
  ["story", "Story"],
  ["standings", "Standings"],
  ["all_units", "All Units"],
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
  const camp = state.campaign ?? {};
  const rulesLinks = el("div", { class: "rules-links" },
    el("p", { class: "muted" }, "Core Crusade Rules: ",
      el("a", { href: "https://wahapedia.ru/wh40k10ed/the-rules/crusade-rules/", target: "_blank", rel: "noopener" },
        "https://wahapedia.ru/wh40k10ed/the-rules/crusade-rules/")),
    camp.rules_url
      ? el("p", { class: "muted" },
          `${camp.rules_label ?? "Crusade Campaign Rules"}: `,
          el("a", { href: camp.rules_url, target: "_blank", rel: "noopener" }, camp.rules_url),
          state.isLeader
            ? el("button", {
                class: "btn btn-sm btn-ghost rules-edit", type: "button",
                onclick: () => openRulesModal(),
              }, "Edit")
            : null)
      : null);
  content.append(el("h1", { class: "page-title" }, "Crusade Overview"), rulesLinks, bar, pane);

  if (tab === "story") await story.render(pane);
  else if (tab === "standings") await standings.render(pane);
  else if (tab === "all_units") await allUnits.render(pane);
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
          if (!(await confirmDelete("Delete this blessing? Battles that picked it keep their record, but it can no longer be chosen."))) return;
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
  const factions = await db.select("factions", { order: "name" });
  const factionName = new Map(factions.map((f) => [f.id, f.name]));
  const typeLabel = (r) =>
    r.type === "Faction" && r.faction_id
      ? factionName.get(r.faction_id) ?? "Faction"
      : r.type ?? "General";
  const showInfo = (r) => openModal(r.name, el("div", { class: "agenda-info" },
    el("p", { class: "agenda-info-type" }, `${typeLabel(r)} · ${r.cost ?? 0} RP`),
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
            el("td", {}, typeLabel(r)),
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
  const faction = el("select", { class: "select" },
    el("option", { value: "" }, "No faction"));
  db.select("factions", { order: "name" }).then((factions) => {
    for (const f of factions)
      faction.append(el("option", { value: f.id, selected: f.id === req?.faction_id }, f.name));
  });
  const factionWrap = el("label", { class: "field", hidden: (req?.type ?? "General") !== "Faction" },
    el("span", { class: "field-label" }, "Faction"), faction);
  type.addEventListener("change", () => { factionWrap.hidden = type.value !== "Faction"; });
  const cost = el("input", { class: "input", type: "number", min: "0", value: req?.cost ?? 1 });
  const desc = el("textarea", { class: "input", rows: 4 });
  desc.value = req?.description ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal(req ? "Edit requisition" : "New requisition", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
    el("div", { class: "grid-2" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Type"), type),
      el("label", { class: "field" }, el("span", { class: "field-label" }, "Cost (RP)"), cost)),
    factionWrap,
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Effect"), desc),
    err,
    el("div", { class: "btn-row" },
      req ? el("button", {
        class: "btn btn-danger", onclick: async () => {
          if (!(await confirmDelete("Delete this requisition? Spends already recorded keep their record, but it can no longer be chosen."))) return;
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
            faction_id: type.value === "Faction" ? (faction.value || null) : null,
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
function openRulesModal() {
  const camp = state.campaign ?? {};
  const label = el("input", { class: "input", value: camp.rules_label ?? "Crusade Campaign Rules" });
  const url = el("input", { class: "input", value: camp.rules_url ?? "", placeholder: "https://..." });
  const err = el("p", { class: "form-error", hidden: true });
  const save = async () => {
    err.hidden = true;
    const row = {
      rules_label: label.value.trim() || "Crusade Campaign Rules",
      rules_url: url.value.trim() || null,
    };
    try {
      await db.update("campaigns", row, { id: state.campaignId });
      state.campaign = { ...state.campaign, ...row };
      const i = state.campaigns.findIndex((c) => c.id === state.campaignId);
      if (i >= 0) state.campaigns[i] = { ...state.campaigns[i], ...row };
      closeModal();
      toast("Rules link saved", "ok");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } catch (e) { err.textContent = e.message ?? "Could not save"; err.hidden = false; }
  };
  openModal("Campaign rules link", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Label"), label),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "URL (leave empty to hide the link)"), url),
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", { class: "btn btn-primary", onclick: save }, "Save"))));
}

function openScoringModal() {
  const ta = el("textarea", { class: "input", rows: 12 });
  ta.value = state.campaign?.scoring_content ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  const save = async () => {
    err.hidden = true;
    const row = { scoring_content: ta.value.trim() || null };
    try {
      await db.update("campaigns", row, { id: state.campaignId });
      state.campaign = { ...state.campaign, ...row };
      const i = state.campaigns.findIndex((c) => c.id === state.campaignId);
      if (i >= 0) state.campaigns[i] = { ...state.campaigns[i], ...row };
      closeModal();
      toast("Scoring notes saved", "ok");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } catch (e) { err.textContent = e.message ?? "Could not save"; err.hidden = false; }
  };
  openModal("Scoring notes", el("div", {},
    el("p", { class: "muted" }, "Separate paragraphs with a blank line."),
    ta, err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", { class: "btn btn-primary", onclick: save }, "Save"))));
}

async function mechanicsTab(pane) {
  const type = state.campaign?.scoring_type ?? "standard";
  const rows = await db.select("resource_rows", {
    eq: { crusade_type: type, tab: "mechanics" }, order: "name",
  });
  const typeName = ({ standard: "Standard", tyrannic_war: "Tyrannic War", pariah_nexus: "Pariah Nexus" }[type] ?? type);

  // Scoring notes saved on the campaign itself (leader-editable)
  const paras = (state.campaign?.scoring_content ?? "")
    .split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  pane.append(el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Scoring"),
      state.isLeader
        ? el("button", {
            class: "btn btn-sm btn-ghost", onclick: () => openScoringModal(),
          }, "Edit")
        : null),
    paras.length
      ? el("div", { class: "scoring-content" }, ...paras.map((p) => el("p", {}, p)))
      : el("p", { class: "muted" },
          state.isLeader
            ? "No scoring notes yet."
            : "The crusade leader hasn't added scoring notes yet.")));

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

const MONSTER_HUNTERS = [
  ["Start", "Giantslayers", "Re-roll Hit rolls of 1 when making attacks against MONSTER or VEHICLE units."],
  ["Branch A", "Painful Lessons", "Attacks made by MONSTER or VEHICLE models against this unit have their Armour Penetration worsened by 1."],
  ["Branch A", "Hamstringing Attacks", "After this unit shoots and a MONSTER or VEHICLE unit loses wounds, that unit suffers -2\" Move and -2 to its Charge rolls until the start of your next Shooting phase."],
  ["Branch B", "Indomitable Defiance", "While within Engagement Range of enemy MONSTER or VEHICLE models, this unit automatically passes Battle-shock and Leadership tests."],
  ["Branch B", "Nimble Defence", "Models in this unit have Feel No Pain 5+ against attacks made by MONSTER or VEHICLE units."],
  ["End", "Titans' Bane", "Weapons equipped by models in this unit have the ANTI-MONSTER 4+ and ANTI-VEHICLE 4+ abilities."],
];
const STRIDING_BEHEMOTHS = [
  ["Start", "Thunderous Blows", "Each time a model in this unit destroys an enemy unit, subtract 2 from that unit's Out of Action test for this battle."],
  ["Path 1", "Monstrous Presence (Aura)", "Enemy units within Engagement Range suffer -1 Leadership, and cannot use the Insane Bravery stratagem when they take a Battle-shock test."],
  ["Fork 1A", "Unstoppable Advance", "Models can move horizontally through models and terrain features on any move, and take no Desperate Escape test when Falling Back through them."],
  ["Fork 1B", "Massive Stomp", "Before fighting, the unit can stomp: pick one enemy unit (not MONSTER or VEHICLE) within Engagement Range and roll a D6 - 2-5 deals D3 mortal wounds, a 6 deals 3."],
  ["Path 2", "Indomitable Stature", "Ranged attacks with Strength greater than this unit's Toughness suffer -1 to their Wound rolls."],
  ["Fork 2A", "Predatory Senses", "Re-roll Hit rolls of 1 for this unit's ranged attacks."],
  ["Fork 2B", "Sweeping Blow", "This unit's melee attacks deal 1 mortal wound on a Critical Wound, in addition to normal damage."],
  ["Path 3", "Prey Taker", "Add 1 to Advance and Charge rolls made for this unit."],
  ["Fork 3A", "Shocking Celerity", "This unit has the Fights First ability."],
  ["Fork 3B", "Gargantuan Rage", "This unit's melee weapons have the SUSTAINED HITS 1 ability."],
];
function pathTable(rows) {
  return el("div", { class: "table-wrap" }, el("table", { class: "table" },
    el("thead", {}, el("tr", {},
      el("th", {}, "Step"), el("th", {}, "Battle Honour"), el("th", {}, "Effect"))),
    el("tbody", {}, ...rows.map(([step, name, effect]) => el("tr", {},
      el("td", {}, step), el("td", { class: "td-lead" }, name), el("td", {}, effect))))));
}

// Tyrannic War: the veteran tally, in plain words. Units earn tally points
// for hunting the great beasts; enough points unlock a veteran upgrade path.
function tyrannicBlock() {
  return el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Tyrannic War Veterans"),
    el("div", { class: "agenda-info" },
      el("p", {},
        "The Tyrannic War Veteran requisition costs 1 RP and is bought for a single unit that is Blooded or higher. The unit gains a keyword, the starting Battle Honour of the path it chose, and a Veteran Tally:"),
      el("ul", { class: "agenda-list" },
        el("li", {}, "Monster Hunters - an INFANTRY or MOUNTED unit. It gains the MONSTER HUNTERS keyword and starts with the Giantslayers honour."),
        el("li", {}, "Striding Behemoths - a MONSTER or VEHICLE unit. It gains the STRIDING BEHEMOTHS keyword and starts with the Thunderous Blows honour.")),
      el("p", {}, "After each battle the unit adds to its tally:"),
      el("ul", { class: "agenda-list" },
        el("li", {}, "+1 for each enemy unit it destroyed in the battle"),
        el("li", {}, "+3 instead of 1 if the destroyed unit was a Striding Behemoth"),
        el("li", {}, "+6 instead of 3 if that unit was also Titanic")),
      el("p", {},
        "When the tally reaches 10 or more, reset it to 0 and the unit gains the next Battle Honour connected to the ones it already has, following its path below. It keeps every honour it earns for the rest of the crusade, and the tally is tracked per unit on its Order of Battle card.")),
    el("h3", { class: "path-title" }, "Monster Hunters upgrade path (INFANTRY / MOUNTED)"),
    pathTable(MONSTER_HUNTERS),
    el("h3", { class: "path-title" }, "Striding Behemoths upgrade path (MONSTER / VEHICLE)"),
    pathTable(STRIDING_BEHEMOTHS));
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
          if (!(await confirmDelete("Delete this row?"))) return;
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
