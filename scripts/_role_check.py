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
select pg_get_constraintdef(oid) from pg_constraint
where conrelid = 'units'::regclass and conname = 'units_battlefield_role_check'
""")
print(cur.fetchone()[0])
conn.close()
