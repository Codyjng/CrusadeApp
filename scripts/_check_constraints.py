import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pathlib import Path
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).resolve().parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("""
SELECT conrelid::regclass, conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE contype = 'c' AND conrelid::regclass::text IN ('custodes_endeavours', 'am_tours', 'tau_systems');
""")
for row in cur.fetchall():
    print(row)
conn.close()
