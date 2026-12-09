# -*- coding: utf-8 -*-
# Compare battle NAMES between the Notion export and the DB.
import csv, os, sys
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from apply_sql import load_env_file

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
env = load_env_file(Path(os.path.join(BASE, "scripts", "supabase.env")))

with open(os.path.join(BASE, "exports", "battles.csv"), newline="", encoding="utf-8") as f:
    rows = list(csv.DictReader(f))
csv_names = [r["battle_name"].strip() for r in rows if r["battle_name"].strip()]

import psycopg2
with psycopg2.connect(env["DATABASE_URL"]) as conn, conn.cursor() as cur:
    cur.execute("select name, battle_date, campaign_phase_id is null from battles order by battle_date nulls last, name")
    db_names = [r[0] for r in cur.fetchall()]

print("CSV names:")
for n in csv_names:
    print(f"  {n!r}")
print("\nDB names:")
for n in db_names:
    print(f"  {n!r}")
print("\nIn CSV not DB:", [n for n in csv_names if n not in db_names])
print("In DB not CSV:", [n for n in db_names if n not in csv_names])
