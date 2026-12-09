import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
sys.path.insert(0, r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\scripts")
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\scripts\supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

cur.execute("""
select column_name, data_type from information_schema.columns
where table_name = 'battlefield_roles' or table_name = 'unit_roles'
""")
print("role tables:", cur.fetchall())

# any table that looks like a role catalog
cur.execute("""
select table_name from information_schema.tables
where table_schema = 'public' and (table_name like '%role%' or table_name like '%catalog%')
""")
print("catalog tables:", cur.fetchall())

# roles used by any unit
cur.execute("select distinct battlefield_role from units")
print("roles in use:", cur.fetchall())

# sample unit rows to copy conventions
cur.execute("""
select name, battlefield_role, points, is_active, is_titanic, is_character,
       can_gain_xp, xp_cap, enhancements, unit_composition, notes
from units order by name limit 6
""")
for r in cur.fetchall():
    print(r)

conn.close()
