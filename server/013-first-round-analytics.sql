CREATE TABLE IF NOT EXISTS archive_first_round_analytics (
    player_id uuid PRIMARY KEY REFERENCES archive_players (id) ON DELETE CASCADE,
    consented_at timestamptz NOT NULL,
    privacy_version text NOT NULL,
    prologue_opened boolean NOT NULL DEFAULT false,
    prologue_done boolean NOT NULL DEFAULT false,
    round_id uuid,
    results_opened boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS archive_first_round_analytics_date ON archive_first_round_analytics (consented_at);
