import {paymentAdmin} from '../server/refunds.js';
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
    const paid=await send({order_id:19});
    const receipt=paid.response.app_order_id;
    let calls=0,remoteStatus='charged',buyer=999;
    const admin=paymentAdmin(db,{...config,paymentMode:'live',serviceKey:'fixture',paymentAdminId:'789'},async(key,method,p)=>{
      if(method==='getById') return {response:[{id:19,user_id:buyer,receiver_id:456,amount:1,app_order_id:receipt,status:remoteStatus}]};
      assert.equal(p.action,'refund');
      calls++;
      throw new Error('lost response');
    });
    const list=new URL('http://localhost/api/admin/payments?q=19');
    const invoke=(user,action)=>admin.handle(user,'POST',new URL(list.pathname+'/'+receipt+'/19/'+action,list));
    await assert.rejects(admin.handle('456','GET',list));
    await assert.rejects(invoke('456','refund'));
    assert.equal((await admin.handle('789','GET',list)).rows.length,1);
    await assert.rejects(invoke('789','refund'));
    assert.equal(calls,0);
    buyer=456;
    await Promise.allSettled([invoke('789','refund'),invoke('789','refund')]);
    assert.equal(calls,1);
    assert.equal((await balance()).paid,100);
    remoteStatus='refunded';
    await invoke('789','verify');
    assert.ok((await send({order_id:19,status:'refunded',item_id:'',item_price:''})).response);
    assert.deepEqual(await balance(),{earned:60,paid:0});
    const next=await send({order_id:20});
    const normal=paymentAdmin(db,{...config,paymentMode:'live',serviceKey:'fixture',paymentAdminId:'789'},async(key,m)=>
      m==='getById'?{response:[{id:20,user_id:456,receiver_id:456,amount:1,app_order_id:next.response.app_order_id,status:'charged'}]}:{response:'refunded'});
    await normal.handle('789','POST',new URL(list.pathname+'/'+next.response.app_order_id+'/20/refund',list));
    assert.deepEqual(await balance(),{earned:60,paid:0});
  } finally {await db.close();}
});
