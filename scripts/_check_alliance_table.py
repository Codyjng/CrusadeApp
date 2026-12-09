import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

CAMPAIGN = "2889de9a-cdb8-5efe-9e9b-a29895990966"
cur.execute("select player_id, alliance_id from campaign_members where campaign_id = %s", (CAMPAIGN,))
member_by_player = dict(cur.fetchall())
cur.execute("select id, name from alliances")
alliances = dict(cur.fetchall())

cur.execute("""
select b.name, bp.player_id, bp.result, bp.score_points
from battle_participants bp
join battles b on b.id = bp.battle_id
where b.campaign_phase_id in (select id from campaign_phases where campaign_id = %s)
order by b.name
""", (CAMPAIGN,))
rows = cur.fetchall()

per_battle = {}
for bname, player, result, sp in rows:
    a = member_by_player.get(player)
    if not a or not result:
        continue
    key = (bname, a)
    cur_res = per_battle.get(key)
    if cur_res is None or (result == "win" and cur_res != "win") or (result == "draw" and cur_res == "loss"):
        per_battle[key] = result

stats = {}
for (bname, a), result in per_battle.items():
    s = stats.setdefault(a, {"played": 0, "won": 0, "drawn": 0, "lost": 0})
    s["played"] += 1
    s["won" if result == "win" else "lost" if result == "loss" else "drawn"] += 1

for a, s in sorted(stats.items(), key=lambda kv: -kv[1]["won"]):
    print(alliances.get(a, a), s)

vp = {}
for bname, player, result, sp in rows:
    a = member_by_player.get(player)
    if a and sp is not None:
        vp[a] = vp.get(a, 0) + sp
print("victory points (per participant, unchanged):", {alliances.get(k, k): v for k, v in vp.items()})

cur.close(); conn.close()
