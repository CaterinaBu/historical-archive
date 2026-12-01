async function ranking(connection, playerId, day, patrons, consent) {
  const { rows } = await connection.query(`
    WITH candidates AS (
      SELECT player.id,
             CASE WHEN $3 THEN player.donations WHEN $2::date IS NULL THEN player.reputation ELSE daily.score END AS score,
             CASE WHEN permission.publish_name AND player.display_name IS NOT NULL THEN player.display_name
                  WHEN player.vk_app_id IS NOT NULL THEN 'Архивист ' || upper(substr(md5(player.id::text), 1, 12))
                  ELSE NULL END AS name,
             CASE WHEN permission.publish_photo THEN player.display_photo ELSE NULL END AS photo,
             CASE WHEN (permission.publish_name AND player.display_name IS NOT NULL)
                        OR (permission.publish_photo AND player.display_photo IS NOT NULL)
                  THEN permission.public_conditions END AS "publicConditions"
        FROM archive_players AS player
        JOIN archive_players AS viewer ON viewer.id = $1 AND player.vk_app_id IS NOT DISTINCT FROM viewer.vk_app_id
        LEFT JOIN archive_daily_scores AS daily ON daily.player_id = player.id AND daily.day = $2::date
        LEFT JOIN archive_ranking_consents AS permission ON permission.player_id = player.id
          AND permission.revoked_at IS NULL AND permission.expires_at > $4::timestamptz
          AND permission.processing_version = $5 AND permission.publication_version = $6
       WHERE CASE WHEN $3 THEN player.donations > 0
                  WHEN $2::date IS NOT NULL THEN daily.player_id IS NOT NULL
                  ELSE player.reputation > 0 OR player.id = $1 OR EXISTS (
             SELECT 1 FROM archive_quiz_rounds WHERE player_id = player.id AND finished_day IS NOT NULL
           ) END
    ), ranked AS (
      SELECT *, RANK() OVER (ORDER BY score DESC)::integer AS place,
             ROW_NUMBER() OVER (ORDER BY score DESC, id) AS sequence FROM candidates
    )
    SELECT place, score, name, photo, id = $1 AS "isSelf", "publicConditions"
      FROM ranked WHERE sequence <= 50 OR id = $1 ORDER BY sequence`,
  [playerId,day,patrons,consent.now,consent.processingVersion ?? null,consent.publicationVersion ?? null]);
  return rows.map(({publicConditions,...row}) => publicConditions ? {...row,publicConditions} : row);
}

export async function rankings(connection, playerId, date, previousDate, consent) {
  return {
    reputation: await ranking(connection, playerId, null, false, consent),
    today: await ranking(connection, playerId, date, false, consent),
    yesterday: await ranking(connection, playerId, previousDate, false, consent),
    patrons: await ranking(connection, playerId, null, true, consent),
  };
}

export async function yesterdayResult(connection, playerId, date) {
  const { rows: [result] } = await connection.query(`
    SELECT mine.score, 1 + (
      SELECT COUNT(*)::integer FROM archive_daily_scores AS other
        JOIN archive_players AS rival ON rival.id = other.player_id
       WHERE other.day = mine.day AND other.score > mine.score
         AND rival.vk_app_id IS NOT DISTINCT FROM viewer.vk_app_id
    ) AS place
      FROM archive_daily_scores AS mine JOIN archive_players AS viewer ON viewer.id = mine.player_id
     WHERE mine.player_id = $1 AND mine.day = $2::date - 1
       AND (viewer.yesterday_seen_day IS NULL OR viewer.yesterday_seen_day < mine.day)`, [playerId, date]);
  return result ?? null;
}

export async function addDailyScore(connection, player, date, score) {
  await connection.query(`INSERT INTO archive_daily_scores (player_id, day, score)
    VALUES ($1, $2, $3)
    ON CONFLICT (player_id, day) DO UPDATE SET
      score = archive_daily_scores.score + EXCLUDED.score`,
  [player.id, date, score]);
}
