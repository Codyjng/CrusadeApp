import os
import psycopg2

env = {}
here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, 'supabase.env'), encoding='utf-8-sig') as f:
    for line in f:
        line = line.strip()
        if line and not line.startswith('#') and '=' in line:
            k, v = line.split('=', 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
conn = psycopg2.connect(env['DATABASE_URL'])
cur = conn.cursor()

# 0. sanity: temperament of Ides System should be "Trade Contacts" (dice 4)
cur.execute("select name, dice_roll from tau_system_temperaments where id = (select temperament_id from tau_systems where name = 'Ides System')")
row = cur.fetchone()
print('Ides System temperament:', row)

# 1. link the orphaned Tyranid tracker to Hive Fleet Ophion
cur.execute("""
    update faction_goal_trackers t
    set force_id = f.id
    from forces f
    where t.label = 'Tyranid Devouring Progress - Austin'
      and t.force_id is null
      and f.name = 'Hive Fleet Ophion'
""")
print('trackers linked:', cur.rowcount)

# 2. backfill force_id on any currency row missing it, from its tracker
cur.execute("""
    update goal_currencies gc
    set force_id = t.force_id
    from faction_goal_trackers t
    where gc.tracker_id = t.id
      and gc.force_id is null
      and t.force_id is not null
""")
print('currency force_ids backfilled:', cur.rowcount)

# 3. assimilated flags per the export: Ides II and Ides III are assimilated
cur.execute("""
    update tau_planets
    set assimilated = true
    where system_name = 'Ides System'
      and name in ('Ides II', 'Ides III')
      and assimilated = false
""")
print('planets marked assimilated:', cur.rowcount)

conn.commit()

# 4. verify final state
cur.execute("select name, assimilated, military_power, diplomat_power from tau_planets where system_name = 'Ides System' order by name")
print('planets now:')
for r in cur.fetchall():
    print('  ', r[0], '| assim:', r[1], '| mil:', r[2], '| dip:', r[3])
cur.execute("""
    select t.label, t.force_id, gc.name, gc.value, coalesce(gc.notes,'')
    from faction_goal_trackers t join goal_currencies gc on gc.tracker_id = t.id
    where t.label like 'Tyranid%' or t.label like 'Tour of Duty%' or t.label like 'Necron%'
    order by t.label, gc.name
""")
print('currencies now:')
for r in cur.fetchall():
    print('  ', r[0], '|', r[2], '| value:', r[3], '| notes:', repr(r[4]), '| force:', str(r[1])[:8])
conn.close()
