import {test} from 'node:test';
import assert from 'node:assert/strict';
import {database,now,profile,request,message} from './helpers.js';
import worker,{webhook,tick} from '../src/worker.js';

async function setup(){
  const c=database();
  await c.db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
  return c;
}

test('cron attempts remaining tasks and runs cleanup after one dispatch fails',async()=>{
  const {db,env,metrics}=await setup();
  for(const id of [41,42,43])await db.register(id,id,profile,now-86400000);
  await db.run('UPDATE users SET next_due_at=?',now);
  const seen=[];
  const error=await tick(env,now,null,async task=>{
    seen.push(task.id);
    if(task.id===41)throw Error('private-detail');
  }).catch(e=>e);
  assert.deepEqual(seen,[41,42,43]);
  assert.ok(metrics.sql.some(s=>s.startsWith('DELETE FROM rate_limits')));
  assert.equal(error?.message,'Scheduled dispatch failed');
});

for(const fault of ['preflight','mid-batch','lost acknowledgement','unlock'])test('D1 '+fault+' is anonymous and safe on redelivery',async t=>{
  const {env,sql,fail}=await setup();
  const logs=[];
  t.mock.method(console,'error',(...args)=>logs.push(args));
  const batch=env.DB.batch;
  let inject=true;
  env.DB.batch=async stmts=>{
    if(inject&&stmts.some(s=>s.query.startsWith('INSERT INTO webhook_updates'))){
      inject=false;
      if(fault==='mid-batch')stmts.at(-1).execute=()=>{throw Error('private-detail');};
      const result=await batch(stmts);
      if(fault==='lost acknowledgement')throw Error('private-detail');
      return result;
    }
    return batch(stmts);
  };
  const id=730+['preflight','mid-batch','lost acknowledgement','unlock'].indexOf(fault);
  const api=async()=>{sends++;};
  let sends=0;
  const send=()=>webhook(request(message(id,id,'/start')),env,now,api);
  if(fault==='preflight')fail();
  if(fault==='unlock'){
    const prepare=env.DB.prepare;
    env.DB.prepare=q=>{
      if(inject&&q.startsWith('DELETE FROM user_locks')){inject=false;throw Error('private-detail');}
      return prepare(q);
    };
    await send();
    inject=true;
  }
  const response=await send();
  assert.equal(response.status,503);
  assert.equal(await response.text(),'Retry');
  assert.deepEqual(logs,[['Update processing failed']]);
  const count=()=>sql.prepare('SELECT count(*) n FROM webhook_updates').get().n;
  assert.equal(count(),Number(['lost acknowledgement','unlock'].includes(fault)));
  const retry=await webhook(request(message(id,id,'/start')),env,now+120001,api);
  assert.equal(retry.status,200);
  await tick(env,now+120001,api);
  assert.equal(count(),1);
  assert.equal(sends,1);
});

for(const path of ['/telegram','/internal/delivery'])test(path+' rejects null JSON before D1',async()=>{
  const {env,metrics}=database();
  const before=metrics.sql.length;
  for(const payload of [null,[],true,42,'text',{}]){
    const response=await worker.fetch(new Request('https://example.test'+path,request(payload)),env);
    assert.equal(response.status,400);
  }
  assert.equal(metrics.sql.length,before);
});
