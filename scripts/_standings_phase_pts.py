# -*- coding: utf-8 -*-
# Standings: add "Alliance points by phase" table (one score per battle per alliance).
import io, sys
sys.stdout.reconfigure(encoding="utf-8")

PATH = r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\js\views\standings.js"

def rep(old, new, label):
    with io.open(PATH, "r", encoding="utf-8", newline="") as f:
        text = f.read()
    eol = "\r\n" if "\r\n" in text else "\n"
    o = old.replace("\n", eol)
    n = new.replace("\n", eol)
    if text.count(o) != 1:
        print(f"FAIL {label}: {text.count(o)} matches")
        sys.exit(1)
    with io.open(PATH, "w", encoding="utf-8", newline="") as f:
        f.write(text.replace(o, n))
    print(f"OK {label}")

rep("""  const [phases, forces, alliances, members, players] = await Promise.all([""",
    """  const [phases, forces, alliances, members, players, scoring] = await Promise.all([""",
    "destructure")

rep("""    db.select("players"),
  ]);""",
    """    db.select("players"),
    db.select("campaign_scoring", { eq: { campaign_id: state.campaignId } }),
  ]);""",
    "load-scoring")

rep("""    "No alliances recorded."));

  content.append(el("h2", { class: "section-title" }, "Forces"));""",
    """    "No alliances recorded."));

  // ---- alliance points by phase: an alliance scores once per battle, even
  // when several of its members played. Result per battle: win if any member
  // won, else draw if any member drew, else loss.
  const scoringBySize = Object.fromEntries(scoring.map((s) => [s.battle_size, s]));
  const fallbackScoring = scoringBySize["Incursion"] ?? null;
  const phasePts = Object.fromEntries(alliances.map((a) => [a.id,
    { ...Object.fromEntries(phases.map((p) => [p.id, 0])), total: 0 }]));
  for (const b of battles) {
    const sc = scoringBySize[b.table_size] ?? fallbackScoring;
    if (!sc) continue;
    const bp = parts.filter((p) => p.battle_id === b.id && p.result);
    for (const a of alliances) {
      const mine = bp.filter((p) => p.alliance_id === a.id);
      if (!mine.length) continue;
      const result = mine.some((p) => p.result === "win") ? "win"
        : mine.some((p) => p.result === "draw") ? "draw" : "loss";
      const pts = result === "win" ? sc.points_win
        : result === "draw" ? sc.points_draw : sc.points_loss;
      phasePts[a.id][b.campaign_phase_id] += pts;
      phasePts[a.id].total += pts;
    }
  }
  content.append(el("h2", { class: "section-title" }, "Alliance points by phase"));
  content.append(table(
    ["Alliance", ...phases.map((p) => `Phase ${p.phase}`), "Total"],
    aRows.map((a) => [
      a.name,
      ...phases.map((p) => phasePts[a.id]?.[p.id] ?? 0),
      phasePts[a.id]?.total ?? 0,
    ]),
    "No alliances recorded."));
  if (scoring.length) {
    content.append(el("p", { class: "muted" },
      `Points per battle (win/draw/loss): ${scoring.map((s) => `${s.battle_size} ${s.points_win}/${s.points_draw}/${s.points_loss}`).join(", ")}. An alliance scores once per battle, even when several of its members played; its result comes from its participants.`));
  }

  content.append(el("h2", { class: "section-title" }, "Forces"));""",
    "phase-table")
