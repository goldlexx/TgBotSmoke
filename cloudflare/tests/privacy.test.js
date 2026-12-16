import {test} from 'node:test';
import assert from 'node:assert/strict';
import {database,now,profile,request,message,callback} from './helpers.js';
import {webhook} from '../src/worker.js';

async function setup(id) {
  const {db,env,sql}=database();
  await db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
  await db.register(id,id,profile,now-86400000);
  const responses=[];
  const post=(update,time=now,secret)=>webhook(request(update,secret),env,time,async(_,method,body)=>{
    if(method==='sendMessage')responses.push(body.text);
  });
  return {post,responses,sql,db};
}

test('private chat, matching sender and secret required before storing the update',async()=>{
  const {post,responses,sql}=await setup(951);
  assert.equal((await post(message(951,1,'/delete'),now,'wrong')).status,403);
  for(const type of ['group','supergroup','private']){
    const u=message(951,2,'/delete');
    u.message.chat.type=type;
    if(type==='private')u.message.chat.id=952;
    await post(u);
  }
  const cb=callback(951,3,'privacy');
  cb.callback_query.message.chat.id=952;
  await post(cb);
  assert.deepEqual(responses,[]);
  for(const table of ['webhook_updates','fsm','delivery_outbox','rate_limits'])
    assert.equal(sql.prepare('SELECT count(*) n FROM '+table).get().n,0,table);
});

test('cancelled deletion cannot be confirmed by an old button',async()=>{
  const {post,db}=await setup(953);
  const original=await db.user(953);
  await post(message(953,1,'/delete'));
  const {nonce}=await db.state(953,123456);
  assert(nonce);
  await post(message(953,2,'/cancel',now+11000),now+11000);
  await post(callback(953,3,'delete:confirm:'+nonce,now+22000),now+22000);
  assert.deepEqual(await db.user(953),original);
});

for(const lang of ['ru','en'])test('privacy and deletion disclose plan-dependent D1 retention: '+lang,async()=>{
  const id=lang==='ru'?954:955;
  const {post,db,responses,sql}=await setup(id);
  await db.run('UPDATE users SET language=?,language_manual=1 WHERE user_id=?',lang,id);
  await post(message(id,1,'/privacy'));
  await post(message(id,2,'/delete',now+11000),now+11000);
  const {nonce}=await db.state(id,123456);
  assert(nonce);
  await post(callback(id,3,'delete:confirm:'+nonce,now+22000),now+22000);
  assert.equal(responses.length,3);
  for(const text of responses){
    assert.match(text,/D1.*Free.*7.*Paid.*30/);
    assert.doesNotMatch(text,/irreversible|необратим/i);
  }
  for(const text of responses.slice(0,2))assert.match(text,/HMAC/);
  assert.equal(sql.prepare('SELECT count(*) n FROM webhook_updates WHERE user_id IS NOT NULL').get().n,0);
  assert.match(sql.prepare('SELECT subject FROM deleted_accounts').get().subject,/^[a-f0-9]{64}$/);
});
