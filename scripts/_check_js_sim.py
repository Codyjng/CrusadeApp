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

cur.execute("select alliance_id from campaign_alliances where campaign_id = %s", (CAMPAIGN,))
print("--- campaign_alliances ---")
for r in cur.fetchall(): print(r)

cur.execute("select id, name from alliances order by name")
print("--- all alliances ---")
for r in cur.fetchall(): print(r)

# simulate the JS exactly: per battle, per alliance, best outcome
cur.execute("""
select p.id as phase_id, p.phase,
  b.id as battle_id, b.table_size,
  bp.player_id, bp.result,
  cm.alliance_id
from campaign_phases p
join battles b on b.campaign_phase_id = p.id
left join battle_participants bp on bp.battle_id = b.id
left join campaign_members cm on cm.player_id = bp.player_id and cm.campaign_id = %s
where p.campaign_id = %s
order by p.phase, b.name
""", (CAMPAIGN, CAMPAIGN))
rows = cur.fetchall()
print("--- raw rows (phase, size, result, alliance) ---")
for r in rows: print(r[1], r[3], r[5], r[6])

conn.close()
