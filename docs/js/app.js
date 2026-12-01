// App shell: session, routing, crusade selection, permissions.
import { initDb, db } from "./db.js";
import { el, $, toast } from "./ui.js";
import * as login from "./views/login.js";
import * as oob from "./views/oob.js";
import * as battles from "./views/battles.js";
import * as story from "./views/story.js";
import * as standings from "./views/standings.js";
import * as manage from "./views/manage.js";

const routes = {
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
};

export async function loadUserData() {
  const user = await db.session();
  if (!user) { state.me = null; return; }
  const mine = await db.select("players", { eq: { supabase_user_id: user.id } });
  if (mine.length) {
    state.me = mine[0];
  } else {
    // TEMPORARY: claim a player row the leader added before this account
    // existed (matched by contact email or name), otherwise create one.
    // Remove this matching block once every player is assigned to their
    // account; the create_player_trigger.sql trigger is the permanent path.
    const email = user.email ?? "";
    const local = email.split("@")[0].toLowerCase();
    const unlinked = (await db.select("players"))
      .filter((p) => !p.supabase_user_id
        && ((p.contact ?? "").trim().toLowerCase() === email.toLowerCase()
          || (p.name ?? "").trim().toLowerCase() === local));
    if (unlinked.length) {
      await db.update("players", { supabase_user_id: user.id }, { id: unlinked[0].id });
      state.me = { ...unlinked[0], supabase_user_id: user.id };
    } else {
      const created = await db.insert("players", {
        name: user.email?.split("@")[0] ?? "New Player",
        supabase_user_id: user.id,
        is_organizer: false,
      });
      state.me = created[0];
    }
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
}

export function navigate(hash) {
  location.hash = hash;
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
          onclick: () => navigate("#/manage"),
        }, "Manage crusade")
      : null);
  main.append(bar);
  const content = el("div", { class: "view" });
  main.append(content);
  try {
    await routes[route].view.render(content);
  } catch (err) {
    console.error(err);
    content.append(el("div", { class: "empty" },
      el("h3", {}, "Something went wrong loading this page"),
      el("p", {}, err.message ?? String(err))));
  }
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
