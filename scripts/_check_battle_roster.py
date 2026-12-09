# -*- coding: utf-8 -*-
# List every battle with its participants (force + player).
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
        select b.name,
               f.name as force_name, pl.name as player_name, bp.result
        from battles b
        left join battle_participants bp on bp.battle_id = b.id
        left join forces f on f.id = bp.force_id
        left join players pl on pl.id = f.player_id
        order by b.battle_date nulls last, b.name, f.name
    """)
    rows = cur.fetchall()

cur_battle = None
for name, force, player, result in rows:
    if name != cur_battle:
        cur_battle = name
        print(f"\n{name}")
    print(f"    {player or '?':12s} {force or '?':30s} {result or '-'}")
