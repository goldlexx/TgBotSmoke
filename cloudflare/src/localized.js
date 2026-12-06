import {handleUpdate as handleRussian,telegram} from './bot.js';
import {handleUpdate as handleEnglish} from './en/bot.js';
import {menuAliases,cityAliases,manualLabels} from './en/catalog.js';
import {menu as ruMenu} from './core.js';
import {menu as enMenu} from './en/core.js';

export function resolveLanguage(code,saved,manual=false) {
  if(manual)return saved==='en'?'en':'ru';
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
  const manual=user?.language_manual===1;
  const choosing=user&&['settings:language:ru','settings:language:en'].includes(cb?.data);
  const language=choosing?cb.data.split(':').at(-1):resolveLanguage(sender.language_code,user?.language??data.language,manual);
  db.language=language;db.pendingLanguage=!user;
  // Manual selection is atomic with the existing webhook/outbox transaction.
  // Never clear or rewrite an existing FSM draft when using an old language button.
  if(choosing) {
    await db.run('UPDATE users SET language=?,language_manual=1 WHERE user_id=?',language,id);
    user={...user,language,language_manual:1};
    if(db.preloaded?.id===id)db.preloaded.user=user;
    if(db.registered?.user_id===id)db.registered=user;
    try{await api(env,'answerCallbackQuery',{callback_query_id:cb.id});}catch{}
    try{await api(env,'editMessageReplyMarkup',{chat_id:m.chat.id,message_id:m.message_id,reply_markup:{inline_keyboard:[]}});}catch{}
    return api(env,'sendMessage',{chat_id:m.chat.id,text:language==='en'?'Language changed.':'Язык изменён.',reply_markup:(language==='en'?enMenu:ruMenu)(),parse_mode:'HTML',link_preview_options:{is_disabled:true}});
  }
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
  if(user&&cb?.data==='settings:language'){
    try{await api(env,'answerCallbackQuery',{callback_query_id:cb.id});}catch{}
    return api(env,'sendMessage',{chat_id:m.chat.id,text:language==='en'?'🌐 Language':'🌐 Язык',reply_markup:{inline_keyboard:[
      [{text:(language==='ru'?'✓ ':'')+'Русский',callback_data:'settings:language:ru'},{text:(language==='en'?'✓ ':'')+'English',callback_data:'settings:language:en'}],
      [{text:language==='en'?'Back':'Назад',callback_data:'settings'}]
    ]},parse_mode:'HTML',link_preview_options:{is_disabled:true}});
  }
  if(!cb&&typeof m.text==='string') {
    const text=canonicalText(m.text,data);
    if(text!==m.text)update={...update,message:{...m,text}};
  }
  return (language==='en'?handleEnglish:handleRussian)(update,db,env,now,api,{data,user});
}
