import { RequestError } from './request-error.js';

const reminders = [
  { days: 3, destination: 'daily', message: 'На рабочем столе уже ждёт новое дело. Загляни в архив на „Игру дня“!' },
  { days: 7, destination: 'daily', message: 'Есть минутка на историческую загадку? Сегодня в архиве новое дело.' },
  { days: 30, destination: 'desk', message: 'Архив на месте. Если соскучишься по историческим вопросам, заглядывай!' },
];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const batchSize = 100;
const batchesPerTick = 5;

function launchRefusal(authorization) {
  if (!authorization) return null;
  const params = new URLSearchParams(authorization.match(/^Bearer\s+(\S+)$/i)?.[1]);
  return params.get('vk_are_notifications_enabled') === '0' ? Number(params.get('vk_ts')) : null;
}

export async function sendVkNotifications(key, { message, recipients }) {
  const body = new URLSearchParams({
    v: '5.199',
    access_token: key,
    user_ids: recipients.join(','),
    message,
  });
  const response = await fetch('https://api.vk.ru/method/secure.sendNotification', {
    method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw Object.assign(new Error('VK не подтвердил приём уведомлений.'),{httpStatus:response.status});
  const reply = await response.json();
  if (!Array.isArray(reply?.response) || reply.error) return reply;
  return { response: reply.response.map(user_id => ({ user_id, status: true })) };
}

const subscribed = row => ({
  reminders: Boolean(row?.reminders_since),
  news: Boolean(row?.news_since),
});

export async function createNotifications(database, now, { appId, serviceKey, sendNotifications = sendVkNotifications }, documents) {
  const { rows: zones } = await database.query('SELECT name FROM pg_timezone_names');
  const timeZones = new Set(zones.map(row => row.name));
  const version = [documents.agreement.version, documents.privacy.version];
  const currentDocuments = `EXISTS (
    SELECT 1 FROM archive_legal_acceptances a
    WHERE a.player_id = p.id AND a.agreement_version = $2 AND a.privacy_version = $3
  )`;
  const byTopic = { reminders: 'reminders_since', news: 'news_since' };

  async function visit(player, zone, authorization) {
    const refusal = launchRefusal(authorization);
    const { rows: [row] } = await database.query(`
      UPDATE archive_notification_preferences
         SET last_visit = GREATEST(last_visit, $2),
             last_reminder = 0,
             time_zone = COALESCE($3, time_zone),
             offer_blocked = offer_blocked OR COALESCE(changed_at < to_timestamp($4)
               AND (reminders_since IS NOT NULL OR news_since IS NOT NULL), false),
             reminders_since = CASE WHEN changed_at < to_timestamp($4) THEN NULL ELSE reminders_since END,
             news_since = CASE WHEN changed_at < to_timestamp($4) THEN NULL ELSE news_since END
       WHERE player_id = $1
      RETURNING reminders_since, news_since`,
    [player, now(), timeZones.has(zone) ? zone : null, refusal]);
    return subscribed(row);
  }

  async function consent(player, command) {
    const { topic, enabled, zone } = command ?? {};
    if ((topic !== 'all' && !Object.hasOwn(byTopic, topic)) || typeof enabled !== 'boolean') {
      throw new RequestError(400, 'Проверьте настройки уведомлений.');
    }
    const columns = topic === 'all' ? Object.values(byTopic) : [byTopic[topic]];
    const updates = columns.map(column =>
      `${column} = CASE WHEN $2::timestamptz IS NULL THEN NULL ELSE COALESCE(archive_notification_preferences.${column}, $2) END`
    );
    const timestamp = now();
    const optedIn = enabled ? timestamp : null;
    const { rows: [row] } = await database.query(`
      INSERT INTO archive_notification_preferences (player_id, ${columns.join(', ')}, changed_at, last_visit, time_zone, offer_blocked)
      VALUES ($1, ${columns.map(() => '$2').join(', ')}, $3, $3, COALESCE($4, 'Europe/Moscow'), true)
      ON CONFLICT (player_id) DO UPDATE
        SET ${updates.join(', ')},
            changed_at = GREATEST(archive_notification_preferences.changed_at, $3),
            time_zone = COALESCE($4, archive_notification_preferences.time_zone),
            last_visit = GREATEST(archive_notification_preferences.last_visit, $3), last_reminder = 0, offer_blocked = true
      RETURNING reminders_since, news_since`,
    [player, optedIn, timestamp, timeZones.has(zone) ? zone : null]);
    return subscribed(row);
  }

  async function claimOffer(player, zone) {
    const { rows } = await database.query(`
      INSERT INTO archive_notification_preferences (player_id, changed_at, last_visit, time_zone, offer_shown_at)
      SELECT $1, $2, $2, COALESCE($3,'Europe/Moscow'), $2
       WHERE EXISTS (SELECT 1 FROM archive_quiz_rounds
         WHERE player_id=$1 AND status='finished' OFFSET 1 LIMIT 1)
      ON CONFLICT (player_id) DO UPDATE SET offer_shown_at = EXCLUDED.offer_shown_at
       WHERE NOT archive_notification_preferences.offer_blocked
         AND archive_notification_preferences.reminders_since IS NULL
         AND archive_notification_preferences.news_since IS NULL
         AND (archive_notification_preferences.offer_shown_at IS NULL
           OR (archive_notification_preferences.offer_shown_at AT TIME ZONE 'UTC') + INTERVAL '1 month'
             <= ($2::timestamptz AT TIME ZONE 'UTC'))
      RETURNING player_id`, [player, now(), timeZones.has(zone) ? zone : null]);
    return {show:rows.length===1};
  }

  async function dismissOffer(player) {
    await database.query(`
      UPDATE archive_notification_preferences
         SET offer_shown_at = GREATEST(offer_shown_at, $2::timestamptz)
       WHERE player_id = $1 AND offer_shown_at IS NOT NULL AND NOT offer_blocked`,
    [player, now()]);
  }

  async function queue(command) {
    const { id, message, destination } = command ?? {};
    const text = typeof message === 'string' ? message.trim() : '';
    if (typeof id !== 'string' || !uuid.test(id) || !['desk', 'daily'].includes(destination) ||
        !text || [...text].length > 250 || /[\u0000-\u0008\u000b-\u001f\u007f]/u.test(text)) {
      throw new RequestError(400, 'Проверьте параметры рассылки. Текст должен содержать от 1 до 250 символов.');
    }
    return database.transaction(async db => {
      const { rows: inserted } = await db.query(`
        INSERT INTO archive_notification_campaigns (id, app_id, message, destination, created_at)
        VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING RETURNING id`,
      [id, appId, text, destination, now()]);
      if (inserted.length) {
        await db.query(`
          INSERT INTO archive_notification_recipients (campaign_id, player_id)
          SELECT $4, p.id FROM archive_players p
          JOIN archive_notification_preferences n ON n.player_id = p.id
          WHERE p.vk_app_id = $1 AND n.news_since IS NOT NULL AND ${currentDocuments}`,
        [appId, ...version, id]);
      } else {
        const { rows } = await db.query(`
          SELECT id FROM archive_notification_campaigns
           WHERE id = $1 AND app_id = $2 AND message = $3 AND destination = $4`,
        [id, appId, text, destination]);
        if (!rows.length) throw new RequestError(409, 'Обновите окно рассылок перед отправкой нового сообщения.');
      }
      const { rows: [result] } = await db.query(`
        SELECT count(*)::int AS total FROM archive_notification_recipients WHERE campaign_id = $1`, [id]);
      return result;
    });
  }

  async function overview() {
    const { rows: [audience] } = await database.query(`
      SELECT count(*)::int AS total FROM archive_players p
        JOIN archive_notification_preferences n ON n.player_id = p.id
        WHERE p.vk_app_id = $1 AND n.news_since IS NOT NULL AND ${currentDocuments}`, [appId, ...version]);
    const { rows: campaigns } = await database.query(`
      SELECT c.id, c.message, c.created_at,
             count(*) FILTER (WHERE r.state = 'pending')::int AS pending,
             count(*) FILTER (WHERE r.state = 'sent')::int AS sent,
             count(*) FILTER (WHERE r.state = 'rejected')::int AS rejected,
             count(*) FILTER (WHERE r.state = 'skipped')::int AS skipped,
             count(*) FILTER (WHERE r.state = 'uncertain')::int AS uncertain,
             array_remove(array_agg(DISTINCT r.delivery_error), NULL) AS "deliveryErrors"
        FROM (SELECT * FROM archive_notification_campaigns WHERE app_id = $1 ORDER BY created_at DESC, id DESC LIMIT 10) c
        LEFT JOIN archive_notification_recipients r ON r.campaign_id = c.id
       GROUP BY c.id, c.message, c.created_at ORDER BY c.created_at DESC, c.id DESC`, [appId]);
    return { subscribers: audience.total, campaigns };
  }

  async function deliver(notification, recipients, attemptedAt) {
    if (!recipients.length) return new Map();
    const ids = recipients.map(row => row.vk_user_id);
    let reply;
    try {
      reply = await sendNotifications(serviceKey, { ...notification, recipients: ids });
    } catch (error) {
      const code=Number.isInteger(error?.httpStatus)?`HTTP ${error.httpStatus}`:null;
      console.warn('VK не подтвердил отправку уведомлений.',code ?? 'Нет ответа.');
      return new Map(ids.map(id => [id, {state:'uncertain',code}]));
    }
    if (!Array.isArray(reply?.response)) {
      if (Number.isInteger(reply?.error?.error_code)) {
        console.warn('VK отклонил отправку уведомлений. Код:', reply.error.error_code);
        return new Map(ids.map(id => [id, {state:'rejected',code:`API VK: ${reply.error.error_code}`}]));
      }
      return new Map();
    }
    const statuses = new Map();
    const disabled = [];
    const requested = new Map(recipients.map(row => [row.vk_user_id, row.player_id]));
    for (const item of reply.response) {
      const id = String(item?.user_id);
      if (!requested.has(id)) continue;
      if ([1, 4].includes(item.error?.code)) disabled.push(requested.get(id));
      if (item.status === true) statuses.set(id, {state:'sent'});
      else if (item.status === false || item.error) {
        const code=Number.isInteger(item.error?.code)?`Получатель: ${item.error.code}`:null;
        statuses.set(id, {state:'rejected',code});
      }
    }
    if (disabled.length) {
      await database.query(`
        UPDATE archive_notification_preferences SET reminders_since = NULL, news_since = NULL, changed_at = $2
         WHERE player_id = ANY($1::uuid[]) AND changed_at <= $2`, [disabled, attemptedAt]);
    }
    const recipientErrors=[...new Set([...statuses.values()].map(status=>status.code).filter(Boolean))];
    if (recipientErrors.length) console.warn('VK отклонил уведомления получателей.',recipientErrors.join(', '));
    return statuses;
  }

  async function sendReminder(reminder) {
    const timestamp = now();
    const { rows: claimed } = await database.query(`
      WITH eligible AS (
        SELECT n.player_id
          FROM archive_notification_preferences n JOIN archive_players p ON p.id = n.player_id
          CROSS JOIN LATERAL (SELECT $4::timestamptz AT TIME ZONE n.time_zone AS local_now) clock
          CROSS JOIN LATERAL (SELECT date_trunc('day', clock.local_now) + INTERVAL '19 hours' AS slot) schedule
         WHERE p.vk_app_id = $1 AND ${currentDocuments}
           AND n.reminders_since IS NOT NULL AND n.last_reminder < $5
           AND EXTRACT(HOUR FROM clock.local_now) = 19
           AND n.last_visit <= (schedule.slot AT TIME ZONE n.time_zone) - $5 * INTERVAL '24 hours'
           AND n.last_visit > ((schedule.slot - INTERVAL '1 day') AT TIME ZONE n.time_zone) - $5 * INTERVAL '24 hours'
           AND ($5 = 30 OR NOT EXISTS (
             SELECT 1 FROM archive_quiz_rounds q WHERE q.player_id = p.id AND q.mode = 'day'
               AND q.started_day = ($4::timestamptz AT TIME ZONE 'Europe/Moscow')::date AND q.status = 'finished'
           ))
         ORDER BY n.last_visit, n.player_id LIMIT $6 FOR UPDATE OF n SKIP LOCKED
      )
      UPDATE archive_notification_preferences n SET last_reminder = $5
        FROM eligible WHERE n.player_id = eligible.player_id
      RETURNING n.player_id`, [appId, ...version, timestamp, reminder.days, batchSize]);
    if (!claimed.length) return 0;
    // Persist the attempt before calling VK. A timed-out send may already have arrived.
    const { rows: recipients } = await database.query(`
      SELECT n.player_id, p.vk_user_id FROM archive_notification_preferences n
        JOIN archive_players p ON p.id = n.player_id
       WHERE n.player_id = ANY($4::uuid[]) AND n.last_reminder = $5 AND n.reminders_since IS NOT NULL
         AND p.vk_app_id = $1 AND ${currentDocuments}`, [appId, ...version, claimed.map(row => row.player_id), reminder.days]);
    await deliver(reminder, recipients, timestamp);
    return claimed.length;
  }

  async function sendCampaign() {
    const { rows: [campaign] } = await database.query(`
      SELECT c.id, c.message, c.destination FROM archive_notification_campaigns c
       WHERE c.app_id = $1 AND EXISTS (
         SELECT 1 FROM archive_notification_recipients r WHERE r.campaign_id = c.id AND r.state = 'pending'
       )
       ORDER BY c.created_at, c.id LIMIT 1`, [appId]);
    if (!campaign) return 0;
    const { rows: claimed } = await database.query(`
      WITH pending AS (
        SELECT player_id FROM archive_notification_recipients
         WHERE campaign_id = $1 AND state = 'pending'
         ORDER BY player_id LIMIT $2 FOR UPDATE SKIP LOCKED
      )
      UPDATE archive_notification_recipients r SET state = 'uncertain'
        FROM pending WHERE r.campaign_id = $1 AND r.player_id = pending.player_id
      RETURNING r.player_id`, [campaign.id, batchSize]);
    if (!claimed.length) return 0;
    const attemptedAt = now();
    const { rows: recipients } = await database.query(`
      SELECT p.id AS player_id, p.vk_user_id FROM archive_players p
        JOIN archive_notification_preferences n ON n.player_id = p.id
        JOIN archive_notification_campaigns c ON c.id = $5
       WHERE p.vk_app_id = $1 AND ${currentDocuments}
         AND p.id = ANY($4::uuid[]) AND n.news_since <= c.created_at`,
    [appId, ...version, claimed.map(row => row.player_id), campaign.id]);
    const statuses = await deliver(campaign, recipients, attemptedAt);
    const eligible = new Map(recipients.map(row => [row.player_id, row.vk_user_id]));
    const results = claimed.map(({ player_id }) => {
      if (!eligible.has(player_id)) return {playerId:player_id,state:'skipped'};
      return {playerId:player_id,...(statuses.get(eligible.get(player_id)) ?? {state:'uncertain'})};
    });
    await database.query(`
      UPDATE archive_notification_recipients r SET state = result.state, delivery_error = result.code
        FROM unnest($2::uuid[], $3::text[], $4::text[]) AS result(player_id, state, code)
       WHERE r.campaign_id = $1 AND r.player_id = result.player_id`,
    [campaign.id, results.map(result=>result.playerId), results.map(result=>result.state), results.map(result=>result.code ?? null)]);
    return claimed.length;
  }

  let running;
  function tick() {
    if (running) return running;
    running = (async () => {
      for (const reminder of reminders) {
        for (let batch = 0; batch < batchesPerTick; batch++) {
          if (await sendReminder(reminder) < batchSize) break;
        }
      }
      for (let batch = 0; batch < batchesPerTick; batch++) {
        if (!await sendCampaign()) break;
      }
    })().finally(() => { running = undefined; });
    return running;
  }

  return { visit, consent, claimOffer, dismissOffer, queue, overview, tick };
}
