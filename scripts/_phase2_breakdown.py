import sys
from collections import defaultdict
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

CAMP = "2889de9a-cdb8-5efe-9e9b-a29895990966"

cur.execute("SELECT id, phase, name FROM campaign_phases WHERE campaign_id=%s ORDER BY phase", (CAMP,))
phases = cur.fetchall()
p2 = [p for p in phases if p[1] == 2][0]

cur.execute("SELECT id, name, table_size, battle_date FROM battles WHERE campaign_phase_id=%s ORDER BY battle_date, name", (p2[0],))
battles = cur.fetchall()

cur.execute("SELECT player_id, alliance_id FROM campaign_members WHERE campaign_id=%s", (CAMP,))
member = dict(cur.fetchall())

cur.execute("SELECT a.id, a.name FROM alliances a WHERE a.id IN (SELECT alliance_id FROM campaign_alliances WHERE campaign_id=%s)", (CAMP,))
anames = dict(cur.fetchall())

cur.execute("SELECT battle_size, points_win, points_draw, points_loss FROM campaign_scoring WHERE campaign_id=%s", (CAMP,))
scoring = {r[0]: r[1:] for r in cur.fetchall()}

cur.execute(
    "SELECT bp.battle_id, bp.player_id, bp.result, bp.score_points, pl.name "
    "FROM battle_participants bp LEFT JOIN players pl ON pl.id = bp.player_id "
    "WHERE bp.battle_id IN %s",
    (tuple(b[0] for b in battles),))
parts = cur.fetchall()

totals = defaultdict(int)
wins = defaultdict(int)
for b in battles:
    sc = scoring.get(b[2]) or scoring.get("Incursion")
    bp = [p for p in parts if p[0] == b[0] and p[2]]
    print(f"\n{b[1]} ({b[2]}, {b[3]}):")
    if not bp:
        print("  no participants with results")
        continue
    for p in bp:
        a = member.get(p[1])
        print(f"  {p[4] or '?'} [{anames.get(a, '?')}] {p[2]}  VP {p[3]}")
    for a in anames:
        mine = [p for p in bp if member.get(p[1]) == a]
        if not mine:
            continue
        if any(p[2] == "win" for p in mine):
            res = "win"
        elif any(p[2] == "draw" for p in mine):
            res = "draw"
        else:
            res = "loss"
        pts = sc[0] if res == "win" else sc[1] if res == "draw" else sc[2]
        totals[a] += pts
        if res == "win":
            wins[a] += 1
        print(f"  -> {anames[a]} scores {pts} ({res})")

print("\n=== Phase 2 totals ===")
for a, n in anames.items():
    print(f"{n}: {totals[a]} Campaign points, {wins[a]} battles won")

cur.execute("SELECT phase, winning_alliance_id FROM campaign_phases WHERE campaign_id=%s", (CAMP,))
for ph, w in cur.fetchall():
    print(f"phase {ph}: stored winning_alliance_id = {w}")
