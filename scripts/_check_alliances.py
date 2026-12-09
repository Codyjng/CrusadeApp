# -*- coding: utf-8 -*-
# Dump alliances, members, campaign scoring, and per-participant campaign points.
import os, sys
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from apply_sql import load_env_file

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
env = load_env_file(Path(os.path.join(BASE, "scripts", "supabase.env")))
import psycopg2

with psycopg2.connect(env["DATABASE_URL"]) as conn, conn.cursor() as cur:
    cur.execute("select column_name from information_schema.columns where table_name='campaign_scoring' order by ordinal_position")
    print("campaign_scoring cols:", [r[0] for r in cur.fetchall()])
    cur.execute("select * from campaign_scoring")
    print("campaign_scoring:", cur.fetchall())
    cur.execute("select id, name from alliances")
    print("\nalliances:", cur.fetchall())
    cur.execute("""select a.name, pl.name from alliance_members am
                   join alliances a on a.id = am.alliance_id
                   join players pl on pl.id = am.player_id order by a.name, pl.name""")
    print("members:", cur.fetchall())
    cur.execute("""select b.name, f.name, bp.result, bp.campaign_points_awarded, b.table_size
                   from battle_participants bp
                   join battles b on b.id = bp.battle_id
                   left join forces f on f.id = bp.force_id
                   order by b.battle_date nulls last, b.name""")
    print("\nbattle | force | result | cp awarded | size")
    for r in cur.fetchall():
        print("  ", r)
