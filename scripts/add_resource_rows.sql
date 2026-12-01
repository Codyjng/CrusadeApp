-- Leader-editable reference rows for the Crusade Overview page's
-- "Crusade mechanics" tab (house rules, extra tables, campaign notes).
--
-- crusade_type matches campaigns.scoring_type ('standard',
-- 'tyrannic_war', 'pariah_nexus', ...). tab names the Overview tab the
-- row belongs to (today only 'mechanics'; more later).
--
-- Run: python scripts/apply_sql.py scripts/add_resource_rows.sql

create table if not exists resource_rows (
  id           uuid primary key default gen_random_uuid(),
  crusade_type text not null,
  tab          text not null default 'mechanics',
  name         text not null,
  detail       text,
  description  text,
  created_at   timestamptz not null default now()
);

alter table resource_rows enable row level security;

create policy "resource_rows read"
  on resource_rows for select using (true);

-- The organizer, or any player who leads a crusade, can add and edit rows.
create policy "resource_rows write"
  on resource_rows for insert with check (
    is_organizer()
    or exists (
      select 1 from campaigns c
      where c.leader_player_id = current_player_id()
    )
    or exists (
      select 1 from campaign_members cm
      where cm.player_id = current_player_id() and cm.role = 'leader'
    ));

create policy "resource_rows edit"
  on resource_rows for update using (
    is_organizer()
    or exists (
      select 1 from campaigns c
      where c.leader_player_id = current_player_id()
    )
    or exists (
      select 1 from campaign_members cm
      where cm.player_id = current_player_id() and cm.role = 'leader'
    ));

create policy "resource_rows delete"
  on resource_rows for delete using (
    is_organizer()
    or exists (
      select 1 from campaigns c
      where c.leader_player_id = current_player_id()
    )
    or exists (
      select 1 from campaign_members cm
      where cm.player_id = current_player_id() and cm.role = 'leader'
    ));
