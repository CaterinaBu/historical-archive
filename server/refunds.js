import {RequestError} from './request-error.js';

// Caller locks the wallet first, then reads the order within the transaction.
export async function reverse(db,player,order,state) {
  if(order.state!=='chargeable') return;
  const reversed=order.player && player?.id===order.player ? Math.min(player.paid,order.credited) : 0;
  if (reversed) await db.query('UPDATE archive_players SET paid=paid-$2 WHERE id=$1',[player.id,reversed]);
  await db.query('UPDATE archive_orders SET state=$2,reversed=$3,review_needed=$4,changed_at=now() WHERE receipt=$1',
    [order.receipt,state,reversed,reversed<order.credited]);
}

async function vkCall(key,method,params) {
  const res=await fetch('https://api.vk.ru/method/orders.'+method,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
    body:new URLSearchParams({v:'5.199',access_token:key,...params})
  });
  if(!res.ok) throw Error();
  return res.json();
}

export function paymentAdmin(database,{appId,paymentAdminId,serviceKey,paymentMode},call=vkCall) {
  const allowed=user=>/^[1-9]\d*$/.test(paymentAdminId??'') && user===paymentAdminId;
  const columns=`SELECT o.receipt,o.order_id,o.test,o.votes,o.clips,o.state,o.created_at,o.review_needed,
    o.refund_requested_at,o.reversed,o.vk_user_id,o.player,COALESCE(p.paid,0) AS paid
    FROM archive_orders o LEFT JOIN archive_players p ON p.id=o.player WHERE o.app=$1`;
  return {allowed, async handle(user,method,url) {
    if(!allowed(user)) throw new RequestError(403,'Нет доступа.');
    const base='/api/admin/payments';
    if(method==='GET' && url.pathname===base) {
      const q=url.searchParams.get('q')??'',before=Number(url.searchParams.get('before')||2147483648);
      if(!/^\d{0,19}$/.test(q)||!Number.isSafeInteger(before)) throw new RequestError(400,'Проверьте номер.');
      const {rows}=await database.query(columns+` AND ($2='' OR o.order_id=$2 OR o.vk_user_id=$2)
        AND o.receipt<$3::bigint ORDER BY o.receipt DESC LIMIT 31`,[appId,q,before]);
      return {rows:rows.slice(0,30).map(({player,...row})=>row),more:rows.length>30};
    }
    const match=url.pathname.match(/^\/api\/admin\/payments\/([1-9]\d*)\/([1-9]\d*)\/(refund|verify|reviewed)$/);
    if(method!=='POST'||!match) throw new RequestError(404,'Не найдено.');
    const [,receipt,id,action]=match;
    if (action==='reviewed') {
      const {rowCount}=await database.query(`UPDATE archive_orders SET review_needed=false,changed_at=now()
        WHERE app=$1 AND receipt=$2 AND order_id=$3 AND review_needed`,[appId,receipt,id]);
      if (!rowCount) throw new RequestError(409,'Обновите список платежей.');
      return {message:'Проверка заказа закрыта.'};
    }
    const {rows:[order]}=await database.query(columns+' AND o.receipt=$2 AND o.order_id=$3',[appId,receipt,id]);
    if(!order || order.state!=='chargeable') throw new RequestError(409,'Обновите список платежей.');
    if(!serviceKey || (action==='refund' && paymentMode!==(order.test?'test':'live')))
      throw new RequestError(409,'Проверьте сервисный ключ и режим платежей.');
    const params={order_id:id,test_mode:order.test?'1':'0'};
    const send=async(name,p)=>{
      try {return await call(serviceKey,name,p);}
      catch {throw new RequestError(502,'Нет подтверждения VK. Обновите список и проверьте статус заказа.');}
    };
    const remote=(await send('getById',params)).response?.[0];
    if(!remote || String(remote.id)!==id || String(remote.user_id)!==order.vk_user_id ||
       String(remote.receiver_id)!==order.vk_user_id || String(remote.amount)!==String(order.votes) ||
       String(remote.app_order_id)!==receipt)
      throw new RequestError(409,'Не удалось сверить заказ с VK. Возврат не отправлен.');
    if(remote.status!=='refunded') {
      if(action==='verify') return {message:'VK пока не подтвердил возврат. Повторный запрос не отправлен.'};
      if(remote.status!=='charged') throw new RequestError(409,'VK ещё не подтвердил списание голосов.');
      const {rows}=await database.query(`UPDATE archive_orders SET refund_requested_at=now(),refund_requested_by=$2
        WHERE receipt=$1 AND state='chargeable' AND refund_requested_at IS NULL RETURNING receipt`,[receipt,user]);
      if(!rows.length) throw new RequestError(409,'Запрос уже обработан или ожидает подтверждения VK.');
      const reply=await send('changeState',{...params,action:'refund',app_order_id:receipt});
      if(reply.response!=='refunded') {
        if(reply.error && Number.isInteger(reply.error.error_code)) {
          await database.query("UPDATE archive_orders SET refund_requested_at=NULL WHERE receipt=$1 AND state='chargeable'",[receipt]);
          throw new RequestError(409,'VK отклонил запрос. Код '+reply.error.error_code);
        }
        return {message:'Возврат пока не подтверждён. Проверьте статус заказа.'};
      }
    }
    await database.transaction(async db=>{
      const {rows:[player]}=await db.query('SELECT id,paid FROM archive_players WHERE id=$1 FOR UPDATE',[order.player]);
      const {rows:[current]}=await db.query('SELECT * FROM archive_orders WHERE receipt=$1 FOR UPDATE',[receipt]);
      await reverse(db,player,current,'refunded');
    });
    return {message:'VK подтвердил возврат по заказу № '+id+'.'};
  }};
}
