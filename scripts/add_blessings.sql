-- Blessings: battle-scoped upgrades an underdog picks before a battle
-- (Tyrannic War blessings seeded from the Tyrannic War rules).
-- Also makes sure the campaign columns the app writes exist.

alter table campaigns add column if not exists scoring_type text;
alter table campaigns add column if not exists show_ooa_scars boolean default true;

-- ---------- blessings catalog ----------
-- faction_id scopes a blessing to one army (null = any army);
-- crusade_type scopes it to one crusade (null = any crusade).
create table if not exists blessings (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  description  text,
  faction_id   uuid references factions(id),
  crusade_type text,
  created_at   timestamptz not null default now()
);

alter table blessings enable row level security;

drop policy if exists "read blessings" on blessings;
create policy "read blessings" on blessings for select using (true);

drop policy if exists "organizer writes blessings" on blessings;
create policy "organizer writes blessings" on blessings for all to authenticated
  using (is_organizer())
  with check (is_organizer());

-- ---------- per-participant blessing picks ----------
create table if not exists participant_blessings (
  participant_id uuid not null references battle_participants(id) on delete cascade,
  blessing_id    uuid not null references blessings(id),
  primary key (participant_id, blessing_id)
);

alter table participant_blessings enable row level security;

drop policy if exists "read participant blessings" on participant_blessings;
create policy "read participant blessings" on participant_blessings for select using (true);

drop policy if exists "owner or leader writes participant blessings" on participant_blessings;
create policy "owner or leader writes participant blessings" on participant_blessings for all to authenticated
  using (exists (select 1 from battle_participants bp
                 where bp.id = participant_blessings.participant_id
                   and (can_manage_force(bp.force_id)
                        or leads_battle_campaign(bp.battle_id)
                        or is_organizer())))
  with check (exists (select 1 from battle_participants bp
                 where bp.id = participant_blessings.participant_id
                   and (can_manage_force(bp.force_id)
                        or leads_battle_campaign(bp.battle_id)
                        or is_organizer())));

-- ---------- seed: Tyrannic War blessings (war-zone-wide) ----------
insert into blessings (name, description, faction_id, crusade_type)
select 'Prepared Positions',
  'Until the start of battle round 2, units from your army that are wholly within your deployment zone have the Benefit of Cover against ranged attacks.',
  null, 'tyrannic_war'
where not exists (select 1 from blessings where name = 'Prepared Positions');

insert into blessings (name, description, faction_id, crusade_type)
select 'High Strategy',
  'Your Crusade Force starts this battle with 2 extra Command points.',
  null, 'tyrannic_war'
where not exists (select 1 from blessings where name = 'High Strategy');

insert into blessings (name, description, faction_id, crusade_type)
select 'Secret Orders',
  'You can select one additional Agenda for your Crusade Force this battle.',
  null, 'tyrannic_war'
where not exists (select 1 from blessings where name = 'Secret Orders');

insert into blessings (name, description, faction_id, crusade_type)
select 'What Doesn''t Kill You...',
  'At the end of the battle, each unit from your Crusade Force that was not destroyed gains 1 XP.',
  null, 'tyrannic_war'
where not exists (select 1 from blessings where name = 'What Doesn''t Kill You...');

insert into blessings (name, description, faction_id, crusade_type)
select 'Critical Strike',
  'Once per battle, at the start of your Charge phase, until the end of that phase you can add 1 to Charge rolls made for units from your Crusade Force.',
  null, 'tyrannic_war'
where not exists (select 1 from blessings where name = 'Critical Strike');

insert into blessings (name, description, faction_id, crusade_type)
select 'Outmanoeuvre',
  'At the start of the first battle round, select up to three units from your Crusade Force; each of those units has the Scouts 6" ability for the duration of the battle.',
  null, 'tyrannic_war'
where not exists (select 1 from blessings where name = 'Outmanoeuvre');

insert into blessings (name, description, faction_id, crusade_type)
select 'Dedication to the Cause',
  'Once per turn, you can re-roll one Battle-shock test taken for a unit from your Crusade Force.',
  null, 'tyrannic_war'
where not exists (select 1 from blessings where name = 'Dedication to the Cause');

insert into blessings (name, description, faction_id, crusade_type)
select 'Mass Devouring',
  'Tyranids armies only. At the end of the battle, if at least half of the units in your opponent''s army were destroyed or are Below Half-strength, your Crusade Force gains 1 RP; if all of them were destroyed or are Below Half-strength, it gains 3 RP instead.',
  (select id from factions where lower(name) = 'tyranids' limit 1), 'tyrannic_war'
where not exists (select 1 from blessings where name = 'Mass Devouring');

insert into blessings (name, description, faction_id, crusade_type)
select 'Hellfire Shells',
  'Non-Tyranids armies only. Select one unit from your Crusade Force; until the end of the battle, each time a model in that unit makes an attack that targets a Monster or Vehicle, you can re-roll the Wound roll.',
  null, 'tyrannic_war'
where not exists (select 1 from blessings where name = 'Hellfire Shells');
