import {test} from 'node:test';
import assert from 'node:assert/strict';
import {database,now,profile} from './helpers.js';
import {tick} from '../src/worker.js';

for(const kind of ['outbox','report']){
  for(const [code,retryAfter,offset] of [[429,70,79000],[429,2,68000],[503,0,60000]]){
    test(kind+' delayed Telegram '+code+' retry_after='+retryAfter+' deadline and next attempt',async t=>{
      const {db,env}=database();
      await db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
      if(kind==='report')await db.register(77,77,profile,now-86400000);
      else await db.run("INSERT INTO delivery_outbox(update_id,user_id,sequence,method,body,due_at,created_at) VALUES (10,77,0,'sendMessage','{}',?,?)",now,now);
      let clock=now;
      const calls=[];
      t.mock.method(Date,'now',()=>clock);
      t.mock.method(globalThis,'fetch',async()=>{
        calls.push(clock);
        if(calls.length>1)return Response.json({ok:true,result:true});
        clock+=8000; // Response received, then another 500 ms to read its body.
        return {ok:false,status:code,async json(){
          clock+=500;
          return {ok:false,error_code:code,parameters:{retry_after:retryAfter}};
        }};
      });
      await tick(env,now);
      const due=kind==='report'?(await db.user(77)).next_due_at:
        (await db.one('SELECT due_at FROM delivery_outbox')).due_at;
      assert.equal(due-now,offset);
      clock=now+offset-1;
      await tick(env,clock);
      assert.deepEqual(calls,[now]);
      clock++;
      await tick(env,clock);
      await tick(env,clock+60000);
      assert.deepEqual(calls,[now,now+offset]);
    });
  }
}
