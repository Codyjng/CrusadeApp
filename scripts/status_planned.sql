ALTER TABLE custodes_endeavours DROP CONSTRAINT IF EXISTS custodes_endeavours_status_check;
ALTER TABLE custodes_endeavours ADD CONSTRAINT custodes_endeavours_status_check
  CHECK (status = ANY (ARRAY['planned'::text, 'active'::text, 'completed'::text, 'abandoned'::text]));
ALTER TABLE am_tours DROP CONSTRAINT IF EXISTS am_tours_status_check;
ALTER TABLE am_tours ADD CONSTRAINT am_tours_status_check
  CHECK (status = ANY (ARRAY['planned'::text, 'active'::text, 'completed'::text]));
