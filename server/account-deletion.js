import {open, readdir, stat} from 'node:fs/promises';
import {isAbsolute, join} from 'node:path';
import {RequestError} from './request-error.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function erase(connection, player) {
  await connection.query('DELETE FROM archive_shop_operations WHERE player_id=$1',[player]);
  await connection.query('DELETE FROM archive_daily_scores WHERE player_id=$1',[player]);
  await connection.query('DELETE FROM archive_quiz_rounds WHERE player_id=$1',[player]);
  await connection.query('DELETE FROM archive_players WHERE id=$1',[player]);
}

export async function openDeletionJournal(database, directory) {
  if (!directory) return null;
  if (!isAbsolute(directory)) throw new Error('VK_DELETION_JOURNAL указывает на отдельный абсолютный путь.');
  const info = await stat(directory);
  if (!info.isDirectory() || (info.mode & 0o077)) {
    throw new Error('Журнал удалений должен быть доступен только владельцу.');
  }

  async function record(player) {
    // This journal is stored outside the database backup. Its UUID markers have no payload.
    let marker;
    try {marker = await open(join(directory,player),'wx',0o600);} catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (marker) {
      try {await marker.sync();} finally {await marker.close();}
    }
    const handle = await open(directory,'r');
    try {await handle.sync();} finally {await handle.close();}
  }

  // Run before serving traffic, including after restoring a backup.
  for (const entry of await readdir(directory,{withFileTypes:true})) {
    if (!uuid.test(entry.name)) continue;
    if (!entry.isFile()) throw new Error('Некорректная запись в журнале удалений.');
    await database.transaction(connection => erase(connection,entry.name));
  }

  return {
    deletePlayer(appId,userId,expected) {
      if (typeof expected !== 'string' || !uuid.test(expected)) {
        throw new RequestError(400,'Откройте игру заново и повторите подтверждение.');
      }
      return database.transaction(async connection => {
        const {rows:[player]} = await connection.query(
          'SELECT id FROM archive_players WHERE vk_app_id=$1 AND vk_user_id=$2 FOR UPDATE',[appId,userId],
        );
        if (!player) return;
        if (player.id !== expected) throw new RequestError(409,'Этот запрос относится к другому игровому профилю.');
        await record(player.id);
        await erase(connection,player.id);
      });
    },
  };
}
