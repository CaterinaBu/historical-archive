ALTER TABLE archive_players
    ADD COLUMN IF NOT EXISTS ranking_number bigint GENERATED ALWAYS AS IDENTITY,
    ADD COLUMN IF NOT EXISTS ranking_consent_version text,
    ADD COLUMN IF NOT EXISTS ranking_consented_at timestamptz,
    ADD COLUMN IF NOT EXISTS ranking_withdrawn_at timestamptz,
    ADD COLUMN IF NOT EXISTS ranking_profile_revision integer NOT NULL DEFAULT 0;

UPDATE archive_players SET display_name = NULL, display_photo = NULL
 WHERE ranking_consented_at IS NULL AND (display_name IS NOT NULL OR display_photo IS NOT NULL);

UPDATE archive_daily_scores SET name = NULL, photo = NULL
 WHERE name IS NOT NULL OR photo IS NOT NULL;
