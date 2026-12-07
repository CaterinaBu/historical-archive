-- Keep a non-profile token for expired orders so a delayed VK callback cannot credit them again.
CREATE TABLE IF NOT EXISTS archive_order_retention_key (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    salt uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO archive_order_retention_key DEFAULT VALUES ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS archive_expired_orders (
    fingerprint bytea PRIMARY KEY,
    receipt integer NOT NULL
);

CREATE OR REPLACE FUNCTION archive_order_fingerprint(app_id text, sandbox boolean, order_number text)
RETURNS bytea LANGUAGE sql STABLE STRICT AS $$
    SELECT sha256(convert_to(salt::text || ':' || app_id || ':' || sandbox::text || ':' || order_number, 'UTF8'))
      FROM archive_order_retention_key WHERE singleton
$$;

CREATE INDEX IF NOT EXISTS archive_orders_retention_cutoff ON archive_orders (changed_at)
    WHERE NOT review_needed;
