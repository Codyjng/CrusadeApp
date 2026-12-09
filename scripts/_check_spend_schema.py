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
select tc.table_name, kcu.column_name, ccu.table_name as ref_table, rc.delete_rule
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu
  on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
join information_schema.referential_constraints rc
  on rc.constraint_name = tc.constraint_name and rc.constraint_schema = tc.table_schema
join information_schema.constraint_column_usage ccu
  on ccu.constraint_name = rc.unique_constraint_name and ccu.constraint_schema = rc.unique_constraint_schema
where tc.constraint_type = 'FOREIGN KEY'
  and tc.table_schema = 'public'
  and tc.table_name in ('participant_agendas', 'participant_blessings', 'requisition_spends', 'unit_requisitions')
order by tc.table_name
""")
print("--- FKs on spend/agenda/blessing/unit tables ---")
for r in cur.fetchall(): print(r)

cur.execute("""
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'requisition_spends'
order by ordinal_position
""")
print("--- requisition_spends columns ---")
for r in cur.fetchall(): print(r)

conn.close()
