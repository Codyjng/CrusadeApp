from pathlib import Path
from apply_sql import load_env_file
import psycopg2
env = load_env_file(Path("scripts/supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("select name, description from requisitions where type='Faction' order by name")
for n, d in cur.fetchall():
    print("==", n)
    print((d or "")[:300].replace("\n", " | "))
conn.close()
