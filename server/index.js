import {paymentAdmin} from './refunds.js';
import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { archiveContentPaths, createArchiveContent } from '../content/load.js';
import { createBrowserAsset, sendBrowserAsset, storyAssets } from './browser-assets.js';
import { audioDefaults, localFindIds, trainingSections } from '../content/profile-rules.js';
import { hintInfo, researchProducts } from '../content/shop-rules.js';
import { openDatabase } from './database.js';
import { createOrders } from './orders.js';
import { createLegalAcceptance } from './legal.js';
import { openDeletionJournal } from './account-deletion.js';
import { createFirstRoundAnalytics } from './first-round-analytics.js';
import { createNotifications } from './notifications.js';
import { enforceDataRetention } from './retention.js';
import { createQuiz } from './quiz.js';
import { RequestError } from './request-error.js';
import { createRequestRateLimit, readRequestBody } from './request-limits.js';
import { createVkLaunchVerifier } from './vk-launch.js';
import { createVkLeaderboard, publishVkScore } from './vk-leaderboard.js';

const cookieName = 'archive-local-player';
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const playerCookie = new RegExp(`(?:^|; *)${cookieName}=(${uuid})(?:;|$)`);
const roundRoute = new RegExp(`^/api/quiz/(${uuid})(/answer)?$`);
const shopRoute = new RegExp(`^/api/shop/(${uuid})$`);
const roundIdPattern = new RegExp(`^${uuid}$`);
const root = new URL('../', import.meta.url);
const browserFiles = new Set([
  'app.js', 'ads.js', 'bootstrap.js', 'audio.js', 'daily.js', 'questions.js', 'progress-api.js', 'publication.js', 'styles.css',
  'content/load.js', 'content/finds.js', 'content/profile-rules.js', 'content/shop-rules.js', 'content/collection-training.js',
  'content/vk-friends-consent.js', 'content/starter-quiz.js',
  ...archiveContentPaths,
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

function readJson(request, body) {
  if (request.headers['content-type'] !== 'application/json') throw new RequestError(415, 'Ожидается JSON.');
  try {
    return JSON.parse(body);
  } catch {
    throw new RequestError(400, 'Запрос не удалось прочитать.');
  }
}

function readAnswer(payload) {
  const { position, choice } = payload ?? {};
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

function readProfile(payload) {
  if (!isRecord(payload)) throw new RequestError(400, 'Неверные данные профиля.');
  const { finds = [], audio = {}, initialAudio = null, training = [] } = payload;
  if (!Array.isArray(finds) || finds.length > localFindIds.size + 1 ||
      !finds.every(id => localFindIds.has(id) || id === '01') ||
      !validAudio(audio) || (initialAudio !== null && !validAudio(initialAudio, true)) ||
      !Array.isArray(training) || training.length > trainingSections.length ||
      !training.every(section => trainingSections.includes(section))) {
    throw new RequestError(400, 'Неверные данные находок, обучения или звука.');
  }
  // An older open client may still send the pass as a find. Only training completion can award it.
  return { finds: Object.fromEntries(finds.filter(id => id !== '01').map(id => [id, true])), audio, initialAudio,
    training: Object.fromEntries(training.map(section => [section, true])) };
}

function readShopCommand(payload) {
  const { kind,hint,roundId,position,product,personId,fact,sum } = payload ?? {};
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

async function handleApi(request, response, url, quiz, vk, checkRequestRate) {
  const path = url.pathname;
  const loadProgress = request.method === 'GET' && path === '/api/progress';
  let player;
  if (vk && path==='/api/vk/orders' && request.method==='POST')
    return json(response,200,await vk.orders.notify(request));
  let launchRejection;
  const userId = vk?.verify(request.headers.authorization, undefined, reason => {
    launchRejection = reason;
  });
  checkRequestRate(vk ? userId ?? 'unsigned' : 'local');
  if (vk && !userId) {
    if (loadProgress) console.warn('VK launch rejected:', launchRejection);
    throw new RequestError(401, 'Откройте игру заново из ВКонтакте.');
  }
  const campaign = request.method === 'POST' && path === '/api/admin/notifications';
  const body = await readRequestBody(request, campaign ? 4096 : 1024);
  const payload = () => readJson(request, body);
  if (vk) {
    if(path.startsWith('/api/admin/')) {
      if(!vk.verify(request.headers.authorization,900)) throw new RequestError(401,'Откройте игру заново для доступа к управлению.');
      if (request.method === 'GET' && path === '/api/admin/first-round-analytics' && vk.analytics) {
        if (!vk.admin.allowed(userId)) throw new RequestError(403,'Нет доступа.');
        return json(response,200,await vk.analytics.report());
      }
      if (path === '/api/admin/notifications' && vk.notifications) {
        if (!vk.admin.allowed(userId)) throw new RequestError(403,'Нет доступа.');
        if (request.method === 'GET') return json(response,200,await vk.notifications.overview());
        if (request.method === 'POST') return json(response,202,await vk.notifications.queue(payload()));
        throw new RequestError(405,'Метод не поддерживается.');
      }
      return json(response,200,await vk.admin.handle(userId,request.method,url));
    }
    const profile = request.headers['x-archive-profile'];
    if (request.method === 'DELETE' && path === '/api/player' && vk.deletion) {
      if (!vk.verify(request.headers.authorization,900)) throw new RequestError(401,'Откройте игру заново для удаления данных.');
      await vk.deletion.deletePlayer(vk.appId,userId,profile);
      return json(response,200,{deleted:true});
    }
    const legal = vk.legal;
    const progressFor = async playerId => ({
      ...await quiz.progress(playerId), communitySupport:vk.communitySupport, paymentAdmin:vk.admin.allowed(userId),
      paymentMode:vk.orders.mode(userId), settingsProfile:playerId, legalDocuments:legal?.documents, deletionEnabled:Boolean(vk.deletion),
      vkFriendsConsent:vk.leaderboard ? await vk.leaderboard.hasConsent(playerId) : undefined,
      firstRoundAnalytics:vk.analytics ? await vk.analytics.state(playerId) : undefined,
      notifications:vk.notifications
        ? await vk.notifications.visit(playerId,url.searchParams.get('zone'),request.headers.authorization) : undefined,
    });
    if (request.method === 'POST' && path === '/api/legal/accept' && legal) {
      const acceptedPlayer = await legal.accept(connection => quiz.vkPlayer(vk.appId,userId,true,connection),payload());
      if (!acceptedPlayer) return json(response,409,{error:'Документы обновились. Ознакомьтесь с новыми версиями.',legalDocuments:legal.documents});
      const progress = url.searchParams.get('progress') === '1' ? await progressFor(acceptedPlayer) : undefined;
      return json(response,200,{accepted:true,progress});
    }
    if (vk.deletion && !loadProgress && !profile) throw new RequestError(409,'Откройте игру заново.');
    player = await quiz.vkPlayer(vk.appId, userId, loadProgress && !legal && !profile);
    if (profile && profile !== player) {
      throw new RequestError(410,'Этот игровой профиль больше недоступен. Откройте игру заново.');
    }
    if (legal && !await legal.accepted(player)) {
      return json(response,428,{error:'Откройте игру заново и ознакомьтесь с актуальными документами.',legalDocuments:legal.documents});
    }
    if (vk.notifications && request.method === 'PUT' && path === '/api/notifications') {
      return json(response,200,await vk.notifications.consent(player,payload()));
    }
    if (vk.notifications && path === '/api/notifications/offer') {
      if (request.method === 'POST') {
        return json(response,200,await vk.notifications.claimOffer(player,url.searchParams.get('zone')));
      }
      if (request.method === 'PUT') {
        await vk.notifications.dismissOffer(player);
        return json(response,200,{dismissed:true});
      }
    }
    if (loadProgress) return json(response, 200, await progressFor(player));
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
  if (vk?.analytics && request.method === 'POST') {
    if (path === '/api/first-round-analytics/consent')
      return json(response,200,await vk.analytics.consent(player,payload()?.enabled));
    if (path === '/api/first-round-analytics/event')
      return json(response,200,await vk.analytics.event(player,payload() ?? {}));
  }
  if (vk && request.method==='GET' && /^\/api\/orders\/[1-9]\d*$/.test(path))
    return json(response,200,await vk.orders.status(player,path.split('/').pop()));
  const ad=path.match(new RegExp(`^/api/ad/(${uuid})/(reward|interstitial)$`));
  if (vk && ad && request.method==='POST')
    return json(response,200,await quiz.ad(player,ad[1],ad[2],request.headers['x-ad-ticket']));
  const shop = path.match(shopRoute);
  if (request.method === 'PUT' && shop) return json(response, 200, await quiz.shop(player,shop[1],readShopCommand(payload())));
  if (request.method === 'PATCH' && path === '/api/profile') return json(response, 200, await quiz.updateProfile(player, readProfile(payload())));
  if (request.method === 'POST' && path === '/api/rankings/vk-friends') {
    if (!vk?.leaderboard) throw new RequestError(503, 'Таблица VK пока недоступна.');
    return json(response, 200, { score: await vk.leaderboard.sync(player) });
  }
  if (request.method === 'PUT' && path === '/api/rankings/vk-friends/consent') {
    if (!vk?.leaderboard) throw new RequestError(503, 'Таблица VK пока недоступна.');
    return json(response, 200, await vk.leaderboard.setConsent(player, payload() ?? {}));
  }
  if (request.method === 'GET' && path === '/api/rankings') return json(response, 200, await quiz.rankings(player));
  if (request.method === 'POST' && path === '/api/day-entry') return json(response, 200, await quiz.dayEntry(player));
  if (request.method === 'POST' && path === '/api/day-notice') {
    const { kind, day } = payload() ?? {};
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
    const { position, choice } = readAnswer(payload());
    const receipt = await quiz.answer(player, id, position, choice);
    json(response, 200, receipt);
    if (receipt.result && vk?.leaderboard) {
      void vk.leaderboard.sync(player).catch(error => console.warn('Таблица друзей VK:', error.message));
    }
    return;
  }
  if (request.method === 'DELETE' && !answer) return json(response, 200, await quiz.abandon(player, id));
  throw new RequestError(405, 'Метод не поддерживается.');
}

async function serveBrowser(request, response, path, index, assets) {
  if (request.method !== 'GET' && request.method !== 'HEAD') throw new RequestError(405, 'Метод не поддерживается.');
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (name === 'index.html') {
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    });
    response.end(request.method === 'HEAD' ? undefined : index);
    return;
  }
  const asset = assets.get(name);
  if (asset) return sendBrowserAsset(request, response, asset);
  if (!mediaFile.test(name)) throw new RequestError(404, 'Файл не найден.');
  const file = new URL(name, root);
  const entry = await stat(file).catch(error => {
    if (error.code === 'ENOENT') throw new RequestError(404, 'Файл не найден.');
    throw error;
  });
  const etag = `W/"${entry.size.toString(16)}-${entry.mtimeMs.toString(16)}"`;
  const headers = { 'Cache-Control': 'public, max-age=86400', ETag: etag };
  if (request.headers['if-none-match']?.split(',').some(value => ['*', etag, etag.slice(2)].includes(value.trim()))) {
    response.writeHead(304, headers).end();
    return;
  }
  response.writeHead(200, { ...headers, 'Content-Type': contentTypes[extname(name)], 'Content-Length': entry.size });
  if (request.method === 'HEAD') response.end();
  else await pipeline(createReadStream(file), response);
}

export async function createArchiveServer(database, now = () => new Date(), vkConfig = {}) {
  const { appId, secret, tunnelHost, serviceKey, publishScore = publishVkScore } = vkConfig;
  const legal = createLegalAcceptance(database,vkConfig.legalDocuments);
  if (vkConfig.firstRoundAnalytics && (!legal || !appId || !secret)) {
    throw new Error('Для аналитики первой партии настройте VK и версии документов.');
  }
  if (vkConfig.notifications && (!legal || !appId || !secret || !serviceKey?.trim())) {
    throw new Error('Для уведомлений настройте VK, сервисный ключ и версии документов.');
  }
  const vk = appId || secret ? {
    appId,
    legal,
    notifications: vkConfig.notifications
      ? await createNotifications(database,now,{...vkConfig,serviceKey:serviceKey.trim()},legal.documents) : null,
    analytics: vkConfig.firstRoundAnalytics ? createFirstRoundAnalytics(database,now,legal.documents.privacy.version) : null,
    deletion: await openDeletionJournal(database,vkConfig.deletionJournal),
    admin:paymentAdmin(database,vkConfig), orders:createOrders(database,vkConfig), communitySupport:vkConfig.communitySupport===true,
    verify: createVkLaunchVerifier(appId, secret, now),
    leaderboard: serviceKey?.trim() ? createVkLeaderboard(database, (userId, score) => publishScore(serviceKey.trim(), userId, score), now) : null,
  } : null;
  if (tunnelHost && (!vk || !/^[a-z0-9][a-z0-9.-]+(?::\d+)?$/i.test(tunnelHost))) {
    throw new Error('В VK_TUNNEL_HOST укажите имя тестового хоста без протокола и пути.');
  }
  const paths = new Map([...browserFiles].map(name => [name, new URL(name, root)]));
  if (vk) paths.set('vendor/vk-bridge.js', new URL(import.meta.resolve('@vkontakte/vk-bridge/dist/browser.min.js')));
  const [html, files] = await Promise.all([
    readFile(new URL('index.html', root), 'utf8'),
    Promise.all(Array.from(paths, async ([name, url]) => [name, await readFile(url)])),
  ]);
  const contents = new Map(files);
  const archive = createArchiveContent(...archiveContentPaths.map(name => JSON.parse(contents.get(name))));
  const assets = new Map(await Promise.all([...files, ...storyAssets(archive.story)].map(async ([name, body]) =>
    [name, await createBrowserAsset(body, contentTypes[extname(name)])])));
  const index = html.replace('<body>', vk ? '<body data-progress="database" data-platform="vk">' : '<body data-progress="database">');
  const quiz = createQuiz(database, archive, now, vk?.analytics);
  const checkRequestRate = createRequestRateLimit(vkConfig.requestClock);

  const server = createServer(async (request, response) => {
    try {
      const host = request.headers.host ?? '';
      if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host) && host.toLowerCase() !== tunnelHost?.toLowerCase()) {
        throw new RequestError(403, 'Локальный сервер доступен только с этого компьютера.');
      }
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await handleApi(request, response, url, quiz, vk, checkRequestRate);
      else await serveBrowser(request, response, url.pathname, index, assets);
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      if (error instanceof RequestError) {
        if (error.status === 429) response.setHeader('Retry-After', '1');
        if (error.status === 413 || !request.complete) response.setHeader('Connection', 'close');
        json(response, error.status, { error: error.message });
      } else {
        console.error(error);
        json(response, 500, { error: 'Не удалось сохранить или загрузить прогресс. Попробуйте ещё раз.' });
      }
    }
  });
  if (vk?.notifications) {
    let timer;
    server.once('listening', () => {
      timer = setInterval(() => {
        void vk.notifications.tick().catch(() => console.error('Не удалось обработать очередь уведомлений.'));
      }, 30_000);
      timer.unref();
    });
    server.once('close', () => clearInterval(timer));
  }
  if (vk && vkConfig.dataRetention) {
    let timer;
    let running = false;
    const prune = async () => {
      if (running) return;
      running = true;
      try {
        await enforceDataRetention(database,now());
      } catch {
        console.error('Не удалось применить сроки хранения игровых данных.');
      } finally {
        running = false;
      }
    };
    server.once('listening',() => {
      // Let the first deployment health check complete before expiring any orders.
      timer = setInterval(prune,60 * 60 * 1000);
      timer.unref();
    });
    server.once('close', () => clearInterval(timer));
  }
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const database = await openDatabase({ url: process.env.DATABASE_URL });
  try {
    const server = await createArchiveServer(database, undefined, {
      appId: process.env.VK_APP_ID, secret: process.env.VK_APP_SECRET, tunnelHost: process.env.VK_TUNNEL_HOST,
      deletionJournal: process.env.VK_DELETION_JOURNAL,
      firstRoundAnalytics: process.env.VK_FIRST_ROUND_ANALYTICS === 'on',
      notifications: process.env.VK_NOTIFICATIONS === 'on',
      dataRetention: process.env.VK_DATA_RETENTION === 'on',
      legalDocuments: {
        agreementUrl:process.env.VK_AGREEMENT_URL, agreementVersion:process.env.VK_AGREEMENT_VERSION,
        privacyUrl:process.env.VK_PRIVACY_URL, privacyVersion:process.env.VK_PRIVACY_VERSION,
      },
      paymentAdminId:process.env.VK_PAYMENT_ADMIN_ID, serviceKey: process.env.VK_SERVICE_KEY, paymentMode:process.env.VK_PAYMENT_MODE, testUser:process.env.VK_PAYMENT_TEST_USER, communitySupport:process.env.VK_COMMUNITY_SUPPORT==="on",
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
