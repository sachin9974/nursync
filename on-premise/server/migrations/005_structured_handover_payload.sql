ALTER TABLE handover_entries
  ADD COLUMN IF NOT EXISTS handover_payload jsonb NOT NULL DEFAULT '{}'::jsonb;
