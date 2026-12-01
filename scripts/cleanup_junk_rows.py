"""One-off cleanup: delete junk factions and blank rows, then report.

1. Factions named "Nc" or "None" are junk from the Notion import. Before
   deleting, check every table with a faction_id FK for references; if any
   row still points at them, report and skip (the leader can reassign first).
2. Scan every public table for rows whose name/label/title column is null
   or whitespace-only (the blank agenda row lives here).
3. Delete blank agenda rows outright; report everything else.

Run: python scripts/cleanup_junk_rows.py
"""
from pathlib import Path

from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")

conn = psycopg2.connect(env["DATABASE_URL"])
conn.autocommit = False
cur = conn.cursor()

# ---- every table in public, and every FK column pointing at factions(id)
cur.execute("""
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name
""")
tables = [r[0] for r in cur.fetchall()]

cur.execute("""
    select tc.table_name, kcu.column_name, rc.delete_rule
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on tc.constraint_name = kcu.constraint_name
     and tc.table_schema = kcu.table_schema
    join information_schema.referential_constraints rc
      on rc.constraint_name = tc.constraint_name
    join information_schema.constraint_column_usage ccu
      on ccu.constraint_name = rc.unique_constraint_name
    where tc.constraint_type = 'FOREIGN KEY'
      and tc.table_schema = 'public'
      and ccu.table_name = 'factions' and ccu.column_name = 'id'
""")
fk_cols = {(t, c): rule for t, c, rule in cur.fetchall()}

# ---- 1. junk factions
cur.execute("select id, name from factions where name in ('Nc', 'None')")
junk = cur.fetchall()
print(f"junk factions found: {[name for _, name in junk]}")
junk_ids = [str(i) for i, _ in junk]

blocked = False
if junk_ids:
    id_list = ",".join(f"'{i}'" for i in junk_ids)
    for (t, c), rule in sorted(fk_cols.items()):
        cur.execute(f"select count(*) from {t} where {c}::text in ({id_list})")
        n = cur.fetchone()[0]
        if n:
            print(f"  REFERENCED: {t}.{c} has {n} row(s) pointing at junk factions (delete rule: {rule})")
            blocked = True
    if blocked:
        print("  junk factions NOT deleted: reassign the referencing rows first")
    else:
        cur.execute(f"delete from factions where id::text in ({id_list})")
        print(f"  deleted {cur.rowcount} junk faction row(s)")

# ---- 2. scan for blank text rows everywhere
print("\nblank-row scan (name/label/title null or whitespace):")
blank_agenda_ids = []
for t in tables:
    cur.execute("""
        select column_name from information_schema.columns
        where table_schema = 'public' and table_name = %s
          and column_name in ('name', 'label', 'title')
          and data_type in ('text', 'character varying')
    """, (t,))
    cols = [r[0] for r in cur.fetchall()]
    for col in cols:
        cur.execute(f"select id from {t} where coalesce(trim({col}), '') = ''")
        rows = [str(r[0]) for r in cur.fetchall()]
        if rows:
            print(f"  {t}.{col}: {len(rows)} blank row(s), ids: {rows[:5]}")
            if t == "agendas":
                blank_agenda_ids = rows

# ---- 3. delete the blank agenda rows
if blank_agenda_ids:
    id_list = ",".join(f"'{i}'" for i in blank_agenda_ids)
    cur.execute(f"delete from agendas where id::text in ({id_list})")
    print(f"deleted {cur.rowcount} blank agenda row(s)")

conn.commit()

# ---- final report: row counts per table
print("\nrow counts per table:")
for t in tables:
    cur.execute(f"select count(*) from {t}")
    print(f"  {t}: {cur.fetchone()[0]}")

cur.close()
conn.close()
print("\ndone")
