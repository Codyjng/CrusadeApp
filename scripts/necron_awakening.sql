-- Necron Awakening page: add the allocation flag to the bonus rows and
-- attach the shared catalog rows to the existing Necron tracker, so the
-- write RLS policy (can_manage_tracker(tracker_id)) applies to every row.
-- The one allocation already recorded (RESURRECTION FLUX) carries over.
alter table public.necron_system_bonuses
  add column if not exists is_allocated boolean not null default false;

update public.necron_system_bonuses b
set tracker_id = t.id,
    is_allocated = (b.name = 'RESURRECTION FLUX')
from public.faction_goal_trackers t
where t.label like 'Necron%'
  and (b.tracker_id is null or b.tracker_id = t.id);
