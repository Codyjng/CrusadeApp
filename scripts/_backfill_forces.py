import sys
sys.path.insert(0, "scripts")
from pathlib import Path
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path("scripts/supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("""
select cm.campaign_id, cm.player_id, coalesce(p.name, 'Player')
from campaign_members cm
join players p on p.id = cm.player_id
where not exists (
  select 1 from forces f
  where f.campaign_id = cm.campaign_id and f.player_id = cm.player_id)
""")
rows = cur.fetchall()
for campaign_id, player_id, name in rows:
    cur.execute(
        "insert into forces (campaign_id, player_id, name) values (%s, %s, %s)",
        (campaign_id, player_id, f"{name}'s force"))
conn.commit()
print(f"created {len(rows)} forces")
conn.close()
