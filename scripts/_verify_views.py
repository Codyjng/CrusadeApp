import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

cur.execute("select count(*) from unit_details")
print("unit_details rows:", cur.fetchone()[0])
cur.execute("select count(*) from force_details")
print("force_details rows:", cur.fetchone()[0])
cur.execute("select column_name from information_schema.columns where table_name='unit_details' and column_name='battlefield_role'")
print("battlefield_role in unit_details:", cur.fetchall())
cur.execute("select column_name from information_schema.columns where table_name='units' and column_name='battlefield_role'")
print("battlefield_role in units:", cur.fetchall())
cur.execute("select name, xp, points from unit_details limit 3")
for r in cur.fetchall():
    print("sample:", r)
conn.close()
