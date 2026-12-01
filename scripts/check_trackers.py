from pathlib import Path
from apply_sql import load_env_file
import psycopg2
from psycopg2.extras import register_uuid
register_uuid()
env = load_env_file(Path("scripts/supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("""
select f.name, count(t.id)
from faction_goal_trackers t join factions f on f.id = t.faction_id
group by f.name order by f.name
""")
print("TRACKERS:", cur.fetchall())
for tbl in ["tau_planets","tau_system_temperaments","tau_planet_templates","custodes_endeavours","tyranid_worlds","necron_system_bonuses","am_commendations","am_logistics_entries","campaign_badges","goal_currencies"]:
    cur.execute(f"select count(*) from {tbl}")
    print(tbl, cur.fetchone()[0])
cur.execute("select f.name, count(*) from forces fo join factions f on f.id = fo.faction_id group by f.name")
print("FORCES BY FACTION:", cur.fetchall())
conn.close()
