import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE / "scripts"))

from apply_sql import load_env_file  # noqa: E402
import psycopg2  # noqa: E402

env = load_env_file(Path(BASE / "scripts" / "supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

cur.execute("select column_name, data_type from information_schema.columns "
            "where table_name='campaigns' order by ordinal_position")
for r in cur.fetchall():
    print(r)

print()
cur.execute("select id, name, scoring_type from campaigns")
for r in cur.fetchall():
    print(r)

conn.close()
