CREATE TABLE IF NOT EXISTS archive_notification_preferences (
    player_id uuid PRIMARY KEY REFERENCES archive_players (id) ON DELETE CASCADE,
    reminders_since timestamptz,
    news_since timestamptz,
    changed_at timestamptz NOT NULL,
    last_visit timestamptz NOT NULL,
    time_zone text NOT NULL,
    last_reminder integer NOT NULL DEFAULT 0 CHECK (last_reminder IN (0, 3, 7, 30))
);

CREATE INDEX IF NOT EXISTS archive_notifications_inactive
    ON archive_notification_preferences (last_visit)
    WHERE reminders_since IS NOT NULL AND last_reminder < 30;

CREATE TABLE IF NOT EXISTS archive_notification_campaigns (
    id uuid PRIMARY KEY,
    app_id text NOT NULL,
    message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 250),
    destination text NOT NULL CHECK (destination IN ('desk', 'daily')),
    created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS archive_notification_recipients (
    campaign_id uuid NOT NULL REFERENCES archive_notification_campaigns (id) ON DELETE CASCADE,
    player_id uuid NOT NULL REFERENCES archive_players (id) ON DELETE CASCADE,
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'uncertain', 'sent', 'rejected', 'skipped')),
    PRIMARY KEY (campaign_id, player_id)
);

CREATE INDEX IF NOT EXISTS archive_notification_pending
    ON archive_notification_recipients (campaign_id, player_id) WHERE state = 'pending';
