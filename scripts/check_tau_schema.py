from pathlib import Path
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path("scripts/supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

cur.execute("""
select tablename, policyname, cmd, qual
from pg_policies
where tablename like 'tau_%' or tablename = 'faction_goal_trackers'
order by tablename, policyname
""")
for row in cur.fetchall():
    print(row)

cur.execute("""
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_name in ('tau_planets','tau_system_temperaments','tau_planet_templates')
order by table_name, ordinal_position
""")
for row in cur.fetchall():
    print(row)

cur.execute("select count(*) from tau_planets")
print("planets:", cur.fetchone()[0])
cur.execute("select system_name, count(*) from tau_planets group by system_name")
print("by system:", cur.fetchall())
conn.close()
