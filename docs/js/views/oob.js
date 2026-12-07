// Homepage: battle queue, new-battle card, and my Order of Battle.
import { db } from "../db.js";
import { el, $, esc, toast, fmtDate, openModal, closeModal, stepperControl } from "../ui.js";
import { state, selectCampaign } from "../app.js";
import { openBattleModal } from "./battle-modal.js";
import { openUnitModal } from "./unit-modal.js";
import { openCopyUnits } from "./copy-units.js";
import { ensureFactionTracking, loadCurrencies, AM_LOGISTICS, amLogTag } from "./faction-setup.js";

// Units section view: "cards" or "list", remembered per browser
let unitView = "cards";
try { unitView = localStorage.getItem("crusade.unitView") ?? "cards"; } catch {}

// units filter/sort state, shared by the card and list views; reset when
// the user leaves the Order of Battle page
let unitFilter = { search: "", active: "", sort: "" };
window.addEventListener("hashchange", () => {
  if (!location.hash.startsWith("#/oob")) unitFilter = { search: "", active: "", sort: "" };
});

// the [▾] menu beside "+ New unit"; any click outside it closes it
let openSplitMenu = null;
document.addEventListener("click", (e) => {
  if (openSplitMenu && !e.target.closest(".split-btn")) {
    openSplitMenu.hidden = true;
    openSplitMenu = null;
  }
});

export async function render(content) {
  if (!state.campaignId) {
    content.append(el("div", { class: "empty" },
      el("h3", {}, "No crusade selected"),
      el("p", {}, state.isOrganizer
        ? "Create a crusade under Manage to get started."
        : "Ask your crusade leader to add you to a crusade.")));
    return;
  }
  const myForces = await db.select("forces", {
    eq: { campaign_id: state.campaignId, player_id: state.me.id }, order: "name",
  });
  const myForceIds = myForces.map((f) => f.id);
  // leaders can load another player's force via the Leader tools selector
  const reviewing = state.reviewing?.campaignId === state.campaignId ? state.reviewing : null;

  // Leader tools: collapsible leader-only section at the top of the page;
  // more order-of-battle management tools can live here later
  if (state.isLeader) {
    const [allForces, allPlayers, allFactions] = await Promise.all([
      db.select("forces", { eq: { campaign_id: state.campaignId }, order: "name" }),
      db.select("players", { order: "name" }),
      db.select("factions", { order: "name" }),
    ]);
    const [allUnits, allTrackers, allCurrencies, allHonors, allScars] = await Promise.all([
      db.select("units", { in: { force_id: allForces.map((f) => f.id) } }),
      db.select("faction_goal_trackers", { in: { force_id: allForces.map((f) => f.id) } }),
      db.select("goal_currencies"),
      db.select("battle_honors"),
      db.select("battle_scars"),
    ]);
    const [allHonorLinks, allScarLinks] = await Promise.all([
      db.select("unit_battle_honors", { in: { unit_id: allUnits.map((u) => u.id) } }),
      db.select("unit_battle_scars", { in: { unit_id: allUnits.map((u) => u.id) } }),
    ]);
    const playerById = Object.fromEntries(allPlayers.map((p) => [p.id, p]));
    const factionById = Object.fromEntries(allFactions.map((f) => [f.id, f]));
    const caret = el("span", { class: "tau-caret" }, "▸");
    const toolsBody = el("div", { class: "leader-tools-body", hidden: true },
      el("p", { class: "muted" },
        "Pick an order of battle to open it. You can review and edit everything as usual; use Back to my forces to return to your own."),
      el("select", {
        class: "select",
        "aria-label": "Review an order of battle",
        onchange: (e) => {
          const f = allForces.find((x) => x.id === e.target.value);
          if (!f) return;
          state.reviewing = {
            forceId: f.id, campaignId: state.campaignId, forceName: f.name,
            playerName: playerById[f.player_id]?.name ?? "Unknown player",
          };
          window.dispatchEvent(new HashChangeEvent("hashchange"));
        },
      },
        el("option", { value: "" }, "Review an order of battle…"),
        ...allForces.map((f) => el("option", { value: f.id },
          `${f.name} — ${playerById[f.player_id]?.name ?? "Unknown player"} · ${factionById[f.faction_id]?.name ?? "No faction"}`))));
    // every order of battle in the crusade at a glance
    const honorMap = Object.fromEntries(allHonors.map((h) => [h.id, h]));
    const scarMap = Object.fromEntries(allScars.map((s) => [s.id, s]));
    const honorsByUnit = {};
    for (const l of allHonorLinks) (honorsByUnit[l.unit_id] ??= []).push(l);
    const scarsByUnit = {};
    for (const l of allScarLinks) (scarsByUnit[l.unit_id] ??= []).push(l);
    const cpOf = (u) => {
      const hCp = (honorsByUnit[u.id] ?? []).reduce((n, l) => n + ((u.is_titanic ? honorMap[l.honor_id]?.crusade_points_titanic : honorMap[l.honor_id]?.crusade_points) ?? 0), 0);
      const sCp = (scarsByUnit[u.id] ?? []).reduce((n, l) => n + ((u.is_titanic ? scarMap[l.scar_id]?.crusade_points_titanic : scarMap[l.scar_id]?.crusade_points) ?? 0), 0);
      return hCp + sCp;
    };
    const unitsByForce = {};
    for (const u of allUnits) (unitsByForce[u.force_id] ??= []).push(u);
    const trackerByForce = Object.fromEntries(allTrackers.map((t) => [t.force_id, t]));
    const currByTracker = {};
    for (const c of allCurrencies) (currByTracker[c.tracker_id] ??= []).push(c);
    const reviewForce = (f) => {
      state.reviewing = {
        forceId: f.id, campaignId: state.campaignId, forceName: f.name,
        playerName: playerById[f.player_id]?.name ?? "Unknown player",
      };
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    };
    toolsBody.append(el("div", { class: "table-wrap leader-oob-table-wrap" },
      el("table", { class: "table" },
        el("thead", {}, el("tr", {},
          el("th", {}, "Player"), el("th", {}, "Faction"), el("th", {}, "Faction currencies"),
          el("th", {}, "RP"), el("th", {}, "Crusade pts"), el("th", {}, "Supply"), el("th", {}, ""))),
        el("tbody", {},
          ...[...allForces]
            .sort((a, b) => (playerById[a.player_id]?.name ?? "").localeCompare(playerById[b.player_id]?.name ?? ""))
            .map((f) => {
              const cur = trackerByForce[f.id] ? (currByTracker[trackerByForce[f.id].id] ?? []) : [];
              const active = (unitsByForce[f.id] ?? []).filter((u) => u.is_active !== false);
              return el("tr", {},
                el("td", { class: "td-lead" }, playerById[f.player_id]?.name ?? "Unknown player"),
                el("td", {}, factionById[f.faction_id]?.name ?? "No faction"),
                el("td", {}, cur.length ? cur.map((c) => `${c.name} ${Math.round(+c.value ?? 0)}`).join(", ") : "—"),
                el("td", {}, `${f.requisition_points ?? 0}`),
                el("td", {}, `${active.reduce((n, u) => n + cpOf(u), 0)}`),
                el("td", {}, `${active.reduce((n, u) => n + (u.points ?? 0), 0)} / ${f.supply_limit ?? 0}`),
                el("td", {},
                  el("button", {
                    class: "btn-link agenda-info-link", type: "button",
                    onclick: () => reviewForce(f),
                  }, "review")));
            })))));
    content.append(el("section", { class: "manage-block leader-tools" },
      el("button", {
        class: "leader-tools-head",
        onclick: () => { toolsBody.hidden = !toolsBody.hidden; caret.textContent = toolsBody.hidden ? "▸" : "▾"; },
      }, caret, el("span", { class: "leader-tools-title" }, "Leader tools")),
      toolsBody));
  }

  // battles: everything one of my forces takes part in, split by the pills
  // into Pending (no result recorded yet) and Played (result recorded), so
  // XP and agenda updates have one place to look things up
  let pending = [], played = [];
  if (myForceIds.length) {
    const parts = await db.select("battle_participants", { in: { force_id: myForceIds } });
    const byBattle = {};
    for (const p of parts) (byBattle[p.battle_id] ??= []).push(p);
    const ids = Object.keys(byBattle);
    if (ids.length) {
      const bs = await db.select("battles", { in: { id: ids }, order: "battle_date" });
      const phases = await db.select("campaign_phases", { eq: { campaign_id: state.campaignId } });
      const phaseById = Object.fromEntries(phases.map((p) => [p.id, p]));
      for (const b of bs) {
        const mine = byBattle[b.id] ?? [];
        const result = mine.find((p) => p.result)?.result ?? null;
        const entry = { battle: b, phase: phaseById[b.campaign_phase_id], result };
        (result ? played : pending).push(entry);
      }
    }
  }

  let oobBattleView = "pending";
  try { oobBattleView = localStorage.getItem("crusade.oobBattleView") ?? "pending"; } catch {}
  const setBattleView = (v) => {
    oobBattleView = v;
    try { localStorage.setItem("crusade.oobBattleView", v); } catch {}
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  const list = oobBattleView === "played" ? played : pending;

  if (!reviewing) content.append(el("section", { class: "queue" },
    el("div", { class: "queue-head" },
      el("h2", { class: "section-title" }, "Battles"),
      el("div", { class: "view-toggle" },
        el("button", {
          class: `view-btn${oobBattleView === "pending" ? " active" : ""}`,
          onclick: () => setBattleView("pending"),
        }, "Pending"),
        el("button", {
          class: `view-btn${oobBattleView === "played" ? " active" : ""}`,
          onclick: () => setBattleView("played"),
        }, "Played")),
      el("button", {
        class: "btn btn-primary",
        onclick: () => openBattleModal({ mode: myForces.length ? "player" : "leader" }),
      }, "+ New battle")),
    list.length === 0
      ? el("p", { class: "muted" },
          oobBattleView === "played" ? "No played battles yet." : "No battles waiting for you.")
      : el("div", { class: "queue-list" },
          ...list.map(({ battle, phase, result }) =>
            el("button", {
              class: "queue-item",
              onclick: () => openBattleModal({ mode: "edit", battleId: battle.id }),
            },
              el("span", { class: "queue-name" }, battle.name || "Unnamed battle"),
              el("span", { class: "queue-meta" },
                `${battle.table_size ?? "\u2014"}${phase ? ` \u00b7 ${phase.name}` : ""}${battle.battle_date ? ` \u00b7 ${fmtDate(battle.battle_date)}` : ""}`),
              result
                ? el("span", { class: `tag ${result === "win" ? "tag-won" : result === "draw" ? "tag-drawn" : "tag-lost"}` },
                    result === "win" ? "Won" : result === "draw" ? "Draw" : "Loss")
                : el("span", { class: "tag tag-queued" }, "To play")))),
    el("div", { class: "queue-new" },
      el("button", {
        class: "new-battle-card",
        onclick: () => openBattleModal({ mode: myForces.length ? "player" : "leader" }),
      },
        el("span", { class: "new-battle-plus" }, "+"),
        el("span", {}, "New battle")))));

  // ---- order of battle ----
  if (myForces.length === 0 && !reviewing) {
    content.append(el("div", { class: "empty" },
      el("h3", {}, "No Order of Battle yet"),
      el("p", {}, "Create your force for this crusade to start recording units."),
      el("button", { class: "btn btn-primary", onclick: () => openForceModal() }, "Create force")));
    return;
  }
  const forceId = reviewing
    ? reviewing.forceId
    : sessionStorage.getItem("crusade.force") &&
      myForces.some((f) => f.id === sessionStorage.getItem("crusade.force"))
      ? sessionStorage.getItem("crusade.force")
      : myForces[0].id;

  const units = await db.select("units", { eq: { force_id: forceId }, order: "name" });
  const [honors, scars, honorLinks, scarLinks, factions, myParts, rpLinks, requisitions, rpSpends, goalTrackers] = await Promise.all([
    db.select("battle_honors"),
    db.select("battle_scars"),
    db.select("unit_battle_honors", { in: { unit_id: units.map((u) => u.id) } }),
    db.select("unit_battle_scars", { in: { unit_id: units.map((u) => u.id) } }),
    db.select("factions"),
    db.select("battle_participants", { eq: { force_id: forceId } }),
    db.select("unit_requisitions", { in: { unit_id: units.map((u) => u.id) } }),
    db.select("requisitions", { order: "name" }),
    db.select("requisition_spends", { eq: { force_id: forceId }, order: "spent_on" }),
    db.select("faction_goal_trackers", { eq: { force_id: forceId } }),
  ]);
  const force = reviewing
    ? (await db.select("forces", { eq: { id: forceId } }))[0]
    : myForces.find((f) => f.id === forceId);
  const faction = factions.find((f) => f.id === force.faction_id);
  const honorById = Object.fromEntries(honors.map((h) => [h.id, h]));
  const scarById = Object.fromEntries(scars.map((s) => [s.id, s]));
  if (!reviewing) sessionStorage.setItem("crusade.force", forceId);

  if (reviewing) {
    content.append(el("div", { class: "review-banner" },
      el("span", { class: "review-banner-text" },
        `Reviewing: ${force.name} — ${reviewing.playerName}`),
      el("button", {
        class: "btn btn-sm",
        onclick: () => {
          state.reviewing = null;
          window.dispatchEvent(new HashChangeEvent("hashchange"));
        },
      }, "Back to my forces")));
  }

  const forceBar = el("div", { class: "force-bar" },
    el("div", {},
      el("h1", { class: "page-title" }, force.name),
      el("p", { class: "muted" }, faction?.name ?? "")),
    el("div", { class: "btn-row" },
      !reviewing && myForces.length > 1
        ? el("select", {
            class: "select",
            "aria-label": "Select force",
            onchange: (e) => render(content),
          }, ...myForces.map((f) => el("option", { value: f.id, selected: f.id === forceId }, f.name)))
        : null,
      el("button", { class: "btn", onclick: () => openForceModal(force) }, "Edit force")));
  content.append(forceBar);

  if (force.description)
    content.append(el("p", { class: "force-desc" }, force.description));

  // force rollups: crusade points = honor CP − scar CP (titanic units use the
  // titanic values), active units only
  const unitCp = (u) => {
    const hCp = honorLinks.filter((l) => l.unit_id === u.id)
      .reduce((n, l) => n + ((u.is_titanic ? honorById[l.honor_id]?.crusade_points_titanic : honorById[l.honor_id]?.crusade_points) ?? 0), 0);
    const sCp = scarLinks.filter((l) => l.unit_id === u.id)
      .reduce((n, l) => n + ((u.is_titanic ? scarById[l.scar_id]?.crusade_points_titanic : scarById[l.scar_id]?.crusade_points) ?? 0), 0);
    return hCp + sCp;
  };
  const activeUnits = units.filter((u) => u.is_active !== false);
  const rosterPoints = units.reduce((n, u) => n + (u.points ?? 0), 0);
  const activePoints = activeUnits.reduce((n, u) => n + (u.points ?? 0), 0);
  const crusadePoints = activeUnits.reduce((n, u) => n + unitCp(u), 0);
  // battles won / played come from this force's battle results, not a stored counter
  const battlesWon = myParts.filter((p) => p.result === "win").length;
  const battlesPlayed = myParts.filter((p) => p.result).length;
  const statCard = (num, label) => el("div", { class: "stat-card" },
    el("span", { class: "stat-num" }, String(num)),
    el("span", { class: "stat-label" }, label));

  // supply limit: pencil on the card opens a direct edit, no need for Edit force
  const PENCIL_ICON = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>';
  const openSupplyEdit = () => {
    const input = el("input", { class: "input", type: "number", value: force.supply_limit ?? 1000 });
    openModal("Edit supply limit", el("div", {},
      el("p", { class: "muted" }, `Roster points (all units): ${rosterPoints}. Active units: ${activePoints}.`),
      el("label", { class: "field" },
        el("span", { class: "field-label" }, "Supply limit"),
        input),
      el("div", { class: "btn-row" },
        el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
        el("button", {
          class: "btn btn-primary",
          onclick: async () => {
            try {
              await db.update("forces", { supply_limit: +input.value || 0 }, { id: force.id });
              closeModal();
              toast("Supply limit updated", "ok");
              rerender();
            } catch (e) { toast(e.message, "err"); }
          },
        }, "Save"))));
  };
  const supplyCard = statCard(`${rosterPoints} / ${force.supply_limit ?? 0}`, "Supply used / limit");
  supplyCard.append(el("button", {
    class: "icon-btn stat-pencil", type: "button", "aria-label": "Edit supply limit",
    onclick: (e) => { e.stopPropagation(); openSupplyEdit(); },
  }));
  supplyCard.querySelector(".stat-pencil").innerHTML = PENCIL_ICON;
  // requisition points: click the card for every RP purchase this force has made
  const openRpHistory = () => {
    const reqById = Object.fromEntries(requisitions.map((r) => [r.id, r]));
    const unitById = Object.fromEntries(units.map((u) => [u.id, u]));
    const onUnits = rpLinks.map((l) => ({
      name: reqById[l.requisition_id]?.name ?? "Unknown requisition",
      detail: unitById[l.unit_id]?.name ?? "Unknown unit",
      date: l.purchased_on,
    })).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
    const spends = rpSpends.map((s) => ({
      name: reqById[s.requisition_id]?.name ?? "Unknown requisition",
      detail: `${s.amount ?? 1} RP${s.note ? ` · ${s.note}` : ""}`,
      date: s.spent_on,
    }));
    openModal("Requisition points", el("div", { class: "rp-history" },
      el("p", { class: "rp-balance" },
        el("strong", {}, `${force.requisition_points ?? 0} RP`), " current balance"),
      el("h3", { class: "form-section" }, "On units"),
      onUnits.length
        ? el("ul", { class: "rp-list" },
            ...onUnits.map((r) => el("li", {},
              el("span", { class: "rp-name" }, r.name),
              el("span", { class: "rp-detail" },
                [r.detail, r.date ? fmtDate(r.date) : ""].filter(Boolean).join(" · ") || "—"))))
        : el("p", { class: "muted" }, "No requisitions attached to units yet."),
      el("h3", { class: "form-section" }, "Battle spends"),
      spends.length
        ? el("ul", { class: "rp-list" },
            ...spends.map((r) => el("li", {},
              el("span", { class: "rp-name" }, r.name),
              el("span", { class: "rp-detail" },
                [r.detail, r.date ? fmtDate(r.date) : ""].filter(Boolean).join(" · ") || "—"))))
        : el("p", { class: "muted" }, "No battle spends recorded yet.")));
  };
  const setRp = async (next) => {
    try {
      await db.update("forces", { requisition_points: next }, { id: force.id });
      force.requisition_points = next;
    } catch (e) { toast(e.message ?? "Could not update requisition points", "error"); }
  };
  const rpCard = el("div", { class: "stat-card currency-card" },
    stepperControl({
      label: "Requisition points",
      value: force.requisition_points ?? 0,
      canEdit: true, showLabel: false,
      onChange: setRp,
    }),
    el("span", { class: "stat-label" }, "Requisition points"),
    el("span", { class: "stat-hint" }, "history"));
  rpCard.classList.add("stat-clickable");
  rpCard.setAttribute("role", "button");
  rpCard.setAttribute("tabindex", "0");
  rpCard.setAttribute("aria-label", "Requisition points: stepper changes the balance, click for history");
  rpCard.addEventListener("click", (e) => {
    if (e.target.closest(".tau-point")) return;
    openRpHistory();
  });
  rpCard.addEventListener("keydown", (e) => {
    if (e.target.closest(".tau-point")) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openRpHistory(); }
  });

  content.append(el("div", { class: "stat-cards" },
    supplyCard,
    statCard(`${activePoints}`, "Active points"),
    rpCard,
    statCard(`${crusadePoints}`, "Crusade points"),
    statCard(`${battlesWon} / ${battlesPlayed}`, "Battles won / played")));

  // faction objectives: currency cards with -/+ steppers, usable by every
  // role (the update policy is open to all authenticated users). The tracker
  // and its currency rows are created automatically the first time a force
  // whose faction has catalog currencies is loaded (owner or leader).
  let tracker = goalTrackers[0];
  let currencies = [];
  try {
    if (!tracker && (state.isLeader || force.player_id === state.me.id))
      tracker = await ensureFactionTracking(force, faction?.name);
    if (tracker) currencies = await loadCurrencies(tracker, force.faction_id);
  } catch {}
  if (tracker || currencies.length) {
    // necrons: activated bonuses listed beside the awakening points tracker
    let bonusPanel = null;
    const fname = (faction?.name ?? "").replace(/[\u2018\u2019]/g, "'").trim().toLowerCase();
    if (tracker) {
      let bonuses = [];
      try { bonuses = await db.select("necron_system_bonuses", { eq: { tracker_id: tracker.id } }); } catch {}
      if (fname.includes("necron") || bonuses.length) {
      const sysOrder = ["Command", "Reanimation", "Translocation"];
      const active = bonuses
        .filter((b) => b.is_allocated)
        .sort((a, b) => sysOrder.indexOf(a.system) - sysOrder.indexOf(b.system) || (a.name ?? "").localeCompare(b.name ?? ""));
      bonusPanel = el("div", { class: "bonus-panel" },
        el("h3", { class: "bonus-panel-title" }, "Activated bonuses"),
        active.length
          ? el("ul", { class: "bonus-list" },
              ...active.map((b) => el("li", {},
                el("span", { class: "bonus-name" }, b.name),
                el("span", { class: "bonus-right" },
                  el("span", { class: "bonus-system" }, b.system),
                  el("button", {
                    class: "btn-link agenda-info-link", type: "button",
                    "aria-label": `Details for ${b.name}`,
                    onclick: () => openModal(b.name, el("div", { class: "agenda-info" },
                      el("p", { class: "agenda-info-type" }, b.system),
                      b.description ? el("p", {}, b.description) : null)),
                  }, "info")))))
          : el("p", { class: "muted" }, "No bonuses activated yet."));
      }
    }

    // custodes: Endeavour status beside the currency cards
    let custodesPanel = null;
    if (tracker) {
      let endeavours = [];
      try { endeavours = await db.select("custodes_endeavours", { eq: { tracker_id: tracker.id } }); } catch {}
      if (fname.includes("custodes") || endeavours.length) {
        const active = endeavours.find((e) => e.status === "active");
        let imps = [];
        if (active) {
          try { imps = await db.select("custodes_imperatives", { eq: { endeavour_id: active.id }, order: "position" }); } catch {}
        }
        const done = imps.filter((i) => i.is_completed);
        let persistent = [];
        if (endeavours.length) {
          try {
            persistent = (await db.select("custodes_imperatives", { in: { endeavour_id: endeavours.map((e) => e.id) }, eq: { is_claimed: true } }))
              .filter((i) => i.reward_kind === "persistent");
          } catch {}
        }
        const activeLine = !active
          ? null
          : done.length === 3
            ? "All 3 Imperatives complete"
            : `Imperative ${done.length + 1} of 3: ${imps.find((i) => !i.is_completed)?.name ?? ""}`;
        custodesPanel = el("div", { class: "bonus-panel" },
          el("h3", { class: "bonus-panel-title" }, "Endeavour"),
          active
            ? el("ul", { class: "bonus-list" },
                el("li", {},
                  el("span", { class: "bonus-name" }, activeLine),
                  el("span", { class: "bonus-right" },
                    el("button", {
                      class: "btn-link agenda-info-link", type: "button",
                      "aria-label": "Details for the active Imperative",
                      onclick: () => {
                        const imp = imps.find((i) => !i.is_completed);
                        openModal(imp?.name ?? "Imperative", el("div", { class: "agenda-info" },
                          el("p", { class: "agenda-info-type" }, "Endeavour Imperative"),
                          imp?.description ? el("p", {}, imp.description) : null,
                          imp?.reward_text ? el("p", {}, `Reward: ${imp.reward_text}`) : null));
                      },
                    }, "info"))),
                ...imps.filter((i) => i.is_completed).map((i) => el("li", {},
                  el("span", { class: "bonus-name" }, i.name),
                  el("span", { class: "bonus-right" },
                    el("span", { class: "bonus-system" }, "Complete")))))
            : el("p", { class: "muted" }, "No Endeavour in progress."),
          persistent.length
            ? el("div", { class: "cust-oob-rewards" },
                el("p", { class: "cust-oob-rewards-title" }, "Persistent rewards"),
                el("ul", { class: "bonus-list" },
                  ...persistent.map((i) => el("li", {},
                    el("span", { class: "bonus-name" }, i.name),
                    el("span", { class: "bonus-right" },
                      el("button", {
                        class: "btn-link agenda-info-link", type: "button",
                        "aria-label": `Details for ${i.name} reward`,
                        onclick: () => openModal(`${i.name} reward`, el("div", { class: "agenda-info" },
                          el("p", { class: "agenda-info-type" }, "Persistent Endeavour Reward"),
                          i.reward_text ? el("p", {}, i.reward_text) : null)),
                      }, "info"))))))
            : null);
        // Artefacts of the Vaults: RP spends on the artefact requisition and
        // wins recorded from the battle the first artefact was gained onward
        const vaultReqId = "628f8803-63d5-564a-90b7-6da28ad08e8f";
        const vaultSpends = rpSpends.filter((s) => s.requisition_id === vaultReqId);
        let vaultWins = 0;
        if (vaultSpends.length) {
          const bIds = [...new Set([...vaultSpends.map((s) => s.battle_id), ...myParts.map((p) => p.battle_id)])].filter(Boolean);
          if (bIds.length) {
            try {
              const bs = await db.select("battles", { in: { id: bIds }, order: "battle_date" });
              const dateById = Object.fromEntries(bs.map((b) => [b.id, b.battle_date ?? ""]));
              const gained = vaultSpends.map((s) => dateById[s.battle_id]).filter(Boolean).sort()[0];
              if (gained) vaultWins = myParts.filter((p) => p.result === "win" && (dateById[p.battle_id] ?? "") >= gained).length;
            } catch {}
          }
        }
        custodesPanel.append(el("ul", { class: "bonus-list" },
          el("li", {},
            el("span", { class: "bonus-name" }, "Artefacts of the Vaults"),
            el("span", { class: "bonus-right" },
              el("span", { class: "bonus-system" },
                `${vaultSpends.length} use${vaultSpends.length === 1 ? "" : "s"} · ${vaultWins} win${vaultWins === 1 ? "" : "s"}`)))));
      }
    }

    // astra militarum: Tour of Duty status beside the currency cards
    let amPanel = null;
    if (tracker) {
      let tours = [];
      try { tours = await db.select("am_tours", { eq: { tracker_id: tracker.id } }); } catch {}
      if (fname.includes("militarum") || tours.length) {
        const active = tours.find((t) => t.status === "active");
        amPanel = el("div", { class: "bonus-panel" },
          el("h3", { class: "bonus-panel-title" }, "Tour of Duty"),
          active
            ? el("ul", { class: "bonus-list" },
                el("li", {},
                  el("span", { class: "bonus-name" }, "Tour in progress"),
                  el("span", { class: "bonus-right" },
                    el("span", { class: "bonus-system" },
                      `${active.battles_left ?? 0} battles left, ${active.victories_left ?? 0} victories left`))),
                ...AM_LOGISTICS.map((cat) => {
                  const v = active[cat.key] ?? 0;
                  const effect = v === 2 ? `Surplus: ${cat.surplus}`
                    : v === 0 ? `Deficiency: ${cat.deficiency}`
                    : "No effect";
                  return el("li", {},
                    el("span", { class: "bonus-name" }, cat.label),
                    el("span", { class: "bonus-right" },
                      el("span", { class: "bonus-system" }, `${v} \u00b7 ${amLogTag(v)}`)),
                    el("span", { class: "am-log-oob-effect" }, effect));
                }))
            : el("p", { class: "muted" }, "No Tour of Duty in progress."));
      }
    }

    // orks: Waaagh! stage and boss beside the Stompin' Points card
    let orksPanel = null;
    if (tracker && fname.includes("ork")) {
      const spCur = currencies.find((c) => (c.name ?? "").replace(/[\u2018\u2019]/g, "'").trim().toLowerCase() === "stompin' points");
      const sp = Math.round(+spCur?.value ?? 0);
      const orkStages = [["Gathering", "0-9"], ["Escalating", "10-24"], ["Thunderous", "25-49"], ["All-Conquering", "50+"]];
      const si = sp >= 50 ? 3 : sp >= 25 ? 2 : sp >= 10 ? 1 : 0;
      const boss = units.find((u) => u.id === tracker.boss_unit_id) ?? null;
      orksPanel = el("div", { class: "bonus-panel" },
        el("h3", { class: "bonus-panel-title" }, "Waaagh!"),
        el("ul", { class: "bonus-list" },
          el("li", {},
            el("span", { class: "bonus-name" }, `Stage ${si + 1}: ${orkStages[si][0]}`),
            el("span", { class: "bonus-right" },
              el("span", { class: "bonus-system" }, `${sp} Stompin' points`))),
          el("li", {},
            el("span", { class: "bonus-name" }, "Waaagh!Boss"),
            el("span", { class: "bonus-right" },
              el("span", { class: "bonus-system" }, boss ? boss.name : "None selected")))));
    }
    const cardsEl = el("div", { class: "stat-cards" },
      ...currencies.map((c) => el("div", { class: "stat-card currency-card" },
        stepperControl({
          label: c.name ?? "Objective",
          value: c.value ?? 0,
          canEdit: true,
          showLabel: false,
          onChange: async (next) => {
            const prev = c.value;
            c.value = next;
            try {
              await db.update("goal_currencies", { value: next }, { id: c.id });
              const nm = (c.name ?? "").replace(/[\u2018\u2019]/g, "'").trim().toLowerCase();
              if (nm === "stompin' points") {
                const stage = (v) => (v >= 50 ? 3 : v >= 25 ? 2 : v >= 10 ? 1 : 0);
                if (stage(Math.round(+prev ?? 0)) !== stage(Math.round(+next ?? 0))) {
                  window.dispatchEvent(new HashChangeEvent("hashchange"));
                }
              }
            }
            catch (e) { toast(e.message ?? "Could not save", "error"); }
          },
        }),
        el("span", { class: "stat-label" }, c.name ?? "Objective"))));

    content.append(el("section", { class: "faction-obj" },
      el("div", { class: "faction-obj-head" },
        el("h2", { class: "section-title" }, "Faction objectives"),
        el("button", {
          class: "btn btn-sm",
          onclick: () => { location.hash = `#/faction/${forceId}`; },
        }, "Open faction page")),
      (currencies.length || bonusPanel || custodesPanel || amPanel || orksPanel)
        ? el("div", { class: "faction-obj-row" },
            ...(currencies.length ? [cardsEl] : []),
            ...[bonusPanel, custodesPanel, amPanel, orksPanel].filter(Boolean))
        : el("p", { class: "muted" },
            "This faction tracks special crusade objectives. Open the faction page to see them.")));
  }

  const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
  const cardsBtn = el("button", {
    class: `view-btn${unitView === "cards" ? " active" : ""}`,
    onclick: () => setView("cards"),
  }, "Cards");
  const listBtn = el("button", {
    class: `view-btn${unitView === "list" ? " active" : ""}`,
    onclick: () => setView("list"),
  }, "List");
  const viewToggle = el("div", { class: "view-toggle" }, cardsBtn, listBtn);
  // [+ New unit][▾]: the caret opens a menu with extra unit actions
  const unitMenu = el("div", { class: "split-menu", hidden: true },
    el("button", {
      class: "split-menu-item", type: "button",
      onclick: () => { unitMenu.hidden = true; openSplitMenu = null; openCopyUnits(force); },
    }, "Copy units from another crusade"));
  const newUnitSplit = el("div", { class: "split-btn" },
    el("button", { class: "btn btn-primary", onclick: () => openUnitModal({ force }) }, "+ New unit"),
    el("button", {
      class: "btn btn-primary split-caret", type: "button",
      "aria-label": "More unit actions", "aria-haspopup": "true",
      onclick: (e) => {
        e.stopPropagation();
        if (openSplitMenu && openSplitMenu !== unitMenu) openSplitMenu.hidden = true;
        unitMenu.hidden = !unitMenu.hidden;
        openSplitMenu = unitMenu.hidden ? null : unitMenu;
      },
    }, "▾"),
    unitMenu);
  const headActions = el("div", { class: "unit-head-actions" }, viewToggle, newUnitSplit);

  // filter/sort toolbar, shared by the card and list views
  const unitSearch = el("input", { class: "input input-sm units-search", type: "search",
    placeholder: "Search units", value: unitFilter.search,
    oninput: (e) => { unitFilter.search = e.target.value; rebuildGrid(); } });
  const activeSel = el("select", { class: "select select-sm", "aria-label": "Filter by status",
    onchange: (e) => { unitFilter.active = e.target.value; rebuildGrid(); } },
    el("option", { value: "" }, "All"),
    el("option", { value: "active", selected: unitFilter.active === "active" }, "Active"),
    el("option", { value: "reserve", selected: unitFilter.active === "reserve" }, "Reserve"));
  const grid = el("div", { class: "unit-grid" });
  const sortSel = el("select", { class: "select select-sm", "aria-label": "Sort units",
    onchange: (e) => { unitFilter.sort = e.target.value; rebuildGrid(); } },
    el("option", { value: "", selected: !unitFilter.sort }, "Name (A-Z)"),
    el("option", { value: "name-desc", selected: unitFilter.sort === "name-desc" }, "Name (Z-A)"),
    el("option", { value: "points-desc", selected: unitFilter.sort === "points-desc" }, "Points ↓"),
    el("option", { value: "points-asc", selected: unitFilter.sort === "points-asc" }, "Points ↑"),
    el("option", { value: "xp-desc", selected: unitFilter.sort === "xp-desc" }, "XP ↓"),
    el("option", { value: "xp-asc", selected: unitFilter.sort === "xp-asc" }, "XP ↑"),
    el("option", { value: "cp-desc", selected: unitFilter.sort === "cp-desc" }, "Crusade pts ↓"),
    el("option", { value: "cp-asc", selected: unitFilter.sort === "cp-asc" }, "Crusade pts ↑"));
  const clearBtn = el("button", { class: "btn btn-sm btn-ghost", hidden: true,
    onclick: () => {
      unitFilter = { search: "", active: "", sort: "" };
      unitSearch.value = ""; activeSel.value = ""; sortSel.value = "";
      rebuildGrid();
    },
  }, "Clear filters");
  const countLabel = el("span", { class: "units-count" });
  const toolbar = el("div", { class: "units-toolbar" },
    unitSearch, activeSel, sortSel, clearBtn, countLabel);
  const setView = (v) => {
    unitView = v;
    try { localStorage.setItem("crusade.unitView", v); } catch {}
    cardsBtn.classList.toggle("active", v === "cards");
    listBtn.classList.toggle("active", v === "list");
    rebuildGrid();
  };
  const rebuildGrid = () => {
    let shown = units;
    if (unitFilter.search) {
      const q = unitFilter.search.toLowerCase();
      shown = shown.filter((u) => [
        u.name, u.enhancements, u.unit_composition, u.notes,
        u.points, u.xp,
      ].some((v) => String(v ?? "").toLowerCase().includes(q)));
    }
    if (unitFilter.active === "active") shown = shown.filter((u) => u.is_active);
    if (unitFilter.active === "reserve") shown = shown.filter((u) => !u.is_active);
    if (unitFilter.sort) {
      const [field, d] = unitFilter.sort.split("-");
      const m = d === "asc" ? 1 : -1;
      if (field === "points") shown = [...shown].sort((a, b) => m * ((a.points ?? 0) - (b.points ?? 0)));
      else if (field === "xp") shown = [...shown].sort((a, b) => m * ((a.xp ?? 0) - (b.xp ?? 0)));
      else if (field === "cp") shown = [...shown].sort((a, b) => m * (unitCp(a) - unitCp(b)));
      else shown = [...shown].sort((a, b) => m * (a.name ?? "").localeCompare(b.name ?? ""));
    } else shown = [...shown].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
    clearBtn.hidden = !unitFilter.search && !unitFilter.active && !unitFilter.sort;
    countLabel.textContent = `${shown.length} of ${units.length}`;
    grid.replaceChildren();
    if (!shown.length)
      grid.append(el("p", { class: "muted" }, "No units match the current filters."));
    else {
      grid.append(el("div", { class: "unit-role-head" },
        el("h3", { class: "unit-role" }, "Units"), headActions));
      const vetReqIds = new Set(requisitions
        .filter((r) => (r.name ?? "").toUpperCase().includes("TYRANNIC WAR VETERAN"))
        .map((r) => r.id));
      const vetUnitIds = new Set(rpLinks
        .filter((l) => vetReqIds.has(l.requisition_id))
        .map((l) => l.unit_id));
      grid.append(unitView === "list"
        ? unitList(shown, honorLinks, scarLinks, honorById, scarById)
        : el("div", { class: "unit-cards" },
            ...shown.map((u) => unitCard(u, honorLinks, scarLinks, honorById, scarById, vetUnitIds))));
    }
  };
  if (units.length) {
    content.append(toolbar);
    content.append(grid);
    rebuildGrid();
  } else {
    content.append(el("div", { class: "unit-role-head" },
      el("h3", { class: "unit-role" }, "Units"), headActions));
    content.append(el("p", { class: "muted" }, "No units yet. Add your first unit to build the Order of Battle."));
  }
}

// Core-rules XP ranks, derived from XP.
export function rankFor(xp) {
  if (xp >= 40) return "legendary";
  if (xp >= 30) return "heroic";
  if (xp >= 16) return "veteran";
  if (xp >= 6) return "blooded";
  return "battle-ready";
}
export function rankName(xp) {
  if (xp >= 40) return "Legendary";
  if (xp >= 30) return "Heroic";
  if (xp >= 16) return "Battle-hardened";
  if (xp >= 6) return "Blooded";
  return "Battle Ready";
}

// flip a unit between active and reserve straight from the card or list row
async function setActive(u, checked, checkbox) {
  try {
    await db.update("units", { is_active: checked }, { id: u.id });
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } catch (e) {
    checkbox.checked = !checked;
    toast(e.message ?? "Could not update the unit", "error");
  }
}

function unitCard(u, honorLinks, scarLinks, honorById, scarById, vetUnitIds) {
  const hCount = honorLinks.filter((l) => l.unit_id === u.id).length;
  const sCount = scarLinks.filter((l) => l.unit_id === u.id).length;
  const cp = honorLinks.filter((l) => l.unit_id === u.id)
      .reduce((n, l) => n + ((u.is_titanic ? honorById[l.honor_id]?.crusade_points_titanic : honorById[l.honor_id]?.crusade_points) ?? 0), 0)
    + scarLinks.filter((l) => l.unit_id === u.id)
      .reduce((n, l) => n + ((u.is_titanic ? scarById[l.scar_id]?.crusade_points_titanic : scarById[l.scar_id]?.crusade_points) ?? 0), 0);
  const ooa = (u.battles_played ?? 0) - (u.battles_survived ?? 0);
  const showTally = state.campaign?.scoring_type === "tyrannic_war";
  const showScars = state.campaign?.show_ooa_scars !== false;
  return el("div", {
    class: "unit-card",
    role: "button", tabindex: "0",
    onclick: () => openUnitModal({ unit: u }),
    onkeydown: (e) => { if (e.key === "Enter") openUnitModal({ unit: u }); },
  },
    el("div", { class: "unit-card-top" },
      el("span", { class: "unit-name" }, u.name),
      el("span", { class: "unit-pts" }, `${u.points ?? 0} pts`)),
    el("div", { class: "unit-xp" },
      el("span", { class: `rank rank-${rankFor(u.xp ?? 0)}` }, rankName(u.xp ?? 0)),
      el("span", { class: "xp-num" },
        `${u.xp ?? 0} XP · ${cp} CP${showTally ? ` · tally ${u.tyrannic_war_vet_tally ?? 0}` : ""}`)),
    el("div", { class: "unit-badges" },
      el("label", { class: "check unit-active", onclick: (e) => e.stopPropagation() },
        el("input", {
          type: "checkbox", checked: u.is_active !== false,
          onchange: (e) => setActive(u, e.target.checked, e.target),
        }), "Active"),
      hCount ? el("span", { class: "tag tag-honor" }, `${hCount} honor${hCount > 1 ? "s" : ""}`) : null,
      showScars && sCount ? el("span", { class: "tag tag-scar" }, `${sCount} scar${sCount > 1 ? "s" : ""}`) : null,
      (u.units_destroyed_total ?? 0) > 0 ? el("span", { class: "tag tag-honor" }, `${u.units_destroyed_total} kill${u.units_destroyed_total > 1 ? "s" : ""}`) : null,
      vetUnitIds?.has(u.id) ? el("span", { class: "tag tag-honor" }, "Tyrannic war veteran") : null,
      showScars && ooa > 0 ? el("span", { class: "tag tag-ooa" }, `${ooa}× out of action`) : null,
      u.is_destroyed ? el("span", { class: "tag tag-dead" }, "Destroyed") : null));
}

// compact list view for a group of units; rows open the unit modal
function unitList(rows, honorLinks, scarLinks, honorById, scarById) {
  const showScars = state.campaign?.show_ooa_scars !== false;
  const cpOf = (u) =>
    honorLinks.filter((l) => l.unit_id === u.id)
      .reduce((n, l) => n + ((u.is_titanic ? honorById[l.honor_id]?.crusade_points_titanic : honorById[l.honor_id]?.crusade_points) ?? 0), 0)
    + scarLinks.filter((l) => l.unit_id === u.id)
      .reduce((n, l) => n + ((u.is_titanic ? scarById[l.scar_id]?.crusade_points_titanic : scarById[l.scar_id]?.crusade_points) ?? 0), 0);
  const statusOf = (u) => {
    if (u.is_destroyed) return "Destroyed";
    return rankName(u.xp ?? 0);
  };
  return el("table", { class: "unit-table" },
    el("thead", {}, el("tr", {},
      el("th", {}, "Active"),
      el("th", {}, "Name"),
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
      const status = statusOf(u) + (showScars && ooa > 0 && !u.is_destroyed ? ` · ${ooa}× OOA` : "");
      return el("tr", { onclick: () => openUnitModal({ unit: u }) },
        el("td", { class: "unit-table-active", onclick: (e) => e.stopPropagation() },
          el("input", {
            type: "checkbox", checked: u.is_active !== false,
            "aria-label": `${u.name} active`,
            onchange: (e) => setActive(u, e.target.checked, e.target),
          })),
        el("td", { class: "unit-table-name" }, u.name),
        el("td", {}, String(u.xp ?? 0)),
        el("td", {}, String(cpOf(u))),
        el("td", {}, String(u.points ?? 0)),
        el("td", {}, String(u.units_destroyed_total ?? 0)),
        el("td", {}, String(hCount)),
        showScars ? el("td", {}, String(sCount)) : null,
        el("td", { class: u.is_destroyed ? "unit-table-dead" : "" }, status));
    })));
}

export async function openForceModal(force = null) {
  const { openModal, closeModal } = await import("../ui.js");
  const factions = await db.select("factions", { order: "name" });
  const name = el("input", { class: "input", value: force?.name ?? "", placeholder: "Force name" });
  const faction = el("select", { class: "select" },
    ...factions.map((f) => el("option", { value: f.id, selected: f.id === force?.faction_id }, f.name)));
  const supply = el("input", { class: "input", type: "number", value: force?.supply_limit ?? 1000 });
  const rp = el("input", { class: "input", type: "number", value: force?.requisition_points ?? 0 });
  const desc = el("textarea", { class: "input", rows: 3, placeholder: "Description" });
  desc.value = force?.description ?? "";
  const err = el("p", { class: "form-error", hidden: true });
  openModal(force ? "Edit force" : "New force", el("div", {},
    field("Name", name), field("Faction", faction), field("Supply limit", supply), field("Requisition points", rp),
    field("Description", desc), err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const row = {
            name: name.value.trim(), faction_id: faction.value,
            supply_limit: +supply.value || 0, requisition_points: +rp.value || 0,
            description: desc.value.trim() || null,
          };
          try {
            if (force) {
              await db.update("forces", row, { id: force.id });
              // faction may have changed: backfill its catalog currencies
              try {
                await ensureFactionTracking({ ...force, ...row },
                  factions.find((f) => f.id === row.faction_id)?.name);
              } catch {}
            } else {
              const created = await db.insert("forces", { ...row, campaign_id: state.campaignId, player_id: state.me.id });
              try {
                await ensureFactionTracking(created[0],
                  factions.find((f) => f.id === row.faction_id)?.name);
              } catch {}
            }
            closeModal();
            // go through the router so the page is cleared and re-rendered,
            // not appended to (a direct render() call duplicated the force)
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, force ? "Save" : "Create"))));
}

function field(label, node) {
  return el("label", { class: "field" }, el("span", { class: "field-label" }, label), node);
}
