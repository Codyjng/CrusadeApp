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

