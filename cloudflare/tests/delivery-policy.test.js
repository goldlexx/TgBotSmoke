import {test} from 'node:test';
import assert from 'node:assert/strict';
import {database,now,profile} from './helpers.js';
import {tick} from '../src/worker.js';
import {DeliveryError} from '../src/bot.js';

async function setup(kind='report'){
  const c=database();
  await c.db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
  if(kind==='report')await c.db.register(77,77,profile,now-86400000);
  else await c.db.run("INSERT INTO delivery_outbox(update_id,user_id,sequence,method,body,due_at,created_at) VALUES (10,77,0,'sendMessage','{}',?,?)",now,now);
  return c;
}
for(const kind of ['report','outbox']){
  for(const incident of ['timeout','lost commit','429','503'])test(kind+': '+incident,async()=>{
    const {db,env,fail}=await setup(kind);
    let calls=0;
    const api=async()=>{
      if(++calls!==1)return;
      if(incident==='lost commit'){fail();return;}
      throw new DeliveryError(Number(incident)||0,70);
    };
    if(incident==='lost commit')await assert.rejects(tick(env,now,api),/Injected D1/);
    else await tick(env,now,api);
    await tick(env,now+60000,api);
    if(incident==='429')assert.equal(calls,1);
    for(const delta of [121000,245000,600000])await tick(env,now+delta,api);
    const retry=['429','503'].includes(incident);
    assert.equal(calls,retry?2:1);
    assert.equal(await db.one('SELECT * FROM delivery_outbox'),null);
    if(kind==='report'){
      assert.equal((await db.one('SELECT status FROM reports ORDER BY local_date DESC')).status,retry?'sent':'unknown');
      assert.equal((await db.user(77)).next_due_at,Date.parse('2026-11-17T05:00Z'));
    }
  });
  test(kind+': old sender cannot finalize over new owner',async()=>{
    const {db,env}=await setup(kind);
    const api=async()=>{
      await db.run("UPDATE user_locks SET owner='replacement' WHERE user_id=77");
      if(kind==='report')await db.run('UPDATE users SET enabled=0,next_due_at=NULL WHERE user_id=77');
      else await db.run("UPDATE delivery_outbox SET status='retry' WHERE user_id=77");
    };
    await assert.rejects(tick(env,now,api),/constraint/i);
    assert.equal((await db.one('SELECT owner FROM user_locks')).owner,'replacement');
    if(kind==='report')assert.equal((await db.user(77)).enabled,0);
    else assert.equal((await db.one('SELECT status FROM delivery_outbox')).status,'retry');
  });
}
test('late tick before local time, contention, blocking and opt-out',async()=>{
  const {db,env}=await setup();
  const due=Date.parse('2026-11-17T05:00Z');
  let calls=0;const api=async()=>{calls++;throw new DeliveryError(403);};
  await tick(env,due-1,api);assert.equal(calls,0);
  assert.equal((await db.user(77)).next_due_at,due);
  await db.lock(77,'other',due);await tick(env,due,api);assert.equal(calls,0);
  await db.unlock(77,'other');await tick(env,due+60000,api);
  assert.equal((await db.user(77)).enabled,0);
  assert.equal((await db.user(77)).next_due_at,null);
  await tick(env,due+86400000,api);assert.equal(calls,1);
  assert.equal((await db.one('SELECT status FROM reports ORDER BY local_date DESC')).status,'blocked');
});
