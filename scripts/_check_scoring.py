import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
sys.stdout.reconfigure(encoding="utf-8")
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

CAMPAIGN = "2889de9a-cdb8-5efe-9e9b-a29895990966"

cur.execute("select battle_size, points_win, points_draw, points_loss from campaign_scoring where campaign_id = %s order by battle_size", (CAMPAIGN,))
print("--- campaign_scoring ---")
for r in cur.fetchall(): print(r)

cur.execute("""
select bp.result, count(*) from battle_participants bp
join battles b on b.id = bp.battle_id
join campaign_phases p on p.id = b.campaign_phase_id
where p.campaign_id = %s
group by bp.result
""", (CAMPAIGN,))
print("--- participant results ---")
for r in cur.fetchall(): print(r)

cur.execute("select distinct table_size from battles b join campaign_phases p on p.id = b.campaign_phase_id where p.campaign_id = %s", (CAMPAIGN,))
print("--- battle sizes ---")
for r in cur.fetchall(): print(r)

conn.close()
