import os
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE / "scripts"))

from apply_sql import load_env_file  # noqa: E402
import psycopg2  # noqa: E402

env = load_env_file(Path(BASE / "scripts" / "supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

cur.execute("select id, phase from campaign_phases order by phase")
phases = cur.fetchall()

cur.execute("select id, name from alliances")
alliances = cur.fetchall()

cur.execute("select battle_size, points_loss, points_draw, points_win from campaign_scoring")
scoring = {r[0]: r for r in cur.fetchall()}

cur.execute("select id, table_size, campaign_phase_id from battles")
battles = cur.fetchall()

cur.execute("select battle_id, player_id, result from battle_participants")
parts = cur.fetchall()

cur.execute("select player_id, alliance_id from campaign_members")
member_by_player = dict(cur.fetchall())

print("scoring rows:", scoring)
print("battle table_size values:", sorted({b[1] for b in battles}))
print("participants with result:",
      sum(1 for p in parts if p[2]), "/", len(parts))
print("participants whose player has an alliance:",
      sum(1 for p in parts if member_by_player.get(p[1])), "/", len(parts))
print()

pts = {a[0]: {p[0]: 0 for p in phases} | {"total": 0} for a in alliances}
for bid, tsize, phid in battles:
    sc = scoring.get(tsize) or scoring.get("Incursion")
    if not sc:
        print(f"  battle {bid}: NO SCORING for table_size={tsize!r}")
        continue
    bp = [p for p in parts if p[0] == bid and p[2]]
    for aid, aname in alliances:
        mine = [p for p in bp if member_by_player.get(p[1]) == aid]
        if not mine:
            continue
        result = ("win" if any(p[2] == "win" for p in mine)
                  else "draw" if any(p[2] == "draw" for p in mine) else "loss")
        pts_val = sc[3] if result == "win" else sc[2] if result == "draw" else sc[1]
        pts[aid][phid] += pts_val
        pts[aid]["total"] += pts_val
        print(f"  {aname}: {tsize} {result} -> +{pts_val} (phase {[p[1] for p in phases if p[0] == phid][0]})")

print()
hdr = "Alliance".ljust(20) + "".join(f"Phase {p[1]}".ljust(10) for p in phases) + "Total"
print(hdr)
for aid, aname in alliances:
    print(aname.ljust(20) + "".join(str(pts[aid][p[0]]).ljust(10) for p in phases) + str(pts[aid]["total"]))

conn.close()
