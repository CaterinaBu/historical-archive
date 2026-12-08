import { RequestError } from './request-error.js';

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

export function createVkLeaderboard(database, publishScore) {
  const pending = new Map();
  const deleting = new Set();

  async function publish(playerId) {
    const { rows: [player] } = await database.query(`SELECT vk_user_id,
      LEAST(reputation, $2::integer) AS score, vk_published_reputation
      FROM archive_players WHERE id = $1`, [playerId, maxScore]);
    if (!player?.vk_user_id) throw new RequestError(401, 'Откройте игру заново из ВКонтакте.');
    const { score } = player;
    if (score <= player.vk_published_reputation) return score;
    try {
      await publishScore(player.vk_user_id, score);
    } catch {
      throw unavailable();
    }
    await database.query(`UPDATE archive_players SET vk_published_reputation = GREATEST(vk_published_reputation, $2)
      WHERE id = $1`, [playerId, score]);
    return score;
  }

  return {
    sync(playerId) {
      if (deleting.has(playerId)) return Promise.reject(unavailable());
      // A queued attempt reads the latest committed reputation once the previous write finishes.
      const previous = pending.get(playerId);
      const task = (previous ?? Promise.resolve()).catch(() => {}).then(() => publish(playerId))
        .finally(() => { if (pending.get(playerId) === task) pending.delete(playerId); });
      pending.set(playerId, task);
      return task;
    },
    async beforeDeletion(playerId, erase) {
      if (deleting.has(playerId)) throw new RequestError(409,'Удаление уже выполняется.');
      deleting.add(playerId);
      try {
        await pending.get(playerId)?.catch(() => {});
        return await erase();
      } finally {
        deleting.delete(playerId);
      }
    },
  };
}
