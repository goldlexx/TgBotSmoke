import {handleUpdate as handleRussian,telegram} from './bot.js';
import {handleUpdate as handleEnglish} from './en/bot.js';
import {menuAliases,cityAliases,manualLabels} from './en/catalog.js';

export function resolveLanguage(code,saved) {
  if(typeof code==='string'&&code.trim())return /^en(?:-[a-z0-9]+)*$/i.test(code.trim())?'en':'ru';
  return saved==='en'?'en':'ru';
}

// Only text input is canonicalized; callback payloads and FSM keys stay unchanged.
export function canonicalText(text,data={}) {
  if(typeof text!=='string')return text;
  const value=text.trim(),lower=value.toLowerCase();
  if(menuAliases.has(value))return menuAliases.get(value);
  if(data.state!=='Form:value')return text;
  if(data.field==='timezone'&&cityAliases.has(lower))return cityAliases.get(lower);
  if(['start','lapse_begin','lapse_last'].includes(data.field)) {
    if([manualLabels.now.toLowerCase(),'just now','🚭 now','🚭 just now'].includes(lower))return 'Сейчас';
    if(data.field==='start'&&(value===manualLabels.dateTime||value==='📅 '+manualLabels.dateTime))return '📅 Указать дату и время';
    if(data.field==='lapse_last'&&lower==='one cigarette')return 'Одна сигарета';
  }
  if(data.field==='daily'&&value===manualLabels.other)return 'Другое';
  if(data.mode==='history'&&data.field==='lapse_count'&&value===manualLabels.notSpecified)return 'Не указано';
  return text;
}

// The Worker creates one Database per authenticated update. There is no global locale.
// With its preloaded profile/form, this adds no read round trips. Changed language
// and replies are committed in the same existing transaction.
export async function handleLocalizedUpdate(update,db,env,now=Date.now(),api=telegram) {
  const cb=update.callback_query,m=cb?.message||update.message;
  if(!m||m.chat.type!=='private')return;
  const sender=cb?.from||m.from,id=sender.id,botId=Number(env.BOT_TOKEN.split(':')[0]);
  let data=await db.state(id,botId),user=await db.user(id);
  const language=resolveLanguage(sender.language_code,user?.language??data.language);
  db.language=language;db.pendingLanguage=!user;
  if(user&&(user.language??'ru')!==language) {
    await db.run('UPDATE users SET language=? WHERE user_id=?',language,id);
    user={...user,language};
    if(db.preloaded?.id===id)db.preloaded.user=user;
    if(db.registered?.user_id===id)db.registered=user;
  }
  if(!user&&data.state&&(data.language==='en')!==(language==='en')) {
    data={...data};
    if(language==='en')data.language='en';else delete data.language;
    await db.saveState(id,botId,data);
  }
  if(!cb&&typeof m.text==='string') {
    const text=canonicalText(m.text,data);
    if(text!==m.text)update={...update,message:{...m,text}};
  }
  return (language==='en'?handleEnglish:handleRussian)(update,db,env,now,api,{data,user});
}
