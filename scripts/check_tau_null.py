# Read-only check: find where a literal "null" could render on the T'au page
from pathlib import Path
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path("scripts/supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

cur.execute("""
select s.id, s.name, s.temperament_id, s.planet_target, s.dip_points, s.mil_points, s.is_active,
       t.name as temp_name, t.description as temp_desc
from tau_systems s
left join tau_system_temperaments t on t.id = s.temperament_id
order by s.created_at
""")
for row in cur.fetchall():
    print("system:", row)

cur.execute("""
select p.name, p.is_core_world, p.military_power, p.diplomat_power, p.assimilated, p.razed,
       p.system_id, p.system_name, p.template_id, p.notes
from tau_planets p
order by p.name
""")
for row in cur.fetchall():
    print("planet:", row)

conn.close()
