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

cur.execute("select distinct result from battle_participants")
print("distinct results:", cur.fetchall())
cur.execute("select distinct table_size from battles")
print("distinct table_size:", cur.fetchall())
cur.execute("select id, battle_size, points_loss, points_draw, points_win from campaign_scoring where campaign_id = %s", (CAMPAIGN,))
print("scoring rows:", cur.fetchall())

cur.execute("select player_id, alliance_id from campaign_members where campaign_id = %s", (CAMPAIGN,))
member_by_player = dict(cur.fetchall())
print("members:", len(member_by_player))

cur.execute("select id, name, campaign_phase_id, table_size from battles where campaign_phase_id in (select id from campaign_phases where campaign_id = %s) order by name", (CAMPAIGN,))
battles = cur.fetchall()
print("battles:", len(battles))

cur.execute("""
select bp.battle_id, bp.player_id, bp.result
from battle_participants bp
join battles b on b.id = bp.battle_id
where b.campaign_phase_id in (select id from campaign_phases where campaign_id = %s)
""", (CAMPAIGN,))
parts = cur.fetchall()
print("participants:", len(parts))
no_alliance = [p for p in parts if p[1] not in member_by_player]
print("participants with no alliance:", len(no_alliance), no_alliance[:5])

scoring = {"Incursion": (1, 2, 3), "Strike Force": (1, 3, 4), "Onslaught": (1, 4, 5)}
phase_pts = {}
for bid, name, phase_id, size in battles:
    sc = scoring.get(size, scoring["Incursion"])
    mine = {}
    for pb, player, result in parts:
        if pb != bid or not result:
            continue
        alliance = member_by_player.get(player)
        if alliance is None:
            continue
        mine.setdefault(alliance, []).append(result)
    for alliance, results in mine.items():
        result = "win" if "win" in results else ("draw" if "draw" in results else "loss")
        pts = {"win": sc[2], "draw": sc[1], "loss": sc[0]}[result]
        phase_pts.setdefault(alliance, {}).setdefault(phase_id, 0)
        phase_pts[alliance][phase_id] += pts

cur.execute("select id, name, phase from campaign_phases where campaign_id = %s order by phase", (CAMPAIGN,))
phases = cur.fetchall()
cur.execute("select id, name from alliances")
alliances = dict(cur.fetchall())
for aid, pts in phase_pts.items():
    print(alliances.get(aid, aid), {p[1]: pts.get(p[0], 0) for p in phases})

cur.close(); conn.close()
