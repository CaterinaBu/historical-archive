ALTER TABLE archive_players ADD COLUMN IF NOT EXISTS ranking_privacy text
    CHECK (ranking_privacy IN ('anonymous', 'profile'));

CREATE TABLE IF NOT EXISTS archive_legal_acceptances (
    player_id uuid NOT NULL REFERENCES archive_players (id) ON DELETE CASCADE,
    terms_version text NOT NULL,
    privacy_version text NOT NULL,
    accepted_at timestamptz NOT NULL,
    PRIMARY KEY (player_id, terms_version, privacy_version)
);

CREATE TABLE IF NOT EXISTS archive_ranking_consents (
    id uuid PRIMARY KEY,
    player_id uuid NOT NULL REFERENCES archive_players (id) ON DELETE CASCADE,
    processing_version text NOT NULL,
    publication_version text NOT NULL,
    publish_name boolean NOT NULL,
    publish_photo boolean NOT NULL,
    subject_name text NOT NULL,
    subject_contact text NOT NULL,
    public_conditions text NOT NULL,
    granted_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    CHECK (publish_name OR publish_photo)
);

CREATE UNIQUE INDEX IF NOT EXISTS archive_one_active_ranking_consent
    ON archive_ranking_consents (player_id) WHERE revoked_at IS NULL;

UPDATE archive_daily_scores SET name = NULL, photo = NULL
 WHERE name IS NOT NULL OR photo IS NOT NULL;

UPDATE archive_players
   SET display_name = NULL, display_photo = NULL
 WHERE (display_name IS NOT NULL OR display_photo IS NOT NULL)
   AND NOT EXISTS (
     SELECT 1 FROM archive_ranking_consents AS permission
     WHERE permission.player_id = archive_players.id AND permission.revoked_at IS NULL
   );
