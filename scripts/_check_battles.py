# -*- coding: utf-8 -*-
# Compare battles.csv from the Notion export with the battles table in Supabase.
import csv, os, sys
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from apply_sql import load_env_file

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
from pathlib import Path
env = load_env_file(Path(os.path.join(BASE, "scripts", "supabase.env")))

with open(os.path.join(BASE, "exports", "battles.csv"), newline="", encoding="utf-8") as f:
    rows = list(csv.DictReader(f))
csv_all = [(r["notion_page_id"], r["battle_name"].strip()) for r in rows]
csv_named = [x for x in csv_all if x[1]]
print(f"battles.csv rows: {len(csv_all)} total, {len(csv_named)} with a name, "
      f"{len(csv_all) - len(csv_named)} empty-name (skipped by seed)")

import psycopg2
with psycopg2.connect(env["DATABASE_URL"]) as conn, conn.cursor() as cur:
    cur.execute("select id::text, name from battles")
    db_rows = {i: n for i, n in cur.fetchall()}
print(f"battles in DB: {len(db_rows)}")

csv_ids = {i for i, _ in csv_all}
missing = [(i, n) for i, n in csv_named if i not in db_rows]
extra = [i for i in db_rows if i not in csv_ids]
if missing:
    print(f"\nMISSING from DB ({len(missing)}):")
    for i, n in missing:
        print(f"  {n}  ({i[:8]})")
else:
    print("\nNo named battles missing from DB.")
if extra:
    print(f"\nIn DB but not in CSV ({len(extra)}): {extra}")
