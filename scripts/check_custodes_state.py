from pathlib import Path
import sys
sys.path.insert(0, "scripts")
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path("scripts/supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

cur.execute(
    "select column_name, data_type from information_schema.columns "
    "where table_name='custodes_endeavours' order by ordinal_position"
)
print("COLS:", cur.fetchall())

cur.execute("select count(*) from custodes_endeavours")
print("ROWS:", cur.fetchone()[0])

cur.execute("select id, label from faction_goal_trackers order by label")
print("TRACKERS:", cur.fetchall())

cur.execute("select count(*) from custodes_endeavours where tracker_id in (select id from faction_goal_trackers)")
print("ROWS_WITH_TRACKER:", cur.fetchone()[0])

cur.execute("select name from goal_currencies where name ilike '%custodes%'")
print("CURRENCY_CATALOG:", cur.fetchall())

cur.execute(
    "select g.name, g.value from goal_currencies g "
    "join faction_goal_trackers t on t.id = g.tracker_id "
    "where g.name ilike '%custodes%'"
)
print("CURRENCY_VALUE:", cur.fetchall())

cur.execute(
    "select i.position, i.name, i.is_completed, i.reward_kind "
    "from custodes_imperatives i join custodes_endeavours e on e.id = i.endeavour_id "
    "order by e.created_at, i.position"
)
print("IMPERATIVE_ROWS:")
for r in cur.fetchall():
    print("  ", r)

cur.execute(
    "select t.label, count(g.id) from goal_currencies g "
    "join faction_goal_trackers t on t.id = g.tracker_id "
    "where g.name ilike '%custodes%' group by t.label"
)
print("CURRENCY_ROWS:", cur.fetchall())

conn.close()
