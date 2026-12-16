import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/entry.js';
import {tick,TICK_LIMIT} from '../src/worker.js';
import {DeliveryError} from '../src/bot.js';
import {database,now,profile,request} from './helpers.js';

async function fixture(t){
  const c=database(),events=[];
  t.mock.method(console,'warn',(...args)=>{events.push(args);});
  await c.db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
  return {...c,events};
}
for(const task of ['outbox','report'])test(task+' rate limit: categorical warning without early retry',async t=>{
  const {env,db,events}=await fixture(t);
  if(task==='report')await db.register(12345,12345,profile,now-86400000);
  else await db.run("INSERT INTO delivery_outbox(update_id,user_id,sequence,method,body,due_at,created_at) VALUES (10,12345,0,'sendMessage','{}',?,?)",now,now);
  let count=0;
  const api=async()=>{if(++count===1)throw new DeliveryError(429,80);};
  await tick(env,now,api);
  await tick(env,now+80000,api);
  assert.equal(count,1);
  await tick(env,now+81000,api);
  assert.equal(count,2);
  assert.deepEqual(events.filter(([e])=>e.event==='telegram_429'),[[{event:'telegram_429',task,outcome:'retry',stage:'send'}]]);
});
test('private D1 exception contained at workerd entry even with logging failure',async t=>{
  const {env,events}=await fixture(t);
  env.DB.prepare=()=>{throw Error('synthetic-sensitive');};
  const send=()=>worker.fetch(new Request('https://example.test/internal/delivery',request({kind:'outbox',id:91734})),env);
  const response=await send();
  assert.equal(response.status,503);
  assert.equal(await response.text(),'Unavailable');
  assert.deepEqual(events,[[{event:'delivery_failed',task:'outbox',outcome:'failed',stage:'handler'}]]);
  console.warn.mock.mockImplementation(()=>{throw Error('logger');});
  assert.equal((await send()).status,503);
});
test('only late selected work warns; bounded cron still dispatches and cleans up',async t=>{
  const {env,db,events,metrics}=await fixture(t);
  for(let id=1;id<=9;id++)await db.register(id,id,profile,now-86400000);
  await db.run('UPDATE users SET next_due_at=?',now-119999);
  let count=0;
  const dispatch=async()=>{count++;};
  await tick(env,now,null,dispatch);
  assert.deepEqual(events,[]);
  assert.equal(count,8);assert.equal(TICK_LIMIT,8);
  await assert.rejects(tick(env,now+1,null,async()=>{if(++count===9)throw Error('synthetic-sensitive');}),/Scheduled dispatch failed/);
  assert.equal(count,16);
  assert.deepEqual(events,[[{event:'queue_lag',task:'cron',outcome:'overdue',stage:'select'}],[{event:'dispatch_failed',task:'cron',outcome:'failed',stage:'dispatch'}]]);
  assert.equal(metrics.sql.filter(q=>q.startsWith('DELETE FROM rate_limits')).length,2);
});
