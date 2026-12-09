import sys, os
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
sys.stdout.reconfigure(encoding="utf-8")
from apply_sql import load_env_file
import psycopg2

env = load_env_file(Path(__file__).parent / "supabase.env")
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

CAMPAIGN = "2889de9a-cdb8-5efe-9e9b-a29895990966"

cur.execute("""
select p.id, p.phase, p.name,
  (select count(*) from battles b where b.campaign_phase_id = p.id) as battles,
  (select count(*) from battle_participants bp join battles b2 on b2.id = bp.battle_id
     where b2.campaign_phase_id = p.id) as parts,
  (select count(*) from battle_participants bp join battles b2 on b2.id = bp.battle_id
     where b2.campaign_phase_id = p.id and bp.result is not null) as parts_with_result
from campaign_phases p
where p.campaign_id = %s
order by p.phase
""", (CAMPAIGN,))
for row in cur.fetchall():
    print("phase", row)

# per-alliance phase detail for phase 3 (and any phase with battles)
cur.execute("""
select p.phase, cm.alliance_id, count(distinct b.id) as battles,
  count(bp.id) as parts,
  count(bp.result) as with_result
from campaign_phases p
join battles b on b.campaign_phase_id = p.id
left join battle_participants bp on bp.battle_id = b.id
left join campaign_members cm on cm.player_id = bp.player_id and cm.campaign_id = p.campaign_id
where p.campaign_id = %s
group by p.phase, cm.alliance_id
order by p.phase, cm.alliance_id
""", (CAMPAIGN,))
print("--- per alliance per phase ---")
for row in cur.fetchall():
    print(row)

conn.close()
