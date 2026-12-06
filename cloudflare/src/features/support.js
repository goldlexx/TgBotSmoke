// Optional, owner-configured voluntary support link. No callbacks or D1 writes.
export function supportUrl(raw){
  if(typeof raw!=='string'||raw!==raw.trim()||raw.length>2048||/[\s\\\x00-\x1f\x7f]/.test(raw)||!raw.startsWith('https://'))return null;
  try{
    const url=new URL(raw);
    if(url.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.')||url.hostname==='localhost'||url.hostname.endsWith('.localhost'))return null;
    return url.href;
  }catch{return null;}
}
export function withSupport(env,language,markup){
  const url=supportUrl(env.SUPPORT_URL);
  if(!url)return markup;
  const rows=markup.inline_keyboard;
  rows.splice(rows.length-1,0,[{text:language==='en'?'❤️ Support the developer':'❤️ Поддержать автора',url}]);
  return markup;
}
