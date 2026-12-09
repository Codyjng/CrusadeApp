import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("select name, rules_label, rules_url, left(scoring_content, 80) from campaigns")
for r in cur.fetchall():
    print(r)
cur.close(); conn.close()
