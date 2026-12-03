import sys
sys.path.insert(0, "scripts")
from pathlib import Path
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path("scripts/supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("select count(*) from custodes_dishonours")
print("dishonour rows:", cur.fetchone()[0])
cur.execute("select count(*) from custodes_endeavours")
print("endeavour rows:", cur.fetchone()[0])
cur.execute("select f.name, count(*) from custodes_endeavours e join faction_goal_trackers t on t.id=e.tracker_id join factions f on f.id=t.faction_id group by f.name")
print("endeavours by faction:", cur.fetchall())
cur.execute("select column_name from information_schema.columns where table_name='custodes_dishonours' order by ordinal_position")
print("dishonour columns:", [r[0] for r in cur.fetchall()])
conn.close()
