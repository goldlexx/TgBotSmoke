import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {database,now,profile,message,callback,request} from './helpers.js';
import {webhook,tick} from '../src/worker.js';
import {DeliveryError} from '../src/bot.js';
const DAY=86400000;
function setup(id){
 const ctx=database();let seq=id*100,at=now,code='en',last;const calls=[];
 const api=async(_,method,body)=>{calls.push({method,body:structuredClone(body)});if(method==='sendMessage')last=body;return true};
 const next=(text,cb=false)=>{at+=11000;const u=cb?callback(id,++seq,text,at):message(id,++seq,text,at);if(code!==undefined)(u.callback_query?.from??u.message.from).language_code=code;return u};
 const invoke=async(u,stub=api)=>{const r=await webhook(request(u),ctx.env,at,stub);assert.equal(r.status,200);return last};
 const send=t=>invoke(next(t));
 const click=label=>{const b=last.reply_markup.inline_keyboard.flat().find(x=>x.text===label);assert(b,label);return invoke(next(b.callback_data,true))};
 return {...ctx,api,calls,next,invoke,send,click,last:()=>last,lang:v=>code=v,time:()=>at,id};
}
const active=ctx=>ctx.db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
const en=body=>assert.doesNotMatch(body.text,/[А-Яа-яЁё]/);
test('real webhook: locale switches during invalid registration; same draft and old callback continue',async()=>{
 const c=setup(9201);await active(c);await c.send('/start');await c.click('🚭 Get started');
 c.lang('en');en(await c.send('31.02.2026 10:00'));assert.match(c.last().text,/date|time/i);
 const before=await c.db.state(c.id,123456);
 const button=c.last().reply_markup.inline_keyboard.flat().find(x=>x.text==='Back');assert(button);
 c.lang('ru');await c.send('/privacy');const after=await c.db.state(c.id,123456);assert.equal(before.nonce,after.nonce);assert.deepEqual(before.draft,after.draft);
 c.lang(undefined);await c.send('01.01.1899 10:00');assert.match(c.last().text,/1900/);assert.match(c.last().text,/[А-Яа-яЁё]/);
 c.lang('en-GB');await c.send('01.01.2026 10:00');en(c.last());await c.send('201');assert.match(c.last().text,/1.*200/);en(c.last());await c.send('20');
 c.lang(undefined);await c.send('bad price');en(c.last());await c.send('250');await c.send('Moscow');
 assert.equal((await c.db.user(c.id)).language,'en');assert.equal((await c.db.user(c.id)).daily,20);
 await c.click('Not now');c.lang('ru');await c.send('📊 My progress');assert.match(c.last().text,/Мой прогресс/);
 c.lang('en');await c.send('📊 Мой прогресс');en(c.last());
});
test('failed English outbox remains byte identical through language change and is delivered once in order',async()=>{
 const c=setup(9202);await active(c);await c.db.register(c.id,c.id,{...profile,enabled:0},now);
 const failed=[],ok=[];const stub=async(_,method,body)=>{if(method!=='sendMessage')return true;if(!failed.length){failed.push(structuredClone(body));throw new DeliveryError(503)}ok.push(structuredClone(body));return true};
 const u=c.next('/privacy');await c.invoke(u,stub);en(failed[0]);const row=c.sql.prepare('SELECT * FROM delivery_outbox').get();assert.equal(row.attempts,1);
 c.lang('ru');const v=c.next('/privacy');await c.invoke(v,stub);assert.equal((await c.db.user(c.id)).language,'ru');assert.equal(c.sql.prepare('SELECT body FROM delivery_outbox WHERE id=?').get(row.id).body,row.body);
 await c.invoke(v,stub);assert.equal(ok.length,0);
 await tick(c.env,c.time()+60000,stub);await tick(c.env,c.time()+120000,stub);
 assert.equal(ok.length,2);assert.deepEqual(ok[0],failed[0]);assert.match(ok[1].text,/Конфиденциальность/);
 assert.equal(c.sql.prepare('SELECT count(*) n FROM delivery_outbox').get().n,0);
});
test('language update rolls back atomically with failed webhook commit; retry persists it once',async()=>{
 const c=setup(9203);await active(c);await c.db.register(c.id,c.id,{...profile,enabled:0},now);
 const batch=c.env.DB.batch;let fail=true;
 c.env.DB.batch=async ss=>{if(fail&&ss.some(s=>s.query.startsWith('INSERT INTO webhook_updates'))){fail=false;throw Error('Injected commit failure')}return batch(ss)};
 const u=c.next('/privacy');
 assert.equal((await webhook(request(u),c.env,c.time(),c.api)).status,503);
 assert.equal((await c.db.user(c.id)).language,'ru');assert.equal(c.calls.length,0);
 await c.invoke(u);assert.equal((await c.db.user(c.id)).language,'en');en(c.last());
 const count=c.calls.length;await c.invoke(u);assert.equal(c.calls.length,count);
});
test('scheduled retry uses latest saved language without changing schedule or duplicating delivery',async()=>{
 const c=setup(9204);await active(c);await c.db.register(c.id,c.id,{...profile,timezone:'Asia/Tokyo',report_time:'18:00',language:'en'},now-DAY);
 await c.db.run('UPDATE users SET next_due_at=? WHERE user_id=?',now-1,c.id);
 const attempts=[];const stub=async(_,method,body)=>{if(method==='sendMessage'){attempts.push(structuredClone(body));if(attempts.length===1)throw new DeliveryError(429,1)}};
 await tick(c.env,now,stub);assert.match(attempts[0].text,/Good morning/);
 const due=(await c.db.user(c.id)).next_due_at;
 c.lang('ru');await c.send('/privacy');assert.equal((await c.db.user(c.id)).next_due_at,due);
 await tick(c.env,due,stub);await tick(c.env,due+60000,stub);
 assert.equal(attempts.length,2);assert.match(attempts[1].text,/Доброе утро/);assert.equal(c.sql.prepare("SELECT count(*) n FROM reports WHERE user_id=? AND status='sent'").get(c.id).n,1);
});
test('old Worker with additive schema reads existing profiles, accepts old callbacks and preserves progress',async()=>{
 assert(process.env.BASELINE_CLOUDFLARE,'baseline checkout required');
 const {webhook:oldWebhook,tick:oldTick}=await import(pathToFileURL(resolve(process.env.BASELINE_CLOUDFLARE,'src/worker.js')).href);
 const c=setup(9205);await active(c);await c.db.register(c.id,c.id,{...profile,language:'en',enabled:0},now);
 await c.send('⚙️ Settings');await c.click('🌍 Time zone');const state=await c.db.state(c.id,123456);assert(state.nonce);
 const before=await c.db.streaks(c.id);const beforeUser=await c.db.user(c.id);
 const preservedButton=c.last().reply_markup.inline_keyboard.flat().find(b=>b.callback_data===`f:${state.nonce}:z0`);assert(preservedButton,'old inline callback must exist');
 const u=c.next(preservedButton.callback_data,true);assert.equal((await oldWebhook(request(u),c.env,c.time(),c.api)).status,200);
 assert.deepEqual(await c.db.streaks(c.id),before);
 assert.deepEqual(await c.db.user(c.id),beforeUser);
 const start=c.next('/start');assert.equal((await oldWebhook(request(start),c.env,c.time(),c.api)).status,200);assert.match(c.last().text,/Мой прогресс/);
 assert.equal((await c.db.user(c.id)).language,'en');
 await oldTick(c.env,c.time()+60000,c.api);
 assert.deepEqual(c.sql.prepare('PRAGMA foreign_key_check').all(),[]);
});
