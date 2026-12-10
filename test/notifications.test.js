import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { openDatabase } from '../server/database.js';
import { createArchiveServer } from '../server/index.js';
import { createNotifications, sendVkNotifications } from '../server/notifications.js';

const appId = '54926343';
const secret = 'notifications-test-secret';
const serviceKey = 'test-service-key';
const owner = '101';
const documents = {
  agreement: { url:'https://archive.example/terms.pdf', version:'v1' },
  privacy: { url:'https://archive.example/privacy.pdf', version:'v1' },
};

test('VK game notifications confirm only the recipients returned by the platform', async t => {
  let reply = { response: [110, '120'] };
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.vk.ru/method/secure.sendNotification');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(Object.fromEntries(options.body), {
      v: '5.199',
      access_token: serviceKey,
      user_ids: '110,120,130',
      message: 'Новое дело в архиве.',
    });
    return Response.json(reply);
  });
  const notification = { message: 'Новое дело в архиве.', destination: 'daily', recipients: ['110','120','130'] };
  assert.deepEqual(await sendVkNotifications(serviceKey, notification), {
    response: [{ user_id: 110, status: true }, { user_id: '120', status: true }],
  });
  reply = { response: [] };
  assert.deepEqual(await sendVkNotifications(serviceKey, notification), { response: [] });
  reply = { error: { error_code: 15 } };
  assert.deepEqual(await sendVkNotifications(serviceKey, notification), reply);
  assert.equal(fetch.mock.callCount(), 3);
});

async function fixture(t) {
  const database = await openDatabase({ directory:'memory://' });
  t.after(() => database.close());
  let clock = new Date('2026-12-01T12:00:00Z');
  let reply = ({ recipients }) => ({
    response: recipients.map(user_id => ({ user_id, status:true })),
  });
  const now = () => clock;
  const sends = [];
  const config = {
    appId, secret, paymentAdminId:owner, serviceKey, notifications:true,
    legalDocuments: {
      agreementUrl:documents.agreement.url, agreementVersion:documents.agreement.version,
      privacyUrl:documents.privacy.url, privacyVersion:documents.privacy.version,
    },
    sendNotifications(key, request) {
      assert.equal(key, serviceKey);
      sends.push(request);
      return reply(request);
    },
  };
  const notifications = await createNotifications(database,now,config,documents);
  async function player(userId, topics, zone='Asia/Novosibirsk') {
    const id = randomUUID();
    await database.query('INSERT INTO archive_players (id, vk_app_id, vk_user_id) VALUES ($1,$2,$3)', [id, appId, userId]);
    await database.query('INSERT INTO archive_legal_acceptances (player_id, agreement_version, privacy_version) VALUES ($1,$2,$3)', [id,'v1','v1']);
    for (const topic of topics) await notifications.consent(id,{topic,enabled:true,zone});
    return id;
  }
  return { database, config, notifications, player, sends, now,
    setDate(value) { clock = new Date(value); },
    setReply(handler) { reply = handler; },
  };
}

test('reminders follow each inactivity milestone once, respect local 19:00 and restart after a visit', async t => {
  const { database, config, notifications, player, sends, now, setDate, setReply } = await fixture(t);
  const returned = await player('110',['reminders']);
  await player('120',['reminders']);
  await player('130',['news']);
  await player('140',['reminders'],'Europe/Moscow');
  const played = await player('150',['reminders']);
  await database.query(`
    INSERT INTO archive_quiz_rounds (player_id,id,mode,status,started_day,questions)
    VALUES ($1,$2,'day','finished','2026-12-04','[]')`, [played,randomUUID()]);
  setDate('2026-12-04T11:59:59Z');
  await notifications.tick();
  assert.equal(sends.length,0);

  setDate('2026-12-04T12:00:00Z');
  await Promise.all([notifications.tick(),notifications.tick()]);
  assert.equal(sends.length,1);
  assert.deepEqual(sends[0].recipients.sort(),['110','120']);
  assert.equal(sends[0].destination,'daily');

  const restarted = await createNotifications(database,now,config,documents);
  await restarted.tick();
  assert.equal(sends.length,1);

  await notifications.visit(returned,'Asia/Novosibirsk');
  setDate('2026-12-04T16:00:00Z');
  await restarted.tick();
  assert.deepEqual(sends.at(-1).recipients,['140']);

  setDate('2026-12-08T12:00:00Z');
  await restarted.tick();
  assert.deepEqual(sends.at(-1).recipients.sort(),['120','150']);
  assert.equal(sends.at(-1).destination,'daily');
  const sent = sends.length;
  setDate('2026-12-08T12:15:00Z');
  await restarted.tick();
  assert.equal(sends.length,sent);

  setDate('2026-12-11T12:00:00Z');
  setReply(() => { throw new Error('timeout'); });
  await restarted.tick();
  assert.deepEqual(sends.at(-1).recipients,['110']);
  assert.equal(sends.length,sent+1);
  await restarted.tick();
  assert.equal(sends.length,sent+1); // A delivery with no confirmation is never repeated.

  setReply(({ recipients }) => ({ response:recipients.map(user_id=>({user_id,status:true})) }));
  setDate('2026-12-31T12:00:00Z');
  await restarted.tick();
  assert.deepEqual(sends.at(-1).recipients.sort(),['120','150']);
  assert.equal(sends.at(-1).destination,'desk');
  const ended = sends.length;
  setDate('2027-01-01T12:00:00Z');
  await restarted.tick();
  assert.equal(sends.length,ended);
});

test('manual messages honor the news subscription, duplicate submissions and VK refusals', async t => {
  const { notifications, player, sends, setDate, setReply } = await fixture(t);
  const withdrawn = await player('210',['news']);
  const disabledInVk = await player('220',['news','reminders']);
  await player('230',['reminders']);
  await player('240',['news']);
  const campaign = { id:randomUUID(), destination:'desk', message:'Поздравляем с Новым годом!' };
  assert.deepEqual(await notifications.queue(campaign),{total:3});
  assert.deepEqual(await notifications.queue(campaign),{total:3});
  await assert.rejects(notifications.queue({...campaign,message:'Другой текст'}),{status:409});
  await assert.rejects(notifications.queue({...campaign,id:randomUUID(),message:'🎁'.repeat(251)}),{status:400});
  setDate('2026-12-01T12:01:00Z');
  await notifications.consent(withdrawn,{topic:'news',enabled:false});
  await player('250',['news']);
  setReply(() => ({ response:[
    { user_id:220,status:false,error:{code:1} },
    { user_id:240,status:true },
  ] }));
  await notifications.tick();
  await notifications.tick();
  assert.equal(sends.length,1);
  assert.deepEqual(sends[0].recipients.sort(),['220','240']);
  assert.deepEqual(await notifications.visit(disabledInVk),{reminders:false,news:false});
  const overview = await notifications.overview();
  assert.equal(overview.subscribers,2);
  const { sent, skipped, rejected, uncertain, pending, deliveryErrors } = overview.campaigns[0];
  assert.deepEqual({sent,skipped,rejected,uncertain,pending},{sent:1,skipped:1,rejected:1,uncertain:0,pending:0});
  assert.deepEqual(deliveryErrors,['Получатель: 1']);
});

test('notification offers wait a calendar month from the last offer or dismissal across sessions', async t => {
  const { database, notifications, player, setDate } = await fixture(t);
  const id=await player('310',[]);
  const finishedRound=()=>database.query(`
    INSERT INTO archive_quiz_rounds (player_id,id,mode,status,started_day,questions)
    VALUES ($1,$2,'normal','finished','2026-12-01','[]')`,[id,randomUUID()]);
  await finishedRound();
  assert.deepEqual(await notifications.claimOffer(id),{show:false});
  await finishedRound();
  setDate('2027-01-31T12:00:00Z');
  const simultaneous=await Promise.all([notifications.claimOffer(id),notifications.claimOffer(id)]);
  assert.equal(simultaneous.filter(reply=>reply.show).length,1);
  setDate('2027-02-03T12:00:00Z');
  assert.deepEqual(await notifications.claimOffer(id),{show:false});
  setDate('2027-02-28T11:59:59Z');
  assert.deepEqual(await notifications.claimOffer(id),{show:false});
  setDate('2027-02-28T12:00:00Z');
  assert.deepEqual(await notifications.claimOffer(id),{show:true});
  setDate('2027-03-02T12:00:00Z');
  await notifications.dismissOffer(id);
  setDate('2027-04-02T11:59:59Z');
  assert.deepEqual(await notifications.claimOffer(id),{show:false});
  setDate('2027-04-02T12:00:00Z');
  assert.deepEqual(await notifications.claimOffer(id),{show:true});
  await notifications.consent(id,{topic:'all',enabled:true});
  await notifications.consent(id,{topic:'all',enabled:false});
  setDate('2027-06-02T12:00:00Z');
  assert.deepEqual(await notifications.claimOffer(id),{show:false});
});

test('notification settings require a signed VK profile and only the configured owner can queue campaigns', async t => {
  const { database, config, player, now, setDate } = await fixture(t);
  const recipient = await player('400',[]);
  const server = await createArchiveServer(database,now,config);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    async function request(path, user, { method='GET', body, allowed=1 }={}) {
      const launch = `vk_app_id=${appId}&vk_are_notifications_enabled=${allowed}&vk_ts=${Math.floor(now().getTime()/1000)}&vk_user_id=${user}`;
      const signature = createHmac('sha256',secret).update(launch).digest('base64url');
      const headers = { Authorization:`Bearer ${launch}&sign=${signature}`, 'X-Archive-Profile':recipient };
      if (body) headers['Content-Type'] = 'application/json';
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
        method, headers, body:JSON.stringify(body),
      });
      return { status:response.status, payload:await response.json() };
    }
    const consent = (topic,enabled) => request('notifications','400',{
      method:'PUT',body:{topic,enabled,zone:'Asia/Novosibirsk'},
    });
    const campaign = { id:randomUUID(),message:'С праздником!',destination:'daily' };
    assert.equal((await request('admin/notifications','400')).status,403);
    assert.equal((await request('admin/notifications','400',{method:'POST',body:campaign})).status,403);
    assert.deepEqual(await consent('reminders',true),{status:200,payload:{reminders:true,news:false}});
    assert.deepEqual(await consent('news',true),{status:200,payload:{reminders:true,news:true}});
    assert.deepEqual(await consent('reminders',false),{status:200,payload:{reminders:false,news:true}});
    assert.deepEqual(await consent('all',false),{status:200,payload:{reminders:false,news:false}});
    assert.deepEqual(await consent('all',true),{status:200,payload:{reminders:true,news:true}});
    assert.deepEqual(await request('admin/notifications',owner,{method:'POST',body:campaign}),{status:202,payload:{total:1}});
    setDate('2026-12-01T12:01:00Z');
    const { payload } = await request('progress','400',{allowed:0});
    assert.deepEqual(payload.notifications,{reminders:false,news:false});
    assert.equal((await request('admin/notifications',owner)).payload.subscribers,0);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
