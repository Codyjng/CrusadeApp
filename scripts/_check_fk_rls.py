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
select tc.table_name, kcu.column_name, ccu.table_name as ref_table,
  rc.delete_rule, tc.constraint_name
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu
  on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
join information_schema.referential_constraints rc
  on rc.constraint_name = tc.constraint_name and rc.constraint_schema = tc.table_schema
join information_schema.constraint_column_usage ccu
  on ccu.constraint_name = rc.unique_constraint_name and ccu.constraint_schema = rc.unique_constraint_schema
where tc.constraint_type = 'FOREIGN KEY'
  and tc.table_schema = 'public'
  and (ccu.table_name = 'battles' or tc.table_name = 'battles')
order by tc.table_name
""")
print("--- FKs touching battles ---")
for r in cur.fetchall(): print(r)

cur.execute("""
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where tablename in ('battles', 'battle_participants')
order by tablename, cmd, policyname
""")
print("--- RLS battles ---")
for r in cur.fetchall():
    print(r[0], "|", r[1], "|", r[2], "|", r[3])
    print("   using:", r[4])
    print("   check:", r[5])

conn.close()
