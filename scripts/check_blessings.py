"""One-off: verify the blessings table and its Tyrannic War seeds."""
from psycopg2.extras import register_uuid
register_uuid()
import psycopg2
from apply_sql import load_env_file
from pathlib import Path

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()
cur.execute("select count(*) from blessings")
print("blessings rows:", cur.fetchone()[0])
cur.execute("select name, faction_id is not null as faction_scoped, crusade_type from blessings order by name")
for name, scoped, ctype in cur.fetchall():
    print(f"  {name}  faction_scoped={scoped}  crusade_type={ctype}")
cur.execute("select count(*) from participant_blessings")
print("participant_blessings rows:", cur.fetchone()[0])
conn.close()
