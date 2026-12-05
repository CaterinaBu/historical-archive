import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {openDatabase} from '../server/database.js';
import {createOrders} from '../server/orders.js';

test('Signed VK orders: catalog, duplicate, refund, cancellation and sandbox isolation',async()=>{
  const db=await openDatabase({directory:'memory://'});
  const id=randomUUID();
  const config={appId:'123',secret:'fixture'};
  const live=createOrders(db,{...config,paymentMode:'live'});
  const sandbox=createOrders(db,{...config,paymentMode:'test',testUser:'456'});
  const send=(args={},handler=live,bad=false)=>{
    const p={notification_type:'order_status_change',app_id:'123',user_id:'456',receiver_id:'456',order_id:'17',
      item_id:'clips_100',item_price:'1',status:'chargeable',...args};
    p.sig=createHash('md5').update(Object.keys(p).sort().map(k=>k+'='+p[k]).join('')+(bad?'bad':'fixture')).digest('hex');
    const req=Readable.from([Buffer.from(new URLSearchParams(p).toString())]);
    req.headers={'content-type':'application/x-www-form-urlencoded'};
    return handler.notify(req);
  };
  const balance=async()=>(await db.query('SELECT earned,paid FROM archive_players')).rows[0];
  try {
    await db.query("INSERT INTO archive_players(id,vk_app_id,vk_user_id,earned) VALUES($1,'123','456',60)",[id]);
    for(const [clips,price] of [[100,1],[1000,8],[3500,25],[15000,75]]) {
      const {response}=await send({notification_type:'get_item',item:'clips_'+clips});
      assert.equal(response.price,price);
      assert.equal(response.item_id,'clips_'+clips);
      assert.equal(response.discount,0);
      assert.equal(response.expiration,3600);
    }
    assert.ok((await send({},live,true)).error);
    assert.ok((await send({},createOrders(db,config))).error);
    for(const args of [{app_id:1},{receiver_id:2},{item_id:'other'},{item_price:8},{status:'unknown'}]) assert.ok((await send(args)).error);
    const mock={notification_type:'order_status_change_test'};
    assert.ok((await send(mock)).error);
    assert.ok((await send(mock,sandbox)).response);
    assert.equal((await balance()).paid,0);
    const [first,retry]=await Promise.all([send(),send()]);
    assert.ok(first.response);assert.deepEqual(first,retry);
    assert.equal((await balance()).paid,100);
    assert.equal((await live.status(randomUUID(),'17')).state,'pending');
    await db.query('UPDATE archive_players SET paid=25');
    for(let i=0;i<2;i++) assert.ok((await send({status:'refunded'})).response);
    assert.deepEqual(await balance(),{earned:60,paid:0});
    assert.equal((await db.query('SELECT review_needed FROM archive_orders WHERE NOT test')).rows[0].review_needed,true);
    assert.ok((await send()).error);
    const canceled=await send({order_id:18,status:'cancelled'});
    assert.ok(canceled.response);
    assert.deepEqual(await send({order_id:18,status:'canceled'}),canceled);
    assert.deepEqual(await send({order_id:18,status:'cancelled'}),canceled);
    assert.deepEqual(await balance(),{earned:60,paid:0});
    assert.ok((await send({order_id:18})).error);
    assert.equal((await live.status(id,'17')).state,'refunded');
  } finally {await db.close();}
});
