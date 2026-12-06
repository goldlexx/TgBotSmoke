'use strict';
const strings={
 ru:{title:'Часовой пояс устройства',description:'Проверь определённый часовой пояс. Он сохранится только после подтверждения.',confirm:'Подтвердить',cancel:'Отмена',unavailable:'Не удалось определить часовой пояс. Вернись в бот и выбери его вручную.',expired:'Этот выбор больше недоступен. Вернись в бот и открой выбор часового пояса заново.',error:'Не удалось подтвердить. Попробуй ещё раз или вернись в бот.',outside:'Открой эту страницу из бота в Telegram.',saving:'Сохраняем…'},
 en:{title:'Device time zone',description:'Check the detected time zone. It will only be saved after you confirm.',confirm:'Confirm',cancel:'Cancel',unavailable:'Could not detect the time zone. Return to the bot and choose it manually.',expired:'This selection is no longer available. Return to the bot and reopen time zone selection.',error:'Could not confirm. Try again or return to the bot.',outside:'Open this page from the bot in Telegram.',saving:'Saving…'}
};
const params=new URLSearchParams(location.search),lang=params.get('lang')==='en'?'en':'ru',t=strings[lang];
document.documentElement.lang=lang;document.title=t.title;
const el=id=>document.getElementById(id);
for(const key of ['title','description','confirm','cancel'])el(key).textContent=t[key];
const app=window.Telegram?.WebApp,nonce=params.get('nonce');
let zone=null,busy=false,completed=false;
try{zone=Intl.DateTimeFormat().resolvedOptions().timeZone;}catch{}
el('zone').textContent=zone||'—';
const ready=Boolean(app?.initData&&/^[a-f0-9]{32}$/.test(nonce??'')&&zone);
el('confirm').disabled=!ready;
if(!app?.initData)el('status').textContent=t.outside;
else if(!zone)el('status').textContent=t.unavailable;
else if(!ready)el('status').textContent=t.expired;
app?.ready();
el('cancel').addEventListener('click',()=>{if(!busy)app?.close();});
el('confirm').addEventListener('click',async()=>{
 if(!ready||busy||completed)return;
 busy=true;el('confirm').disabled=true;el('cancel').disabled=true;el('status').textContent=t.saving;
 try{
  const response=await fetch('/api/timezone',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',credentials:'omit',body:JSON.stringify({initData:app.initData,nonce,zone})});
  if(response.ok){completed=true;app.close();return;}
  if(response.status===403||response.status===409){completed=true;el('status').textContent=t.expired;el('cancel').disabled=false;busy=false;return;}
  throw Error('confirmation');
 }catch{el('status').textContent=t.error;busy=false;el('confirm').disabled=false;el('cancel').disabled=false;}
});
