# -*- coding: utf-8 -*-
import os, sys
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from apply_sql import load_env_file
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
env = load_env_file(Path(os.path.join(BASE, "scripts", "supabase.env")))
import psycopg2
with psycopg2.connect(env["DATABASE_URL"]) as conn, conn.cursor() as cur:
    cur.execute("select phase, name, id::text from campaign_phases order by phase")
    for r in cur.fetchall():
        print(r)
