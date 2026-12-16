// GENERATED from the approved catalogs and control commit; do not edit by hand.
import {
  A,esc,minute,stamp,local,parseDate,parseField,numeric,calculate,morningReport,seriesDuration,cigaretteWord,
  methodologyReport,progressReport,detailedProgressReport,awardsReport,menu,buttons,totals,milestones,
  dateLabel,zoneLabel,cities,currencySymbol,DEFAULTS,PRIVACY,RECOVERY_LABEL,ValidationError
} from './core.js';
import {healthReport,healthCards,stages,currentStage,healthNote,stageCards,generalSources,sourceTitles} from './health.js';
import {cravingCategories} from './craving.js';
import {historyReport,seriesReport,episodeReport,episodeFields,historyTarget,historySnapshot,validateHistoryChange} from './history.js';
import {A as RU_A,RECOVERY_LABEL as RU_RECOVERY_LABEL} from '../core.js';
import {localizeValidation} from './catalog.js';

import {timezoneForm, timezoneButton, timezoneState} from '../features/timezone.js';
import {withSupport} from '../features/support.js';
const registerSteps=['start','daily','cost','timezone'];
const reportTimes=['06:00','07:00','08:00','09:00','10:00','12:00'];
const timezones=Object.keys(cities);
const nonce=()=>crypto.randomUUID().replaceAll('-','');
const historyPageSize=5;
const formPrompts={
  daily:"How many cigarettes did you usually smoke per day?",
  cost:"How much did a pack cost? For example, 250 ₽ or 5,50 EUR. If you enter only an amount, we'll use ₽.",
  timezone:"Which time zone should we use to track your progress? Choose a city in your time zone.",
  lapse_begin:"When did you smoke your first cigarette after quitting?",
  lapse_count:"How many cigarettes did you smoke?",
  lapse_last:"When was your last cigarette? Your new streak will start from that moment."
};
const dateInput=(now,zone)=>`Enter the date and time, for example ${dateLabel(now,zone||DEFAULTS.timezone)}.`;
const timeInput="Enter the time, for example 6:00 or 18:30.";
const relativeDate=(clock,zone,{at,days})=>
  new Date(Date.parse(local(at,zone).day+'T00:00Z')-days*86400000).toISOString().slice(0,10)+' '+clock;
const zoneChoice=(zone,now)=>{
  const offset=new Intl.DateTimeFormat('en',{timeZone:zone,timeZoneName:'shortOffset'}).formatToParts(now).find(part=>part.type==='timeZoneName').value;
  return `${zoneLabel(zone)} (${offset.replace('GMT','UTC')})`;
};
function parseZone(text,now) {
  const name=text.toLowerCase();
  const query=name.replaceAll(' ','_');
  const named=timezones.find(zone=>cities[zone].toLowerCase()===name);
  const candidates=named||text.includes('/')?[]:Intl.supportedValuesOf('timeZone').filter(zone=>zone.split('/').at(-1).toLowerCase()===query);
  return parseField('timezone',named||(candidates.length===1?candidates[0]:text),DEFAULTS.timezone,now);
}
const habitSummary=user=>[
  `🚬 Previous smoking habit: <b>${user.daily} ${cigaretteWord(user.daily)} per day</b>`,
  `💰 Cost per pack: <b>${esc(user.price)} ${esc(currencySymbol(user.currency))}</b>`,
  `📦 Cigarettes per pack: <b>${user.pack}</b>`,
  `⏳ Smoking break duration: <b>${esc(user.minutes)} min</b>`
].join('\n');
const habitFields=['daily','cost','pack','minutes'];
const notificationSummary=user=>`🔔 Subscription: <b>${user.enabled?"enabled":"disabled"}</b>\n`+
  `🕒 ${user.enabled?"Report time":"Preferred time"}: ${user.report_time}\n🌍 Time zone: ${esc(zoneLabel(user.timezone))}`;

export async function handleUpdate(update,db,env,now,api,context) {
  const cb=update.callback_query,m=cb?.message||update.message;
  if(!m||m.chat.type!=='private') return;
  const id=(cb?.from||m.from).id,botId=Number(env.BOT_TOKEN.split(':')[0]);
  let {data,user}=context;
  const send=(text,reply_markup)=>api(env,'sendMessage',{chat_id:m.chat.id,text,reply_markup,parse_mode:'HTML',link_preview_options:{is_disabled:true}});
  const save=async next=>{data=next;await db.saveState(id,botId,next);};
  const clear=()=>save({});
  const pick=(label,action)=>[label,`f:${data.nonce}:${action}`];
  const nav=()=>[pick("Back",'back'),pick("Cancel",'cancel'),pick("Main menu",'home')];
  const welcome=async()=>{
    await save({state:'Form:welcome',nonce:nonce()});
    return send("🚭 <b>I DON'T SMOKE</b>\n\nEvery day without cigarettes is part of your journey.\n\nTrack your progress, notice positive changes, and get support when you need it.\n\nFree. No ads. No judgment.",
      buttons([pick("🚭 Get started",'begin')],[["🔐 About my data",'privacy']]));
  };
  const cancel=async()=>{
    if(!user)return welcome();
    if(data.state==='Form:clearHistory'){await clear();return showSettings();}
    if(data.mode==='history')return exitHistory();
    if(data.mode==='edit'||(data.mode==='notify'&&!data.offer)||data.fromAbout)return leaveSettingsForm("Input canceled.");
    await clear();return send("Input canceled.",menu());
  };
  const clearHistoryPrompt=async()=>{
    const rows=await db.streaks(id);
    if(!rows.some(row=>row.end))return showSettings();
    await save({state:'Form:clearHistory',nonce:nonce(),streak_id:rows.at(-1).id});
    return send("Clear progress history? Completed streaks will be permanently deleted. Your current streak and settings will stay unchanged.",buttons([pick("Clear history",'clearHistory')],[pick("Cancel",'cancel')]));
  };
  const stats=async()=>calculate((await db.streaks(id)).filter(row=>!row.end),now);
  const earned=async()=>{const {current_seconds}=await stats();return new Set(milestones.filter(days=>days*86400<=current_seconds));};
  const progressLink=[[A.MENU_LABELS[0],'progress']];
  const methodLink=[["ℹ️ How we calculate",'report:methodology']];
  const progress=async()=>send(progressReport(await stats(),await earned()),buttons(
    [["📊 Detailed statistics",'progress:details']],methodLink,[["📝 Log a lapse",'lapse']]
  ));
  const detailedProgress=async()=>{
    const rows=await db.streaks(id);
    const current=calculate(rows.filter(row=>!row.end),now);
    return send(detailedProgressReport(current,await earned(),rows.some(row=>row.end)),buttons(methodLink,progressLink));
  };
  const home=async()=>{
    if(!user)return welcome();
    await clear();await send("🚭 <b>I DON'T SMOKE</b>",menu());return progress();
  };
  const achievements=async()=>send(awardsReport((await stats()).current_seconds,await earned()),buttons([["📊 My progress",'progress']]));
  const lapseLink=[["📝 Log a lapse",'lapse']];
  const reliefLink=["✅ The urge has passed",'craving:passed'];
  const craving=()=>send("🆘 <b>Feel like smoking?</b>\n\nThe urge to smoke often arises automatically, especially in familiar surroundings.\n\nWhat's happening right now?",buttons(
    ...Object.entries(cravingCategories).map(([key,[label]])=>[[label,`craving:tip:${key}:0`]]),
    [reliefLink],lapseLink,[["Back",'progress']]));
  const cravingTip=async(key,index)=>{
    if(!Object.hasOwn(cravingCategories,key))return craving();
    const [label,tips]=cravingCategories[key];
    if(index>=tips.length)return craving();
    return send(`<b>${label}</b>\n\n<b>Try this now</b>\n${tips[index]}\n\n🚭 <b>${seriesDuration((await stats()).current_seconds)} without cigarettes</b>`,buttons(
      [reliefLink,["💡 Another tip",`craving:tip:${key}:${(index+1)%tips.length}`]],lapseLink,[["Back",'craving']]));
  };
  const showHistory=async(returnTo='progress')=>{
    const rows=await db.streaks(id);
    if(!rows.length)return send("History isn't available yet.",buttons(progressLink));
    return send(historyReport(rows,user.timezone,now),buttons(
      [["Correct the start date",'history:initial']],
      ...(rows.length>1?[[["Lapses",'history:lapses:0']]]:[]),
      [["📝 Log a lapse",'lapse']], ...(rows.some(row=>row.end)?[[["Smoke-free streaks",'history:series:0']]]:[]), [["Back",returnTo]]));
  };
  const historyPage=async(kind,requested)=>{
    const rows=await db.streaks(id),series=kind==='series';
    if(series&&!rows.some(row=>row.end))return showSettings('No completed streaks yet. Your current streak is still active.');
    const items=rows.slice(0,-1).map((row,index)=>({row,index})).reverse();
    const last=Math.max(0,Math.ceil(items.length/historyPageSize)-1);
    const page=Math.min(last,Math.max(0,requested)),itemsOnPage=items.slice(page*historyPageSize,(page+1)*historyPageSize);
    const text=series?itemsOnPage.map(({row})=>seriesReport(row,user.timezone,now)).join('\n\n')
      :itemsOnPage.map(({row,index})=>episodeReport({first:row,second:rows[index+1],index},user.timezone)).join('\n\n');
    const summary=series?calculate(rows.slice(0,-1),now):null;
    const totalsText=summary?`Completed streaks: <b>${items.length}</b>\nTotal smoke-free time: <b>${seriesDuration(summary.total_seconds)}</b>\n${totals(summary)}\n\n`:'';
    const controls=[];
    if(page)controls.push(['←',`history:${kind}:${page-1}`]);
    if(page<last)controls.push(['→',`history:${kind}:${page+1}`]);
    return send(`📅 <b>${series?"Progress history":"Lapses"}</b>\n\n${totalsText}${text||(series?"No streaks yet.":"No lapses recorded.")}`+
      (last?`\n\nPage ${page+1} of ${last+1}`:''),buttons(
      ...(!series?itemsOnPage.map(({row,index})=>[[`Open lapse #${index+1}`,`history:episode:${row.id}`]]):[]),
      ...(controls.length?[controls]:[]),...(series?[[["Clear history",'history:clear']]]:[]),...(series?[[['Edit past records','history']]]:[]),[["Back",series?'settings':'history:series:0']]));
  };
  const episode=async(key,notice='')=>{
    const rows=await db.streaks(id);
    try {
      const target=historyTarget(rows,'edit',key),page=Math.floor((rows.length-2-target.index)/historyPageSize);
      return send((notice?esc(notice)+'\n\n':'')+episodeReport(target,user.timezone),buttons(
        [["Edit",'history:edit:'+key],["Delete",'history:remove:'+key]],[["Back",'history:lapses:'+page]]));
    }catch(e) {if(!(e instanceof ValidationError))throw e;return send(esc(localizeValidation(e.message)),buttons([["📅 History",'history']]));}
  };
  const exitHistory=async()=>{
    const {kind,key}=data.change;
    await clear();return kind==='initial'?showHistory():episode(key);
  };
  const historyFields=async(next,notice='')=>{
    await save({...next,state:'Form:historyFields',field:undefined,input:undefined,relative_date:undefined,nonce:nonce()});
    const {begin,last,count}=data.change;
    return send((notice?esc(notice)+'\n\n':'')+"✏️ <b>Edit lapse</b>\n\n"+episodeFields(begin,last,count,data.timezone),buttons(
      [pick("First cigarette",'first')],[pick("Last cigarette",'last')],[pick("Number of cigarettes",'count')],
      [pick("Review changes",'review')],nav()));
  };
  const reviewHistory=async next=>{
    const {change,timezone}=next,rows=await db.streaks(id);
    if(timezone!==user.timezone)throw new ValidationError("The time zone has changed. Open your history again.");
    const {first,second,index}=historyTarget(rows,change.kind,change.key);
    validateHistoryChange(rows,change,now);
    await save({...next,state:'Form:historyReview',nonce:nonce()});
    if(change.kind==='remove')return send(episodeReport({first,second,index},timezone)+
      "\n\nDelete this record? The adjacent streaks will be merged and your statistics recalculated.",
      buttons([pick("Confirm deletion",'commit')],nav()));
    const render=change.kind==='initial'
      ?`<b>Before</b>\n${dateLabel(first.start,timezone)}\n\n<b>After</b>\n${dateLabel(change.start,timezone)}`
      :`Lapse #${index+1}\n\n<b>Before</b>\n${episodeFields(first.end,second.start,first.lapse_count,timezone)}\n\n<b>After</b>\n${episodeFields(change.begin,change.last,change.count,timezone)}`;
    return send("✏️ <b>Review your changes</b>\n\n"+render,buttons([pick("Save changes",'commit')],nav()));
  };
  const beginHistory=async(kind,key)=>{
    const rows=await db.streaks(id);
    try {
      const target=historyTarget(rows,kind,kind==='initial'?rows[0]?.id:key);
      const {first,second}=target;
      const next={mode:'history',timezone:user.timezone,change:{kind,key:first.id,snapshot:historySnapshot(target),
        ...(second?{begin:first.end,last:second.start,count:first.lapse_count}:{}),...(kind==='initial'?{start:first.start}:{})}};
      if(kind==='initial')return step({...next,field:'start',input:true});
      if(kind==='edit')return historyFields(next);
      return await reviewHistory(next);
    }catch(e) {if(!(e instanceof ValidationError))throw e;return kind==='initial'?send(esc(localizeValidation(e.message)),buttons([["📅 History",'history']])):episode(key,localizeValidation(e.message));}
  };
  const morning=async(fromNotifications=false)=>{
    const streaks=await db.streaks(id);
    const report=morningReport(calculate(streaks.filter(row=>!row.end),now),now,user.timezone,id,streaks.at(-1)?.start);
    if(fromNotifications) {
      const keyboard=report.reply_markup.inline_keyboard;
      keyboard.flat().find(button=>button.callback_data.startsWith('health:fact:')).callback_data+=':n';
      keyboard.push([{text:"Back",callback_data:'notifications'}]);
    }
    return send(report.text,report.reply_markup);
  };
  const healthSize=3;
  const stagesLink=[["📅 All recovery stages",'health:page:0']];
  const health=async()=>{
    const seconds=(await stats()).current_seconds;
    return send(healthReport(seconds,seriesDuration(seconds)),buttons(stagesLink,
      [["🔬 Details and sources",`health:stage:${Math.max(0,currentStage(seconds))}`]],[["Main menu",'home']]));
  };
  const healthPage=async page=>{
    const last=Math.ceil(stages.length/healthSize)-1;
    if(page>last)return health();
    const index=currentStage((await stats()).current_seconds),offset=page*healthSize;
    const items=stages.slice(offset,offset+healthSize);
    const summaries=items.map(([,label,text],i)=>`${offset+i<index?"✅ Completed":offset+i===index?"📍 Now":"⏳ Ahead"} · <b>${label}</b>\n${text}`);
    return send(["📅 <b>All recovery stages</b>",...summaries,`Page ${page+1} of ${last+1}`,healthNote].join('\n\n'),buttons(
      ...items.map(([,label],i)=>[[label,`health:stage:${offset+i}`]]),
      [...(page?[["← Back",`health:page:${page-1}`]]:[]),...(page<last?[["Next →",`health:page:${page+1}`]]:[])],
      [[page?"Back to recovery":"Back",'report:health']]));
  };
  const healthStage=index=>{
    const stage=stages[index];
    if(!stage)return health();
    return send([`📅 <b>${stage[1]}</b>`,...stageCards(index),healthNote].join('\n\n'),buttons(
      ...stage[3].map(key=>[[`Source · ${healthCards[key][0]}`,`health:source:${index}:${key}`]]),
      [["Back",`health:page:${Math.floor(index/healthSize)}`]]));
  };
  const healthSource=(key,index,fromNotifications=false)=>{
    if(!Object.hasOwn(healthCards,key)||(index!==undefined&&!stages[index]?.[3].includes(key)))return health();
    const [label,text,url,note,range]=healthCards[key];
    return send([`🔬 <b>${label}</b>`,text,range&&`🕒 <b>Approximate timeframe:</b> ${range}`,note,
      `<a href="${url}">${sourceTitles[url]}</a>`].filter(Boolean).join('\n\n'),
      buttons([["Back",index===undefined?(fromNotifications?'morning:notifications':'morning'):`health:stage:${index}`]]));
  };
  const settingsBack=[["Back",'settings']];
  const aboutBack=[["Back",'settings:about']];
  const homeLink=[["Main menu",'home']];
  const showSettings=async notice=>send([
    "<b>⚙️ Settings</b>",notice,`📅 Last cigarette: ${dateLabel((await db.streaks(id)).at(-1).start,user.timezone)}`,
    habitSummary(user),notificationSummary(user)
  ].filter(Boolean).join('\n\n'),withSupport(env,'en',buttons([["📅 Edit quit date",'edit:start']],...((await db.streaks(id)).some(row=>row.end)?[[["📅 Progress history",'history:series:0']]]:[]),[["💰 Smoking habit and savings",'settings:habit']],
    [["🔔 Notifications",'notifications'],["🌍 Time zone",'edit:timezone']],[["ℹ️ About the bot and my data",'settings:about']],[["🌐 Language",'settings:language']],homeLink)));
  const showHabit=notice=>send(["💰 <b>Smoking habit and savings</b>",notice,habitSummary(user)].filter(Boolean).join('\n\n'),buttons(
    [["🚬 Smoking habit",'edit:daily']],[["💰 Cost and currency",'edit:cost']],[["📦 Pack size",'edit:pack']],
    [["⏳ Minutes per cigarette",'edit:minutes']],settingsBack));
  const showAbout=()=>send("ℹ️ <b>About the bot and my data</b>\n\n“I DON'T SMOKE” helps you track your progress without cigarettes and notice positive changes. Free, with no ads or judgment.",buttons(
    [["🔐 Privacy",'settings:privacy']],[["ℹ️ How we calculate",'settings:method']],[["🔬 Sources",'settings:sources']],
    [["🗑 Delete my data",'delete']],settingsBack));
  const leaveSettingsForm=async notice=>{
    const {mode,field,fromAbout}=data;
    await clear();
    if(mode==='notify')return notifications(notice);
    if(fromAbout)return showAbout();
    return habitFields.includes(field)?showHabit(notice):showSettings(notice);
  };
  const scheduled=async()=>user.enabled&&user.next_due_at!=null&&await db.active()
    ?`\n📅 Next report: ${dateLabel(user.next_due_at,user.timezone).replace(' ', ', ')}`
    :user.enabled?"\nThe next scheduled delivery time isn't available yet.":'';
  const notifications=async notice=>{
    await save({state:'Form:notifications',nonce:nonce()});
    return send(["🔔 <b>Notifications</b>",notice,notificationSummary(user)+await scheduled()].filter(Boolean).join('\n\n'),
      buttons([pick("🕒 Change time",'edit')],
        [user.enabled?pick("🔕 Turn off reports",'off'):pick("🔔 Turn on reports",'enable')],
        [["Open report",'morning:notifications']],settingsBack));
  };
  const prompt=(notice='')=>{
    const {field,input,relative_date,mode,date_final,draft}=data;
    const zone=data.timezone||draft?.timezone;
    const prefix=mode==='register'?`<b>Step ${date_final?4:registerSteps.indexOf(field)+1} of 4</b>\n\n`:'';
    let text=formPrompts[field]||A.PROMPTS[field],rows=[];
    if(field==='report_time') {
      const editing=data.intent==='edit'||mode==='edit';
      text=input?timeInput:`<b>🔔 ${editing?"Daily report time":"Daily report"}</b>\n\n${editing?"Choose a new time. Your subscription status will stay the same.":"What time works best for you to receive a report on your progress?"}\n\n🌍 Time zone: ${esc(zoneLabel(user.timezone))}\n\nYou can always change the time in settings.`;
      if(!input)rows=[reportTimes.slice(0,3).map(value=>pick(value,'v'+value)),reportTimes.slice(3).map(value=>pick(value,'v'+value)),[pick("🕒 Enter a custom time",'manual')],...(!editing?[[pick("Not now",'later')]]:[])];
    }else if(['start','lapse_begin','lapse_last'].includes(field)) {
      const question=field==='start'?(mode==='history'?"When did tracking begin?":"When was your last cigarette?"):formPrompts[field];
      text=question+'\n'+(relative_date?timeInput:dateInput(now,zone))+(zone&&(mode!=='register'||date_final)?`\nTime zone: ${esc(zoneLabel(zone))}.`:'');
      if(!input)rows=[[pick("Now",'vСейчас'),pick("Today",'today')],[pick("Yesterday",'yesterday')],[pick("Enter date and time",'manual')]];
      if(mode==='lapse'&&data.quick)text+=input?'\n\nSending the date and time logs the lapse immediately, without further confirmation.':'\n\nTap “Now” or send the date and time to log the lapse immediately, without further confirmation.';
      if(mode==='lapse'&&data.quick&&!input)rows=[[pick("Now",'vСейчас')],[pick("Enter date and time",'manual')]];
    }else if(field==='timezone') {
      if(input)text="Enter a city name (for example, Berlin) or a time zone (for example, Asia/Tokyo).";
      else rows=[...timezones.map((value,i)=>[pick(zoneChoice(value,now),'z'+i)]),[pick("Another city",'manual')]];
    }else {
      const labels=field==='daily'?['10','20','30']:field==='lapse_count'?['1','2','3']:A.CHOICES[field]||[];
      if(input&&field==='daily')text="Enter a whole number from 1 to 200.";
      if(!input&&labels.length)rows=[labels.map(value=>pick(value,'v'+value)),[pick("Other",'manual')]];
      if(mode==='history'&&field==='lapse_count')rows.push([pick("Not specified",'vНе указано')]);
    }
    const markup=buttons(...rows,mode==='lapse'&&data.quick?[pick("Cancel",'cancel')]:nav());
    const automatic=timezoneButton(env,data,now,'en');
    if(automatic)markup.inline_keyboard.unshift([automatic]);
    return send((notice?esc(notice)+'\n\n':'')+prefix+text,markup);
  };
  const step=async(next,notice)=>{
    await save(timezoneState({...next,state:'Form:value',nonce:nonce()},env,now));
    return prompt(notice);
  };
  const chooseTime=(intent,offer=false)=>step({mode:'notify',field:'report_time',intent,offer});
  const register=async draft=>{
    await db.register(id,m.chat.id,{...draft,enabled:0},now);
    user=await db.user(id);
    await send("🚭 <b>I DON'T SMOKE</b>",menu());
    await progress();
    return chooseTime('enable',true);
  };
  const deletePrompt=async(fromAbout=false)=>{
    await save({state:'Form:delete',nonce:nonce(),fromAbout});
    return send("Delete your bot profile and history? Your settings, streaks, lapses, achievements, and delivery queue will be deleted. Reports will stop, and your history cannot be recovered through the bot. Your messages in Telegram will remain. This command does not erase separate backups. The D1 recovery window depends on the plan: Free up to 7 days, Paid up to 30 days. To filter old events, we retain a keyed hash (HMAC) of your Telegram ID and the deletion date without automatic expiry.",
      buttons([["Yes, delete my data",`delete:confirm:${data.nonce}`]],nav()));
  };
  const lapseReview=async(last,count,began=data.began)=>{
    if(minute(last)<minute(began)) throw new ValidationError("The last cigarette must not be earlier than the first.");
    await save({...data,began,last,count,nonce:nonce(),state:'Form:confirm',mode:'lapse'});
    return send(`Log a lapse?${count===null?'':`\n🚬 Cigarettes: ${count}`}\nFirst: ${dateLabel(began,data.timezone)}\nLast: ${dateLabel(last,data.timezone)}\n\nYour new streak will start from the last cigarette.`,buttons([["Confirm lapse",`lapse:confirm:${data.nonce}`]],nav()));
  };
  const quickLapse=async(last)=>{
    const rows=await db.streaks(id),active=rows.at(-1);
    if(active.id!==data.streak_id)throw new ValidationError("Your streak has changed. Open lapse logging again.");
    if(rows.length>1&&minute(last)===minute(active.start))throw new ValidationError("A lapse is already recorded at this time. Open history to edit it.");
    await db.lapse(id,data.streak_id,last,last,now,null);
    await clear();
    return send(`✅ <b>New streak started!</b>\n\n🚭 ${seriesDuration(Math.max(0,Math.floor((now-Math.max(minute(last),+new Date(active.start)))/1000)))}\n\nPrevious results are saved in your progress history.`,buttons(progressLink,[["Edit lapse",'history:episode:'+active.id]]));
  };
  const lapsePrompt=async()=>{
    const active=(await db.streaks(id)).at(-1);
    return step({mode:'lapse',field:'lapse_last',quick:true,timezone:user.timezone,streak_id:active.id});
  };
  const later=async()=>{
    const offer=data.offer;
    await clear();
    const notice="Notifications are still off. You can open the report manually with /morning.";
    return offer?send(notice,menu()):notifications(notice);
  };
  const back=async()=>{
    const {mode,field,input,date_final}=data;
    if(mode==='history') {
      if(data.change.kind==='remove'||data.state==='Form:historyFields')return exitHistory();
      if(data.change.kind==='initial')return data.state==='Form:historyReview'?step({...data,field:'start',input:true}):exitHistory();
      return historyFields(data);
    }
    if(input)return step({...data,input:undefined,relative_date:undefined});
    if(mode==='register') {
      if(date_final)return step({...data,field:'timezone',date_final:undefined});
      const previous=registerSteps[registerSteps.indexOf(field)-1];
      return previous?step({...data,field:previous}):welcome();
    }
    if(mode==='notify')return data.offer?later():leaveSettingsForm();
    if(mode==='lapse') {
      if(data.quick) {await clear();return progress();}
      const previous={lapse_count:'lapse_begin',lapse_last:'lapse_count'}[field];
      if(data.state==='Form:confirm'&&field)return step({...data,input:undefined,relative_date:undefined});
      return previous?step({...data,field:previous}):lapsePrompt();
    }
    if(!user)return welcome();
    if(mode==='edit'||data.fromAbout)return leaveSettingsForm();
    await clear();return showSettings();
  };
  const accept=async text=>{
    const {mode,field,relative_date,date_final}=data,zone=data.timezone||DEFAULTS.timezone;
    const value=/^🚭 сейчас$/i.test(text)?'Сейчас':text;
    try {
      if((field==='start'&&text==='📅 Указать дату и время')||(field==='daily'&&text==='Другое'))return step({...data,input:true});
      if(field==='report_time'&&(mode==='notify'||mode==='edit')) {
        const clock=parseField(field,value,zone,now);
        const enabling=data.intent==='enable';
        user=await db.notifications(id,enabling||Boolean(user.enabled),now,clock);
        await clear();
        return send(`<b>✅ ${enabling?"Daily report enabled":"Report time saved"}</b>\n\n🕒 ${user.enabled?"Every day at ":''}${clock}\n🌍 ${esc(zoneLabel(user.timezone))}${await scheduled()}${user.enabled?'':"\nNotifications are off."}`,
          buttons([["🔔 Notifications",'notifications']],progressLink));
      }
      const dateValue=timeZone=>relative_date?relativeDate(parseField('report_time',value,timeZone,now),timeZone,relative_date):value;
      if(mode==='history') {
        const change={...data.change};
        if(change.kind==='initial') {
          change.start=parseDate(dateValue(zone),zone,now);
          return await reviewHistory({...data,change});
        }
        if(field==='lapse_count')change.count=value==='Не указано'?null:numeric(value,1,10000,true);
        else change[field==='lapse_begin'?'begin':'last']=parseDate(dateValue(zone),zone,now);
        return historyFields({...data,change});
      }
      if(mode==='register') {
        const draft={...data.draft};
        if(field==='start') {
          if(date_final||/^(?:сейчас|только что)$/i.test(value)) {
            draft.start=parseDate(dateValue(draft.timezone),draft.timezone,now);
            delete draft.start_input;delete draft.start_relative;
          }else {
            if(relative_date)draft.start_relative=relative_date;
            else {parseDate(value,draft.timezone,now,true);delete draft.start_relative;}
            draft.start_input=relative_date?parseField('report_time',value,zone,now):value;
          }
          if(date_final)return register(draft);
        }else if(field==='cost')Object.assign(draft,parseField(field,value,zone,now));
        else if(field==='timezone') {
          draft.timezone=parseZone(value,now);
          if(draft.start_input) {
            try {
              const start=draft.start_relative?relativeDate(draft.start_input,draft.timezone,draft.start_relative):draft.start_input;
              draft.start=parseDate(start,draft.timezone,now);
            }catch(e) {
              if(!(e instanceof ValidationError))throw e;
              return step({...data,draft,field:'start',date_final:true,input:true,relative_date:undefined},localizeValidation(e.message));
            }
            delete draft.start_input;delete draft.start_relative;
          }
          return register(draft);
        }else draft[field]=parseField(field,value,zone,now);
        const next=registerSteps[registerSteps.indexOf(field)+1];
        return step({...data,draft,field:next,input:undefined,relative_date:undefined});
      }
      if(mode==='edit') {
        const parsed=field==='timezone'?parseZone(value,now):parseField(field,dateValue(zone),zone,now);
        await db.change(id,field,parsed,now);
        if(field!=='start') {
          user={...user,...(field==='cost'?parsed:{[field]:parsed})};
          return leaveSettingsForm("✅ Saved.");
        }
        await clear();return send("Saved.",buttons(settingsBack));
      }
      if(mode==='lapse') {
        if(data.quick&&field==='lapse_last')return await quickLapse(parseDate(dateValue(zone),zone,now));
        if(field==='lapse_begin') {
          const began=parseDate(dateValue(zone),zone,now),active=(await db.streaks(id)).at(-1);
          if(minute(began)<minute(active.start))throw new ValidationError("The first cigarette cannot be earlier than the start of your current streak.");
          return step({...data,began,field:'lapse_count',input:undefined,relative_date:undefined});
        }
        if(field==='lapse_count') {
          const count=numeric(value,1,10000,true);
          if(count===1)return await lapseReview(data.began,count);
          return step({...data,count,field:'lapse_last',input:undefined,relative_date:undefined});
        }
        const last=text==='Одна сигарета'?data.began:parseDate(dateValue(zone),zone,now);
        return await lapseReview(last,data.count??(text==='Одна сигарета'?1:null));
      }
    }catch(e) {if(!(e instanceof ValidationError))throw e;return prompt(localizeValidation(e.message));}
  };

  if(cb) {
    try {await api(env,'answerCallbackQuery',{callback_query_id:cb.id});}catch{}
    const remove=async()=>{try {await api(env,'editMessageReplyMarkup',{chat_id:m.chat.id,message_id:m.message_id,reply_markup:{inline_keyboard:[]}});}catch{}};
    const action=cb.data;
    const matchesNonce=()=>action.split(':').at(-1)===data.nonce;
    if(action.startsWith('f:')) {
      const [,key,choice]=action.split(':',3);
      if(!data.nonce||key!==data.nonce)return send("This button is outdated. Use the latest buttons or /start.");
      if(choice==='cancel') {await remove();return cancel();}
      if(choice==='back') {await remove();return back();}
      if(choice==='home') {await remove();return home();}
      if(data.state==='Form:clearHistory'&&choice==='clearHistory'){
        const ok=await db.clearHistory(id,data.streak_id,now);
        await clear();await remove();return showSettings(ok?"History cleared.":"Streak changed. Open history again.");
      }
      if(data.state==='Form:welcome'&&!user&&choice==='begin') {
        await remove();return step({mode:'register',field:'start',draft:{...DEFAULTS}});
      }
      if(data.state==='Form:notifications'&&user) {
        if(choice==='off') {user=await db.notifications(id,false,now);await remove();return notifications();}
        if(choice==='enable'||choice==='edit') {await remove();return chooseTime(choice);}
      }
      if(data.mode==='history'&&data.state==='Form:historyFields') {
        if(choice==='review') {
          try {return await reviewHistory(data);}
          catch(e) {if(!(e instanceof ValidationError))throw e;return historyFields(data,localizeValidation(e.message));}
        }
        const field={first:'lapse_begin',last:'lapse_last',count:'lapse_count'}[choice];
        if(field&&typeof field==='string'){await remove();return step({...data,field,input:field!=='lapse_count'});}
      }
      if(data.mode==='history'&&data.state==='Form:historyReview'&&choice==='commit') {
        const removal=data.change.kind==='remove';
        try {
          if(data.timezone!==user.timezone)throw new ValidationError("The time zone has changed. Open your history again.");
          await db.changeHistory(id,data.change,now);
          await clear();await remove();
          return send(removal?"Record deleted. Streaks merged and statistics updated.":"Changes saved. Statistics updated.",buttons([["📅 History",'history']],progressLink));
        }catch(e) {if(!(e instanceof ValidationError))throw e;await clear();return send(esc(localizeValidation(e.message)),buttons([["📅 History",'history']]));}
      }
      if(data.state!=='Form:value')return;
      if(choice==='details'&&data.mode==='lapse'&&data.quick) {await remove();return step({...data,quick:false,field:'lapse_begin',input:undefined,relative_date:undefined});}
      if(choice==='manual') {await remove();return step({...data,input:true});}
      if(choice==='today'||choice==='yesterday') {
        if(!['start','lapse_begin','lapse_last'].includes(data.field))return;
        await remove();return step({...data,input:true,relative_date:{at:now,days:choice==='today'?0:1}});
      }
      if(choice==='later'&&data.mode==='notify'&&data.intent==='enable') {await remove();return later();}
      const value=action.slice(`f:${key}:`.length);
      if(value.startsWith('v')) {await remove();return accept(value.slice(1));}
      if(data.field==='timezone'&&/^z\d$/.test(value)&&timezones[+value.slice(1)]) {await remove();return accept(timezones[+value.slice(1)]);}
      return;
    }
    if(action==='cancel'||action==='notify:off')return send("This button is outdated. Use the latest buttons or /cancel.");
    if(action==='privacy')return send(PRIVACY,data.state==='Form:welcome'?buttons([pick("Back",'back')]):undefined);
    if(action.startsWith('delete:confirm:')) {
      if(data.state!=='Form:delete'||!matchesNonce())return send("This confirmation is outdated. Use /delete to delete your data.");
      await db.deleteAccount(id,botId,db.subject,now);
      return send("Data deleted and morning reports disabled. Your messages in Telegram remain. This command does not erase separate backups. The D1 recovery window depends on the plan: Free up to 7 days, Paid up to 30 days. We retain a keyed hash (HMAC) of your ID and the deletion date to filter old events. You can start again with /start.",{remove_keyboard:true});
    }
    if(action.startsWith('register:')) {
      if(user||data.state!=='Form:register'||!matchesNonce())return send("This button is outdated. Use /start.");
      return step({mode:'register',draft:data.draft,field:'daily'});
    }
    if(!user) return send("Use /start first.");
    if(action==='settings') {await clear();return showSettings();}
    if(action==='delete')return deletePrompt(true);
    if(action==='history:clear')return clearHistoryPrompt();
    if(action==='settings:history') {if(data.state)await clear();return showHistory('settings');}
    if(action==='settings:habit') {if(data.state)await clear();return showHabit();}
    if(action==='settings:about') {if(data.state)await clear();return showAbout();}
    if(action==='settings:privacy')return send(PRIVACY,buttons(aboutBack));
    if(action==='settings:method')return send(methodologyReport(true),buttons(aboutBack));
    if(action==='settings:sources')return send("🔬 <b>Sources on recovery</b>\n\n"+generalSources,buttons(stagesLink,aboutBack));
    if(action==='notifications')return notifications();
    if(action==='notify:on')return user.enabled?notifications():chooseTime('enable');
    if(action==='progress')return progress();
    if(action==='home')return home();
    if(action==='morning'||action==='morning:notifications')return morning(action==='morning:notifications');
    if(action==='progress:details')return detailedProgress();
    if(action==='history') {if(data.state)await clear();return showHistory();}
    if(action==='history:initial')return beginHistory('initial');
    const historyAction=/^history:(series|lapses|episode|edit|remove):(\d{1,16})$/.exec(action);
    if(historyAction) {
      const [,kind,key]=historyAction;
      if(!Number.isSafeInteger(+key))return;
      if(kind==='series'||kind==='lapses')return historyPage(kind,+key);
      if(kind==='episode')return episode(+key);
      return beginHistory(kind,+key);
    }
    if(action==='awards')return achievements();
    if(action==='report:health')return health();
    if(action==='health:all')return healthPage(0);
    const healthAction=/^health:(page|stage|source):(\d)(?::([a-z]+))?$/.exec(action);
    if(healthAction) {
      const [,kind,index,key]=healthAction;
      return kind==='page'?healthPage(+index):kind==='stage'?healthStage(+index):healthSource(key,+index);
    }
    const fact=/^health:fact:([a-z]+)(:n)?$/.exec(action);
    if(fact)return healthSource(fact[1],undefined,Boolean(fact[2]));
    if(action==='report:methodology')return send(methodologyReport(),buttons([["📖 Details and sources",'methodology:details']],progressLink));
    if(action==='methodology:details')return send(methodologyReport(true),buttons(methodLink,progressLink));
    if(action==='craving')return craving();
    if(action==='craving:passed') {await remove();return send("Another wave has passed. Keep going at your own pace. 🚭",buttons(progressLink,[["I want to smoke",'craving']]));}
    const tip=/^craving:tip:([a-z]+):(\d{1,2})$/.exec(action);
    if(tip)return cravingTip(tip[1],+tip[2]);
    if(action.startsWith('edit:')) {
      const field=action.split(':')[1];
      if(!A.FIELDS.includes(field))return;
      if(field==='report_time')return chooseTime('edit');
      return step({mode:'edit',field,timezone:user.timezone});
    }
    if(action==='lapse')return lapsePrompt();
    if(action.startsWith('lapse:now:')||action.startsWith('lapse:other:')) {
      // Older messages offered a custom time from the confirmation screen.
      const legacy=data.state==='Form:confirm'&&data.count==null&&action.startsWith('lapse:other:');
      if(data.mode!=='lapse'||!matchesNonce()||(data.state!=='Form:lapse'&&!legacy))return send("This button is outdated. Open the lapse logging screen again.");
      if(action.startsWith('lapse:now:')) {
        const began=stamp(minute(now));
        return lapseReview(began,1,began);
      }
      await remove();return step({...data,field:'lapse_begin'});
    }
    if(action.startsWith('lapse:confirm:')) {
      if(data.state!=='Form:confirm'||data.mode!=='lapse'||!matchesNonce())return send("This lapse record has already been processed or canceled.");
      try {
        await db.lapse(id,data.streak_id,data.began,data.last,now,data.count??(data.began===data.last?1:null));
        await send("☀️ <b>Your journey continues</b>\n\nOne lapse doesn't erase your previous successes. Previous results are saved in your progress history.",menu());
      } catch(e) {if(!(e instanceof ValidationError))throw e;await send(esc(localizeValidation(e.message)),menu());}
      await clear();await remove();return;
    }
    return;
  }

  const text=m.text?.trim();
  if(/^\/privacy(?:@\w+)?$/.test(text))return send(PRIVACY);
  if(/^\/delete(?:@\w+)?$/.test(text))return deletePrompt();
  if(/^\/start(?:@\w+)?(?:\s|$)/.test(text)) {
    if(user)return home();
    if(data.mode==='register'&&data.draft) {
      const field=registerSteps.includes(data.field)?data.field:'daily';
      return step({...data,field});
    }
    return welcome();
  }
  if(text==='Отмена'||/^\/cancel(?:@\w+)?(?:\s|$)/.test(text))return cancel();
  if(text==='Назад'&&data.state)return back();
  if(/^\/morning(?:@\w+)?(?:\s|$)/.test(text)) {
    if(!user) return send("Use /start first.");
    return morning();
  }
  if(text===RU_RECOVERY_LABEL||RU_A.MENU_LABELS.includes(text)) {
    if(!user)return send("Use /start first.");
    if(data.state)await clear();
    if(text===RU_A.MENU_LABELS[0])return progress();
    if(text===RU_RECOVERY_LABEL||text===RU_A.MENU_LABELS[1])return health();
    if(text===RU_A.MENU_LABELS[2])return achievements();
    if(text===RU_A.MENU_LABELS[3])return craving();
    return showSettings();
  }

  if(data.state==='Form:value') {
    if(!data.nonce)await save({...data,nonce:nonce()});
    return text?accept(text):prompt("Enter a text response or choose an answer button.");
  }
  if(data.state==='Form:confirm'||data.state==='Form:lapse'||data.state==='Form:delete'||data.state==='Form:clearHistory')return send("Choose an action using a button or type /cancel.");
  if(data.mode==='history')return send("Choose an action using a button or type /cancel.");
  if(data.state==='Form:register')return send("Continue registration: /start.");
  if(data.state==='Form:welcome'&&!user)return welcome();
  return send("Choose a menu section or start with /start.",user?menu():undefined);
}
