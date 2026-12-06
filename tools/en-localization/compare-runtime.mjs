import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const [ruPath,enPath,outPath]=process.argv.slice(2);
const ru=JSON.parse(readFileSync(ruPath)),en=JSON.parse(readFileSync(enPath));
function normalize(records){
  const nonces=new Map();
  return records.map(r=>JSON.parse(JSON.stringify(r,(k,v)=>typeof v==='string'&&(k==='callback_data'||k==='step')?v.replace(/\b[a-f0-9]{32}\b/g,m=>{if(!nonces.has(m))nonces.set(m,'NONCE_'+(nonces.size+1));return nonces.get(m);}):v)));
}
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Strip only the exact additional Mini App row, before nonce normalization.
function stripTimezoneRow(records,language){
  let count=0;
  for(const record of records){
    if(record.method!=='sendMessage')continue;
    const rows=record.body.reply_markup?.inline_keyboard;if(!rows)continue;
    const index=rows.findIndex(row=>row.some(b=>b.web_app));
    if(index<0)continue;
    assert.equal(index,0);assert.equal(rows[0].length,1);
    const b=rows[0][0];assert.equal(b.text,language==='en'?'📱 Detect automatically':'📱 Определить автоматически');
    assert.deepEqual(Object.keys(b).sort(),['text','web_app']);
    const url=new URL(b.web_app.url);assert.equal(url.origin,'https://example.test');assert.equal(url.pathname,'/timezone/');
    assert.equal(url.searchParams.get('lang'),language);assert.match(url.searchParams.get('nonce'),/^[a-f0-9]{32}$/);
    assert.deepEqual([...url.searchParams.keys()].sort(),['lang','nonce']);
    const nav=rows.at(-1);assert(nav.every(x=>x.callback_data.startsWith('f:'+url.searchParams.get('nonce')+':')));
    rows.shift();count++;
  }
  assert(count>0);return count;
}
const timezoneRows=stripTimezoneRow(ru.records,'ru');assert.equal(stripTimezoneRow(en.records,'en'),timezoneRows);
function stripSupportRow(records,language){
  let count=0;
  for(const record of records){
    if(record.method!=='sendMessage')continue;
    const rows=record.body.reply_markup?.inline_keyboard;if(!rows)continue;
    const settings=record.body.text.startsWith(language==='en'?'<b>⚙️ Settings</b>':'<b>⚙️ Настройки</b>');
    const indexes=rows.flatMap((row,i)=>row.some(b=>b.url==='https://example.test/support')?[i]:[]);
    if(settings){
      assert.deepEqual(indexes,[rows.length-2]);assert.deepEqual(rows[indexes[0]],[{text:language==='en'?'❤️ Support the developer':'❤️ Поддержать автора',url:'https://example.test/support'}]);
      rows.splice(indexes[0],1);count++;
    }else assert.equal(indexes.length,0);
  }
  assert(count>0);return count;
}
const supportRows=stripSupportRow(ru.records,'ru');assert.equal(stripSupportRow(en.records,'en'),supportRows);
const r=normalize(ru.records),e=normalize(en.records);
// The only approved change to old snapshots is the new language-settings row.
// Assert its exact label, placement and count, then compare every old field.
function stripLanguageRow(records,language){
  let count=0;
  for(const record of records){
    const rows=record.body?.reply_markup?.inline_keyboard;
    if(record.method!=='sendMessage'||!rows)continue;
    const settings=record.body.text.startsWith(language==='en'?'<b>⚙️ Settings</b>':'<b>⚙️ Настройки</b>');
    const indexes=rows.flatMap((row,i)=>row.some(b=>b.callback_data==='settings:language')?[i]:[]);
    if(settings){
      assert.deepEqual(indexes,[rows.length-2],'Language row must precede home on settings');
      assert.deepEqual(rows[indexes[0]],[{text:language==='en'?'🌐 Language':'🌐 Язык',callback_data:'settings:language'}]);
      rows.splice(indexes[0],1);count++;
    }else assert.equal(indexes.length,0);
  }
  assert(count>0);return count;
}
const languageRows=stripLanguageRow(r,'ru');
assert.equal(stripLanguageRow(e,'en'),languageRows);
assert.equal(ru.status,'complete');assert.equal(en.status,'complete');
assert.deepEqual(ru.counts,{api_calls:467,send_messages:246});
assert.deepEqual(en.counts,ru.counts);
assert.deepEqual(en.coverage,ru.coverage);
// SHA-256 of all 467 normalized calls in the independently accepted runtime artifact,
// including the exact 246 message payloads; only random form nonces are substituted.
const expected='48a2318cf44cfefda1d105663cb7952f8292da1d5d0908f73e8fbbce022a9eba';
const actual=hash(r);assert.equal(actual,expected,'Russian runtime differs from approved reference');
function structural(record){
  const v=structuredClone(record);
  if(v.method==='sendMessage'){
    delete v.body.text;
    for(const row of [...(v.body.reply_markup?.inline_keyboard??[]),...(v.body.reply_markup?.keyboard??[])])for(const button of row)delete button.text;
  }
  return v;
}
const html=s=>s.match(/<\/?[A-Za-z][^>]*>/g)??[];
// esc() encodes apostrophes as &#x27;; this is punctuation, not a displayed quantity.
const numbers=s=>s.replaceAll('&#x27;',"'").match(/\d+(?:[.,]\d+)*/g)??[];
const linebreaks=s=>s.match(/\n+/g)??[];
const emojis=s=>s.match(/\p{Extended_Pictographic}\uFE0F?/gu)??[];
let messages=0,buttons=0;
for(let i=0;i<r.length;i++){
  const a=r[i],b=e[i],context=a.scenario+'/'+a.step+' #'+a.order;
  assert.deepEqual(structural(b),structural(a),'API shape/callback mismatch: '+context);
  if(a.method==='sendMessage'){
    messages++;
    assert.doesNotMatch(b.body.text,/[А-Яа-яЁё]/,context);
    assert.deepEqual(html(b.body.text),html(a.body.text),'HTML mismatch: '+context);
    assert.deepEqual(numbers(b.body.text),numbers(a.body.text),'Numeric token mismatch: '+context);
    assert.deepEqual(linebreaks(b.body.text),linebreaks(a.body.text),'Linebreak mismatch: '+context);
    assert.deepEqual(emojis(b.body.text),emojis(a.body.text),'Emoji mismatch: '+context);
    for(const row of [...(b.body.reply_markup?.inline_keyboard??[]),...(b.body.reply_markup?.keyboard??[])])for(const button of row){buttons++;assert.doesNotMatch(button.text,/[А-Яа-яЁё]/,context);}
  }
}
const result={status:'PASS',approved_ru_sha256:expected,current_ru_sha256:actual,api_calls:r.length,ru_messages:messages,en_messages:messages,english_button_labels_checked:buttons,coverage:{tips:en.coverage.tips.length,recoveryStages:en.coverage.recoveryStages.length,healthSources:en.coverage.healthSources.length},language_settings_rows:languageRows,timezone_rows:timezoneRows,support_rows:supportRows,approved_exception:'Only approved language, timezone Mini App and support rows removed for legacy hash comparison',callback_data:'Identical except random nonces and new settings:language row',html_numbers_linebreaks_emoji:'PASS',mixed_language:'None in text or button labels'};
writeFileSync(outPath,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
