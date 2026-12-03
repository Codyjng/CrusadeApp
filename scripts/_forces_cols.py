import sys
sys.path.insert(0, "scripts")
from pathlib import Path
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path("scripts/supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("select column_name, data_type, is_nullable, column_default from information_schema.columns where table_name='forces' order by ordinal_position")
for r in cur.fetchall():
    print(r)
conn.close()
