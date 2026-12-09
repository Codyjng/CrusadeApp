# -*- coding: utf-8 -*-
# Check battles: phase validity and participant counts.
import os, sys
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from apply_sql import load_env_file

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
env = load_env_file(Path(os.path.join(BASE, "scripts", "supabase.env")))

import psycopg2
with psycopg2.connect(env["DATABASE_URL"]) as conn, conn.cursor() as cur:
    cur.execute("""
        select b.name, b.campaign_phase_id, p.id as phase_id, p.campaign_id,
               (select count(*) from battle_participants bp where bp.battle_id = b.id) as parts,
               (select count(*) from battle_participants bp where bp.battle_id = b.id and bp.force_id is not null) as parts_force
        from battles b
        left join campaign_phases p on p.id = b.campaign_phase_id
        order by b.battle_date nulls last, b.name
    """)
    rows = cur.fetchall()
    cur.execute("select id::text, name from campaigns")
    camps = cur.fetchall()

print("campaigns:", [(n, i[:8]) for i, n in camps])
print(f"\n{'battle':52s} {'phase':38s} {'camp':10s} parts parts+force")
for name, bpid, pid, cid, parts, pf in rows:
    print(f"{(name or '(no name)')[:52]:52s} {str(bpid)[:8]:38s} {str(cid)[:8] if cid else 'NULL':10s} {parts:5d} {pf:6d}")
