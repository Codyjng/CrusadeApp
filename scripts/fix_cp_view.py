# Recreate unit_details so crusade points = honors - scars (titanic-aware),
# matching the corrected core-rules formula (XP is not part of CP).
import pathlib

import psycopg2

env = {}
env_path = pathlib.Path(__file__).with_name("supabase.env")
for line in env_path.read_text(encoding="utf-8").splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip().strip('"').strip("'")

SQL = """
create or replace view unit_details as
select
  u.*,
  case
    when u.xp >= 51 then 'Legendary'
    when u.xp >= 31 then 'Heroic'
    when u.xp >= 16 then 'Battle-hardened'
    when u.xp >= 6  then 'Blooded'
    else 'Battle-ready'
  end as rank,
  coalesce(h.cp, 0) as cp_from_honors,
  coalesce(s.cp, 0) as cp_from_scars,
  coalesce(h.cnt, 0) as honors_count,
  case when u.is_character then 6 else 3 end as honors_limit,
  coalesce(s.cnt, 0) as scar_count,
  3 as scars_limit,
  case when u.xp_cap is not null then u.xp_cap - u.xp else null end as xp_to_cap,
  coalesce(h.cp, 0) + coalesce(s.cp, 0) as crusade_points,
  case when u.is_active
    then coalesce(h.cp, 0) + coalesce(s.cp, 0) end as active_crusade_points,
  case when u.is_active then u.points end as active_point_value
from units u
left join (
  select ubh.unit_id,
         sum(case when tu.is_titanic then bh.crusade_points_titanic else bh.crusade_points end) as cp,
         count(*) as cnt
  from unit_battle_honors ubh
  join battle_honors bh on bh.id = ubh.honor_id
  join units tu on tu.id = ubh.unit_id
  group by ubh.unit_id
) h on h.unit_id = u.id
left join (
  select ubs.unit_id,
         sum(case when tu.is_titanic then bs.crusade_points_titanic else bs.crusade_points end) as cp,
         count(*) as cnt
  from unit_battle_scars ubs
  join battle_scars bs on bs.id = ubs.scar_id
  join units tu on tu.id = ubs.unit_id
  group by ubs.unit_id
) s on s.unit_id = u.id;
"""

with psycopg2.connect(env["DATABASE_URL"]) as conn, conn.cursor() as cur:
    cur.execute(SQL)
    conn.commit()

print("unit_details view recreated with the honors - scars crusade points formula")
