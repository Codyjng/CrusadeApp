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
cur.execute("""
select b.name, cm.alliance_id, count(*)
from battle_participants bp
join battles b on b.id = bp.battle_id
join campaign_members cm on cm.player_id = bp.player_id and cm.campaign_id = %s
where b.campaign_phase_id in (select id from campaign_phases where campaign_id = %s) and bp.result is not null
group by b.name, cm.alliance_id
having count(*) > 1
order by b.name
""", (CAMPAIGN, CAMPAIGN))
rows = cur.fetchall()
print("battle+alliance groups with more than one participant:", len(rows))
for r in rows:
    print(r)

cur.execute("select count(distinct battle_id) from battle_participants bp join battles b on b.id = bp.battle_id where b.campaign_phase_id in (select id from campaign_phases where campaign_id = %s) and bp.result is not null", (CAMPAIGN,))
print("battles with results:", cur.fetchall()[0][0])

cur.close(); conn.close()
