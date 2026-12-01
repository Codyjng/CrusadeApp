-- Requisition point spends: one row per RP purchase, optionally tied to a
-- battle and/or a unit. forces.requisition_points stays the balance; the app
-- deducts it when a spend is added and refunds it when one is removed.
-- Run this once in the Supabase SQL editor.

create table if not exists requisition_spends (
  id             uuid primary key default gen_random_uuid(),
  force_id       uuid not null references forces(id) on delete cascade,
  battle_id      uuid references battles(id) on delete cascade,
  unit_id        uuid references units(id) on delete set null,
  requisition_id uuid references requisitions(id) on delete set null,
  amount         integer not null check (amount > 0),
  note           text,
  spent_on       date,
  created_by     uuid references players(id),
  created_at     timestamptz not null default now()
);

create index if not exists requisition_spends_force_idx  on requisition_spends(force_id);
create index if not exists requisition_spends_battle_idx on requisition_spends(battle_id);

alter table requisition_spends enable row level security;

create policy "read requisition spends" on requisition_spends
  for select using (true);

-- RP comes off a force's balance, so only the force's owner, its crusade's
-- leader, or the platform admin may write spends
create policy "owner or leader writes requisition spends" on requisition_spends
  for all to authenticated
  using (can_manage_force(force_id) or is_organizer())
  with check (can_manage_force(force_id) or is_organizer());
