import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {database,now,profile,message,callback,request} from './helpers.js';
import worker,{webhook,timezoneConfirmation,tick} from '../src/worker.js';
import {canonicalTimezone,sameTimezone,readTimezoneRequest,TIMEZONE_TTL} from '../src/features/timezone.js';
import {supportUrl} from '../src/features/support.js';
import {nextDue,local} from '../src/core.js';

const origin='https://example.test';
const DAY=86400000;
function sign(env,id,at,overrides={}){
 const fields={auth_date:String(Math.floor(at/1000)),query_id:'test-query',user:JSON.stringify({id,first_name:'Synthetic',language_code:'ru'}),...overrides};
 const check=Object.entries(fields).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
 const key=createHmac('sha256','WebAppData').update(env.BOT_TOKEN).digest();
 return new URLSearchParams({...fields,hash:createHmac('sha256',key).update(check).digest('hex')}).toString();
}
function req(ctx,zone,nonce,opts={}){
 return new Request(origin+'/api/timezone',{method:'POST',headers:{origin,'content-type':'application/json',...opts.headers},body:JSON.stringify({initData:opts.initData??sign(ctx.env,ctx.id,ctx.time()),nonce,zone})});
}
async function setup(id,language='ru',registered=true){
 const ctx=database();Object.assign(ctx.env,{TIMEZONE_MINI_APP:'1',WORKER_ORIGIN:origin});
 let at=now,seq=id*100,last;const calls=[];
 await ctx.db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
 if(registered)await ctx.db.register(id,id,{...profile,language,enabled:0},at);
 const api=async(_,method,body)=>{calls.push({method,body:structuredClone(body)});if(method==='sendMessage')last=body;return true};
 const advance=()=>at+=11000;
 const invoke=async(value,cb=false)=>{
  advance();const u=cb?callback(id,++seq,value,at):message(id,++seq,value,at);
  (u.callback_query?.from??u.message.from).language_code=language;
  assert.equal((await webhook(request(u),ctx.env,at,api)).status,200);return last;
 };
 const getButton=label=>{const b=last.reply_markup.inline_keyboard.flat().find(x=>x.text===label);assert(b,label);return b;};
 const click=label=>invoke(getButton(label).callback_data,true);
 const startZone=async()=>{await invoke('settings',true);await click(language==='en'?'🌍 Time zone':'🌍 Часовой пояс');return getButton(language==='en'?'📱 Detect automatically':'📱 Определить автоматически');};
 const confirm=(zone,nonce,opts={})=>timezoneConfirmation(req({...ctx,id,time:()=>at},zone,nonce,opts),ctx.env,at,api);
 return {...ctx,id,api,calls,invoke,click,getButton,startZone,confirm,last:()=>last,time:()=>at,advance,move:ms=>at+=ms};
}
const nonceOf=b=>new URL(b.web_app.url).searchParams.get('nonce');
const stable=ctx=>Object.fromEntries(['streaks','achievements'].map(t=>[t,ctx.sql.prepare('SELECT * FROM '+t).all()]));
test('IANA validation accepts international zones and aliases, rejects offsets and malformed input',()=>{
 for(const z of ['Europe/Berlin','Asia/Kathmandu','Australia/Lord_Howe','Pacific/Chatham','America/New_York','Asia/Calcutta','UTC','Etc/GMT+5','CET'])assert(canonicalTimezone(z),z);
 for(const z of ['','Now','+02:00','UTC+1','../Berlin','Europe/Unknown','<b>','Europe/Berlin\n',null,123])assert.equal(canonicalTimezone(z),null,z);
 assert(sameTimezone('Asia/Calcutta','Asia/Kolkata'));
});
test('RU settings Mini App is inline; cancellation and closing do not change keyboard, FSM or profile',async()=>{
 const c=await setup(9401),before={...await c.db.user(c.id)},b=await c.startZone(),state=await c.db.state(c.id,123456);
 const url=new URL(b.web_app.url);assert.equal(url.origin,origin);assert.equal(url.pathname,'/timezone/');assert.equal(url.searchParams.get('lang'),'ru');assert.equal(nonceOf(b),state.nonce);
 assert.equal(state.timezone_expires,c.time()+TIMEZONE_TTL);
 assert(c.last().reply_markup.inline_keyboard.flat().some(x=>x.text==='Другой город'));
 assert(c.calls.every(x=>!x.body.reply_markup?.remove_keyboard&&!x.body.reply_markup?.keyboard));
 assert.deepEqual({...await c.db.user(c.id)},before);
 await c.click('Другой город');await c.invoke('Europe/Moscow');assert.deepEqual({...await c.db.user(c.id)},before);
});
test('signed EN confirmation updates only the timezone and existing schedule, never progress',async()=>{
 const c=await setup(9402,'en');
 await c.db.run('UPDATE users SET enabled=1,report_time=?,next_due_at=? WHERE user_id=?','08:00',now+DAY,c.id);
 const before=stable(c),p={...await c.db.user(c.id)},b=await c.startZone(),nonce=nonceOf(b);
 assert.equal(new URL(b.web_app.url).searchParams.get('lang'),'en');
 assert.equal((await c.confirm('Asia/Kathmandu',nonce)).status,200);
 const u=await c.db.user(c.id);assert.equal(u.timezone,'Asia/Kathmandu');assert.equal(u.report_time,p.report_time);assert.equal(u.enabled,1);
 assert.equal(u.next_due_at,nextDue(c.time(),'Asia/Kathmandu',p.report_time,local(c.time(),'Asia/Kathmandu').clock>=p.report_time?local(c.time(),'Asia/Kathmandu').day:null));
 assert.deepEqual(stable(c),before);assert.match(c.last().text,/Saved/);assert.doesNotMatch(c.last().text,/[А-Яа-яЁё]/);
 assert.equal((await c.confirm('Europe/Berlin',nonce)).status,409);assert.equal((await c.db.user(c.id)).timezone,'Asia/Kathmandu');
});
test('same zone preserves report retry, due date, enabled flag and every history row',async()=>{
 const c=await setup(9403);await c.db.run('UPDATE users SET enabled=1,next_due_at=? WHERE user_id=?',now+3600000,c.id);
 await c.db.run("INSERT INTO reports(user_id,local_date,status,created_at,attempts) VALUES (?,?,'retry',?,1)",c.id,'2026-11-16','2026-11-16');
 await c.db.run('INSERT INTO report_retries VALUES(?,?,?)',c.id,'2026-11-16',now+3600000);
 const snapshot=()=>JSON.stringify(['users','streaks','achievements','reports','report_retries'].map(t=>c.sql.prepare('SELECT * FROM '+t).all()));
 const before=snapshot(),b=await c.startZone();assert.equal((await c.confirm('Europe/Moscow',nonceOf(b))).status,200);assert.equal(snapshot(),before);
});
test('registration completes through signed Mini App and respects previously entered absolute start',async()=>{
 const c=await setup(9404,'en',false);await c.invoke('/start');await c.click('🚭 Get started');
 await c.invoke('Now');await c.invoke('18');await c.invoke('250');
 const b=c.getButton('📱 Detect automatically'),state=await c.db.state(c.id,123456),start=state.draft.start;
 assert(start);assert.equal((await c.confirm('America/New_York',nonceOf(b))).status,200);
 const u=await c.db.user(c.id);assert.equal(u.timezone,'America/New_York');assert.equal(u.daily,18);assert.equal(u.language,'en');assert.equal((await c.db.streaks(c.id))[0].start,start);
 assert.equal((await c.confirm('Europe/Berlin',nonceOf(b))).status,409);
});
test('tampered HMAC, wrong account, wrong origin, wrong nonce, and expired signed data cannot update profile',async()=>{
 const c=await setup(9405);const b=await c.startZone(),nonce=nonceOf(b),before={...await c.db.user(c.id)};
 const signed=sign(c.env,c.id,c.time()),bad=new URLSearchParams(signed);bad.set('user',JSON.stringify({id:c.id+1}));
 for(const opts of [{initData:bad.toString()},{initData:signed+'&auth_date=1'},{initData:sign(c.env,c.id,c.time()-TIMEZONE_TTL-1000)},{initData:sign(c.env,c.id,c.time()+60000)},{headers:{origin:'https://evil.test'}},{headers:{'content-type':'text/plain'}}]){
   assert.equal((await c.confirm('Europe/Berlin',nonce,opts)).status,403);
 }
 assert.equal((await c.confirm('Europe/Berlin',nonce,{initData:sign(c.env,c.id+1,c.time())})).status,409);
 assert.equal((await c.confirm('Europe/Berlin','0'.repeat(32))).status,409);
 assert.equal((await c.confirm('+03:00',nonce)).status,403);
 assert.deepEqual({...await c.db.user(c.id)},before);
 c.move(TIMEZONE_TTL+1);assert.equal((await c.confirm('Europe/Berlin',nonce)).status,409);assert.deepEqual({...await c.db.user(c.id)},before);
});
test('stale button after manual choice, other FSM or deletion cannot change timezone; Telegram cannot inject negative update id',async()=>{
 const c=await setup(9406);const b=await c.startZone(),nonce=nonceOf(b);
 await c.click('Другой город');assert.equal((await c.confirm('Europe/Berlin',nonce)).status,409);
 await c.invoke('Europe/Moscow');assert.equal((await c.confirm('Europe/Berlin',nonce)).status,409);
 const b2=await c.startZone();await c.invoke('/delete');assert.equal((await c.confirm('Europe/Berlin',nonceOf(b2))).status,409);
 const u=message(c.id,-1,'/start',c.time());assert.equal((await webhook(request(u),c.env,c.time(),c.api)).status,400);
});
test('concurrent confirmation and retry after transaction failure have exactly one committed change',async()=>{
 const c=await setup(9407),b=await c.startZone(),nonce=nonceOf(b);
 const batch=c.env.DB.batch;let fail=true;
 c.env.DB.batch=async ss=>{if(fail&&ss.some(s=>s.query.startsWith('INSERT INTO webhook_updates'))){fail=false;throw Error('Injected commit failure')}return batch(ss)};
 assert.equal((await c.confirm('Europe/Berlin',nonce)).status,503);assert.equal((await c.db.user(c.id)).timezone,'Europe/Moscow');
 const out=await Promise.all([c.confirm('Europe/Berlin',nonce),c.confirm('Europe/Berlin',nonce)]);
 assert.equal(out.filter(r=>r.status===200).length,1);assert(out.every(r=>[200,409,503].includes(r.status)));
 assert.equal((await c.db.user(c.id)).timezone,'Europe/Berlin');
 assert.equal(c.sql.prepare('SELECT count(*) n FROM webhook_updates WHERE update_id<0').get().n,1);
});
test('DST next report stays at local wall clock across spring and autumn transitions',()=>{
 for(const zone of ['Europe/Berlin','America/New_York','Australia/Lord_Howe','Pacific/Chatham'])for(const at of [Date.parse('2026-03-29T00:00Z'),Date.parse('2026-10-25T00:00Z')]){
 const due=nextDue(at,zone,'08:00');assert(due>at);assert.equal(local(due,zone).clock,'08:00');
 }
});
test('support link is hidden by default and for invalid URLs, present before main menu only with valid URL',async()=>{
 const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8').replace(/^\s*\/\/[^\n]*$/gm,''));
 const approved="https://yoomoney.ru/fundraise/1M015GU75OA.261205";
 assert.equal(config.vars.SUPPORT_URL,approved);
 assert.equal(supportUrl(config.vars.SUPPORT_URL),approved);
 for(const s of [undefined,'','http://example.test','javascript:alert(1)','https://user:pass@example.test','https://localhost','https://example.test/\n'])assert.equal(supportUrl(s),null);
 for(const [id,lang,label] of [[9411,'ru','❤️ Поддержать автора'],[9412,'en','❤️ Support the developer']]){
   const c=await setup(id,lang);let body=await c.invoke('settings',true);assert(!body.reply_markup.inline_keyboard.flat().some(b=>b.url));
   c.env.SUPPORT_URL='https://example.test/donate';body=await c.invoke('settings',true);const rows=body.reply_markup.inline_keyboard;
   assert.deepEqual(rows.at(-2),[{text:label,url:'https://example.test/donate'}]);assert.equal(rows.at(-1)[0].callback_data,'home');
   c.env.SUPPORT_URL=config.vars.SUPPORT_URL;body=await c.invoke('settings',true);
   assert.deepEqual(body.reply_markup.inline_keyboard.at(-2),[{text:label,url:approved}]);
   assert.equal(body.reply_markup.inline_keyboard.at(-1)[0].callback_data,'home');
   c.env.SUPPORT_URL='bad';body=await c.invoke('settings',true);assert(!body.reply_markup.inline_keyboard.flat().some(b=>b.url));
 }
});
test('Worker API routes reject untrusted requests and never serve secret files',async()=>{
 const c=await setup(9413);
 for(const [path,method,status] of [['/api/timezone','GET',404],['/api/timezone','POST',403],['/.env','GET',404],['/telegram','GET',404],['/internal/delivery','POST',403]]){
   const res=await worker.fetch(new Request(origin+path,{method}),c.env);assert.equal(res.status,status,path);
 }
});
function frontend(lang,zone,initData='signed'){
 const nodes=new Map(),events={},calls=[],document={documentElement:{},getElementById(id){if(!nodes.has(id))nodes.set(id,{textContent:'',disabled:false,addEventListener(_,fn){events[id]=fn}});return nodes.get(id)}};
 const app={initData,ready(){},close(){calls.push('close')}};
 const context={document,window:{Telegram:{WebApp:app}},location:{search:'?lang='+lang+'&nonce='+'a'.repeat(32)},URLSearchParams,Intl:{DateTimeFormat:()=>({resolvedOptions:()=>({timeZone:zone})})},fetch:async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return {ok:true,status:200}}};
 runInNewContext(readFileSync(new URL('../public/timezone/app.js',import.meta.url),'utf8'),context);
 return {nodes,events,calls,document};
}
test('Mini App browser code requires explicit confirmation, cancel sends nothing, language and detected zone are rendered',async()=>{
 for(const lang of ['ru','en']){
  const page=frontend(lang,'Asia/Tokyo');assert.equal(page.document.documentElement.lang,lang);assert.equal(page.nodes.get('zone').textContent,'Asia/Tokyo');assert.deepEqual(page.calls,[]);
  page.events.cancel();assert.deepEqual(page.calls,['close']);
  const confirmed=frontend(lang,'Asia/Tokyo');await confirmed.events.confirm();await confirmed.events.confirm();
  assert.equal(confirmed.calls.length,2);assert.equal(confirmed.calls[0].url,'/api/timezone');assert.deepEqual(confirmed.calls[0].body,{initData:'signed',nonce:'a'.repeat(32),zone:'Asia/Tokyo'});assert.equal(confirmed.calls[1],'close');
 }
 const noTelegram=frontend('en','UTC','');assert(noTelegram.nodes.get('confirm').disabled);await noTelegram.events.confirm();assert.deepEqual(noTelegram.calls,[]);
 const noZone=frontend('ru',undefined);assert(noZone.nodes.get('confirm').disabled);
});
