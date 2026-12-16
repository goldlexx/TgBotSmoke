import {test} from 'node:test';
import assert from 'node:assert/strict';
import {database,now,profile} from './helpers.js';
import {tick} from '../src/worker.js';
import {DeliveryError} from '../src/bot.js';

const id=9812345;
const expected=(task,stage)=>({event:'delivery_uncertain',task,outcome:stage==='finalize'?'commit_unknown':'unknown',stage});
async function fixture(t,task){
  const c=database(),events=[];
  t.mock.method(console,'warn',(...args)=>{events.push(args);});
  await c.db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
  await c.db.register(id,id,{...profile,enabled:task==='report'?1:0},now-86400000);
  if(task==='outbox')await c.db.run("INSERT INTO delivery_outbox(update_id,user_id,sequence,method,body,due_at,created_at) VALUES (10,?,0,'sendMessage',?,?,?)",id,JSON.stringify({chat_id:id,text:'private-payload'}),now,now);
  return {...c,events,uncertain:()=>events.filter(args=>args[0]?.event==='delivery_uncertain')};
}

for(const task of ['outbox','report']){
  test(task+' emits only a categorical warning when the API outcome is unknown',async t=>{
    const {env,db,events,uncertain}=await fixture(t,task);
    let sends=0;
    const api=async()=>{sends++;throw Error('private-detail '+env.BOT_TOKEN);};
    for(const delta of [0,1000,120001,600000])await tick(env,now+delta,api);
    assert.equal(sends,1);
    assert.equal(await db.one('SELECT * FROM delivery_outbox'),null);
    assert.deepEqual(uncertain(),[[expected(task,'send')]]);
    assert.doesNotMatch(JSON.stringify(events),/9812345|private-|123456:test|test-secret/);
  });
  for(const committed of [false,true])test(task+' final acknowledgement lost, committed='+committed,async t=>{
    const {env,db,uncertain,fail}=await fixture(t,task);
    let sends=0;
    const api=async()=>{
      sends++;
      if(!committed){fail();return;}
      const batch=env.DB.batch;
      env.DB.batch=async stmts=>{
        env.DB.batch=batch;
        await batch(stmts);
        throw Error('private-detail');
      };
    };
    await assert.rejects(tick(env,now,api),/private-detail|Injected D1/);
    await tick(env,now+60000,api);
    assert.deepEqual(uncertain(),[[expected(task,'finalize')]]);
    await tick(env,now+120001,api);
    await tick(env,now+300000,api);
    assert.equal(sends,1);
    assert.equal(await db.one('SELECT * FROM delivery_outbox'),null);
    assert.deepEqual(uncertain(),committed?[[expected(task,'finalize')]]:[[expected(task,'finalize')],[expected(task,'recover')]]);
    if(task==='report')assert.equal((await db.one('SELECT status FROM reports ORDER BY local_date DESC')).status,committed?'sent':'unknown');
  });
  test(task+' no false uncertainty on acceptance or explicit retry then success',async t=>{
    const {env,uncertain}=await fixture(t,task);
    let sends=0;
    const api=async()=>{if(++sends===1)throw new DeliveryError(429,80);};
    for(const delta of [0,60000,81000,190000])await tick(env,now+delta,api);
    assert.equal(sends,2);
    assert.deepEqual(uncertain(),[]);
  });
  test(task+' failed logger cannot change queue, release or revive a deleted profile',async t=>{
    const {db,env}=await fixture(t,task);
    let sends=0,logs=0;
    console.warn.mock.mockImplementation(()=>{logs++;throw Error('logging unavailable');});
    const api=async()=>{sends++;throw new DeliveryError(0);};
    await tick(env,now,api);
    assert.ok(logs>0);
    assert.equal(await db.one('SELECT * FROM user_locks'),null);
    await db.deleteAccount(id,123456,'synthetic',now+1000);
    await tick(env,now+120001,api);
    assert.equal(sends,1);
    assert.equal(await db.user(id),null);
    assert.equal(await db.one('SELECT * FROM delivery_outbox'),null);
  });
}
