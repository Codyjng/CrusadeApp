import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
sys.stdout.reconfigure(encoding="utf-8")
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

cur.execute("""
select tablename, policyname, cmd, roles, qual
from pg_policies
where tablename in ('campaign_scoring', 'campaign_phases', 'battles', 'battle_participants')
order by tablename, policyname
""")
for r in cur.fetchall():
    print(r[0], "|", r[1], "|", r[2], "|", r[3])

cur.execute("select relname, relrowsecurity, relforcerowsecurity from pg_class where relname in ('campaign_scoring','campaign_phases','battles','battle_participants')")
print("--- rls enabled ---")
for r in cur.fetchall():
    print(r)

conn.close()
