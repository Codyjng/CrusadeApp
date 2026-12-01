# Show the crusade point values stored in battle_honors and battle_scars.
import pathlib

import psycopg2

env = {}
for line in pathlib.Path(__file__).with_name("supabase.env").read_text(encoding="utf-8").splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip().strip('"').strip("'")

with psycopg2.connect(env["DATABASE_URL"]) as conn, conn.cursor() as cur:
    print("== battle_honors: values other than the 1 CP / 2 CP titanic default ==")
    cur.execute("""
        select name, relic_category, crusade_points, crusade_points_titanic
        from battle_honors
        where crusade_points <> 1 or crusade_points_titanic <> 2
        order by relic_category nulls last, name
    """)
    for name, cat, cp, cpt in cur.fetchall():
        print(f"  {name} | relic: {cat or '-'} | cp {cp} | titanic {cpt}")

    print("== battle_honors: everything else (defaults) ==")
    cur.execute("select count(*) from battle_honors where crusade_points = 1 and crusade_points_titanic = 2")
    print(f"  {cur.fetchone()[0]} honors at the default 1 CP (2 CP titanic)")

    print("== battle_scars: distinct value pairs ==")
    cur.execute("""
        select crusade_points, crusade_points_titanic, count(*)
        from battle_scars group by 1, 2 order by 1, 2
    """)
    for cp, cpt, n in cur.fetchall():
        print(f"  cp {cp} | titanic {cpt} | {n} scars")
