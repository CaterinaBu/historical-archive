import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import test from 'node:test';
import { openDatabase } from '../server/database.js';
import { createOrders } from '../server/orders.js';
import { paymentAdmin } from '../server/refunds.js';
import { enforceDataRetention } from '../server/retention.js';

test('retention removes old records without re-crediting expired orders or dropping open reviews', async () => {
  const db = await openDatabase({ directory:'memory://' });
  const config = { appId:'123', secret:'fixture', paymentMode:'live', paymentAdminId:'789' };
  const orders = createOrders(db,config);
  const player = randomUUID(), other = randomUUID();
  const now = new Date('2026-12-07T12:00:00Z');

  function send(id, fields = {}) {
    const order = {
      notification_type:'order_status_change',app_id:'123',user_id:'456',receiver_id:'456',
      order_id:id,item_id:'clips_100',item_price:'1',status:'chargeable',...fields,
    };
    const data = Object.keys(order).sort().map(key=>key+'='+order[key]).join('') + config.secret;
    order.sig = createHash('md5').update(data).digest('hex');
    const request = Readable.from([Buffer.from(new URLSearchParams(order).toString())]);
    request.headers = {'content-type':'application/x-www-form-urlencoded'};
    return orders.notify(request);
  }
  const purchase = async id => (await send(id)).response.app_order_id;

  try {
    await db.query("INSERT INTO archive_players (id,vk_app_id,vk_user_id) VALUES ($1,'123','456'), ($2,'123','457')", [player,other]);
    const expired = await purchase('17');
    await purchase('18');
    const review = await purchase('19');
    await purchase('20');
    await db.query(`
      UPDATE archive_orders
         SET changed_at = CASE WHEN order_id = '18' THEN '2023-12-07T12:00:01Z'::timestamptz
                               ELSE '2023-12-07T12:00:00Z'::timestamptz END,
             review_needed = order_id = '19',
             refund_requested_at = CASE WHEN order_id = '20' THEN now() END`);
    await db.query(`
      INSERT INTO archive_first_round_analytics (player_id,consented_at,privacy_version)
      VALUES ($1,'2026-11-07T11:59:59Z','v1'), ($2,'2026-11-07T12:00:01Z','v1')`,[player,other]);

    await enforceDataRetention(db,now);
    await enforceDataRetention(db,now);
    assert.deepEqual((await db.query('SELECT order_id FROM archive_orders ORDER BY order_id')).rows.map(row=>row.order_id),['18','19','20']);
    assert.deepEqual((await db.query('SELECT player_id FROM archive_first_round_analytics')).rows.map(row=>row.player_id),[other]);
    assert.deepEqual((await db.query('SELECT receipt FROM archive_expired_orders')).rows,[{receipt:expired}]);

    const replay = await send('17');
    const lateRefund = await send('17',{status:'refunded',item_id:'',item_price:''});
    assert.deepEqual(replay.response,{order_id:17,app_order_id:expired});
    assert.deepEqual(lateRefund,replay);
    assert.equal((await db.query('SELECT paid FROM archive_players WHERE id=$1',[player])).rows[0].paid,400);
    const admin = paymentAdmin(db,config);
    const action = new URL(`http://localhost/api/admin/payments/${review}/19/reviewed`);
    await assert.rejects(admin.handle('456','POST',action),{status:403});
    await admin.handle('789','POST',action);
    assert.equal((await db.query("SELECT review_needed FROM archive_orders WHERE order_id='19'")).rows[0].review_needed,false);
  } finally { await db.close(); }
});
