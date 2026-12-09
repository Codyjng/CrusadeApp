import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
sys.path.insert(0, r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\scripts")
from apply_sql import load_env_file
import psycopg2, json

env = load_env_file(Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\scripts\supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

# find jdbobbieks / jdbobieks player and their forces
cur.execute("""
select p.id, p.name, f.id, f.name, f.faction_id, fa.name
from players p
left join forces f on f.player_id = p.id
left join factions fa on fa.id = f.faction_id
where lower(p.name) like '%bob%'
""")
for r in cur.fetchall():
    print("player:", r)

# units table columns
cur.execute("""
select column_name, data_type from information_schema.columns
where table_name = 'units' order by ordinal_position
""")
print("\nunits columns:")
for r in cur.fetchall():
    print(" ", r[0], r[1])

conn.close()
