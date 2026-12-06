// Shared by smoke/alcohol bots. No persistent data beyond existing FSM.
export const TIMEZONE_TTL=10*60*1000;
const labels={ru:'📱 Определить автоматически',en:'📱 Detect automatically'};
export function appOrigin(env){
  if(env.TIMEZONE_MINI_APP!=='1')return null;
  try{const u=new URL(env.WORKER_ORIGIN);return u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash?u.origin:null;}catch{return null;}
}
export const timezoneForm=data=>data?.state==='Form:value'&&data.field==='timezone'&&['register','edit'].includes(data.mode);
export function timezoneState(next,env,now){
  const {timezone_expires,...rest}=next;
  return timezoneForm(rest)&&appOrigin(env)?{...rest,timezone_expires:now+TIMEZONE_TTL}:rest;
}
export function timezoneButton(env,data,now,lang){
  const origin=appOrigin(env);
  if(!origin||!timezoneForm(data)||data.input||!validNonce(data.nonce)||!Number.isSafeInteger(data.timezone_expires)||data.timezone_expires<=now)return null;
  const url=new URL('/timezone/',origin);url.searchParams.set('nonce',data.nonce);url.searchParams.set('lang',lang==='en'?'en':'ru');
  return {text:labels[lang==='en'?'en':'ru'],web_app:{url:url.href}};
}
const validNonce=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
export function canonicalTimezone(value){
  if(typeof value!=='string'||value.length>100||!/^(?:UTC|GMT|[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)$/.test(value))return null;
  try{return new Intl.DateTimeFormat('en',{timeZone:value}).resolvedOptions().timeZone;}catch{return null;}
}
export const sameTimezone=(a,b)=>a===b||Boolean(canonicalTimezone(a)&&canonicalTimezone(a)===canonicalTimezone(b));
const enc=new TextEncoder();
const hmac=async(key,message)=>new Uint8Array(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',typeof key==='string'?enc.encode(key):key,{name:'HMAC',hash:'SHA-256'},false,['sign']),enc.encode(message)));
async function verifiedUser(init,token,now){
  if(typeof init!=='string'||!init||init.length>8192||typeof token!=='string'||!token)return null;
  const params=new URLSearchParams(init),keys=[...params.keys()];
  if(new Set(keys).size!==keys.length)return null;
  const hash=params.get('hash');if(!hash||!/^[a-f0-9]{64}$/.test(hash))return null;
  params.delete('hash');const check=[...params].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
  const actual=await hmac(await hmac('WebAppData',token),check);
  let diff=0;for(let i=0;i<actual.length;i++)diff|=actual[i]^Number.parseInt(hash.slice(i*2,i*2+2),16);if(diff)return null;
  const date=params.get('auth_date');if(!/^\d{1,12}$/.test(date??''))return null;
  const authDate=Number(date);if(!Number.isSafeInteger(authDate)||authDate*1000>now+30000||now-authDate*1000>TIMEZONE_TTL)return null;
  const user=JSON.parse(params.get('user')??'null');if(!Number.isSafeInteger(user?.id)||user.id<=0||user.is_bot===true)return null;
  return {id:user.id,authDate};
}
async function boundedBody(request){
  if(!request.body||Number(request.headers.get('content-length'))>16384)throw Error('body');
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,text='';
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384)throw Error('body');text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}
  finally{try{await reader.cancel();}catch{}reader.releaseLock();}
}
export async function readTimezoneRequest(request,env,now){
  const origin=appOrigin(env);
  if(!origin||request.method!=='POST'||new URL(request.url).origin!==origin||request.headers.get('origin')!==origin||!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')??''))return null;
  try{
    const body=await boundedBody(request);
    if(!body||Object.keys(body).sort().join(',')!=='initData,nonce,zone'||!validNonce(body.nonce)||!canonicalTimezone(body.zone))return null;
    const user=await verifiedUser(body.initData,env.BOT_TOKEN,now);
    return user?{...user,nonce:body.nonce,zone:body.zone}:null;
  }catch{return null;}
}
export function validTimezoneSession(data,user,mini,now){
  return timezoneForm(data)&&!data.input&&data.nonce===mini.nonce&&Number.isSafeInteger(data.timezone_expires)&&data.timezone_expires>now&&data.timezone_expires<=now+TIMEZONE_TTL&&((data.mode==='edit'&&user)||(data.mode==='register'&&!user&&data.draft))&&Boolean(canonicalTimezone(mini.zone));
}
