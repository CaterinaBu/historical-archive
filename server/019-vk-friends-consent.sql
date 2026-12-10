ALTER TABLE archive_players
    ADD COLUMN IF NOT EXISTS vk_friends_consent_version text,
    ADD COLUMN IF NOT EXISTS vk_friends_consented_at timestamptz,
    ADD COLUMN IF NOT EXISTS vk_friends_revoked_at timestamptz;
