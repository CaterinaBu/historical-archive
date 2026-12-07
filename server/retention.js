const dayMs = 86_400_000;
export const analyticsDays = 30;
export const analyticsCutoff = date => new Date(date.getTime() - analyticsDays * dayMs).toISOString();

export async function pruneFirstRoundAnalytics(db, now) {
  await db.query('DELETE FROM archive_first_round_analytics WHERE consented_at < $1', [analyticsCutoff(now)]);
}

export async function enforceDataRetention(database, now) {
  await pruneFirstRoundAnalytics(database, now);
  // The delete and marker insert commit together. A VK retry can see either the
  // full order or its marker, including when it waits for the row being removed.
  await database.query(`
    WITH eligible AS (
      SELECT receipt FROM archive_orders
       WHERE changed_at <= (($1::timestamptz AT TIME ZONE 'UTC') - INTERVAL '3 years') AT TIME ZONE 'UTC'
         AND NOT review_needed
         AND (state <> 'chargeable' OR refund_requested_at IS NULL)
       FOR UPDATE SKIP LOCKED
    ), removed AS (
      DELETE FROM archive_orders o USING eligible WHERE o.receipt = eligible.receipt
      RETURNING o.app, o.test, o.order_id, o.receipt
    )
    INSERT INTO archive_expired_orders (fingerprint, receipt)
    SELECT archive_order_fingerprint(app, test, order_id), receipt FROM removed
    ON CONFLICT (fingerprint) DO NOTHING`, [now]);
}
