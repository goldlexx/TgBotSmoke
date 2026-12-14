import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {database,now,profile,message,callback,request} from './helpers.js';
import {resolveLanguage,canonicalText,handleLocalizedUpdate} from '../src/localized.js';
import {webhook,tick} from '../src/worker.js';
import * as ru from '../src/core.js';
import * as en from '../src/en/core.js';

const DAY=86400000;
function withCode(update,code){
  const sender=update.callback_query?.from||update.message?.from;
  if(code!==undefined)sender.language_code=code;return update;
}
function chat(ctx,id,initialCode){
  let seq=0,code=initialCode,last;
  const calls=[];
  const api=async(_env,method,body)=>{calls.push({method,body:structuredClone(body)});if(method==='sendMessage')last=body;return true;};
  const act=async update=>{await handleLocalizedUpdate(withCode(update,code),ctx.db,ctx.env,now,api);return last;};
  return {calls,api,lang:v=>{code=v;},send:t=>act(message(id,++seq,t)),cb:v=>act(callback(id,++seq,v)),
    click:async label=>{const b=last.reply_markup.inline_keyboard.flat().find(x=>x.text===label);assert(b,'Missing '+label);return act(callback(id,++seq,b.callback_data));},
    button:label=>{const b=last.reply_markup.inline_keyboard.flat().find(x=>x.text===label);assert(b,'Missing '+label);return b.callback_data;},last:()=>last};
}
const english=body=>assert.doesNotMatch(body.text,/[А-Яа-яЁё]/);
test('language negotiation uses current sender code, stored fallback, and Russian default',()=>{
  for(const code of ['en','en-US','en-GB','EN-gb','en-Latn-US'])assert.equal(resolveLanguage(code,'ru'),'en');
  for(const code of ['ru','de-DE','es','uk','eng','en_US'])assert.equal(resolveLanguage(code,'en'),'ru');
  for(const code of [undefined,null,'','   ']){assert.equal(resolveLanguage(code,'en'),'en');assert.equal(resolveLanguage(code,'ru'),'ru');assert.equal(resolveLanguage(code),'ru');}
});
test('input aliases are scoped; protocol values and unrelated input stay intact',()=>{
  assert.equal(canonicalText('📊 My progress'),'📊 Мой прогресс');
  assert.equal(canonicalText('Back'),'Назад');assert.equal(canonicalText('Cancel'),'Отмена');
  const field=f=>({state:'Form:value',field:f,mode:'history'});
  for(const word of ['Now','now','Just now','🚭 now'])assert.equal(canonicalText(word,field('start')),'Сейчас');
  assert.equal(canonicalText('Other',field('daily')),'Другое');
  assert.equal(canonicalText('Not specified',field('lapse_count')),'Не указано');
  assert.equal(canonicalText('One cigarette',field('lapse_last')),'Одна сигарета');
  for(const [name,zone] of [['Moscow','Europe/Moscow'],['Kaliningrad','Europe/Kaliningrad'],['Yekaterinburg','Asia/Yekaterinburg'],['Novosibirsk','Asia/Novosibirsk'],['Vladivostok','Asia/Vladivostok'],['Berlin','Europe/Berlin'],['Берлин','Europe/Berlin']])assert.equal(canonicalText(name,field('timezone')),zone);
  assert.equal(canonicalText('Moscow',field('cost')),'Moscow');assert.equal(canonicalText('Today',field('start')),'Today');
});
test('English registration survives missing code, uses original callbacks and persists language only in profile after registration',async()=>{
  const ctx=database(),id=9101,c=chat(ctx,id,'en-US');
  const welcome=await c.send('/start');assert.match(welcome.text,/I DON'T SMOKE/);english(welcome);
  assert.equal((await ctx.db.state(id,123456)).language,'en');
  c.lang(undefined);await c.click('🚭 Get started');
  const value=c.button('Now');assert.match(value,/^f:[a-f0-9]{32}:vСейчас$/);
  await c.send('Now');await c.send('Other');await c.send('18');await c.send('250');await c.send('Moscow');
  const user=await ctx.db.user(id);assert.equal(user.language,'en');assert.equal(user.timezone,'Europe/Moscow');assert.equal(user.daily,18);
  assert.equal((await ctx.db.state(id,123456)).language,undefined);
  await c.click('Not now');english(await c.send('📊 My progress'));
  assert.equal((await ctx.db.user(id)).language,'en');
});
test('language switches inside existing forms without replacing nonce, callbacks or draft',async()=>{
  const ctx=database(),id=9102,c=chat(ctx,id,'en');await c.send('/start');await c.click('🚭 Get started');
  const state=await ctx.db.state(id,123456),key=c.button('Now');
  c.lang('ru');await c.send('/privacy');const changed=await ctx.db.state(id,123456);
  assert.equal(changed.nonce,state.nonce);assert.deepEqual(changed.draft,state.draft);assert.equal(changed.language,undefined);
  c.lang(undefined);const next=await c.cb(key);assert.match(next.text,/Сколько сигарет/);
  c.lang('en-GB');await c.send('18');assert.match(c.last().text,/pack/);
  c.lang(undefined);await c.send('250');assert.match(c.last().text,/time zone/i);
});
test('registered profiles switch on interaction; both old permanent keyboards continue routing',async()=>{
  const ctx=database(),id=9103;await ctx.db.register(id,id,profile,now);
  const c=chat(ctx,id,'en-US');
  english(await c.send('📊 Мой прогресс'));assert.equal((await ctx.db.user(id)).language,'en');
  c.lang(undefined);assert.match((await c.send('🫁 Моё здоровье')).text,/Physical recovery/);
  c.lang('de');assert.match((await c.send('📊 My progress')).text,/Мой прогресс/);assert.equal((await ctx.db.user(id)).language,'ru');
  c.lang(undefined);assert.match((await c.send('⚙️ Settings')).text,/Настройки/);
  c.lang('en');await c.send('⚙️ Settings');await c.click('🌍 Time zone');await c.send('Берлин');assert.equal((await ctx.db.user(id)).timezone,'Europe/Berlin');english(c.last());
});
test('parallel webhook users are isolated and missing language code uses their own profile',async()=>{
  const {db,env}=database();await db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
  await db.register(9104,9104,profile,now);await db.register(9105,9105,profile,now);
  const calls=[],api=async(_,method,body)=>{if(method==='sendMessage')calls.push(body);return true;};
  const invoke=(id,seq,text,code,at=now)=>webhook(request(withCode(message(id,seq,text,at),code)),env,at,api);
  const responses=await Promise.all([invoke(9104,9901,'/start','ru'),invoke(9105,9902,'/start','en-GB')]);
  assert(responses.every(r=>r.status===200));assert.equal((await db.user(9104)).language,'ru');assert.equal((await db.user(9105)).language,'en');
  assert(calls.filter(b=>b.chat_id===9104).every(b=>/[А-Яа-яЁё]/.test(b.text)));
  assert(calls.filter(b=>b.chat_id===9105).every(b=>!/[А-Яа-яЁё]/.test(b.text)));
  calls.length=0;await Promise.all([invoke(9104,9903,'📊 My progress',undefined,now+11000),invoke(9105,9904,'📊 Мой прогресс',undefined,now+11000)]);
  assert.equal(calls.length,2);assert.match(calls.find(x=>x.chat_id===9104).text,/Мой прогресс/);assert.match(calls.find(x=>x.chat_id===9105).text,/My progress/);
});
test('automatic reports use each saved language and identical schedules, counts and callbacks',async()=>{
  const {db,env}=database();await db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
  for(const [id,language] of [[9106,'ru'],[9107,'en']]){await db.register(id,id,{...profile,language,timezone:'Asia/Tokyo',report_time:'18:00'},now-DAY);await db.run('UPDATE users SET next_due_at=? WHERE user_id=?',now-1,id);}
  const calls=[];await tick(env,now,async(_,method,body)=>{if(method==='sendMessage')calls.push(body);});
  assert.equal(calls.length,2);const a=calls.find(b=>b.chat_id===9106),b=calls.find(b=>b.chat_id===9107);
  assert.match(a.text,/Доброе утро!/);assert.match(b.text,/Good morning!/);english(b);
  assert.equal((await db.user(9106)).next_due_at,(await db.user(9107)).next_due_at);
  assert.deepEqual(a.reply_markup.inline_keyboard.map(row=>row.map(x=>x.callback_data.split(':')[0])),b.reply_markup.inline_keyboard.map(row=>row.map(x=>x.callback_data.split(':')[0])));
});
test('English singular uses full count including 21, 101 and 1001; numeric calculation unchanged',()=>{
  for(const n of [1,2,5,11,21,101,1001]){
    assert.equal(en.cigaretteWord(n),n===1?'cigarette':'cigarettes');
    assert.equal(en.compactDuration(n*86400,true),n+' '+(n===1?'day':'days'));
    const row={...profile,daily:1,start:ru.stamp(now-n*DAY),end:null};
    const rs=ru.calculate([row],now),es=en.calculate([row],now);
    assert.equal(rs.cigarettes.toString(),es.cigarettes.toString());assert.equal(rs.life_minutes.toString(),es.life_minutes.toString());
    const formatted=n.toString().replace(/\B(?=(\d{3})+(?!\d))/g,' ');
    assert(en.progressReport(es,new Set()).includes('≈'+formatted+' '+(n===1?'cigarette':'cigarettes')));
  }
  assert.equal(en.compactDuration(3600,true),'1 hour');assert.equal(en.compactDuration(21*3600,true),'21 hours');
  assert.equal(en.compactDuration(60,true),'1 minute');assert.equal(en.compactDuration(21*60,true),'21 minutes');
});
test('all 14 approved thoughts and nine achievement congratulations appear in English reports',()=>{
  const seen=new Set(),row={...profile,start:ru.stamp(now-370*DAY),end:null},s=en.calculate([row],now);
  for(let id=1;id<=14;id++){const report=en.morningReport(s,now,'Europe/Moscow',id,row.start,null);const thought=report.text.split('\n').at(-1);seen.add(thought);}
  assert.deepEqual(seen,new Set(en.A.THOUGHTS.map(en.esc)));
  const catalog=JSON.parse(readFileSync(new URL('../../tools/en-localization/registry-en.json',import.meta.url),'utf8'));
  const byId=new Map(catalog.entries.map(x=>[x.id,x.translation_template_en]));
  for(let i=0;i<en.milestones.length;i++){
    const d=en.milestones[i],msg=en.morningReport(s,now,'Europe/Moscow',1,row.start,d).text;
    assert(msg.includes(byId.get('CORE-'+String(37+2*i).padStart(3,'0'))));
  }
});
test('English admin report uses sender language or stored profile without changing private rows',async()=>{
  const {db,env}=database();env.OWNER_CHAT_ID='9108';await db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
  await db.register(9108,9108,{...profile,language:'en'},now);const before=await db.user(9108),calls=[];
  const api=async(_,method,body)=>{if(method==='sendMessage')calls.push(body);};
  assert.equal((await webhook(request(message(9108,9991,'/admin',now)),env,now,api)).status,200);
  english(calls[0]);assert.match(calls[0].text,/Bot statistics/);assert.deepEqual(await db.user(9108),before);
  await webhook(request(withCode(message(9108,9992,'/admin',now+11000),'ru')),env,now+11000,api);
  assert.match(calls[1].text,/Статистика бота/);assert.deepEqual(await db.user(9108),before);
});
test('additive language migration preserves every old column and row in all 12 tables',()=>{
  const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
  const dir=new URL('../migrations/',import.meta.url);
  for(const f of readdirSync(dir).sort().filter(f=>f<'0004'))sql.exec(readFileSync(new URL(f,dir),'utf8'));
  sql.exec("INSERT INTO users VALUES(1,1,20,'250','RUB',20,'5','Europe/Moscow','08:00',1,123); INSERT INTO users VALUES(2,2,12,'6','EUR',25,'7','Europe/Berlin','09:00',0,NULL); INSERT INTO streaks VALUES(1,1,'2026-01-01','2026-02-01',20,'250','RUB',20,'5',3); INSERT INTO streaks VALUES(2,1,'2026-02-01',NULL,20,'250','RUB',20,'5',NULL); INSERT INTO achievements VALUES(1,1,'2026-01-02'); INSERT INTO reports VALUES(1,'2026-11-15','sent','2026-11-15',1,30); INSERT INTO fsm VALUES('[1, 1, 1, null, null, \"default\"]','Form:value','{\"mode\":\"edit\",\"field\":\"daily\"}'); INSERT INTO webhook_updates VALUES(7,'2026-11-15',1); INSERT INTO user_locks VALUES(1,'owner',123); INSERT INTO report_retries VALUES(1,'2026-11-16',456); INSERT INTO delivery_outbox VALUES(1,7,1,0,'sendMessage','{\"text\":\"old Russian payload\"}','ready',789,0,123); INSERT INTO deleted_accounts VALUES('old-tombstone',123); INSERT INTO rate_limits VALUES('subject',1,2);");
  const names=sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name);
  assert.equal(names.length,12);
  const columns=Object.fromEntries(names.map(name=>[name,sql.prepare('PRAGMA table_info('+name+')').all().map(r=>r.name)]));
  const snapshot=()=>Object.fromEntries(names.map(name=>[name,sql.prepare('SELECT '+columns[name].join(',')+' FROM '+name+' ORDER BY 1').all()]));
  const before=snapshot();sql.exec(readFileSync(new URL('0004_user_language.sql',dir),'utf8'));
  assert.deepEqual(snapshot(),before);assert.deepEqual(sql.prepare('SELECT language FROM users ORDER BY user_id').all().map(x=>x.language),['ru','ru']);
  assert.throws(()=>sql.exec("UPDATE users SET language='de' WHERE user_id=1"));
  sql.exec("UPDATE users SET language='en' WHERE user_id=1");assert.deepEqual(snapshot(),before);
  sql.exec(readFileSync(new URL('0005_manual_language.sql',dir),'utf8'));
  assert.deepEqual(snapshot(),before);assert.deepEqual(sql.prepare('SELECT language,language_manual FROM users ORDER BY user_id').all().map(x=>[x.language,x.language_manual]),[['en',0],['ru',0]]);
  assert.throws(()=>sql.exec('UPDATE users SET language_manual=2 WHERE user_id=1'));
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');sql.close();
});

test('manual language choice refreshes keyboard, preserves profile and wins over Telegram language',async()=>{
  const ctx=database(),id=9151;await ctx.db.register(id,id,{...profile,enabled:0},now);
  const before=await ctx.db.user(id),streaks=await ctx.db.streaks(id),c=chat(ctx,id,'ru');
  await c.send('⚙️ Настройки');await c.click('🌐 Язык');
  assert.match(c.last().text,/Язык/);await c.click('English');
  assert.equal(c.last().text,'Language changed.');
  assert(c.last().reply_markup.keyboard.flat().some(b=>b.text==='📊 My progress'));
  assert.deepEqual({...await ctx.db.user(id)},{...before,language:'en',language_manual:1});
  assert.deepEqual(await ctx.db.streaks(id),streaks);
  c.lang('ru');english(await c.send('📊 Мой прогресс'));
  c.lang(undefined);await c.send('⚙️ Settings');await c.click('🌐 Language');await c.click('Русский');
  assert.equal(c.last().text,'Язык изменён.');
  c.lang('en-US');assert.match((await c.send('📊 My progress')).text,/Мой прогресс/);
  assert.deepEqual({...await ctx.db.user(id)},{...before,language:'ru',language_manual:1});
});
test('manual selection through old inline button does not destroy an unfinished form',async()=>{
  const ctx=database(),id=9152;await ctx.db.register(id,id,profile,now);
  const c=chat(ctx,id,'ru');await c.send('⚙️ Настройки');await c.click('🌐 Язык');const old=c.button('English');
  await c.send('⚙️ Настройки');await c.click('🌍 Часовой пояс');const before=await ctx.db.state(id,123456);
  await c.cb(old);assert.deepEqual(await ctx.db.state(id,123456),before);
  await c.send('Moscow');assert.equal((await ctx.db.user(id)).language,'en');english(c.last());
});
test('manual selection survives webhook retry and drives the scheduled report',async()=>{
  const {db,env,sql}=database(),id=9153;
  await db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
  await db.register(id,id,{...profile,timezone:'Asia/Tokyo',report_time:'18:00'},now-DAY);
  await db.run('UPDATE users SET next_due_at=? WHERE user_id=?',now-1,id);
  const calls=[],api=async(_,method,body)=>{if(method==='sendMessage')calls.push(body);return true;};
  const u=withCode(callback(id,99153,'settings:language:en',now),'ru');
  const batch=env.DB.batch;let fail=true;
  env.DB.batch=async ss=>{if(fail&&ss.some(s=>s.query.startsWith('INSERT INTO webhook_updates'))){fail=false;throw Error('Injected commit failure')}return batch(ss)};
  assert.equal((await webhook(request(u),env,now,api)).status,503);
  assert.equal((await db.user(id)).language_manual,0);
  assert.equal((await webhook(request(u),env,now,api)).status,200);
  assert.equal((await webhook(request(u),env,now,api)).status,200);
  assert.equal(calls.length,1);assert.equal((await db.user(id)).language_manual,1);
  await tick(env,now,api);assert.equal(calls.length,2);assert.match(calls[1].text,/Good morning!/);
  assert.equal(sql.prepare("SELECT count(*) n FROM reports WHERE user_id=? AND status='sent'").get(id).n,1);
});

test('privacy copy describes Cloudflare storage and deletion retention in both languages',()=>{
  assert.match(ru.PRIVACY,/Cloudflare Workers/);
  assert.match(en.PRIVACY,/Cloudflare Workers/);
  assert.match(ru.PRIVACY,/псевдонимизированная HMAC-метка/);
  assert.match(en.PRIVACY,/pseudonymous HMAC deletion marker/);
  assert.match(ru.PRIVACY,/автоматический срок её удаления в текущем коде не задан/);
  assert.match(en.PRIVACY,/does not set an automatic expiry/);
  assert.doesNotMatch(ru.PRIVACY,/необратимая метка/);
  assert.doesNotMatch(en.PRIVACY,/irreversible ID marker/);
});
