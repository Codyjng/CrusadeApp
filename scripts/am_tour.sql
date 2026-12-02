-- Astra Militarum: Tours of Duty tracking.
-- Replaces the empty stopgap tables from the Notion export
-- (am_commendations, am_logistics_entries, both keyed by force_id and unused)
-- with a proper Tour of Duty model:
--   am_tours           - one row per Tour of Duty (active / completed), with the
--                        4 logistics categories (0-2 points each, max 4 assigned,
--                        5 with the Commit Everything requisition)
--   am_commendations   - the log of Personal and Regimental Commendations awarded
-- Migrates the in-progress Tour from the Notion-derived currency rows
-- ("Guard Battles to Play" = 5 left of 6, "Guard Battles to Win" = 5 left of 5)
-- and removes those two currencies; "Guard Commendation Points" stays as the
-- faction currency on the Order of Battle.
--
-- Run: python scripts/apply_sql.py scripts/am_tour.sql

-- 1) retire the stopgap tables (both empty)
drop table if exists am_logistics_entries;
drop table if exists am_commendations;

-- 2) Tours of Duty
create table am_tours (
  id              uuid primary key default gen_random_uuid(),
  tracker_id      uuid not null references faction_goal_trackers(id) on delete cascade,
  battles_left    integer not null default 0,
  victories_left  integer not null default 0,
  status          text not null default 'active'
                  check (status in ('active', 'completed')),
  lexmechanicus   integer not null default 0 check (lexmechanicus between 0 and 2),
  materiel        integer not null default 0 check (materiel between 0 and 2),
  tithe_pool      integer not null default 0 check (tithe_pool between 0 and 2),
  morale          integer not null default 0 check (morale between 0 and 2),
  logistics_total integer not null default 4 check (logistics_total between 4 and 5),
  notes           text,
  created_at      timestamptz not null default now()
);

alter table am_tours enable row level security;

create policy "read am tours"
  on am_tours for select using (true);

create policy "owner or leader writes am tours" on am_tours for all to authenticated
  using (can_manage_tracker(tracker_id) or is_organizer())
  with check (can_manage_tracker(tracker_id) or is_organizer());

-- 3) Commendations
create table am_commendations (
  id         uuid primary key default gen_random_uuid(),
  tracker_id uuid not null references faction_goal_trackers(id) on delete cascade,
  kind       text not null check (kind in ('personal', 'regimental')),
  name       text not null,
  cost       integer,
  unit_name  text,
  notes      text,
  created_at timestamptz not null default now()
);

alter table am_commendations enable row level security;

create policy "read am commendations"
  on am_commendations for select using (true);

create policy "owner or leader writes am commendations" on am_commendations for all to authenticated
  using (can_manage_tracker(tracker_id) or is_organizer())
  with check (can_manage_tracker(tracker_id) or is_organizer());

-- 4) migrate the in-progress Tour of Duty from the currency counters
insert into am_tours (tracker_id, battles_left, victories_left)
select t.id, 5, 5
from faction_goal_trackers t
where t.label = 'Tour of Duty Tracker - Kurt'
  and not exists (select 1 from am_tours e where e.tracker_id = t.id);

-- 5) the tour counters move into am_tours; commendation points stay as a currency
delete from goal_currencies where name in ('Guard Battles to Play', 'Guard Battles to Win');
delete from faction_currencies where name in ('Guard Battles to Play', 'Guard Battles to Win');
