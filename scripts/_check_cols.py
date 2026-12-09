import sys
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).parent))
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("""
  select table_name, column_name
  from information_schema.columns
  where table_schema = 'public'
    and table_name in ('custodes_dishonours','custodes_endeavours','custodes_imperatives','tau_systems','tau_planets','am_tours','tyranid_worlds')
  order by table_name, ordinal_position
""")
by = {}
for t, c in cur.fetchall():
    by.setdefault(t, []).append(c)
for t in sorted(by):
    print(t, "->", ", ".join(by[t]))
conn.close()
