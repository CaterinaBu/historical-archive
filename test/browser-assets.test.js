import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import test from 'node:test';
import { openDatabase } from '../server/database.js';
import { createArchiveServer } from '../server/index.js';
import { archiveContentPaths, chapterPath, storyIndexPath, storyPath } from '../content/load.js';

const decompress = promisify(gunzip);

function get(base, path, headers, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request(new URL(path, base), { method, headers }, async response => {
      try {
        const chunks = [];
        for await (const chunk of response) chunks.push(chunk);
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) });
      } catch (error) {
        reject(error);
      }
    });
    req.once('error', reject).end();
  });
}

test('startup text uses negotiated gzip, while the story index keeps chapters separate', async t => {
  const database = await openDatabase({ directory: 'memory://' });
  const server = await createArchiveServer(database);
  t.after(async () => {
    await promisify(server.close.bind(server))();
    await database.close();
  });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const base = `http://127.0.0.1:${server.address().port}/`;
  const dataset = archiveContentPaths[0];
  const plain = await get(base, dataset, { 'Accept-Encoding': 'gzip;q=0, *;q=1' });
  const compressed = await get(base, dataset, { 'Accept-Encoding': 'gzip' });
  assert.equal(plain.status, 200);
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(compressed.status, 200);
  assert.equal(compressed.headers['content-encoding'], 'gzip');
  assert.equal(compressed.headers.vary, 'Accept-Encoding');
  assert.equal(Number(compressed.headers['content-length']), compressed.body.length);
  assert.deepEqual(await decompress(compressed.body), plain.body);
  const head = await get(base, dataset, { 'Accept-Encoding': 'gzip' }, 'HEAD');
  assert.equal(head.headers['content-length'], compressed.headers['content-length']);
  assert.equal(head.body.length, 0);
  const cached = await get(base, dataset, { 'Accept-Encoding': 'gzip', 'If-None-Match': compressed.headers.etag });
  assert.equal(cached.status, 304);
  assert.equal(cached.headers.vary, 'Accept-Encoding');
  assert.equal(cached.body.length, 0);

  const full = await (await fetch(new URL(storyPath, base))).json();
  const index = await (await fetch(new URL(storyIndexPath, base))).json();
  assert.deepEqual(index.prologue, full.prologue);
  assert.deepEqual(index.characters, full.characters);
  assert.deepEqual(index.storylines, full.storylines.map(line => ({
    ...line, chapters: line.chapters.map(({ cards, ...metadata }) => metadata),
  })));
  const chapter = full.storylines[0].chapters[0];
  const { cards: finaleCards, ...finaleMetadata } = full.finale;
  assert.deepEqual(index.finale, finaleMetadata);
  for (const [id, cards] of [[chapter.id, chapter.cards], ['finale', finaleCards]]) {
    const response = await fetch(new URL(chapterPath(id), base));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), cards);
  }
  assert.equal((await get(base, chapterPath('missing'))).status, 404);
});
