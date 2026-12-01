// App shell: session, routing, crusade selection, permissions.
import { initDb, db } from "./db.js";
import { el, $, toast, openModal, closeModal, makeSortable } from "./ui.js";
import * as login from "./views/login.js";
import * as overview from "./views/overview.js";
import * as oob from "./views/oob.js";
import * as battles from "./views/battles.js";
import * as story from "./views/story.js";
import * as standings from "./views/standings.js";
import * as manage from "./views/manage.js";
import * as faction from "./views/faction.js";

const routes = {
  overview: { view: overview, label: "Crusade Overview" },
  oob: { view: oob, label: "Order of Battle" },
  battles: { view: battles, label: "Battles" },
  story: { view: story, label: "Story" },
  standings: { view: standings, label: "Standings" },
  manage: { view: manage, label: "Manage" },
};

export const state = {
  me: null,          // players row for the signed-in user
  campaigns: [],     // campaigns the user can see
  members: [],       // user's campaign_members rows
  campaignId: null,  // selected crusade
  campaign: null,    // selected campaign row
  myMember: null,    // member row for the selected crusade
  isLeader: false,   // founder or role 'leader' in the selected crusade
  isOrganizer: false,
  reviewing: null,   // leader reviewing a force: { forceId, campaignId, forceName, playerName }
};

export async function loadUserData() {
  const user = await db.session();
  if (!user) { state.me = null; return; }
  const mine = await db.select("players", { eq: { supabase_user_id: user.id } });
  if (mine.length) {
    state.me = mine[0];
  } else {
    // The create_player_trigger.sql trigger normally creates the players row
    // on signup; this fallback covers accounts that predate it.
    const created = await db.insert("players", {
      name: user.email?.split("@")[0] ?? "New Player",
      supabase_user_id: user.id,
      is_organizer: false,
    });
    state.me = created[0];
  }
  state.isOrganizer = !!state.me.is_organizer;
  state.members = await db.select("campaign_members", { eq: { player_id: state.me.id } });
  const ids = state.members.map((m) => m.campaign_id);
  state.campaigns = ids.length
    ? await db.select("campaigns", { in: { id: ids }, order: "name" })
    : [];
  const saved = localStorage.getItem("crusade.currentCampaign");
  state.campaignId =
    state.campaigns.find((c) => c.id === saved)?.id ?? state.campaigns[0]?.id ?? null;
  await selectCampaign(state.campaignId);
}

export async function selectCampaign(id) {
  state.campaignId = id ?? null;
  state.campaign = state.campaigns.find((c) => c.id === id) ?? null;
  state.myMember = state.members.find((m) => m.campaign_id === id) ?? null;
  state.isLeader =
    state.isOrganizer ||
    state.campaign?.leader_player_id === state.me?.id ||
    state.myMember?.role === "leader";
  if (id) localStorage.setItem("crusade.currentCampaign", id);
  else localStorage.removeItem("crusade.currentCampaign");
  state.reviewing = null;
}

// Organizer-only: found a new crusade with yourself as its leader. Creates
// the campaign, its first alliance, your leader membership and Phase 1.
function openNewCrusadeModal() {
  const name = el("input", { class: "input", placeholder: "Crusade name" });
  const scoring = el("select", { class: "select" },
    el("option", { value: "standard" }, "Standard (core rules)"),
    el("option", { value: "tyrannic_war" }, "Tyrannic War"),
    el("option", { value: "pariah_nexus" }, "Pariah Nexus"));
  const desc = el("textarea", { class: "input", rows: 3, placeholder: "Description (optional)" });
  const alliance = el("input", { class: "input", value: "Defenders", placeholder: "First alliance name" });
  const err = el("p", { class: "form-error", hidden: true });
  openModal("New crusade", el("div", {},
    el("p", { class: "muted" }, "You become this crusade's leader. Add a second alliance and your players from the Manage page afterwards."),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Name"), name),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Scoring type"), scoring),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "Description"), desc),
    el("label", { class: "field" }, el("span", { class: "field-label" }, "First alliance"), alliance),
    err,
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => closeModal() }, "Cancel"),
      el("button", {
        class: "btn btn-primary",
        onclick: async () => {
          err.hidden = true;
          if (!name.value.trim()) { err.textContent = "Name is required."; err.hidden = false; return; }
          if (!alliance.value.trim()) { err.textContent = "Every crusade needs at least one alliance."; err.hidden = false; return; }
          try {
            const created = await db.insert("campaigns", {
              name: name.value.trim(),
              description: desc.value.trim() || null,
              scoring_type: scoring.value,
              leader_player_id: state.me.id,
            });
            const cid = created[0].id;
            const allianceRow = await db.insert("alliances", { name: alliance.value.trim() });
            await db.insert("campaign_alliances", { campaign_id: cid, alliance_id: allianceRow[0].id, seat: 1 });
            await db.insert("campaign_members", {
              campaign_id: cid, player_id: state.me.id, alliance_id: allianceRow[0].id, role: "leader",
            });
            await db.insert("campaign_phases", {
              campaign_id: cid, phase: 1, name: "Phase 1", campaign_type: scoring.value,
            });
            closeModal();
            toast("Crusade created", "ok");
            await loadUserData();
            await selectCampaign(cid);
            render();
          } catch (e) { err.textContent = e.message; err.hidden = false; }
        },
      }, "Create crusade"))));
}

export function navigate(hash) {
  location.hash = hash;
}

// Leader: review another player's Order of Battle. Picking a force loads it
// on the Order of Battle page under a review banner until they go back.
async function openReviewForcesModal() {
  const [forces, players, factions] = await Promise.all([
    db.select("forces", { eq: { campaign_id: state.campaignId }, order: "name" }),
    db.select("players", { order: "name" }),
    db.select("factions", { order: "name" }),
  ]);
  const playerById = Object.fromEntries(players.map((p) => [p.id, p]));
  const factionById = Object.fromEntries(factions.map((f) => [f.id, f]));
  openModal("Review forces", el("div", {},
    el("p", { class: "muted" },
      "Pick a force to open its Order of Battle. You can review and edit everything as usual; use Back to my forces to return to your own."),
    el("div", { class: "review-list" },
      forces.length
        ? forces.map((f) => el("button", {
            class: "review-row",
            onclick: () => {
              state.reviewing = {
                forceId: f.id, campaignId: state.campaignId,
                forceName: f.name,
                playerName: playerById[f.player_id]?.name ?? "Unknown player",
              };
              closeModal();
              navigate("#/oob");
              render();
            },
          },
            el("span", { class: "review-name" }, f.name),
            el("span", { class: "review-meta" },
              `${playerById[f.player_id]?.name ?? "Unknown player"} · ${factionById[f.faction_id]?.name ?? "No faction"}`)))
        : el("p", { class: "muted" }, "No forces in this crusade yet."))));
}

// Alliances enrolled in the selected crusade (alliances are global rows,
// joined to campaigns through campaign_alliances).
export async function loadAlliances() {
  if (!state.campaignId) return [];
  const [all, links] = await Promise.all([
    db.select("alliances", { order: "name" }),
    db.select("campaign_alliances", { eq: { campaign_id: state.campaignId } }),
  ]);
  return all.filter((a) => links.some((l) => l.alliance_id === a.id));
}

function currentRoute() {
  const r = (location.hash || "#/oob").replace(/^#\//, "").split("?")[0];
  return routes[r] ? r : "oob";
}

async function render() {
  const main = $("#main");
  const nav = $("#nav");
  const foot = $("#sidebar-foot");
  if (!state.me) {
    nav.innerHTML = ""; foot.innerHTML = "";
    await login.render(main);
    return;
  }
  const route = currentRoute();
  nav.innerHTML = "";
  for (const [key, r] of Object.entries(routes)) {
    if (key === "manage" && !state.isLeader) continue;
    nav.append(el("a", {
      class: `nav-link${key === route ? " active" : ""}`,
      href: `#/${key}`,
    }, r.label));
  }
  foot.innerHTML = "";
  foot.append(
    el("div", { class: "who" }, state.me.name),
    state.isOrganizer
      ? el("button", {
          class: "btn btn-ghost btn-sm sidebar-new-crusade",
          onclick: () => openNewCrusadeModal(),
        }, "+ New crusade")
      : null,
    el("button", {
      class: "btn btn-ghost btn-sm",
      onclick: async () => { await db.signOut(); state.me = null; render(); },
    }, "Sign out"));

  // crusade selector bar
  main.innerHTML = "";
  const bar = el("div", { class: "campaign-bar" },
    el("label", { class: "campaign-bar-label" }, "Crusade"),
    el("select", {
      class: "select campaign-select",
      "aria-label": "Select crusade",
      onchange: async (e) => {
        await selectCampaign(e.target.value);
        render();
      },
    },
      ...state.campaigns.map((c) =>
        el("option", { value: c.id, selected: c.id === state.campaignId }, c.name)),
      state.campaigns.length === 0 ? el("option", {}, "No crusades yet") : null),
    state.isLeader
      ? el("button", {
          class: "btn btn-sm btn-ghost",
          onclick: () => openReviewForcesModal(),
        }, "Review forces")
      : null);
  main.append(bar);
  const content = el("div", { class: "view" });
  main.append(content);
  const factionMatch = (location.hash || "").match(/^#\/faction\/([0-9a-f-]{8,})/i);
  try {
    if (factionMatch) await faction.render(content, factionMatch[1]);
    else await routes[route].view.render(content);
  } catch (err) {
    console.error(err);
    content.append(el("div", { class: "empty" },
      el("h3", {}, "Something went wrong loading this page"),
      el("p", {}, err.message ?? String(err))));
  }

  // every table on the page gets click-to-sort column titles
  for (const t of content.querySelectorAll("table")) makeSortable(t);
}

window.addEventListener("hashchange", render);

(async function start() {
  await initDb();
  db.onSessionChange(async (user) => {
    if (user) {
      try {
        await loadUserData();
      } catch (err) {
        console.error(err);
        toast(err.message ?? "Could not load your account", "error");
      }
    } else {
      state.me = null;
    }
    render();
  });
  const user = await db.session();
  if (user) await loadUserData();
  render();
})();
