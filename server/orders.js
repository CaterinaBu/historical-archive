import {reverse} from './refunds.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { packs } from '../content/shop-rules.js';

const error=(error_code,error_msg,critical=1)=>({error:{error_code,error_msg,critical}});
const invalid=()=>error(20,'Invalid order');
const positive=value=>/^[1-9][0-9]*$/.test(value)&&Number.isSafeInteger(Number(value));

export function createOrders(database,{appId,secret,paymentMode,testUser}) {
  const live=paymentMode==='live';
  const tester=id=>paymentMode==='test' && positive(testUser) && String(id)===String(testUser);
  return {
    mode:id=>live?'live':tester(id)?'test':null,
    async status(player,id) {
      const {rows}=await database.query('SELECT state, clips, test FROM archive_orders WHERE player=$1 AND order_id=$2 AND test=$3',[player,id,!live]);
      return rows[0]??{state:'pending'};
    },
    async notify(request) {
      if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers['content-type']??'')) return invalid();
      const parts=[];
      let bytes=0;
      for await(const part of request) {
        bytes+=part.length;
        if(bytes>32768) return invalid();
        parts.push(part);
      }
      const fields=new URLSearchParams(Buffer.concat(parts).toString());
      const p=Object.fromEntries(fields);
      if ([...fields].length!==Object.keys(p).length || !/^[a-f0-9]{32}$/i.test(p.sig??'')) return invalid();
      fields.delete('sig');
      fields.sort();
      const hash=createHash('md5');
      for(const [key,value] of fields) hash.update(key+'='+value);
      if (!timingSafeEqual(hash.update(secret).digest(),Buffer.from(p.sig,'hex'))) return error(10,'Invalid signature');
      // Normalize only after signature verification. Keep the existing DB spelling.
      if (p.status==='cancelled') p.status='canceled';
      const test=p.notification_type?.endsWith('_test');
      const kind=p.notification_type?.replace(/_test$/,'');
      if (p.app_id!==String(appId)||!positive(p.user_id)||p.receiver_id!==p.user_id||
          !positive(p.order_id)||!['get_item','order_status_change'].includes(kind)) return invalid();
      const allowed=test?tester(p.user_id):live;
      if(kind==='get_item') {
        const pack=packs.find(([,clips])=>'clips_'+clips===p.item);
        if(!pack) return error(20,'Unknown item');
        if(!allowed) return invalid();
        const [title,,price]=pack;
        const {rows} = await database.query('SELECT 1 FROM archive_players WHERE vk_app_id=$1 AND vk_user_id=$2',[p.app_id,p.user_id]);
        return rows.length ? {response:{title,price,item_id:p.item,discount:0,expiration:3600}} : invalid();
      }
      if(!['chargeable','refunded','canceled'].includes(p.status)) return invalid();
      return database.transaction(async db=>{
        const {rows:[player]}=await db.query('SELECT id,paid FROM archive_players WHERE vk_app_id=$1 AND vk_user_id=$2 FOR UPDATE',[p.app_id,p.user_id]);
        const key=[p.app_id,test,p.order_id];
        const {rows:[old]}=await db.query('SELECT * FROM archive_orders WHERE app=$1 AND test=$2 AND order_id=$3 FOR UPDATE',key);
        const ack=receipt=>({response:{order_id:Number(p.order_id),app_order_id:receipt}});
        if (!old) {
          const {rows:[expired]}=await db.query(
            'SELECT receipt FROM archive_expired_orders WHERE fingerprint=archive_order_fingerprint($1,$2,$3)',key);
          if (expired) return ack(expired.receipt);
        }
        // A refund without an item can only describe a previously recorded order.
        if(p.status==='refunded' && (!p.item_id || !p.item_price)) {
          if(!old) return invalid();
          p.item_id ||= old.sku;
          p.item_price ||= String(old.votes);
        }
        const sku=p.item_id;
        const pack=packs.find(([,clips])=>'clips_'+clips===sku);
        if(!pack) return error(20,'Unknown item');
        const [,clips,price]=pack;
        if(p.item_price!==String(price)) return invalid();
        if(old) {
          if(old.vk_user_id!==p.user_id||old.sku!==sku||old.votes!==price) return invalid();
          if(old.state===p.status) return ack(old.receipt);
          if(p.status==='chargeable') return invalid();
          if(old.state!=='chargeable') return ack(old.receipt);
          await reverse(db,player,old,p.status);
          return ack(old.receipt);
        }
        if(!allowed || !player) return invalid();
        const credit=!test && p.status==='chargeable'?clips:0;
        const {rows:[row]}=await db.query(`INSERT INTO archive_orders(app,test,order_id,player,sku,votes,clips,state,credited,vk_user_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING receipt`,[...key,player.id,sku,price,clips,p.status,credit,p.user_id]);
        if(credit) await db.query('UPDATE archive_players SET paid=paid+$2 WHERE id=$1',[player.id,credit]);
        return ack(row.receipt);
      });
    }
  };
}
