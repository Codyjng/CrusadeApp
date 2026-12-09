import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
sys.stdout.reconfigure(encoding="utf-8")
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

PHASE3 = "913deb5a-9114-5a63-b82c-bce55d968437"

cur.execute("""
select b.id, b.name, b.battle_date, b.table_size,
  bp.player_id, pl.name as player_name, bp.result, bp.score_points,
  cm.alliance_id, al.name as alliance_name
from battles b
join battle_participants bp on bp.battle_id = b.id
left join players pl on pl.id = bp.player_id
left join campaign_members cm on cm.player_id = bp.player_id
left join alliances al on al.id = cm.alliance_id
where b.campaign_phase_id = %s
""", (PHASE3,))
for row in cur.fetchall():
    print(row)

conn.close()
