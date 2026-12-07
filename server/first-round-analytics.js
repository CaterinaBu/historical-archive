import {RequestError} from './request-error.js';

import { analyticsCutoff, analyticsDays, pruneFirstRoundAnalytics } from './retention.js';

const dayMs = 86400000;
const eligible = `NOT (p.finds ? '01') AND NOT EXISTS (
  SELECT 1 FROM archive_quiz_rounds WHERE player_id=p.id
)`;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function createFirstRoundAnalytics(database, now, privacyVersion) {
  let prunedOn;
  const cutoff = () => analyticsCutoff(now());

  async function prune() {
    const day = Math.floor(now().getTime()/dayMs);
    if (day === prunedOn) return;
    await pruneFirstRoundAnalytics(database,now());
    prunedOn=day;
  }

  async function status(connection, player) {
    const {rows:[row]} = await connection.query(`SELECT ${eligible} AS eligible,
      a.player_id IS NOT NULL AS enabled, a.round_id AS "roundId", a.results_opened AS "resultsOpened"
      FROM archive_players p LEFT JOIN archive_first_round_analytics a
        ON a.player_id=p.id AND a.consented_at >= $2 WHERE p.id=$1`,[player,cutoff()]);
    return row ?? {eligible:false,enabled:false};
  }

  return {
    async state(player) {
      await prune();
      return status(database,player);
    },
    consent(player,enabled) {
      if (typeof enabled !== 'boolean') throw new RequestError(400,'Укажите выбор для аналитики.');
      return database.transaction(async connection => {
        await connection.query('SELECT id FROM archive_players WHERE id=$1 FOR UPDATE',[player]);
        if (enabled) {
          await connection.query(`INSERT INTO archive_first_round_analytics(player_id,consented_at,privacy_version)
            SELECT p.id,$2,$3 FROM archive_players p WHERE p.id=$1 AND ${eligible}
            ON CONFLICT (player_id) DO NOTHING`,[player,now().toISOString(),privacyVersion]);
        } else {
          await connection.query('DELETE FROM archive_first_round_analytics WHERE player_id=$1',[player]);
        }
        return status(connection,player);
      });
    },
    async event(player,{event,roundId} = {}) {
      if (event === 'prologue_open' || event === 'prologue_done') {
        await database.query(`UPDATE archive_first_round_analytics SET prologue_opened=true,
          prologue_done=prologue_done OR $2::boolean WHERE player_id=$1 AND consented_at >= $3`,
        [player,event==='prologue_done',cutoff()]);
      } else if (event === 'results_open' && typeof roundId === 'string' && uuid.test(roundId)) {
        await database.query(`UPDATE archive_first_round_analytics a SET results_opened=true
          FROM archive_quiz_rounds r WHERE a.player_id=$1 AND a.round_id=$2 AND a.consented_at >= $3
            AND r.player_id=a.player_id AND r.id=a.round_id AND r.status='finished'`,[player,roundId,cutoff()]);
      } else {
        throw new RequestError(400,'Неизвестное событие аналитики.');
      }
      return {ok:true};
    },
    async firstRound(connection,player,round) {
      const {rows} = await connection.query(`UPDATE archive_first_round_analytics SET round_id=$2,
        prologue_opened=true,prologue_done=true WHERE player_id=$1 AND (round_id IS NULL OR round_id=$2)
          AND consented_at >= $3 RETURNING round_id`,
      [player,round,cutoff()]);
      return rows.length > 0;
    },
    async report() {
      await prune();
      const {rows:[counts]} = await database.query(`SELECT
        count(*)::integer AS joined,
        count(*) FILTER (WHERE a.prologue_opened)::integer AS "prologueOpened",
        count(*) FILTER (WHERE a.prologue_done)::integer AS "prologueDone",
        count(r.id)::integer AS "roundStarted",
        count(*) FILTER (WHERE jsonb_array_length(r.answers)>0 OR r.retry_attempts<>'{}'::jsonb)::integer AS "firstAnswer",
        count(*) FILTER (WHERE r.status='finished')::integer AS finished,
        count(*) FILTER (WHERE a.results_opened)::integer AS "resultsOpened",
        count(*) FILTER (WHERE r.status='abandoned')::integer AS abandoned,
        count(*) FILTER (WHERE r.status='active')::integer AS unfinished
        FROM archive_first_round_analytics a LEFT JOIN archive_quiz_rounds r
          ON r.player_id=a.player_id AND r.id=a.round_id WHERE a.consented_at >= $1`,[cutoff()]);
      return {days:analyticsDays,counts};
    },
  };
}
