-- Adeptus Custodes: Magisterium Lex Ultima Endeavour tracking.
-- Reworks the stopgap custodes_endeavours table (kind/name/description/is_active)
-- into a proper Endeavour model:
--   custodes_endeavours  - one row per Endeavour (active / completed / abandoned)
--   custodes_imperatives - the 3 rolled Imperatives, in order, with their fixed rewards
--   custodes_dishonours  - the log of Dishonours taken when an Endeavour is abandoned
-- Migrates the in-progress Endeavour (3 rolled Imperatives, 0 battles fought) and
-- removes the placeholder "Custodes Imperative Turns Left" currency, which the
-- battles-fought counter replaces.
--
-- Run: python scripts/apply_sql.py scripts/custodes_endeavour.sql

-- 1) retire the stopgap table (its 4 rows are migrated below)
drop table if exists custodes_endeavours cascade;

-- 2) Endeavours
create table custodes_endeavours (
  id             uuid primary key default gen_random_uuid(),
  tracker_id     uuid not null references faction_goal_trackers(id) on delete cascade,
  status         text not null default 'active'
                 check (status in ('active', 'completed', 'abandoned')),
  battles_fought integer not null default 0,
  outcome        text,
  created_at     timestamptz not null default now()
);

alter table custodes_endeavours enable row level security;

create policy "read custodes endeavours"
  on custodes_endeavours for select using (true);

create policy "owner or leader writes custodes endeavours" on custodes_endeavours for all to authenticated
  using (can_manage_tracker(tracker_id) or is_organizer())
  with check (can_manage_tracker(tracker_id) or is_organizer());

-- 3) Imperatives (3 per Endeavour, completed in sequence)
create table custodes_imperatives (
  id           uuid primary key default gen_random_uuid(),
  endeavour_id uuid not null references custodes_endeavours(id) on delete cascade,
  position     integer not null check (position between 1 and 3),
  name         text not null,
  description  text,
  is_completed boolean not null default false,
  reward_kind  text check (reward_kind in ('instant', 'persistent')),
  reward_text  text,
  is_claimed   boolean not null default false,
  created_at   timestamptz not null default now()
);

alter table custodes_imperatives enable row level security;

create policy "read custodes imperatives"
  on custodes_imperatives for select using (true);

create policy "owner or leader writes custodes imperatives" on custodes_imperatives for all to authenticated
  using (
    exists (
      select 1 from custodes_endeavours e
      where e.id = endeavour_id
        and (can_manage_tracker(e.tracker_id) or is_organizer())
    )
  )
  with check (
    exists (
      select 1 from custodes_endeavours e
      where e.id = endeavour_id
        and (can_manage_tracker(e.tracker_id) or is_organizer())
    )
  );

-- 4) Dishonours
create table custodes_dishonours (
  id          uuid primary key default gen_random_uuid(),
  tracker_id  uuid not null references faction_goal_trackers(id) on delete cascade,
  name        text not null,
  description text,
  created_at  timestamptz not null default now()
);

alter table custodes_dishonours enable row level security;

create policy "read custodes dishonours"
  on custodes_dishonours for select using (true);

create policy "owner or leader writes custodes dishonours" on custodes_dishonours for all to authenticated
  using (can_manage_tracker(tracker_id) or is_organizer())
  with check (can_manage_tracker(tracker_id) or is_organizer());

-- 5) migrate the in-progress Endeavour (3 Imperatives rolled, none completed,
--    the placeholder currency read 9 turns left = 0 battles fought)
insert into custodes_endeavours (tracker_id, status, battles_fought)
select t.id, 'active', 0
from faction_goal_trackers t
where t.label = 'Custodes Endeavour Tracker - Julian'
  and not exists (select 1 from custodes_endeavours e where e.tracker_id = t.id);

insert into custodes_imperatives
  (endeavour_id, position, name, description, is_completed, reward_kind, reward_text, is_claimed)
select e.id, v.position, v.name, v.description, false, v.reward_kind, v.reward_text, false
from custodes_endeavours e
join faction_goal_trackers t on t.id = e.tracker_id
cross join (values
  (1,
   'Wrath of the Emperor',
   'You must embody the Emperor''s fury in your wholesale destruction of the foe. Complete two battles in which you have destroyed four or more units by the start of the third battle round.',
   'instant',
   'You can select two additional units to be Marked for Greatness after the battle in which you completed your final Imperative.'),
  (2,
   'Make an Example',
   'So absolute must your victory be that it sends a message to any who threaten Terra. Win a battle by more than 10 Victory points.',
   'instant',
   'Every unit from your Crusade force gains 1XP.'),
  (3,
   'Inspirational Example',
   'Fight as the Emperor''s true champions. At the end of the battle, two or more enemy units were destroyed by melee attacks made by an ADEPTUS CUSTODES CHARACTER model from your Crusade army.',
   'instant',
   'The ADEPTUS CUSTODES CHARACTER that completed this Imperative gains a Battle Honour.')
) as v(position, name, description, reward_kind, reward_text)
where t.label = 'Custodes Endeavour Tracker - Julian'
  and e.status = 'active'
  and not exists (select 1 from custodes_imperatives i where i.endeavour_id = e.id);

-- 6) remove the placeholder currency the battles-fought counter replaces
delete from goal_currencies where name = 'Custodes Imperative Turns Left';
delete from faction_currencies where name = 'Custodes Imperative Turns Left';
