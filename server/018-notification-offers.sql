ALTER TABLE archive_notification_preferences ADD COLUMN IF NOT EXISTS offer_shown_at timestamptz;
ALTER TABLE archive_notification_preferences ADD COLUMN IF NOT EXISTS offer_blocked boolean NOT NULL DEFAULT false;
ALTER TABLE archive_notification_recipients ADD COLUMN IF NOT EXISTS delivery_error text;

UPDATE archive_notification_preferences SET offer_blocked = true
 WHERE offer_shown_at IS NULL AND NOT offer_blocked;
