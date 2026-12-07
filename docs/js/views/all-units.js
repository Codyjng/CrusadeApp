// All Units: every unit in the crusade, side by side. Read-only — players can
// browse, search and sort everything, but nothing here can be edited.
import { db } from "../db.js";
import { el } from "../ui.js";
import { state } from "../app.js";
import { rankFor, rankName } from "./oob.js";
import { openUnitModal } from "./unit-modal.js";

let allFilter = { search: "", active: "", force: "", sort: "" };
let allView = "cards";
try { allView = localStorage.getItem("crusade.allUnitsView") ?? "cards"; } catch {}

export async function render(content) {
  const forces = await db.select("forces", { eq: { campaign_id: state.campaignId }, order: "name" });
  if (!forces.length) {
    content.append(el("p", { class: "muted" }, "No forces in this crusade yet."));
    return;
  }
  const [factions, units, honors, scars] = await Promise.all([
    db.select("factions", { order: "name" }),
    db.select("units", { in: { force_id: forces.map((f) => f.id) } }),
    db.select("battle_honors"),
    db.select("battle_scars"),
  ]);
  const [honorLinks, scarLinks, rpLinks, requisitions] = await Promise.all([
    db.select("unit_battle_honors", { in: { unit_id: units.map((u) => u.id) } }),
    db.select("unit_battle_scars", { in: { unit_id: units.map((u) => u.id) } }),
    db.select("unit_requisitions", { in: { unit_id: units.map((u) => u.id) } }),
    db.select("requisitions"),
  ]);
  const honorById = Object.fromEntries(honors.map((h) => [h.id, h]));
  const scarById = Object.fromEntries(scars.map((s) => [s.id, s]));
  const vetReqIds = new Set(requisitions
    .filter((r) => (r.name ?? "").toUpperCase().includes("TYRANNIC WAR VETERAN"))
    .map((r) => r.id));
  const vetUnitIds = new Set(rpLinks
    .filter((l) => vetReqIds.has(l.requisition_id))
    .map((l) => l.unit_id));
  const forceById = Object.fromEntries(forces.map((f) => [f.id, f]));
  const factionName = (id) => factions.find((f) => f.id === id)?.name ?? "";

  const unitCp = (u) =>
    honorLinks.filter((l) => l.unit_id === u.id)
      .reduce((n, l) => n + ((u.is_titanic ? honorById[l.honor_id]?.crusade_points_titanic : honorById[l.honor_id]?.crusade_points) ?? 0), 0)
    + scarLinks.filter((l) => l.unit_id === u.id)
      .reduce((n, l) => n + ((u.is_titanic ? scarById[l.scar_id]?.crusade_points_titanic : scarById[l.scar_id]?.crusade_points) ?? 0), 0);

  // read-only card: no Active checkbox, no click-through to the edit modal,
  // and a tag naming the force the unit fights for
  const unitCard = (u) => {
    const hCount = honorLinks.filter((l) => l.unit_id === u.id).length;
    const sCount = scarLinks.filter((l) => l.unit_id === u.id).length;
    const ooa = (u.battles_played ?? 0) - (u.battles_survived ?? 0);
    const showTally = state.campaign?.scoring_type === "tyrannic_war";
    const showScars = state.campaign?.show_ooa_scars !== false;
    const force = forceById[u.force_id];
    const canEdit = state.isLeader || force?.player_id === state.me.id;
    const open = () => openUnitModal({ unit: u, force, readOnly: !canEdit });
    return el("div", { class: "unit-card", role: "button", tabindex: "0",
      onclick: open,
      onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } },
      el("div", { class: "unit-card-top" },
        el("span", { class: "unit-name" }, u.name),
        el("span", { class: "unit-pts" }, `${u.points ?? 0} pts`)),
      el("div", { class: "unit-xp" },
        el("span", { class: `rank rank-${rankFor(u.xp ?? 0)}` }, rankName(u.xp ?? 0)),
        el("span", { class: "xp-num" },
          `${u.xp ?? 0} XP · ${unitCp(u)} CP${showTally ? ` · tally ${u.tyrannic_war_vet_tally ?? 0}` : ""}`)),
      el("div", { class: "unit-badges" },
        el("span", { class: "tag tag-force" },
          `${force?.name ?? "Unknown force"}${force ? ` · ${factionName(force.faction_id)}` : ""}`),
        hCount ? el("span", { class: "tag tag-honor" }, `${hCount} honor${hCount > 1 ? "s" : ""}`) : null,
        showScars && sCount ? el("span", { class: "tag tag-scar" }, `${sCount} scar${sCount > 1 ? "s" : ""}`) : null,
        (u.units_destroyed_total ?? 0) > 0 ? el("span", { class: "tag tag-honor" }, `${u.units_destroyed_total} kill${u.units_destroyed_total > 1 ? "s" : ""}`) : null,
        vetUnitIds.has(u.id) ? el("span", { class: "tag tag-honor" }, "Tyrannic war veteran") : null,
        showScars && ooa > 0 ? el("span", { class: "tag tag-ooa" }, `${ooa}× out of action`) : null,
        u.is_destroyed ? el("span", { class: "tag tag-dead" }, "Destroyed") : null));
  };

  const unitList = (rows) => {
    const showScars = state.campaign?.show_ooa_scars !== false;
    return el("table", { class: "unit-table" },
      el("thead", {}, el("tr", {},
        el("th", {}, "Name"),
        el("th", {}, "Force"),
        el("th", {}, "XP"),
        el("th", {}, "CP"),
        el("th", {}, "Points"),
        el("th", {}, "Kills"),
        el("th", {}, "Honors"),
        showScars ? el("th", {}, "Scars") : null,
        el("th", {}, "Rank"),)),
      el("tbody", {}, ...rows.map((u) => {
        const hCount = honorLinks.filter((l) => l.unit_id === u.id).length;
        const sCount = scarLinks.filter((l) => l.unit_id === u.id).length;
        const ooa = (u.battles_played ?? 0) - (u.battles_survived ?? 0);
        const force = forceById[u.force_id];
        const status = rankName(u.xp ?? 0)
          + (showScars && ooa > 0 && !u.is_destroyed ? ` · ${ooa}× OOA` : "");
        const canEdit = state.isLeader || force?.player_id === state.me.id;
        const open = () => openUnitModal({ unit: u, force, readOnly: !canEdit });
        return el("tr", { class: "unit-row-click", role: "button", tabindex: "0",
          onclick: open,
          onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } },
          el("td", { class: "unit-table-name" }, u.name),
          el("td", {}, force?.name ?? ""),
          el("td", {}, String(u.xp ?? 0)),
          el("td", {}, String(unitCp(u))),
          el("td", {}, String(u.points ?? 0)),
          el("td", {}, String(u.units_destroyed_total ?? 0)),
          el("td", {}, String(hCount)),
          showScars ? el("td", {}, String(sCount)) : null,
          el("td", { class: u.is_destroyed ? "unit-table-dead" : "" }, status));
      })));
  };

  const cardsBtn = el("button", {
    class: `view-btn${allView === "cards" ? " active" : ""}`,
    onclick: () => setView("cards"),
  }, "Cards");
  const listBtn = el("button", {
    class: `view-btn${allView === "list" ? " active" : ""}`,
    onclick: () => setView("list"),
  }, "List");
  const viewToggle = el("div", { class: "view-toggle" }, cardsBtn, listBtn);

  const unitSearch = el("input", { class: "input input-sm units-search", type: "search",
    placeholder: "Search units", value: allFilter.search,
    oninput: (e) => { allFilter.search = e.target.value; rebuildGrid(); } });
  const activeSel = el("select", { class: "select select-sm", "aria-label": "Filter by status",
    onchange: (e) => { allFilter.active = e.target.value; rebuildGrid(); } },
    el("option", { value: "" }, "All"),
    el("option", { value: "active", selected: allFilter.active === "active" }, "Active"),
    el("option", { value: "reserve", selected: allFilter.active === "reserve" }, "Reserve"));
  const forceSel = el("select", { class: "select select-sm", "aria-label": "Filter by order of battle",
    onchange: (e) => { allFilter.force = e.target.value; rebuildGrid(); } },
    el("option", { value: "" }, "All forces"),
    ...forces.map((f) => el("option", { value: f.id, selected: allFilter.force === f.id }, f.name)));
  const sortSel = el("select", { class: "select select-sm", "aria-label": "Sort units",
    onchange: (e) => { allFilter.sort = e.target.value; rebuildGrid(); } },
    el("option", { value: "", selected: !allFilter.sort }, "Name (A-Z)"),
    el("option", { value: "name-desc", selected: allFilter.sort === "name-desc" }, "Name (Z-A)"),
    el("option", { value: "points-desc", selected: allFilter.sort === "points-desc" }, "Points ↓"),
    el("option", { value: "points-asc", selected: allFilter.sort === "points-asc" }, "Points ↑"),
    el("option", { value: "xp-desc", selected: allFilter.sort === "xp-desc" }, "XP ↓"),
    el("option", { value: "xp-asc", selected: allFilter.sort === "xp-asc" }, "XP ↑"),
    el("option", { value: "cp-desc", selected: allFilter.sort === "cp-desc" }, "Crusade pts ↓"),
    el("option", { value: "cp-asc", selected: allFilter.sort === "cp-asc" }, "Crusade pts ↑"));
  const clearBtn = el("button", { class: "btn btn-sm btn-ghost", hidden: true,
    onclick: () => {
      allFilter = { search: "", active: "", force: "", sort: "" };
      unitSearch.value = ""; activeSel.value = ""; forceSel.value = ""; sortSel.value = "";
      rebuildGrid();
    },
  }, "Clear filters");
  const countLabel = el("span", { class: "units-count" });
  const toolbar = el("div", { class: "units-toolbar" },
    unitSearch, activeSel, forceSel, sortSel, clearBtn, countLabel, viewToggle);

  const grid = el("div", { class: "unit-grid" });
  const setView = (v) => {
    allView = v;
    try { localStorage.setItem("crusade.allUnitsView", v); } catch {}
    cardsBtn.classList.toggle("active", v === "cards");
    listBtn.classList.toggle("active", v === "list");
    rebuildGrid();
  };
  const rebuildGrid = () => {
    let shown = units;
    if (allFilter.search) {
      const q = allFilter.search.toLowerCase();
      shown = shown.filter((u) => [
        u.name, u.enhancements, u.unit_composition, u.notes,
        forceById[u.force_id]?.name, u.points, u.xp,
      ].some((v) => String(v ?? "").toLowerCase().includes(q)));
    }
    if (allFilter.active === "active") shown = shown.filter((u) => u.is_active);
    if (allFilter.active === "reserve") shown = shown.filter((u) => !u.is_active);
    if (allFilter.force) shown = shown.filter((u) => u.force_id === allFilter.force);
    if (allFilter.sort) {
      const [field, d] = allFilter.sort.split("-");
      const m = d === "asc" ? 1 : -1;
      if (field === "points") shown = [...shown].sort((a, b) => m * ((a.points ?? 0) - (b.points ?? 0)));
      else if (field === "xp") shown = [...shown].sort((a, b) => m * ((a.xp ?? 0) - (b.xp ?? 0)));
      else if (field === "cp") shown = [...shown].sort((a, b) => m * (unitCp(a) - unitCp(b)));
      else shown = [...shown].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
    } else shown = [...shown].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
    clearBtn.hidden = !allFilter.search && !allFilter.active && !allFilter.force && !allFilter.sort;
    countLabel.textContent = `${shown.length} of ${units.length}`;
    grid.replaceChildren();
    if (!shown.length)
      grid.append(el("p", { class: "muted" }, "No units match the current filters."));
    else {
      grid.append(el("div", { class: "unit-role-head" },
        el("h3", { class: "unit-role" }, "Units")));
      grid.append(allView === "list"
        ? unitList(shown)
        : el("div", { class: "unit-cards" },
            ...shown.map((u) => unitCard(u))));
    }
  };

  content.append(el("div", { class: "force-bar" },
    el("div", {},
      el("h1", { class: "page-title" }, "All Units"),
      el("p", { class: "muted" },
        `${forces.length} force${forces.length > 1 ? "s" : ""} · read-only view of every unit in the crusade`))));
  if (units.length) {
    content.append(toolbar);
    content.append(grid);
    rebuildGrid();
  } else {
    content.append(el("p", { class: "muted" }, "No units recorded in this crusade yet."));
  }
}
