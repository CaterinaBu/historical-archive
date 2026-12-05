ALTER TABLE archive_orders ADD COLUMN IF NOT EXISTS refund_requested_at timestamptz,
 ADD COLUMN IF NOT EXISTS refund_requested_by text;
