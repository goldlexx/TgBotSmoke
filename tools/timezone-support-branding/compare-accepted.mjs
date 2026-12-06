// Compare every old payload in both languages with the independently accepted bilingual commit.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const dir=resolve(process.argv[2]);
const read=file=>JSON.parse(readFileSync(resolve(dir,file),'utf8'));
const hash=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
function normalize(records){
 const nonces=new Map();
 return records.map(r=>JSON.parse(JSON.stringify(r,(k,v)=>typeof v==='string'&&(k==='callback_data'||k==='step')?v.replace(/\b[a-f0-9]{32}\b/g,m=>{if(!nonces.has(m))nonces.set(m,'NONCE_'+(nonces.size+1));return nonces.get(m)}):v)));
}
const result={status:'PASS',accepted_commit:'4e2165d6804e9c98218ed6ca11ff428f9dc71252',languages:{}};
for(const lang of ['ru','en']){
 const accepted=read('accepted-'+lang+'.json'),candidate=read('runtime-'+lang+'.json');
 assert.equal(accepted.status,'complete');assert.equal(candidate.status,'complete');assert.deepEqual(accepted.counts,candidate.counts);assert.deepEqual(accepted.coverage,candidate.coverage);
 let timezone=0,support=0;
 for(const r of candidate.records){
  const rows=r.body?.reply_markup?.inline_keyboard;if(r.method!=='sendMessage'||!rows)continue;
  if(rows[0]?.[0]?.web_app){const b=rows[0][0];assert.equal(rows[0].length,1);assert.equal(b.text,lang==='ru'?'📱 Определить автоматически':'📱 Detect automatically');assert.equal(new URL(b.web_app.url).pathname,'/timezone/');rows.shift();timezone++;}
  const b=rows.at(-2)?.[0];
  if(b?.url==='https://example.test/support'){assert.deepEqual(rows.at(-2),[{text:lang==='ru'?'❤️ Поддержать автора':'❤️ Support the developer',url:'https://example.test/support'}]);rows.splice(rows.length-2,1);support++;}
 }
 assert.equal(timezone,3);assert.equal(support,4);
 const a=normalize(accepted.records),b=normalize(candidate.records);
 assert.deepEqual(b,a,lang+' differs from accepted bilingual reference');
 result.languages[lang]={api_calls:a.length,send_messages:accepted.counts.send_messages,accepted_sha256:hash(a),candidate_sha256:hash(b),timezone_rows:timezone,support_rows:support};
}
writeFileSync(resolve(dir,'accepted-comparison.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
