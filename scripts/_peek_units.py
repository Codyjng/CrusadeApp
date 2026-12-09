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
select name, battlefield_role, points, is_active, is_titanic, is_character,
       can_gain_xp, xp_cap, enhancements, unit_composition, notes
from units where force_id = 'c567c17f-2567-4962-8539-012348ff44fd' order by name
""")
rows = cur.fetchall()
print(f"existing units in jdbobiek's force: {len(rows)}")
for r in rows:
    print(r)

# distinct battlefield roles used by ork units anywhere
cur.execute("""
select distinct u.battlefield_role, count(*)
from units u join forces f on f.id = u.force_id
join factions fa on fa.id = f.faction_id
where fa.name = 'Orks'
group by 1 order by 1
""")
print("\nork battlefield roles:")
for r in cur.fetchall():
    print(" ", r)

conn.close()
