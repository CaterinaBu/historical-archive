ALTER TABLE archive_players ADD COLUMN IF NOT EXISTS ad_rounds integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS ad_after timestamptz;
ALTER TABLE archive_quiz_rounds ADD COLUMN IF NOT EXISTS reward_ticket uuid,
 ADD COLUMN IF NOT EXISTS inter_ticket uuid;
