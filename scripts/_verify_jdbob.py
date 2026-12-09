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
select name, battlefield_role, points, is_character, enhancements, unit_composition, notes
from units where force_id = 'c567c17f-2567-4962-8539-012348ff44fd' order by name
""")
for r in cur.fetchall():
    print(r[0], "|", r[1], "|", r[2], "pts | char:", r[3], "| enh:", r[4] or "-", "| notes:", r[6] or "-")
    print("   ", r[5].replace("\n", " / "))
conn.close()
