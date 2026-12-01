-- T'au system war: systems become first-class rows.
-- A force works ONE active system at a time; the system holds the temperament,
-- the planet target and the force's current Diplomat/Military points (these
-- used to live in goal_currencies as "Tau Diplomat/Military Points").
create table if not exists tau_systems (
  id uuid primary key default gen_random_uuid(),
  tracker_id uuid not null references faction_goal_trackers(id) on delete cascade,
  name text not null default 'New system',
  temperament_id uuid references tau_system_temperaments(id),
  planet_target int not null default 4,
  dip_points int not null default 0,
  mil_points int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table tau_planets add column if not exists system_id uuid references tau_systems(id);

-- RLS mirrors tau_planets: everyone reads, the tracker's owner/leader writes.
alter table tau_systems enable row level security;

drop policy if exists "read tau systems" on tau_systems;
create policy "read tau systems" on tau_systems for select using (true);

drop policy if exists "owner or leader writes tau systems" on tau_systems;
create policy "owner or leader writes tau systems" on tau_systems for all
  using (can_manage_tracker(tracker_id) or is_organizer())
  with check (can_manage_tracker(tracker_id) or is_organizer());

-- Backfill: one system row per (tracker, system_name) already on planets,
-- temperament taken from the planets, planet target = planets in the system.
insert into tau_systems (tracker_id, name, temperament_id, planet_target, is_active)
select coalesce(p.targeted_by_tracker, p.conquered_by_tracker) as tr,
       p.system_name,
       (max(p.temperament_id::text))::uuid,
       count(*),
       true
from tau_planets p
where coalesce(p.system_name, '') <> ''
  and coalesce(p.targeted_by_tracker, p.conquered_by_tracker) is not null
group by tr, p.system_name;

update tau_planets p
set system_id = s.id
from tau_systems s
where p.system_id is null
  and s.tracker_id = coalesce(p.targeted_by_tracker, p.conquered_by_tracker)
  and s.name = p.system_name;

-- Seed each system's points from the old goal currencies
-- ("Tau Diplomat Points" -> dip_points, "Tau Military Points" -> mil_points).
update tau_systems s
set dip_points = coalesce(gc.dip, 0), mil_points = coalesce(gc.mil, 0)
from (
  select t.id as tracker_id,
         max(case when gc.name ilike '%diplomat%' then gc.value end) as dip,
         max(case when gc.name ilike '%military%' then gc.value end) as mil
  from faction_goal_trackers t
  join goal_currencies gc on gc.tracker_id = t.id
  where gc.name ilike 'tau %points%'
  group by t.id
) gc
where s.tracker_id = gc.tracker_id;
