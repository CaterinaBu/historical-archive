import { randomUUID } from 'node:crypto';
import { RequestError } from './request-error.js';

export const legalDocuments = {
  terms: 'Пользовательское соглашение', policy: 'Политика конфиденциальности',
  processing: 'Согласие на получение имени, фамилии и фото из VK',
  publication: 'Согласие на распространение персональных данных',
};

export function privacyService(database, now, config) {
  const versions = config && Object.fromEntries(
    Object.keys(legalDocuments).map(key => [key,config.documents[key].version]));

  async function active(connection, player, date) {
    const {rows:[permission]} = await connection.query(`
      SELECT id, publish_name AS name, publish_photo AS photo
        FROM archive_ranking_consents
       WHERE player_id = $1 AND revoked_at IS NULL AND expires_at > $2::timestamptz
         AND processing_version = $3 AND publication_version = $4
    `, [player,date,versions?.processing ?? null,versions?.publication ?? null]);
    return permission ?? null;
  }

  async function state(connection, player) {
    const {rows:[record]} = await connection.query(
      'SELECT ranking_privacy FROM archive_players WHERE id = $1', [player]);
    if (!record) throw new RequestError(401,'Откройте игру заново из ВКонтакте.');
    const {rows:[acceptance]} = versions ? await connection.query(`
      SELECT accepted_at AS "acceptedAt" FROM archive_legal_acceptances
       WHERE player_id = $1 AND terms_version = $2 AND privacy_version = $3
    `, [player,versions.terms,versions.policy]) : {rows:[]};
    const permission = await active(connection,player,now().toISOString());
    return { versions, durationDays:config?.durationDays, acceptedAt:acceptance?.acceptedAt ?? null,
      choice:permission ? 'profile' : record.ranking_privacy ? 'anonymous' : null,
      fields:permission ? {name:permission.name,photo:permission.photo} : null };
  }

  async function lock(connection, player) {
    const {rows:[record]} = await connection.query(
      'SELECT id FROM archive_players WHERE id = $1 FOR UPDATE', [player]);
    if (!record) throw new RequestError(401,'Откройте игру заново из ВКонтакте.');
  }

  return {
    state: player => player ? state(database,player) : {versions, durationDays:config?.durationDays, acceptedAt:null, choice:null, fields:null},
    async accept(player, input) {
      if (!versions || input?.terms !== versions.terms || input?.policy !== versions.policy) {
        throw new RequestError(409,'Откройте действующие документы и подтвердите их отдельно.');
      }
      await database.query(`INSERT INTO archive_legal_acceptances
        (player_id,terms_version,privacy_version,accepted_at) VALUES ($1,$2,$3,$4)
        ON CONFLICT DO NOTHING`, [player,versions.terms,versions.policy,now().toISOString()]);
      return state(database,player);
    },
    choice(player,input) {
      return database.transaction(async connection => {
        await lock(connection,player);
        const date = now();
        let receipt;
        if (input?.choice === 'profile') {
          const {name,photo,subjectName,subjectContact,conditions} = input;
          const current = await state(connection,player);
          if (!current.acceptedAt || input.processing !== versions?.processing || input.publication !== versions?.publication ||
              typeof name !== 'boolean' || typeof photo !== 'boolean' || !(name || photo) ||
              typeof subjectName !== 'string' || subjectName.trim().length < 3 || subjectName.length > 180 ||
              typeof subjectContact !== 'string' || subjectContact.trim().length < 4 || subjectContact.length > 220 ||
              !Object.hasOwn(config.conditions,conditions)) {
            throw new RequestError(400,'Заполните отдельные согласия и выберите данные для показа.');
          }
          receipt = randomUUID();
        } else if (input?.choice !== 'anonymous') {
          throw new RequestError(400,'Выберите отображение в рейтингах.');
        }
        await connection.query(`UPDATE archive_ranking_consents SET revoked_at = $2
          WHERE player_id = $1 AND revoked_at IS NULL`, [player,date.toISOString()]);
        await connection.query(`UPDATE archive_players SET ranking_privacy = $2, display_name = NULL, display_photo = NULL
          WHERE id = $1`, [player,input.choice]);
        if (receipt) {
          const expires = new Date(date.getTime()+config.durationDays*86400000).toISOString();
          await connection.query(`INSERT INTO archive_ranking_consents
            (id,player_id,processing_version,publication_version,publish_name,publish_photo,subject_name,
             subject_contact,public_conditions,granted_at,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [receipt,player,versions.processing,versions.publication,input.name,input.photo,input.subjectName.trim(),
            input.subjectContact.trim(),config.conditions[input.conditions],date.toISOString(),expires]);
        }
        return {...await state(connection,player),receipt};
      });
    },
    display(player, {receipt,name,photo}) {
      return database.transaction(async connection => {
        await lock(connection,player);
        const permission = await active(connection,player,now().toISOString());
        if (!permission || permission.id !== receipt) {
          throw new RequestError(403,'Получение профиля VK требует действующего согласия.');
        }
        if (permission.name && !name) throw new RequestError(400,'VK не передал имя профиля.');
        await connection.query('UPDATE archive_players SET display_name = $2, display_photo = $3 WHERE id = $1',
          [player,permission.name ? name : null,permission.photo ? photo : null]);
        return {};
      });
    },
  };
}
