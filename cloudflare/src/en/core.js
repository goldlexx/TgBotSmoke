// GENERATED from the approved catalogs and control commit; do not edit by hand.
import Decimal from 'decimal.js';
import { Temporal } from '@js-temporal/polyfill';
import A from './assets.json' with {type: 'json'};
import {dailyFact,healthCards} from './health.js';
Decimal.set({precision: 28, rounding: Decimal.ROUND_HALF_EVEN});
export { A };
import {ValidationError} from '../core.js';
export {ValidationError};
export const DEFAULTS={daily:20,price:'250',currency:'RUB',pack:20,minutes:'5',timezone:'Europe/Moscow',report_time:'08:00'};
export const PRIVACY=[
  "🔐 <b>Privacy</b>",
  "The bot runs on Cloudflare Workers; its profile and progress history are stored in Cloudflare D1. To reply, it stores your Telegram ID and chat ID, smoking settings, streak dates, the time and number of cigarettes you enter when logging a lapse, achievements, delivery records and unfinished dialog state. It does not store your name, phone number or a full chat transcript.",
  "Queued replies are deleted after delivery; old technical records are cleaned periodically. You can turn off the morning report in settings.",
  "Deletion: /delete. After you confirm, the bot removes your profile, settings, streaks, lapse history, achievements and related records from the active database. Telegram chat history is not deleted. A pseudonymous HMAC deletion marker with the deletion date remains to prevent old updates from recreating the profile; the current code does not set an automatic expiry for this marker. D1 backups may remain for the retention period configured by Cloudflare; /delete does not remove them immediately."
].join('\n\n');
export const milestones = [1,3,7,14,30,60,90,180,365];
export const esc = v => String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#x27;');
export const minute = value => Math.floor(new Date(value).getTime()/60000)*60000;
export const stamp = value => new Date(value).toISOString().replace('Z','000+00:00');
const formatters=new Map(),dueCache=new Map();
function civil(now,zone) {
  let fmt=formatters.get(zone);
  if(!fmt) {
    fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    if(formatters.size>=64)formatters.clear();formatters.set(zone,fmt);
  }
  const p={};for(const v of fmt.formatToParts(new Date(now)))if(v.type!=='literal')p[v.type]=v.value;
  return p;
}
export function local(now,zone) {
  const p=civil(+new Date(now),zone);
  return {day:`${p.year}-${p.month}-${p.day}`,clock:`${p.hour}:${p.minute}`};
}
// 'compatible': spring gap moves forward; autumn overlap uses the first occurrence.
// One report per local calendar date, including both occurrences of an overlap.
export function nextDue(now,zone,clock,afterDay=null) {
  let day=local(now,zone).day;
  const tomorrow=d=>new Date(Date.parse(d+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  if(afterDay&&day<=afterDay)day=tomorrow(afterDay);
  let due=dayDue(day,zone,clock);
  if(due<=+new Date(now))due=dayDue(tomorrow(day),zone,clock);
  return due;
}
export function dayDue(day,zone,clock) {
  const key=`${zone}|${day}|${clock}`;
  if(dueCache.has(key))return dueCache.get(key);
  const wall=Date.parse(`${day}T${clock}:00Z`);
  const wallAt=ms=>{const p=civil(ms,zone);return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);};
  // Probe both sides of a transition, including half-hour DST and date-line gaps.
  const offsets=new Set([-36,0,36].map(h=>{const t=wall+h*3600000;return wallAt(t)-t;}));
  const candidates=[...offsets].map(offset=>wall-offset).sort((a,b)=>a-b);
  const exact=candidates.filter(ms=>wallAt(ms)===wall);
  const due=exact.length?exact[0]:candidates.filter(ms=>wallAt(ms)>wall).sort((a,b)=>wallAt(a)-wallAt(b))[0];
  if(!Number.isFinite(due))throw new ValidationError("Couldn't calculate the notification time.");
  if(dueCache.size>=1024)dueCache.clear();dueCache.set(key,due);return due;
}
export function parseDate(text,zone,now=Date.now(),provisional=false) {
  if (['сейчас','только что'].includes(text.toLowerCase())) return stamp(minute(now));
  const m = /^(?:(\d{1,2})\.(\d{1,2})\.(\d{4})|(\d{4})-(\d{2})-(\d{2}))(?: +|T)(\d{1,2}):(\d{2})(?:\s+([+-]\d{4}))?$/.exec(text);
  if (!m) throw new ValidationError("Enter the date and time, for example 15.11.2026 21:30, or choose “Now”.");
  const [day,month,year,hour,min] = [m[1]??m[6],m[2]??m[5],m[3]??m[4],m[7],m[8]].map(Number);
  if(year<1900) throw new ValidationError("Enter a date from 1900 onward.");
  let p;
  try { p = Temporal.PlainDateTime.from({year,month,day,hour,minute:min}, {overflow:'reject'}); }
  catch { throw new ValidationError("That date or time doesn't exist. Check your input or choose “Now”."); }
  let ms;
  if(provisional && !m[9]) ms=Number(p.toZonedDateTime('+14:00').epochMilliseconds);
  else if(m[9]) {
    const offset=m[9].slice(0,3)+':'+m[9].slice(3);
    try {ms=Number(p.toZonedDateTime(offset).epochMilliseconds);}
    catch {throw new ValidationError("Enter a valid UTC offset, for example +0300.");}
    if(!provisional && !Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone).toPlainDateTime().equals(p)) throw new ValidationError("The UTC offset doesn't match the selected time zone.");
  } else {
    try { ms=Number(p.toZonedDateTime(zone,{disambiguation:'reject'}).epochMilliseconds); }
    catch { throw new ValidationError("The time doesn't exist or is ambiguous due to a clock change. Choose a different time or enter an offset, for example +0200 or +0100."); }
  }
  if(minute(ms)>minute(now)) throw new ValidationError("The date and time cannot be in the future.");
  return stamp(ms);
}
export function numeric(text,lower,upper,integer=false) {
  if(!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(text)) throw new ValidationError("Enter a number (with no more than two decimal places).");
  const n=new Decimal(text.replace(',','.'));
  if(n.lt(lower)||n.gt(upper)) throw new ValidationError(`Allowed range: ${lower} to ${upper}.`);
  if(integer&&!n.isInteger()) throw new ValidationError("Enter a whole number.");
  return integer?n.toNumber():text.replace(',','.').replace(/^0+(?=\d)/,'');
}
export function parseField(field,text,zone,now=Date.now()) {
  if(['start','lapse_begin','lapse_last'].includes(field)) return parseDate(text,zone,now);
  if(field==='daily') return numeric(text,1,200,true);
  if(field==='pack') return numeric(text,1,100,true);
  if(field==='minutes') return numeric(text,'0.1',120);
  if(field==='cost') {
    const p=text.toUpperCase().replaceAll('₽',' RUB').replaceAll('€',' EUR').replaceAll('$',' USD').trim().split(/\s+/);
    const currency=p[1]||DEFAULTS.currency;
    if(p.length>2||! /^[A-Z]{3}$/.test(currency)) throw new ValidationError("Enter the price and currency separated by a space, for example 250 ₽ or 5,50 EUR.");
    return {price:numeric(p[0],'0.01',1000000), currency};
  }
  if(field==='timezone') {try {local(now,text);} catch {throw new ValidationError("Unknown time zone. Example: Europe/Moscow or Asia/Yekaterinburg.");} return text;}
  if(field==='report_time') {
    const m=/^(\d{1,2}):(\d{2})$/.exec(text);
    if(!m||+m[1]>23||+m[2]>59) throw new ValidationError("Enter a time from 0:00 to 23:59, for example 6:00 or 18:30.");
    return m[1].padStart(2,'0')+':'+m[2];
  }
  throw new ValidationError("Unknown field.");
}
export function calculate(streaks,now) {
  const s={current_seconds:0,total_seconds:0,cigarettes:new Decimal(0),money:{},free_minutes:new Decimal(0)};
  for(const p of streaks) {
    const sec=Math.max(0,Math.floor((Math.min(p.end?+new Date(p.end):+new Date(now),+new Date(now))-new Date(p.start))/1000));
    s.total_seconds+=sec;
    if(!p.end) s.current_seconds=sec;
    const n=new Decimal(sec).mul(p.daily).div(86400);
    s.cigarettes=s.cigarettes.add(n);
    s.money[p.currency]=(s.money[p.currency]||new Decimal(0)).add(n.mul(p.price).div(p.pack));
    s.free_minutes=s.free_minutes.add(n.mul(p.minutes));
  }
  s.life_minutes=s.cigarettes.mul(20);
  return s;
}
const integer = n => n.toFixed(0,Decimal.ROUND_HALF_UP).replace(/\B(?=(\d{3})+(?!\d))/g,' ');
const plural = (n,one,_few,many) => n===1?one:many;
export const cigaretteWord=n=>plural(n,"cigarette","cigarettes","cigarettes");
export function compactDuration(seconds,words=false) {
  const minutes=Math.floor(Math.max(0,seconds)/60),days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60);
  const parts=[];
  if(days) parts.push(`${days} ${words?plural(days,"day","days","days"):"d"}`);
  if(hours) parts.push(`${hours} ${words?plural(hours,"hour","hours","hours"):"h"}`);
  if(!days&&minutes%60) parts.push(`${minutes%60} ${words?plural(minutes%60,"minute","minutes","minutes"):"min"}`);
  return parts.join(' ')||"less than a minute";
}
export const seriesDuration=seconds=>compactDuration(seconds>=3600?Math.floor(seconds/3600)*3600:seconds,true);

const day=86400;
const awards={
  1:['🌱',"First day","First day without cigarettes!"],
  3:['🔥',"Three days","Three days without cigarettes!"],
  7:['🥉',"First week","A whole week without cigarettes!"],
  14:['🥈',"Two weeks","Two weeks without cigarettes!"],
  30:['🥇',"One month","A month without cigarettes!"],
  60:['🎖',"Two months","Two months without cigarettes!"],
  90:['💎',"Three months","Three months without cigarettes!"],
  180:['🌟',"Six months","Six months without cigarettes!"],
  365:['👑',"One year","A whole year without cigarettes!"]
};
const daysText=d=>compactDuration(d*day,true);
const bar=(percent,cells)=>`${'▰'.repeat(cells)}${'▱'.repeat(10-cells)} <b>${percent}%</b>`;
export const currencySymbol=currency=>({RUB:'₽',USD:'$',EUR:'€'})[currency]||currency;
export const dateLabel=(value,zone)=>{
  const {day,clock}=local(value,zone);
  return day.split('-').reverse().join('.')+' '+clock;
};
export const cities={
  'Europe/Moscow':"Moscow",'Europe/Kaliningrad':"Kaliningrad",'Asia/Yekaterinburg':"Yekaterinburg",
  'Asia/Novosibirsk':"Novosibirsk",'Asia/Vladivostok':"Vladivostok",'Europe/Berlin':"Berlin"
};
export const zoneLabel=zone=>Object.hasOwn(cities,zone)?cities[zone]:zone;
export const lastMilestone=seconds=>seconds>=365*day
  ?Math.floor(seconds/(365*day))*365
  :milestones.findLast(d=>seconds>=d*day)??0;
function goal(seconds) {
  const from=lastMilestone(seconds);
  const next=milestones.find(d=>seconds<d*day)??from+365;
  const elapsed=seconds-from*day,total=(next-from)*day;
  const percent=Math.min(99,Math.round(elapsed*100/total)),cells=Math.min(9,Math.round(elapsed*10/total));
  const left=next*day-seconds;
  return [`🎯 Next milestone — <b>${daysText(next)}</b>`,
    `Segment: ${from?daysText(from):"start"} → ${daysText(next)}`,
    bar(percent,cells),
    `Time to milestone — <b>${left<3600?"less than an hour":compactDuration(left,true)}</b>`].join('\n');
}
const series=seconds=>`<b>${seriesDuration(seconds)} without cigarettes</b>`;
export function totals(s) {
  const money=Object.entries(s.money).map(([currency,value])=>`≈${integer(value)} ${esc(currencySymbol(currency))}`).join(' + ');
  const cigarettes=s.cigarettes.toDecimalPlaces(0,Decimal.ROUND_HALF_UP);
  return [`🚬 Cigarettes not smoked: <b>≈${integer(cigarettes)} ${cigaretteWord(cigarettes.toNumber())}</b>`,
    ...(money?[`💰 Saved: <b>${money}</b>`]:[]),
    `⏳ Free time: <b>≈${compactDuration(s.free_minutes.mul(60).toNumber(),true)}</b>`].join('\n');
}
export function morningReport(s,now,zone,id,start,milestone) {
  const localDay=local(now,zone).day;
  const midnight=dayDue(localDay,zone,'00:00');
  // Choose the pool at local midnight so crossing a health threshold later cannot change today's fact.
  const startTime=Date.parse(start);
  const ageAtMidnight=start?Math.max(0,Math.floor((midnight-startTime)/1000)):0;
  const thought=A.THOUGHTS[(Math.floor(Date.parse(localDay)/86400000)+id)%A.THOUGHTS.length];
  if(milestone===undefined) {
    const latest=lastMilestone(s.current_seconds);
    milestone=latest&&local(startTime+latest*day*1000,zone).day===localDay?latest:0;
  }
  const reached=milestone>0&&milestone*day<=s.current_seconds;
  const fact=dailyFact(ageAtMidnight,localDay,id);
  const text=["☀️ <b>Good morning!</b>",
    ...(reached?[`🏆 <b>${awards[milestone]?.[2]??daysText(milestone)+" without cigarettes!"}</b>`]:[]),
    series(s.current_seconds),goal(s.current_seconds),totals(s),
    `🫁 <b>Health fact</b>\n${healthCards[fact][1]}`,
    `💡 <b>Thought of the day</b>\n${esc(thought)}`].join('\n\n');
  return {text,reply_markup:reportButtons(fact)};
}
const awardCount=earned=>`🏆 Achievements: <b>${earned.size} of ${milestones.length}</b>`;
export function progressReport(s,earned) {
  return ["🚭 <b>My progress</b>",series(s.current_seconds),goal(s.current_seconds),totals(s)+'\n'+awardCount(earned)].join('\n\n');
}
export function detailedProgressReport(s,earned) {
  const life=s.life_minutes.mul(60).toDecimalPlaces(0,Decimal.ROUND_HALF_UP).toNumber();
  const collection=milestones.filter(d=>earned.has(d)).map(d=>`${awards[d][0]} ${awards[d][1]}`);
  return ["📊 <b>Detailed statistics</b>",
    `Current streak: ${series(s.current_seconds)}\n📅 Total time without cigarettes: <b>${seriesDuration(s.total_seconds)}</b>`,
    totals(s),
    `❤️ Life expectancy equivalent: <b>≈${compactDuration(life,true)}</b>\nA calculated estimate based on research. This is not a prediction of your life expectancy.`,
    [awardCount(earned),...collection].join('\n')].join('\n\n');
}
export function awardsReport(seconds,earned) {
  const received=milestones.filter(d=>earned.has(d)),future=milestones.filter(d=>!earned.has(d));
  const percent=Math.round(received.length*100/milestones.length);
  const label=d=>`${d===1?"24 hours":daysText(d)} — ${awards[d][1]}`;
  return ["🏆 <b>Your achievements</b>",`<b>${received.length} of ${milestones.length} awards</b>`,
    bar(percent,Math.round(received.length*10/milestones.length)),
    "Awards reflect your current streak.",
    received.length?`✅ <b>Awards earned</b>\n${received.map(d=>`${awards[d][0]} ${label(d)}`).join('\n')}`:'',
    future.length?`🎯 <b>Coming up</b>\n${future.map((d,i)=>`🔒 ${i?label(d):`<b>${label(d)}</b>`}`).join('\n')}`:"🎉 Collection complete!",
    future.length?`🎁 Time to next award — <b>${compactDuration(future[0]*day-seconds,true)}</b>`:''
  ].filter(Boolean).join('\n\n');
}
export const buttons=(...rows)=>({inline_keyboard:rows.map(row=>row.map(([text,callback_data])=>({text,callback_data})))});
export const RECOVERY_LABEL="🫁 Recovery";
const reportButtons=fact=>buttons([[RECOVERY_LABEL,'report:health'],[A.MENU_LABELS[0],'progress']],
  [["🔬 Details and sources",'health:fact:'+fact]],[["ℹ️ How we calculate",'report:methodology']]);
export function methodologyReport(detailed=false) {
  const title="<b>ℹ️ How we calculate</b>";
  if(!detailed)return [
    title,"All figures are calculated automatically from your settings and time without cigarettes.",
    "🚬 Cigarettes not smoked — based on your previous smoking habit.",
    "💰 Savings — based on the cost per pack.",
    "⏳ Free time — based on the duration of smoking breaks.",
    "❤️ Life expectancy equivalent — based on a statistical model."
  ].join('\n\n');

  return [
    title,
    "Cigarettes not smoked ≈ seconds without smoking / 86 400 × former daily cigarette count.",
    "Savings ≈ cigarettes not smoked × cost per pack / cigarettes per pack. Amounts in different currencies are shown separately.",
    "Free time ≈ cigarettes not smoked × minutes per smoking break.",
    "Life expectancy equivalent ≈ cigarettes not smoked × 20 minutes. "+A.MODEL_NOTE+` <a href="${A.ADDICTION}">Study</a>`,
    "Progress reflects only the current smoke-free streak. Completed streaks are available in progress history. Changing settings recalculates the current streak. Cigarette counts and monetary amounts are rounded for display.",
    "The bar shows how far you've come from the previous milestone toward the next one. When you reach a milestone, a new segment begins."
  ].join('\n\n');
}
export const menu=()=>({keyboard:[[A.MENU_LABELS[0],A.MENU_LABELS[3]],[RECOVERY_LABEL],[A.MENU_LABELS[2],A.MENU_LABELS[4]]].map(row=>row.map(text=>({text}))),resize_keyboard:true,is_persistent:true});
export const choices=(...labels)=>({
  keyboard:[...(labels.length?[labels.map(text=>({text}))]:[]),[{text:"Cancel"}]],
  resize_keyboard:true,one_time_keyboard:true
});
export const confirmation=nonce=>buttons([["Confirm lapse",`lapse:confirm:${nonce}`],["Cancel",'cancel']]);
