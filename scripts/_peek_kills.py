import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("""select u.name, u.units_destroyed_total, u.xp, u.battles_played, u.battles_survived
from units u order by u.force_id, u.name""")
for r in cur.fetchall():
    print(r)
conn.close()
