import assert from 'node:assert/strict';
import {createHash, createHmac, randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {openDatabase} from '../server/database.js';
import {createArchiveServer} from '../server/index.js';

test('deleted profiles stay deleted after restoring a backup and old payment callbacks remain isolated', async () => {
  const directory = await mkdtemp(join(tmpdir(),'archive-deletions-'));
  const database = await openDatabase({directory:'memory://'});
  const date = new Date('2026-12-05T10:00:00Z');
  const appId = '54926343', secret = 'deletion-test-key', user = '1001';
  let server, restored, url;
  const launch = async db => {
    server = await createArchiveServer(db,()=>date,{appId,secret,paymentMode:'live',paymentAdminId:'1002',deletionJournal:directory});
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    url = `http://127.0.0.1:${server.address().port}`;
  };
  const close = () => new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  const authentication = (userId, age) => {
    const params = `vk_app_id=${appId}&vk_ts=${date.getTime()/1000-age}&vk_user_id=${userId}`;
    return `Bearer ${params}&sign=${createHmac('sha256',secret).update(params).digest('base64url')}`;
  };
  const api = async (path,{method='GET',profile,userId=user,age=0,status=200}={}) => {
    const headers = {Authorization:authentication(userId,age)};
    if (profile) headers['X-Archive-Profile'] = profile;
    const response = await fetch(url+'/api/'+path,{method,headers});
    const payload = await response.json();
    assert.equal(response.status,status,JSON.stringify(payload));
    return payload;
  };
  const order = async (orderId,status) => {
    const data = Object.entries({notification_type:'order_status_change',app_id:appId,user_id:user,receiver_id:user,
      order_id:orderId,item_id:'clips_100',item_price:'1',status}).sort(([a],[b])=>a.localeCompare(b));
    const signature = createHash('md5').update(data.map(([k,v])=>k+'='+v).join('')+secret).digest('hex');
    return (await fetch(url+'/api/vk/orders',{method:'POST',body:new URLSearchParams([...data,['sig',signature]])})).json();
  };
  try {
    await launch(database);
    const {settingsProfile:profile,deletionEnabled} = await api('progress');
    assert.equal(deletionEnabled,true);
    const {settingsProfile:other} = await api('progress',{userId:'1002'});
    await database.query('UPDATE archive_players SET earned=40,donations=20,reputation=15,finds=\'{"01":true}\' WHERE id=$1',[profile]);
    await database.query("INSERT INTO archive_daily_scores (player_id,day,score) VALUES ($1,'2026-12-05',15)",[profile]);
    await database.query("INSERT INTO archive_legal_acceptances (player_id,agreement_version,privacy_version) VALUES ($1,'v1','v1')",[profile]);
    await database.query("INSERT INTO archive_first_round_analytics (player_id,consented_at,privacy_version) VALUES ($1,now(),'v1')",[profile]);
    await api('quiz/'+randomUUID(),{method:'PUT',profile});
    const paid = await order('17','chargeable');
    assert.ok(paid.response);
    assert.deepEqual((await api('rankings',{userId:'1002',profile:other})).patrons.map(row=>row.score),[20]);
    const backup = await database.dumpDataDir('none');

    await api('player',{method:'DELETE',profile:other,status:409});
    await api('player',{method:'DELETE',profile,age:901,status:401});
    assert.deepEqual(await readdir(directory),[]);
    assert.deepEqual(await api('player',{method:'DELETE',profile}),{deleted:true});
    assert.deepEqual(await api('player',{method:'DELETE',profile}),{deleted:true});
    assert.deepEqual(await readdir(directory),[profile]);
    for (const table of ['archive_daily_scores','archive_quiz_rounds','archive_shop_operations','archive_legal_acceptances','archive_first_round_analytics']) {
      assert.equal((await database.query(`SELECT * FROM ${table} WHERE player_id=$1`,[profile])).rows.length,0);
    }
    await api('progress',{profile,status:410});
    const record = (await api('admin/payments?q=17',{userId:'1002'})).rows[0];
    assert.equal(record.vk_user_id,user);
    assert.equal(record.paid,0);
    assert.deepEqual(await order('17','chargeable'),paid);

    const fresh = await api('progress');
    assert.notEqual(fresh.settingsProfile,profile);
    assert.equal(fresh.reputation,0);
    assert.equal(fresh.earned,0);
    assert.equal(fresh.donations,0);
    assert.deepEqual((await api('rankings',{userId:'1002',profile:other})).patrons,[]);
    assert.ok((await order('18','chargeable')).response);
    assert.deepEqual(await order('17','refunded'),paid);
    assert.equal((await api('progress',{profile:fresh.settingsProfile})).paid,100);
    await api('player',{method:'DELETE',profile,status:409});
    assert.equal((await api('progress',{profile:fresh.settingsProfile})).settingsProfile,fresh.settingsProfile);

    await close();
    server = null;
    restored = await PGlite.create({loadDataDir:backup});
    assert.equal((await restored.query('SELECT id FROM archive_players WHERE id=$1',[profile])).rows.length,1);
    await launch(restored);
    assert.equal((await restored.query('SELECT id FROM archive_players WHERE id=$1',[profile])).rows.length,0);
    assert.equal((await api('progress',{userId:'1002',profile:other})).settingsProfile,other);
    assert.equal((await api('admin/payments?q=17',{userId:'1002'})).rows[0].receipt,paid.response.app_order_id);
    await api('progress',{profile,status:410});
  } finally {
    if (server) await close();
    await restored?.close();
    await database.close();
    await rm(directory,{recursive:true,force:true});
  }
});
