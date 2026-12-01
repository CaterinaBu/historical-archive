import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { archiveContentPaths, createArchiveContent } from '../content/load.js';
import { audioDefaults, localFindIds } from '../content/profile-rules.js';
import { hintInfo, researchProducts } from '../content/shop-rules.js';
import { openDatabase } from './database.js';
import { createQuiz } from './quiz.js';
import { RequestError } from './request-error.js';
import { legalDocuments, privacyService } from './privacy.js';
import { createVkLaunchVerifier } from './vk-launch.js';

const cookieName = 'archive-local-player';
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const playerCookie = new RegExp(`(?:^|; *)${cookieName}=(${uuid})(?:;|$)`);
const roundRoute = new RegExp(`^/api/quiz/(${uuid})(/answer)?$`);
const shopRoute = new RegExp(`^/api/shop/(${uuid})$`);
const roundIdPattern = new RegExp(`^${uuid}$`);
const root = new URL('../', import.meta.url);
const browserFiles = new Set([
  'index.html', 'app.js', 'bootstrap.js', 'audio.js', 'daily.js', 'questions.js', 'progress-api.js', 'styles.css',
  'privacy-ui.js', 'content/load.js', 'content/finds.js', 'content/profile-rules.js', 'content/shop-rules.js', ...archiveContentPaths,
]);
const contentTypes = {
  '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
};
const mediaFile = /^assets\/(?:audio|avatars|category-icons|finds|illustrations|portraits)\/[a-zA-Z0-9_-]+\.(?:png|webp|mp3|wav)$/;

function json(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(payload));
}

async function readJson(request, limit = 1024) {
  if (request.headers['content-type'] !== 'application/json') throw new RequestError(415, 'Ожидается JSON.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new RequestError(413, 'Запрос слишком длинный.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'Запрос не удалось прочитать.');
  }
}

async function readAnswer(request) {
  const { position, choice } = (await readJson(request)) ?? {};
  if (!Number.isSafeInteger(position) || position < 0 || !Number.isInteger(choice) || choice < 0 || choice >= 4) {
    throw new RequestError(400, 'Номер вопроса или ответа вне диапазона.');
  }
  return { position, choice };
}

const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);

function validAudio(audio, full = false) {
  if (!isRecord(audio)) return false;
  const fields = Object.keys(audio);
  if (full && fields.length !== Object.keys(audioDefaults).length) return false;
  return fields.every(field => {
    if (!Object.hasOwn(audioDefaults, field)) return false;
    const value = audio[field];
    return typeof audioDefaults[field] === 'boolean' ? typeof value === 'boolean'
      : Number.isInteger(value) && value >= 0 && value <= 100;
  });
}

async function readProfile(request) {
  const payload = await readJson(request);
  if (!isRecord(payload)) throw new RequestError(400, 'Неверные данные профиля.');
  const { finds = [], audio = {}, initialAudio = null } = payload;
  if (!Array.isArray(finds) || finds.length > localFindIds.size || !finds.every(id => localFindIds.has(id)) ||
      !validAudio(audio) || (initialAudio !== null && !validAudio(initialAudio, true))) {
    throw new RequestError(400, 'Неверные данные находок или звука.');
  }
  return { finds: Object.fromEntries(finds.map(id => [id, true])), audio, initialAudio };
}

async function readDisplay(request) {
  const { receipt, name, photo } = (await readJson(request)) ?? {};
  const displayName = typeof name === 'string' && name.trim().replace(/\s+/g, ' ');
  if (!roundIdPattern.test(receipt ?? '') || (name != null && (!displayName || displayName.length > 100))) throw new RequestError(400, 'Неверное имя в профиле.');
  const url = typeof photo === 'string' && URL.canParse(photo) ? new URL(photo) : null;
  const displayPhoto = url?.protocol === 'https:' && !url.username && !url.password &&
    /(^|\.)(userapi\.com|vkuserphoto\.ru|vk\.com|vk\.ru)$/i.test(url.hostname) ? url.href : null;
  return { receipt, name: displayName || null, photo: displayPhoto };
}

async function readShopCommand(request) {
  const { kind,hint,roundId,position,product,personId,fact,sum } = (await readJson(request)) ?? {};
  const knownHint = typeof hint === 'string' && Object.hasOwn(hintInfo,hint);
  if (kind === 'buy' && knownHint) return { kind,hint };
  if (['apply','rush'].includes(kind) && knownHint && typeof roundId === 'string' && roundIdPattern.test(roundId) &&
      Number.isSafeInteger(position) && position >= 0) return { kind,hint,roundId,position };
  if (kind === 'research' && typeof product === 'string' && Object.hasOwn(researchProducts,product) &&
      typeof personId === 'string' && (product === 'all' || typeof fact === 'string')) {
    return { kind,product,personId,fact:product === 'fact' ? fact : null };
  }
  if (kind === 'donate' && Number.isSafeInteger(sum) && sum > 0 && sum <= 2147483647) return { kind,sum };
  throw new RequestError(400, 'Проверьте параметры покупки или перевода.');
}

async function handleApi(request, response, url, quiz, vk, privacy, legal, rankingUpdates) {
  const path = url.pathname;
  const loadProgress = request.method === 'GET' && path === '/api/progress';
  let player;
  if (vk) {
    const userId = vk.verify(request.headers.authorization);
    if (!userId) throw new RequestError(401, 'Откройте игру заново из ВКонтакте.');
    const isAcceptance = request.method === 'POST' && path === '/api/legal/accept';
    const input = isAcceptance ? await readJson(request) : null;
    const validAcceptance = legal && input?.terms === legal.documents.terms.version && input?.policy === legal.documents.policy.version;
    player = await quiz.vkPlayer(vk.appId, userId, Boolean(validAcceptance || (!legal && loadProgress)));
    if (isAcceptance) return json(response, 200, await privacy.accept(player,input));
    if (request.method === 'GET' && path === '/api/privacy') {
      return json(response, 200, await privacy.state(player));
    }
    if (request.method === 'PUT' && path === '/api/privacy' && player && legal) {
      const result = await privacy.choice(player,await readJson(request,4096));
      rankingUpdates.broadcast();
      return json(response, 200, result);
    }
    if (legal) {
      const status = await privacy.state(player);
      if (!status.acceptedAt || !status.choice) {
        throw new RequestError(403,'Подтвердите документы и выберите отображение в рейтингах.');
      }
    }
    if (request.method === 'PATCH' && path === '/api/display') {
      if (!legal) throw new RequestError(403,'Получение профиля VK пока недоступно.');
      const result = await privacy.display(player,await readDisplay(request));
      rankingUpdates.broadcast();
      return json(response, 200, result);
    }
    if (loadProgress) return json(response, 200, { ...await quiz.progress(player), settingsProfile: player });
  } else {
    player = request.headers.cookie?.match(playerCookie)?.[1];
  }
  if (loadProgress) {
    const existing = player && await quiz.progress(player);
    if (existing) return json(response, 200, existing);
    const id = randomUUID();
    await quiz.createPlayer(id);
    response.setHeader('Set-Cookie', `${cookieName}=${id}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict`);
    return json(response, 200, await quiz.progress(id));
  }
  if (!player) throw new RequestError(401, 'Откройте игру, чтобы начать тестовую сессию.');
  const shop = path.match(shopRoute);
  if (request.method === 'PUT' && shop) return json(response, 200, await quiz.shop(player,shop[1],await readShopCommand(request)));
  if (request.method === 'PATCH' && path === '/api/profile') return json(response, 200, await quiz.updateProfile(player, await readProfile(request)));
  if (request.method === 'GET' && path === '/api/rankings') {
    return json(response, 200, await quiz.rankings(player, vk && legal && (await privacy.state(player)).versions));
  }
  if (vk && legal && request.method === 'GET' && path === '/api/rankings/events') {
    return rankingUpdates.subscribe(response);
  }
  if (request.method === 'POST' && path === '/api/day-entry') return json(response, 200, await quiz.dayEntry(player));
  if (request.method === 'POST' && path === '/api/day-notice') {
    const { kind, day } = (await readJson(request)) ?? {};
    if (!['salary', 'yesterday'].includes(kind) || !Number.isInteger(day) || day < 0 || day > 100000) {
      throw new RequestError(400, 'Неверная дата уведомления.');
    }
    return json(response, 200, await quiz.acknowledge(player, kind, day));
  }
  const round = path.match(roundRoute);
  if (!round) throw new RequestError(404, 'Адрес не найден.');
  const [, id, answer] = round;
  if (request.method === 'PUT' && !answer) {
    const mode = url.searchParams.get('mode') ?? 'normal';
    if (!['normal', 'day'].includes(mode)) throw new RequestError(400, 'Неизвестный тип викторины.');
    return json(response, 200, await quiz.start(player, id, mode));
  }
  if (request.method === 'POST' && answer) {
    const { position, choice } = await readAnswer(request);
    return json(response, 200, await quiz.answer(player, id, position, choice));
  }
  if (request.method === 'DELETE' && !answer) return json(response, 200, await quiz.abandon(player, id));
  throw new RequestError(405, 'Метод не поддерживается.');
}

async function serveBrowser(request, response, path, index, vkBridge) {
  if (request.method !== 'GET' && request.method !== 'HEAD') throw new RequestError(405, 'Метод не поддерживается.');
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (name === 'index.html') {
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    });
    response.end(request.method === 'HEAD' ? undefined : index);
    return;
  }
  const file = vkBridge && name === 'vendor/vk-bridge.js' ? vkBridge :
    (browserFiles.has(name) || mediaFile.test(name)) ? new URL(name, root) : null;
  if (!file) throw new RequestError(404, 'Файл не найден.');
  const entry = await stat(file).catch(error => {
    if (error.code === 'ENOENT') throw new RequestError(404, 'Файл не найден.');
    throw error;
  });
  response.writeHead(200, { 'Content-Type': contentTypes[extname(name)], 'Content-Length': entry.size });
  if (request.method === 'HEAD') response.end();
  else await pipeline(createReadStream(file), response);
}

function rankingChangeStream() {
  const clients = new Set();
  return {
    subscribe(response) {
      response.writeHead(200, {
        'Content-Type':'text/event-stream; charset=utf-8', 'Cache-Control':'no-store',
        'X-Accel-Buffering':'no',
      });
      response.write('data: ready\n\n');
      clients.add(response);
      const timer = setTimeout(() => response.end(),20000);
      response.once('close',()=>{clearTimeout(timer);clients.delete(response);});
    },
    broadcast() {
      for (const response of clients) response.write('data: changed\n\n');
    },
  };
}

function validateLegal(legal) {
  if (legal.draft || !Number.isSafeInteger(legal.durationDays) || legal.durationDays < 1 || legal.durationDays > 3650 ||
      !['none','limited'].every(key => typeof legal.conditions?.[key] === 'string' && legal.conditions[key].trim()) ||
      !Object.keys(legalDocuments).every(key => {
        const doc = legal.documents?.[key];
        return typeof doc?.version === 'string' && doc.version.trim() &&
          typeof doc.text === 'string' && doc.text.trim();
      })) throw new Error('Укажите действующие версии текстов, условия распространения и срок согласия.');
}

function serveLegal(request,response,path,legal) {
  const key = path.slice('/legal/'.length);
  if (!legal || !Object.hasOwn(legalDocuments,key)) throw new RequestError(404,'Документ не найден.');
  if (!['GET','HEAD'].includes(request.method)) throw new RequestError(405,'Метод не поддерживается.');
  const {version,text} = legal.documents[key];
  response.writeHead(200, {
    'Content-Type':'text/plain; charset=utf-8', 'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
  });
  response.end(request.method === 'HEAD' ? undefined : legalDocuments[key]+'\nВерсия '+version+'\n\n'+text);
}

export async function createArchiveServer(database, now = () => new Date(), vkConfig = {}) {
  const { appId, secret, tunnelHost, legal } = vkConfig;
  if (legal) validateLegal(legal);
  const privacy = privacyService(database, now, legal);
  const rankingUpdates = rankingChangeStream();
  const vk = appId || secret ? { appId, verify: createVkLaunchVerifier(appId, secret, now) } : null;
  if (tunnelHost && (!vk || !/^[a-z0-9][a-z0-9.-]+(?::\d+)?$/i.test(tunnelHost))) {
    throw new Error('В VK_TUNNEL_HOST укажите имя тестового хоста без протокола и пути.');
  }
  const read = name => readFile(new URL(name, root), 'utf8');
  const [html, ...sources] = await Promise.all([read('index.html'), ...archiveContentPaths.map(read)]);
  const vkBridge = vk ? new URL(import.meta.resolve('@vkontakte/vk-bridge/dist/browser.min.js')) : null;
  let index = html.replace('<body>', vk ? '<body data-progress="database" data-platform="vk">' : '<body data-progress="database">');
  if (vk) index = index.replace('<script type="module"', '<script src="vendor/vk-bridge.js"></script>\n<script type="module"');
  const quiz = createQuiz(database, createArchiveContent(...sources.map(source => JSON.parse(source))), now);

  return createServer(async (request, response) => {
    try {
      const host = request.headers.host ?? '';
      if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host) && host.toLowerCase() !== tunnelHost?.toLowerCase()) {
        throw new RequestError(403, 'Локальный сервер доступен только с этого компьютера.');
      }
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await handleApi(request, response, url, quiz, vk, privacy, legal, rankingUpdates);
      else if (url.pathname.startsWith('/legal/')) serveLegal(request,response,url.pathname,legal);
      else await serveBrowser(request, response, url.pathname, index, vkBridge);
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      if (error instanceof RequestError) json(response, error.status, { error: error.message });
      else {
        console.error(error);
        json(response, 500, { error: 'Не удалось сохранить или загрузить прогресс. Попробуйте ещё раз.' });
      }
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const database = await openDatabase({ url: process.env.DATABASE_URL });
  try {
    const server = await createArchiveServer(database, undefined, {
      appId: process.env.VK_APP_ID, secret: process.env.VK_APP_SECRET, tunnelHost: process.env.VK_TUNNEL_HOST,
      legal: process.env.ARCHIVE_LEGAL_FILE ? JSON.parse(await readFile(process.env.ARCHIVE_LEGAL_FILE,'utf8')) : null,
    });
    const port = Number(process.env.PORT ?? 3000);
    await new Promise((resolve, reject) => server.listen(port, '127.0.0.1', resolve).once('error', reject));
    console.log(`Исторический архив: http://127.0.0.1:${server.address().port}`);
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.once(signal, () => server.close(() => database.close().catch(console.error)));
    }
  } catch (error) {
    await database.close();
    throw error;
  }
}
