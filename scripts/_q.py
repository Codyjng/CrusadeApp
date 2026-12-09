import sys
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).parent))
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("""
  select fc.id, fc.name
  from faction_currencies fc
  where fc.faction_id = '8b75f79a-10b3-5baa-9ea9-0a0522101aef'
  order by fc.name
""")
print("faction_currencies (custodes):")
for r in cur.fetchall():
    print("  ", r)
cur.execute("""
  select gc.id, gc.name, gc.value
  from goal_currencies gc
  join faction_goal_trackers t on t.id = gc.tracker_id
  where t.faction_id = '8b75f79a-10b3-5baa-9ea9-0a0522101aef'
  order by t.id, gc.name
""")
print("goal_currencies (custodes trackers):")
for r in cur.fetchall():
    print("  ", r)
conn.close()
