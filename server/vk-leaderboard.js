import { RequestError } from './request-error.js';
import { vkFriendsConsentVersion } from '../content/vk-friends-consent.js';

const maxScore = 10_000_000;
const unavailable = () => new RequestError(503, 'Таблица VK пока недоступна.');

export async function publishVkScore(serviceKey, userId, score) {
  const body = new URLSearchParams({
    access_token: serviceKey, v: '5.199', user_id: userId, activity_id: '2', value: String(score),
  });
  try {
    const response = await fetch('https://api.vk.ru/method/secure.addAppEvent', {
      method: 'POST', body, signal: AbortSignal.timeout(4000), redirect: 'error',
    });
    if (response.ok) {
      const payload = await response.json();
      if (payload.response === 1) return;
      const code = payload.error?.error_code;
      console.warn('VK не принял результат для таблицы друзей', Number.isInteger(code) ? code : 'без кода');
    } else {
      console.warn('Ошибка HTTP при записи результата в VK', response.status);
    }
  } catch {
    // The network error or VK response may contain credentials. Return a generic error.
  }
  throw unavailable();
}

export function createVkLeaderboard(database, publishScore, now) {
  const currentConsent = 'vk_friends_consent_version = $2 AND vk_friends_revoked_at IS NULL';

  return {
    async hasConsent(playerId) {
      const { rows } = await database.query(`SELECT 1 FROM archive_players
        WHERE id = $1 AND ${currentConsent}`, [playerId, vkFriendsConsentVersion]);
      return Boolean(rows.length);
    },
    async setConsent(playerId, { enabled, version } = {}) {
      if (typeof enabled !== 'boolean') throw new RequestError(400, 'Укажите выбор для рейтинга друзей.');
      if (enabled && version !== vkFriendsConsentVersion) {
        throw new RequestError(409, 'Откройте игру заново, чтобы увидеть актуальные условия рейтинга друзей.');
      }
      const { rows } = enabled
        ? await database.query(`UPDATE archive_players SET
            vk_friends_consented_at = CASE WHEN ${currentConsent} THEN vk_friends_consented_at ELSE $3 END,
            vk_friends_consent_version = $2, vk_friends_revoked_at = NULL
          WHERE id = $1 AND vk_user_id IS NOT NULL RETURNING id`, [playerId, vkFriendsConsentVersion, now()])
        : await database.query(`UPDATE archive_players SET
            vk_friends_revoked_at = CASE WHEN vk_friends_consented_at IS NOT NULL
              THEN COALESCE(vk_friends_revoked_at, $2) END
          WHERE id = $1 AND vk_user_id IS NOT NULL RETURNING id`, [playerId, now()]);
      if (!rows.length) throw new RequestError(401, 'Откройте игру заново из ВКонтакте.');
      return { enabled };
    },
    sync(playerId) {
      // Revoking consent, deleting a profile, and publishing lock the same row.
      return database.transaction(async connection => {
        const { rows: [player] } = await connection.query(`SELECT vk_user_id,
          LEAST(reputation, $3::integer) AS score, vk_published_reputation
          FROM archive_players WHERE id = $1 AND ${currentConsent} FOR UPDATE`,
        [playerId, vkFriendsConsentVersion, maxScore]);
        if (!player?.vk_user_id) return null;
        const { score } = player;
        if (score <= player.vk_published_reputation) return score;
        try {
          await publishScore(player.vk_user_id, score);
        } catch {
          throw unavailable();
        }
        await connection.query('UPDATE archive_players SET vk_published_reputation = $2 WHERE id = $1', [playerId, score]);
        return score;
      });
    },
  };
}
