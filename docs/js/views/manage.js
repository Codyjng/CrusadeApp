// Manage tab: crusade settings for the leader — phases, members and
// alliances. Players only see a read-only note.
import { db } from "../db.js";
import { el, openModal, closeModal, toast } from "../ui.js";
import { state, loadAlliances } from "../app.js";

export async function render(content) {
  if (!state.campaignId) {
    content.append(el("p", { class: "muted" }, "Select a crusade first."));
    return;
  }
  if (!state.isLeader) {
    content.append(el("div", { class: "empty" },
      el("h3", {}, "Leader tools"),
      el("p", {}, "Only the crusade leader can manage phases, members and alliances.")));
    return;
  }

  const [phases, alliances, members, players, forces, blessings, factions] = await Promise.all([
    db.select("campaign_phases", { eq: { campaign_id: state.campaignId }, order: "phase" }),
    loadAlliances(),
    db.select("campaign_members", { eq: { campaign_id: state.campaignId }, order: "player_id" }),
    db.select("players", { order: "name" }),
    db.select("forces", { eq: { campaign_id: state.campaignId }, order: "name" }),
    db.select("blessings", { order: "name" }),
    db.select("factions", { order: "name" }),
  ]);
  const playerById = Object.fromEntries(players.map((p) => [p.id, p]));
  const allianceName = (id) => alliances.find((a) => a.id === id)?.name ?? "—";

  // ---- phases ----
  const phaseBlock = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Phases"),
      el("button", { class: "btn btn-sm btn-primary", onclick: () => openPhaseModal(null, phases) }, "+ Phase")),
    phases.length
      ? el("div", { class: "table-wrap" }, el("table", { class: "table" },
          el("thead", {}, el("tr", {},
            el("th", {}, "#"), el("th", {}, "Name"), el("th", {}, "Winner"), el("th", {}, ""))),
          el("tbody", {}, ...phases.map((p) => el("tr", {},
            el("td", { class: "td-lead" }, p.phase),
            el("td", {}, p.name),
            el("td", {}, p.winning_alliance_id ? allianceName(p.winning_alliance_id) : el("span", { class: "muted" }, "open")),
            el("td", {}, el("button", {
              class: "btn btn-sm btn-ghost", onclick: () => openPhaseModal(p, phases),
            }, "Edit")))))))
      : el("p", { class: "muted" }, "No phases yet. Adding a phase lets battles be scheduled against it."));

  // ---- members ----
  const memberBlock = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Players"),
      el("button", { class: "btn btn-sm btn-primary", onclick: () => openMemberModal(members, players) }, "+ Add player")),
    el("div", { class: "table-wrap" }, el("table", { class: "table" },
      el("thead", {}, el("tr", {},
        el("th", {}, "Player"), el("th", {}, "Alliance"), el("th", {}, "Role"), el("th", {}, "Force"), el("th", {}, ""))),
      el("tbody", {}, ...members.map((m) => {
        const p = playerById[m.player_id];
        const force = forces.find((f) => f.player_id === m.player_id);
        return el("tr", {},
          el("td", { class: "td-lead" }, p?.name ?? "?",
            p?.id === state.campaign?.leader_player_id ? el("span", { class: "tag tag-honor" }, "founder") : null,
            p?.supabase_user_id ? el("span", { class: "tag" }, "signed in") : null),
          el("td", {}, allianceName(m.alliance_id)),
          el("td", {}, m.role === "leader" ? "Leader" : "Player"),
          el("td", {}, force?.name ?? el("span", { class: "muted" }, "—")),
          el("td", {},
            el("button", { class: "btn btn-sm btn-ghost", onclick: () => openMemberModal(members, players, m) }, "Edit")));
      })))));

  // ---- alliances ----
  const allianceBlock = el("section", { class: "manage-block" },
    el("div", { class: "manage-head" },
      el("h2", { class: "section-title" }, "Alliances"),
      el("button", { class: "btn btn-sm btn-primary", onclick: () => openAllianceModal(alliances) }, "+ Alliance")),
    alliances.length
      ? el("div", { class: "alliance-cards" },
          ...alliances.map((a) => el("div", { class: "alliance-card" },
            el("span", { class: "alliance-name" }, a.name),
            el("span", { class: "muted" },
              `${members.filter((m) => m.alliance_id === a.id).length} player(s)`))))
      : el("p", { class: "muted" }, "No alliances yet."));

  // ---- crusade settings ----
  const scoring = el("select", { class: "select", onchange: saveSettings },
    el("option", { value: "standard", selected: (state.campaign?.scoring_type ?? "standard") === "standard" }, "Standard"),
    el("option", { value: "tyrannic_war", selected: state.campaign?.scoring_type === "tyrannic_war" }, "Tyrannic War"),
    el("option", { value: "pariah_nexus", selected: state.campaign?.scoring_type === "pariah_nexus" }, "Pariah Nexus"));
  const ooaScars = el("input", {
    type: "checkbox", checked: state.campaign?.show_ooa_scars !== false, onchange: saveSettings,
  });
  async function saveSettings() {
    const row = { scoring_type: scoring.value, show_ooa_scars: ooaScars.checked };
    try {
      await db.update("campaigns", row, { id: state.campaignId });
      state.campaign = { ...state.campaign, ...row };
      const i = state.campaigns.findIndex((c) => c.id === state.campaignId);
      if (i >= 0) state.campaigns[i] = state.campaign;
      toast("Crusade settings saved", "ok");
    } catch (e) { toast(e.message ?? "Could not save settings", "error"); }
  }
  const settingsBlock = el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Crusade settings"),
    el("div", { class: "grid-2" },
      el("label", { class: "field" },
        el("span", { class: "field-label" }, "Scoring type"), scoring),
      el("label", { class: "check" },
        ooaScars, "Show out of action and battle scars")));

  // blessings available to this crusade: scoped to its type (null = any)
  const crusadeBlessings = blessings.filter((b) => !b.crusade_type || b.crusade_type === state.campaign?.scoring_type);
  const factionName = (id) => factions.find((f) => f.id === id)?.name ?? "Any army";
  const blessingRows = crusadeBlessings.length
    ? crusadeBlessings.map((b) => el("tr", {},
        el("td", {}, b.name),
        el("td", {}, b.faction_id ? factionName(b.faction_id) : "Any army"),
        el("td", { class: "blessing-desc" }, b.description ?? ""),
        state.isOrganizer ? el("td", {}, el("button", { class: "btn btn-sm", onclick: () => openBlessingModal(b) }, "Edit")) : null))
    : [el("tr", {}, el("td", { colspan: state.isOrganizer ? 4 : 3, class: "muted" },
        "No blessings yet for this crusade type."))];
  const blessingBlock = el("section", { class: "manage-block" },
    el("h2", { class: "section-title" }, "Blessings"),
    state.isOrganizer
      ? null
      : el("p", { class: "muted" }, "Only crusade organizers can add or edit blessings."),
    el("table", { class: "table" },
      el("thead", {}, el("tr", {},
        el("th", {}, "Name"), el("th", {}, "Army"), el("th", {}, "Effect"),
        state.isOrganizer ? el("th", {}, "") : null)),
      el("tbody", {}, ...blessingRows)),
    state.isOrganizer
      ? el("div", { class: "btn-row" },
          el("button", { class: "btn btn-sm btn-primary", onclick: () => openBlessingModal(null) }, "+ Blessing"))
      : null);

  content.append(el("h1", { class: "page-title" }, "Manage crusade"),
    settingsBlock, phaseBlock, allianceBlock, blessingBlock, memberBlock);
}

// ---------------------------------------------------------------- modals
function openPhaseModal(phase, phases) {
  const name = el("input", { class: "input", value: phase?.name ?? "", placeholder: "Phase name" });
  const num = el("input", { class: "input", type: "number", value: phase?.phase ?? phases.length + 1 });
  const winner = el("select", { class: "select" },
    el("option", { value: "" }, "Still open"));
  const err = el("p", { class: "form-error", hidden: true });
  // alliances need loading
  loadAlliances().then((alliances) => {
    for (const a of alliances)
      winner.append(el("option", { value: a.id, selected: a.id === phase?.winning_alliance_id }, a.name));
  });

  openModal(phase ? "Edit phase" : "New phase", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Phase number"), num),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Winning alliance"), winner),
    el("p", { class: "muted" }, "Setting a winner completes the phase and auto-reveals any story sections gated on it."),
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          const row = {
            name: name.value.trim(), phase: +num.value || 1,
            winning_alliance_id: winner.value || null,
          };
          try {
            if (phase) await db.update("campaign_phases", row, { id: phase.id });
            else await db.insert("campaign_phases", { ...row, campaign_id: state.campaignId });
            closeModal(); toast("Phase saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, phase ? "Save" : "Create"))));
}

function openMemberModal(members, players, member = null) {
  const candidates = players.filter((p) =>
    member ? p.id === member.player_id : !members.some((m) => m.player_id === p.id));
  const err = el("p", { class: "form-error", hidden: true });
  // players are found by email: every account gets a players row (contact =
  // its email), so searching contact finds anyone who has been added in
  // Supabase. Invite emails come later, once there is a paid mail provider.
  const emailSearch = el("input", {
    class: "input", type: "search", placeholder: "Search by email…",
    oninput: () => drawCandidates(),
  });
  const player = el("select", { class: "select" });
  const noneFound = el("p", { class: "muted", hidden: true },
    "No player with that email. Add them in the Supabase dashboard (Authentication > Add user), then search again here.");
  const drawCandidates = () => {
    const q = emailSearch.value.trim().toLowerCase();
    const list = candidates.filter((p) => !q
      || (p.contact ?? "").toLowerCase().includes(q)
      || (p.name ?? "").toLowerCase().includes(q));
    player.innerHTML = "";
    for (const p of list)
      player.append(el("option", { value: p.id, selected: member?.player_id === p.id },
        p.name + (p.contact ? ` (${p.contact})` : "") + (p.supabase_user_id ? " (signed in)" : "")));
    if (!list.length)
      player.append(el("option", { value: "" },
        q ? "No matching player" : "No players left to add"));
    noneFound.hidden = !(q && !list.length);
  };
  drawCandidates();
  const alliance = el("select", { class: "select" }, el("option", { value: "" }, "Choose an alliance…"));
  const role = el("select", { class: "select" },
    el("option", { value: "player", selected: member?.role !== "leader" }, "Player"),
    el("option", { value: "leader", selected: member?.role === "leader" }, "Leader (can manage everything)"));
  loadAlliances().then((alliances) => {
    for (const a of alliances)
      alliance.append(el("option", { value: a.id, selected: member?.alliance_id === a.id }, a.name));
  });

  openModal(member ? "Edit player" : "Add player", el("div", {},
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Search by email"), emailSearch),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Player"), player),
    noneFound,
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Alliance"), alliance),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Role"), role),
    err,
    el("div", { class: "btn-row" },
      member ? el("button", {
        class: "btn btn-danger",
        onclick: async () => {
          try {
            await db.remove("campaign_members", { campaign_id: state.campaignId, player_id: member.player_id });
            closeModal(); toast("Player removed", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Remove from crusade") : null,
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!player.value) {
            err.textContent = emailSearch.value.trim()
              ? "No player with that email yet. Add them in Supabase first."
              : "Choose a player.";
            err.hidden = false; return;
          }
          if (!alliance.value) { err.textContent = "Every player fights for an alliance — choose one."; err.hidden = false; return; }
          const row = {
            player_id: player.value,
            alliance_id: alliance.value || null,
            role: role.value,
          };
          try {
            if (member) await db.update("campaign_members", row, { campaign_id: state.campaignId, player_id: member.player_id });
            else await db.insert("campaign_members", { ...row, campaign_id: state.campaignId });
            closeModal(); toast("Saved", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, member ? "Save" : "Add"))));
}

function openBlessingModal(blessing) {
  const name = el("input", { class: "input", value: blessing?.name ?? "", placeholder: "Blessing name" });
  const desc = el("textarea", { class: "input", rows: 4 });
  desc.value = blessing?.description ?? "";
  const faction = el("select", { class: "select" },
    el("option", { value: "" }, "Any army"));
  loadFactions().then((factions) => {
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
    el("p", { class: "muted" }, "Blessings are picked before a battle by the player with fewer crusade points. Scope them to an army or a crusade type, or leave both open."),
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

async function loadFactions() {
  return db.select("factions", { order: "name" });
}

function openAllianceModal(alliances) {
  const name = el("input", { class: "input", placeholder: "Alliance name" });
  const err = el("p", { class: "form-error", hidden: true });
  openModal("New alliance", el("div", {},
    el("p", { class: "muted" }, "Alliances group players for scoring, e.g. Defenders and Invaders."),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          try {
            const created = await db.insert("alliances", { name: name.value.trim() });
            const seat = alliances.length + 1;
            await db.insert("campaign_alliances", {
              campaign_id: state.campaignId, alliance_id: created[0].id,
              seat: Math.min(seat, 3),
            });
            closeModal(); toast("Alliance added", "ok");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Add"))));
}
