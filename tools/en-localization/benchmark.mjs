// Same synthetic workload against either immutable checkout. No network.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
const [rootArg,variant,out]=process.argv.slice(2);
assert(['baseline','ru','en','mixed'].includes(variant));
const root=resolve(rootArg), load=p=>import(pathToFileURL(resolve(root,p)).href);
const initialCpu=process.cpuUsage(),initialWall=performance.now();
const {database,now,profile,request,message,callback}=await load('tests/helpers.js');
const {webhook,tick,delivery,TICK_LIMIT}=await load('src/worker.js');
const {local}=await load('src/core.js');
const startup={cpu_ms:(()=>{const v=process.cpuUsage(initialCpu);return (v.user+v.system)/1000})(),wall_ms:performance.now()-initialWall};
const {db,env,sql,metrics}=database(), samples={};
await db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
const lang=id=>variant==='en'||(variant==='mixed'&&id%2===0)?'en':'ru';
const modern=variant!=='baseline';
const memory=()=>{const {rss,heapUsed,external}=process.memoryUsage();return {rss,heapUsed,external}};
const memStart=memory();let peak={...memStart};
const observe=()=>{const m=memory();for(const k of Object.keys(peak))peak[k]=Math.max(peak[k],m[k])};
const totalChanges=()=>Number(sql.prepare('SELECT total_changes() n').get().n);
async function sample(kind,fn){
 const d=metrics.calls,s=metrics.sql.length,w=totalChanges(),cpu=process.cpuUsage(),wall=performance.now();
 const http=await fn();const c=process.cpuUsage(cpu);
 const statements=metrics.sql.slice(s);
 (samples[kind]??=[]).push({cpu_ms:(c.user+c.system)/1000,wall_ms:performance.now()-wall,d1:metrics.calls-d,sql:statements.length,write_sql:statements.filter(q=>/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(q)).length,sqlite_changes:totalChanges()-w,http});
 observe();
}
let seq=100000;
const responses=new Map();
const api=async(_,method,body)=>{if(method==='sendMessage'){responses.set(body.chat_id,(responses.get(body.chat_id)||0)+1);if(modern&&lang(body.chat_id)==='en')assert.doesNotMatch(body.text,/[А-Яа-яЁё]/);}return true};
async function invoke(kind,id,input,code,at=now){
 const u=typeof input==='string'?message(id,++seq,input,at):callback(id,++seq,input.cb,at);
 if(code!==undefined)(u.message?.from??u.callback_query.from).language_code=code;
 const tasks=[];let http=0;
 await sample(kind,async()=>{const r=await webhook(request(u),env,at,async(...args)=>{http++;return api(...args)},async task=>tasks.push(task));assert.equal(r.status,200);return http+tasks.length;});
 for(const task of tasks)await sample(kind+' / outbox',async()=>{let calls=0;await delivery(env,task,at,async(...args)=>{calls++;return api(...args)});return calls;});
}
for(let i=1;i<=100;i++){
 const id=10000+i,language=lang(id);
 await db.register(id,id,{...profile,language:modern?language:undefined,enabled:0},now);
 // Same navigation via invariant callbacks; identical seeded dates and habits.
 await invoke('progress',id,{cb:'progress'},language,now);
 await invoke('details',id,{cb:'progress:details'},language,now+11000);
 await invoke('recovery',id,{cb:'report:health'},language,now+22000);
 await invoke('manual report',id,'/morning',language,now+33000);
 await invoke('settings',id,{cb:'settings'},language,now+44000);
}
// Separate locale switch cost, not mixed into steady-state.
for(let i=1;i<=50;i++){
 const id=20000+i;
 await db.register(id,id,{...profile,enabled:0},now);
 // Baseline receives exactly the same code, but does not store it.
 const code=variant==='ru'?'ru':'en';
 await invoke('first EN interaction',id,'/privacy',code,now);
 if(modern&&code==='en')assert.equal((await db.user(id)).language,'en');
}
const instant=Date.parse('2026-10-25T00:30:00Z');
const zones=['Europe/Berlin','America/New_York','Asia/Tokyo','Asia/Kolkata','Pacific/Auckland','Australia/Sydney','UTC','Europe/Moscow'];
const delivered=new Map();
for(let i=1;i<=200;i++){
 const id=30000+i,timezone=zones[i%zones.length],report_time=local(instant,timezone).clock;
 await db.register(id,id,{...profile,start:'2026-01-01T07:00:00+00:00',timezone,report_time,language:modern?lang(id):undefined},instant-86400000);
 await db.run('UPDATE users SET next_due_at=? WHERE user_id=?',instant,id);
}
for(let n=0;n<Math.ceil(200/TICK_LIMIT);n++){
 const at=instant+n*60000,tasks=[];
 await sample('cron dispatcher',async()=>{await tick(env,at,()=>assert.fail('dispatch must not send'),async task=>tasks.push(task));return tasks.length;});
 assert.equal(tasks.length,8);
 for(const task of tasks)await sample('cron delivery',async()=>{let calls=0;await delivery(env,task,at,async(_,method,body)=>{assert.equal(method,'sendMessage');if(modern&&lang(body.chat_id)==='en')assert.doesNotMatch(body.text,/[А-Яа-яЁё]/);delivered.set(body.chat_id,(delivered.get(body.chat_id)||0)+1);calls++;});return calls;});
}
assert.equal(delivered.size,200);assert([...delivered.values()].every(n=>n===1));
assert.equal(sql.prepare("SELECT count(*) n FROM reports WHERE user_id>=30001 AND status='sent'").get().n,200);
assert.equal(sql.prepare('SELECT count(*) n FROM delivery_outbox').get().n,0);
assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
function summarize(rows){
 const result={n:rows.length};
 for(const k of Object.keys(rows[0])){
  const a=rows.map(x=>x[k]).sort((a,b)=>a-b);
  result[k]={min:a[0],median:a[Math.ceil(a.length*.5)-1],p95:a[Math.ceil(a.length*.95)-1],max:a.at(-1),sum:a.reduce((x,y)=>x+y,0)};
 }
 return result;
}
const stats=Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,summarize(v)]));
assert(Object.values(samples).every(rows=>rows.every(x=>x.d1<=50&&x.http<=50)));
const report={variant,environment:'Node process CPU + local SQLite stub; sequential invocation; NOT Cloudflare billed CPU, D1 row-read/write metadata or isolate memory',node:process.version,startup,initial_memory_bytes:memStart,observed_peak_memory_bytes:peak,process_max_rss_kib:process.resourceUsage().maxRSS,sqlite_page_bytes:Number(sql.prepare('PRAGMA page_size').get().page_size)*Number(sql.prepare('PRAGMA page_count').get().page_count),scheduled_reports:delivered.size,tick_limit:TICK_LIMIT,stats,samples};
writeFileSync(out,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({variant,startup,peak,scheduled_reports:delivered.size,stats:Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,{n:v.n,cpu_p95_ms:v.cpu_ms.p95,cpu_max_ms:v.cpu_ms.max,d1_max:v.d1.max,sql_sum:v.sql.sum,sqlite_changes:v.sqlite_changes.sum,http_max:v.http.max}]))},null,2));
sql.close();
