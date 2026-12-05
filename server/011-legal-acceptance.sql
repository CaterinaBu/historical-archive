CREATE TABLE IF NOT EXISTS archive_legal_acceptances (
    player_id uuid NOT NULL REFERENCES archive_players (id) ON DELETE CASCADE,
    agreement_version text NOT NULL,
    privacy_version text NOT NULL,
    accepted_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (player_id, agreement_version, privacy_version)
);
