import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const control="29df388a4a234142648fa6a076c015a0f46c2671";
const ruBytes=readFileSync('tools/ru-baseline/registry-ru.json');
const enBytes=readFileSync('tools/en-localization/registry-en.json');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(ruBytes),'78de7666091c43c6168c9feb789f8fecbd77cb34');
assert.equal(blob(enBytes),'6ce55cface69932dc29759a8621b135676aa73a7');
const ru=JSON.parse(ruBytes),en=JSON.parse(enBytes);
assert.equal(ru.entries.length,467);assert.equal(en.entries.length,467);
for(let i=0;i<467;i++){const {translation_template_en,...original}=en.entries[i];assert.deepEqual(original,ru.entries[i]);assert.equal(typeof translation_template_en,'string');}
const sources=Object.fromEntries(["cloudflare/src/bot.js","cloudflare/src/core.js","cloudflare/src/health.js","cloudflare/src/craving.js","cloudflare/src/history.js","cloudflare/src/db.js","cloudflare/src/worker.js","cloudflare/src/assets.json"].map(path=>[path,execFileSync('git',['show',control+':'+path],{encoding:'utf8'})]));
function generate(sources,catalog){
 const entries=catalog.entries, ids=new Map(entries.map(e=>[e.id,e])),check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const byId=id=>{const e=ids.get(id);check(e,"Missing "+id);return e;};
 const enText=id=>byId(id).translation_template_en;
 const quote=s=>JSON.stringify(s);
 const replace=(s,a,b)=>{check(s.split(a).length===2,"Expected exactly one occurrence: "+a.slice(0,120));return s.replace(a,()=>b)};
 const escTemplate=s=>s.replace(/\\/g,"\\\\").replace(/`/g,"\\`").replace(/\$\{/g,"\\${").replace(/\r/g,"\\r").replace(/\n/g,"\\n").replace(/\t/g,"\\t");
 function endQuote(s,i){const q=s[i++];while(i<s.length){if(s[i]==="\\"){i+=2;continue;}if(s[i++]===q)return i;}throw Error("Unclosed source quote");}
 function endExpr(s,i){let depth=1;while(i<s.length){const c=s[i];if(c==="'"||c==='"'){i=endQuote(s,i);continue;}if(c==="`"){i=scanTemplate(s,i).end;continue;}if(c==="{")depth++;if(c==="}"&&--depth===0)return i;i++;}throw Error("Unclosed source interpolation");}
 function scanTemplate(s,start){let i=start+1,expressions=[];while(i<s.length){if(s[i]==="\\"){i+=2;continue;}if(s[i]==="`")return {end:i+1,expressions};if(s.startsWith("${",i)){const stop=endExpr(s,i+2);expressions.push(s.slice(i+2,stop));i=stop+1;continue;}i++;}throw Error("Unclosed source template");}
 function localizedLiteral(e,actual){
  check(actual===e.source_literal,"Source literal mismatch "+e.id);
  if(e.translation_policy!=="translate")return actual;
  if(!e.placeholders.length)return quote(e.translation_template_en);
  const scanned=scanTemplate(actual,0);
  check(scanned.end===actual.length&&scanned.expressions.length===e.placeholders.length,"Template expression count "+e.id);
  const args=new Map();
  for(let i=0;i<e.placeholders.length;i++){
   const p=e.placeholders[i],original=scanned.expressions[i];
   check(original===p.expression,"Expression mismatch "+e.id+" "+p.placeholder);
   let localized=original;
   for(const childId of e.nested_translatable_ids){const child=byId(childId);if(localized.includes(child.source_literal))localized=localized.split(child.source_literal).join(localizedLiteral(child,child.source_literal));}
   args.set(p.placeholder,localized);
  }
  let out="`",cursor=0,used=[];
  for(const m of e.translation_template_en.matchAll(/\{(p\d+)\}/g)){check(args.has(m[1]),"Unknown placeholder "+e.id);out+=escTemplate(e.translation_template_en.slice(cursor,m.index))+"${"+args.get(m[1])+"}";used.push(m[1]);cursor=m.index+m[0].length;}
  check(JSON.stringify(used)===JSON.stringify(e.placeholders.map(p=>p.placeholder)),"Placeholder sequence "+e.id);
  return out+escTemplate(e.translation_template_en.slice(cursor))+"`";
 }
 function localizeFile(path){
  const s=sources[path],lines=s.split("\n"),starts=[];let pos=0;for(const line of lines){starts.push(pos);pos+=line.length+1;}
  const edits=[];
  // These occurrences are input protocol comparisons, not displayed labels.
  const inputOnly=new Set(["BOT-019:547","BOT-020:546","BOT-104:330","BOT-111:332","BOT-112:348"]);
  for(const e of entries){if(e.translation_policy!=="translate")continue;for(const l of e.source_locations){if(l.file!==path||inputOnly.has(e.id+":"+l.line))continue;
    const raw=e.source_literal,fragment=e.source_kind==="template_fragment",needle=fragment?raw.slice(1,-1):raw;
    const line=lines[l.line-1];check(line!==undefined,"Invalid source line "+e.id);
    let at=line.indexOf(needle);check(at>=0,"Missing exact source "+e.id+" "+path+":"+l.line);
    while(at>=0){const start=starts[l.line-1]+at;const actual=s.slice(start,start+needle.length);const value=localizedLiteral(e,fragment?"`"+actual+"`":actual);
      edits.push({start,end:start+needle.length,value:fragment?value.slice(1,-1):value,id:e.id});at=line.indexOf(needle,at+needle.length);}
   }}
  edits.sort((a,b)=>a.start-b.start||b.end-a.end);
  const selected=[];for(const e of edits){const prev=selected.at(-1);if(prev&&e.start<prev.end){check(e.end<=prev.end,"Overlapping non-nested edits "+prev.id+" "+e.id);continue;}selected.push(e);}
  let out=s;for(const e of selected.reverse())out=out.slice(0,e.start)+e.value+out.slice(e.end);
  return out;
 }
 const outputs={}; const header="// GENERATED from the approved catalogs and control commit; do not edit by hand.\n";
 for(const file of ["bot.js","core.js","health.js","craving.js","history.js","assets.json"]){
   const path="cloudflare/src/"+file;let code=localizeFile(path);
   if(file==="core.js"){
    code=replace(code,"export class ValidationError extends Error {}","import {ValidationError} from '../core.js';\nexport {ValidationError};");
    code=replace(code,"const plural = (n,one,few,many) => n%10===1&&n%100!==11?one:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?few:many;","const plural = (n,one,_few,many) => n===1?one:many;");
    code=replace(code,"cigaretteWord(cigarettes.mod(100).toNumber())","cigaretteWord(cigarettes.toNumber())");
   }
   if(file==="bot.js"){
    const start=code.indexOf("export class DeliveryError"),stop=code.indexOf("const registerSteps=");
    check(start>=0&&stop>start,"Cannot isolate bot transport");
    code=code.slice(0,start)+"import {A as RU_A,RECOVERY_LABEL as RU_RECOVERY_LABEL} from '../core.js';\nimport {localizeValidation} from './catalog.js';\n\n"+code.slice(stop);
    code=replace(code,"export async function handleUpdate(update,db,env,now=Date.now(),api=telegram) {","export async function handleUpdate(update,db,env,now,api,context) {");
    code=replace(code,"let data=await db.state(id,botId),user=await db.user(id);","let {data,user}=context;");
    // Owner-approved language selector is a separate, additive UI change.
    code=replace(code,"[[\"ℹ️ About the bot and my data\",'settings:about']],homeLink));","[[\"ℹ️ About the bot and my data\",'settings:about']],[[\"🌐 Language\",'settings:language']],homeLink));");
    code=replace(code,"const registerSteps=['start','daily','cost','timezone'];","import {timezoneForm, timezoneButton, timezoneState} from '../features/timezone.js';\nconst registerSteps=['start','daily','cost','timezone'];");
    code=replace(code,"    return send((notice?esc(notice)+'\\n\\n':'')+prefix+text,buttons(...rows,nav()));","    const markup=buttons(...rows,nav());\n    const automatic=timezoneButton(env,data,now,'en');\n    if(automatic)markup.inline_keyboard.unshift([automatic]);\n    return send((notice?esc(notice)+'\\n\\n':'')+prefix+text,markup);");
    code=replace(code,"    await save({...next,state:'Form:value',nonce:nonce()});","    await save(timezoneState({...next,state:'Form:value',nonce:nonce()},env,now));");
    code=replace(code,"import {timezoneForm, timezoneButton, timezoneState} from '../features/timezone.js';","import {timezoneForm, timezoneButton, timezoneState} from '../features/timezone.js';\nimport {withSupport} from '../features/support.js';");
    code=replace(code,"  ].filter(Boolean).join('\\n\\n'),buttons([","  ].filter(Boolean).join('\\n\\n'),withSupport(env,'en',buttons([");
    code=replace(code,"[[\"🌐 Language\",'settings:language']],homeLink));","[[\"🌐 Language\",'settings:language']],homeLink)));");
    // Incoming text is canonicalized once by the shared locale router, so keep original protocol labels.
    const routeStart=code.indexOf("  if(text===RECOVERY_LABEL||A.MENU_LABELS.includes(text)) {");
    check(routeStart>=0,"Menu route missing");
    const routeEnd=code.indexOf("\n  if(data.state==='Form:value')",routeStart);check(routeEnd>routeStart,"Menu route end missing");
    code=code.slice(0,routeStart)+code.slice(routeStart,routeEnd).replaceAll("RECOVERY_LABEL","RU_RECOVERY_LABEL").replaceAll("A.MENU_LABELS","RU_A.MENU_LABELS")+code.slice(routeEnd);
    // DB and shared history validation errors retain the same class and original Russian message.
    code=code.replace(/\be\.message\b/g,"localizeValidation(e.message)");
   }
   outputs["cloudflare/src/en/"+file]=file==="assets.json"?code:header+code;
 }
 const pairs=entries.filter(e=>e.translation_policy==="translate"&&!e.placeholders.length).map(e=>[e.original_ru,e.translation_template_en]);
 const errors=entries.filter(e=>/^DB-/.test(e.id)||/^HIST-00[1-6]$/.test(e.id)||/^CORE-0(?:0[5-9]|1[0-9])$/.test(e.id)&&!e.placeholders.length).map(e=>[e.original_ru,e.translation_template_en]);
 const inputIds=["ASSET-001","ASSET-002","ASSET-003","ASSET-004","CORE-086","BOT-019","BOT-020"];
 const menuAliases=inputIds.map(id=>[enText(id),byId(id).original_ru]);
 const cityNames=["Europe/Moscow","Europe/Kaliningrad","Asia/Yekaterinburg","Asia/Novosibirsk","Asia/Vladivostok","Europe/Berlin"];
 const cityAliases=[];for(let i=0;i<cityNames.length;i++){let e=byId("CORE-"+String(54+i).padStart(3,"0"));cityAliases.push([e.original_ru.toLowerCase(),cityNames[i]],[e.translation_template_en.toLowerCase(),cityNames[i]]);}
 outputs["cloudflare/src/en/catalog.js"]=header+
  "const validation = new Map("+JSON.stringify(errors,null,2)+");\nexport const localizeValidation = message => validation.get(message) ?? message;\n"+
  "export const menuAliases = new Map("+JSON.stringify(menuAliases,null,2)+");\n"+
  "export const cityAliases = new Map("+JSON.stringify(cityAliases,null,2)+");\n"+
  "export const manualLabels = Object.freeze("+JSON.stringify({now:enText("BOT-104"),other:enText("BOT-111"),notSpecified:enText("BOT-112"),dateTime:enText("BOT-107")})+");\n"+
  "export const commandDescriptions = Object.freeze("+JSON.stringify({start:enText("CMD-001"),morning:enText("CMD-002"),cancel:enText("CMD-003")})+");\n";
 // Admin templates use only the trusted source variable names. They do not execute JSON.
 const lines=["ADMIN-001","ADMIN-002","ADMIN-003","ADMIN-004","ADMIN-005"].map(id=>byId(id));
 function adminExpr(e){const line=sources["cloudflare/src/worker.js"].split("\n")[e.source_locations[0].line-1];check(line.includes(e.source_literal),"Admin source mismatch "+e.id);return localizedLiteral(e,e.source_literal);}
 outputs["cloudflare/src/en/admin.js"]=header+"export const adminLines = (registered,subscribed,eligible) => ["+adminExpr(lines[0])+",'',"+lines.slice(1).map(adminExpr).join(",")+"];\nexport const adminWarning = "+quote(enText("ADMIN-006"))+";\n";
 return outputs;
}

// Keep the approved translation catalogs immutable. Reproduce subsequent runtime changes explicitly.
const runtimeDelta=JSON.parse(readFileSync('tools/en-localization/runtime-delta.json','utf8'));
function applyRuntimeDelta(path,value){
  const edits=runtimeDelta.files[path];
  if(!edits)return value;
  const lines=value.split('\n');
  for(const {at,before,after} of [...edits].reverse()){
    assert.deepEqual(lines.slice(at,at+before.length),before,path+' runtime delta baseline mismatch');
    lines.splice(at,before.length,...after);
  }
  return lines.join('\n');
}
const generated=generate(sources,en);
for(const path of Object.keys(generated))generated[path]=applyRuntimeDelta(path,generated[path]);
for(const [path,value] of Object.entries(generated)){if(process.argv.includes('--check'))assert.equal(readFileSync(path,'utf8'),value,path+' is stale');else {mkdirSync(dirname(path),{recursive:true});writeFileSync(path,value);}}
console.log('Approved catalogs: 467/467; '+Object.keys(generated).length+' reproducible generated files.');
