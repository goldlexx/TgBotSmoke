// Replay the approved Russian baseline scenarios against the localized Worker router.
// Scenario inputs and button selection use the approved catalog; API payloads remain raw.
import '../../tools/ru-baseline/deny-network.mjs';
import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync,readFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {database, now, profile, message, callback, request} from './helpers.js';
import {A, RECOVERY_LABEL, stamp} from '../src/core.js';
import {handleLocalizedUpdate} from '../src/localized.js';
import {healthCards, stages} from '../src/health.js';
import {cravingCategories} from '../src/craving.js';
import {cravingCategories as cravingCategoriesEn} from '../src/en/craving.js';
import {tick, webhook} from '../src/worker.js';

const COMMIT = '29df388a4a234142648fa6a076c015a0f46c2671';
const language=process.argv[3]||'ru';
assert(['ru','en'].includes(language));
const english=language==='en';
const out = resolve(process.argv[2] || 'artifacts/runtime-'+language+'.json');
const catalog=JSON.parse(readFileSync(new URL('../../tools/en-localization/registry-en.json',import.meta.url),'utf8'));
const literalMap=new Map(catalog.entries.filter(e=>e.translation_policy==='translate'&&!e.placeholders.length).map(e=>[e.original_ru,e.translation_template_en]));
function labelFor(value) {
  if(!english||typeof value!=='string')return value;
  if(value==='Подробности срыва')return 'Lapse details';
  if(literalMap.has(value))return literalMap.get(value);
  if(value.startsWith('Источник · '))return 'Source · '+labelFor(value.slice('Источник · '.length));
  const lapse=/^Открыть срыв №(\d+)$/.exec(value);
  if(lapse)return 'Open lapse #'+lapse[1];
  const zone=/^(.+)( \(UTC[^)]*\))$/.exec(value);
  if(zone&&literalMap.has(zone[1]))return literalMap.get(zone[1])+zone[2];
  return value;
}
const fragments=new Map([
 ['Бесплатно. Без рекламы. Без осуждения.','Free. No ads. No judgment.'],
 ['Сохраняем Telegram ID','We store your Telegram ID'],
 ['Ежедневный отчёт','Daily report'],
 ['Мой прогресс','My progress'],
 ['Эквивалент времени жизни','Life expectancy equivalent'],
 ['Восстановление организма','Physical recovery'],
 ['Ещё одна волна позади','Another wave has passed'],
 ['Срывов не зарегистрировано','No lapses recorded'],
 ['не раньше первой','not be earlier than the first'],
 ['уже обработана','already been processed'],
 ['<b>Будет</b>','<b>After</b>'],
 ['Соседние серии объединятся','The adjacent streaks will be merged'],
 ['Изменения сохранены','Changes saved'],
 ['Страница 1 из 2','Page 1 of 2'],
 ['Количество сигарет: не указано','Number of cigarettes: not specified'],
 ['Факт о здоровье','Health fact'],
 ['Доброе утро!','Good morning!'],
 ['Удалить все твои данные?','Delete all your data?'],
 ['Данные удалены','Data deleted']
]);
function expectedPart(value) {
  if(!english||!value)return value;
  if(fragments.has(value))return fragments.get(value);
  if(literalMap.has(value))return literalMap.get(value);
  const awards=/^(\d+) из 9 наград$/.exec(value);
  if(awards)return awards[1]+' of 9 awards';
  assert(!/[А-Яа-яЁё]/.test(value),'Missing expected English fixture: '+value);
  return value;
}
const DAY = 86400000;
const records = [], coverage = {tips: [], recoveryPeriods: [], recoveryStages: [], healthSources: []};
let nextId = 10000, nextSeq = 0, scenario = '', step = '', last;
let status = 'incomplete', failure = null;
const api = async (_env, method, body) => {
  const payload = structuredClone(body);
  records.push({order: records.length + 1, scenario, step, method, body: payload});
  if (method === 'sendMessage') {
    assert.equal(typeof payload.text, 'string');
    assert.equal(payload.parse_mode, 'HTML');
    if(english){assert.doesNotMatch(payload.text,/[А-Яа-яЁё]/,'Mixed language in '+scenario+'/'+step);for(const row of [...(payload.reply_markup?.inline_keyboard??[]),...(payload.reply_markup?.keyboard??[])])for(const button of row)assert.doesNotMatch(button.text,/[А-Яа-яЁё]/,'Mixed button label');}
    for (const row of payload.reply_markup?.inline_keyboard ?? []) {
      for (const button of row) {
        assert.equal(typeof button.text, 'string');
        if (button.callback_data !== undefined) {
          assert.equal(typeof button.callback_data, 'string');
          assert(Buffer.byteLength(button.callback_data, 'utf8') <= 64, 'callback exceeds Telegram limit');
        }
      }
    }
    last = payload;
  }
  return true;
};
function buttons() { return last?.reply_markup?.inline_keyboard?.flat() ?? []; }
function getButton(label) {
  const b = buttons().find(x => x.text === labelFor(label));
  assert(b, `Missing button ${JSON.stringify(label)} in ${scenario}/${step}`);
  return b.callback_data;
}
function snapshot(label, textPart) { assert(last, `${label}: no sendMessage`); const expected=expectedPart(textPart); if (expected) assert(last.text.includes(expected), `${label}: expected ${expected}`); return last; }
function create(name) {
  scenario = name; step = ''; last = undefined;
  const ctx = database(); const id = ++nextId;
  ctx.env.WORKER_ORIGIN='https://example.test';ctx.env.TIMEZONE_MINI_APP='1';ctx.env.SUPPORT_URL='https://example.test/support';
  const act = async (label, update) => {
    step = label; const before = records.length;
    const sender=update.callback_query?.from||update.message?.from;
    sender.language_code=english?'en-US':'ru';
    if(english&&update.message)update.message.text=labelFor(update.message.text);
    await handleLocalizedUpdate(update, ctx.db, ctx.env, now, api);
    assert(records.slice(before).some(r => r.method === 'sendMessage'), `${scenario}/${step}: no message`);
    return last;
  };
  return {...ctx, id,
    text: (value, label = `text:${value}`) => act(label, message(id, ++nextSeq, value, now)),
    cb: (value, label = `callback:${value}`) => act(label, callback(id, ++nextSeq, value, now)),
    click: (label, description = `button:${label}`) => act(description, callback(id, ++nextSeq, getButton(label), now)),
    seed: async (overrides = {}, at = now) => ctx.db.register(id, id, {...profile, language, ...overrides}, at),
    close: () => ctx.sql.close()
  };
}
async function withCase(name, fn) { const c = create(name); try {
  // Enable only this synthetic in-memory instance, never the deployed Worker.
  await c.db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
  await fn(c);
} finally { c.close(); } }
const ago = seconds => stamp(now - seconds * 1000);

async function run() {
  // Registration: use the same path as the existing end-to-end test.
  await withCase('registration', async c => {
    await c.text('/start'); snapshot('welcome', 'Бесплатно. Без рекламы. Без осуждения.');
    await c.click('🔐 О моих данных'); snapshot('privacy', 'Сохраняем Telegram ID');
    await c.text('/start'); await c.click('🚭 Начать');
    await c.click('Указать дату и время'); await c.text('01.01.1899 10:00'); snapshot('invalid-date', '1900');
    await c.text('01.01.2026 10:00'); await c.click('Другое'); await c.text('18');
    await c.text('250'); assert.equal(await c.db.user(c.id), null);
    await c.click('Москва (UTC+3)'); snapshot('report-offer', 'Ежедневный отчёт');
    assert.equal((await c.db.user(c.id)).daily, 18);
    await c.click('Не сейчас'); await c.text('/start'); snapshot('home', 'Мой прогресс');
  });
  await withCase('registration-relative-custom-time', async c => {
    await c.text('/start'); await c.click('🚭 Начать'); await c.click('Сегодня');
    await c.text('06:00'); await c.click('20'); await c.text('5,50 EUR');
    await c.click('Другой город'); await c.text('Europe/Berlin');
    await c.click('🕒 Указать своё время'); await c.text('25:99'); snapshot('invalid-report-time','23:59');
    await c.text('08:15'); assert.equal((await c.db.user(c.id)).report_time, '08:15');
  });
  await withCase('progress-and-methodology', async c => {
    await c.seed({start: ago(23 * 86400 + 4 * 3600)});
    await c.text('/start'); snapshot('progress', 'Мой прогресс');
    await c.click('📊 Подробная статистика'); snapshot('detailed', 'Эквивалент времени жизни');
    await c.click('ℹ️ Как считаем'); await c.click('📖 Подробнее и источники');
    snapshot('methodology', '86 400'); await c.click('📊 Мой прогресс');
  });
  for (const [days, count] of [[0,0],[14,4],[365,9]]) {
    await withCase(`achievements-${count}-of-9`, async c => {
      await c.seed({start: ago(days*86400)}); await c.text(A.MENU_LABELS[2]);
      snapshot('awards', `${count} из 9 наград`);
    });
  }
  // Before the first stage and at all exact stage thresholds.
  for (const seconds of [0, ...stages.map(s => s[0])]) {
    await withCase(`recovery-period-${seconds}s`, async c => {
      await c.seed({start: ago(seconds)}); await c.text(RECOVERY_LABEL);
      snapshot('health', 'Восстановление организма'); coverage.recoveryPeriods.push(seconds);
    });
  }
  await withCase('recovery-calendar-and-sources', async c => {
    await c.seed({start: ago(23*86400)}); await c.text(RECOVERY_LABEL);
    await c.click('📅 Все этапы восстановления');
    const seen = new Set();
    for (let index=0; index<stages.length; index++) {
      if (index>0 && index%3===0) await c.click('Далее →', `calendar-page-${index/3+1}`);
      const [,label,,keys] = stages[index];
      await c.click(label, `stage-${index+1}`); coverage.recoveryStages.push(index);
      for (const key of keys) {
        await c.click(`Источник · ${healthCards[key][0]}`, `stage-${index+1}-source-${key}`);
        snapshot('source', healthCards[key][1]); seen.add(key);
        await c.click('Назад', `return-stage-${index+1}-${key}`);
      }
      await c.click('Назад', `return-calendar-${index+1}`);
    }
    // Some sources exist only in the daily-fact rotation (not in calendar stages).
    // Directly invoke the same supported callback for every missing key; label it explicitly.
    for (const key of Object.keys(healthCards)) {
      if (seen.has(key)) continue;
      await c.cb(`health:fact:${key}`, `fact-only-source-${key}`);
      snapshot('fact source', healthCards[key][1]); seen.add(key);
    }
    coverage.healthSources = [...seen]; assert.equal(seen.size, Object.keys(healthCards).length);
  });
  await withCase('craving-40-tips', async c => {
    await c.seed(); await c.text(A.MENU_LABELS[3]); const seen = new Set();
    for (const [key,[label,tips]] of Object.entries(cravingCategories)) {
      await c.click(label, `${key}-tip-01`); const first = last.text;
      for (let i=0;i<tips.length;i++) {
        assert(last.text.includes(english?cravingCategoriesEn[key][1][i]:tips[i])); assert(!seen.has(last.text)); seen.add(last.text);
        coverage.tips.push({category:key,index:i+1,record_order:records.findLast(r=>r.method==='sendMessage').order});
        await c.click('💡 Другой совет', i===tips.length-1 ? `${key}-wrap` : `${key}-tip-${String(i+2).padStart(2,'0')}`);
      }
      assert.equal(last.text,first); await c.click('Назад',`${key}-back`);
    }
    assert.equal(seen.size,40); await c.click('✅ Отпустило'); snapshot('relief', 'Ещё одна волна позади');
  });
  await withCase('history-lapse-edit-delete', async c => {
    await c.seed(); await c.text(A.MENU_LABELS[0]); await c.click('📅 История');
    snapshot('empty-history','Срывов не зарегистрировано'); await c.click('Серии без сигарет'); await c.click('Назад');
    await c.click('📝 Отметить срыв'); await c.click('Подробности срыва');
    await c.text('15.11.2026 19:00'); await c.click('3'); await c.text('15.11.2026 18:00');
    snapshot('invalid-lapse-date','не раньше первой'); await c.text('15.11.2026 20:00');
    const confirmation = getButton('Подтвердить срыв'); await c.click('Подтвердить срыв');
    assert.equal((await c.db.streaks(c.id)).length,2);
    await c.cb(confirmation,'duplicate-lapse-confirmation'); snapshot('duplicate','уже обработана');
    await c.text(A.MENU_LABELS[0]); await c.click('📅 История'); await c.click('Срывы'); await c.click('Открыть срыв №1');
    await c.click('Исправить'); await c.click('Количество сигарет'); await c.text('4');
    await c.click('Проверить изменения'); snapshot('before-after','<b>Будет</b>'); await c.click('Сохранить изменения');
    await c.click('📅 История'); await c.click('Срывы'); await c.click('Открыть срыв №1');
    await c.click('Удалить'); snapshot('confirm-merge','Соседние серии объединятся'); await c.click('Подтвердить удаление');
    assert.equal((await c.db.streaks(c.id)).length,1);
    await c.click('📅 История'); await c.click('Исправить начальную дату'); await c.text('02.01.2026 10:00');
    await c.click('Сохранить изменения'); snapshot('saved','Изменения сохранены');
  });
  await withCase('history-pagination', async c => {
    await c.seed({start:ago(22*86400)});
    for(let offset=-18;offset<=-3;offset+=3) {
      const rows=await c.db.streaks(c.id);
      await c.db.lapse(c.id,rows.at(-1).id,stamp(now+offset*DAY),stamp(now+(offset+1)*DAY),now,offset===-18?null:3);
    }
    await c.text(A.MENU_LABELS[0]); await c.click('📅 История'); await c.click('Срывы');
    snapshot('lapses-page-one','Страница 1 из 2'); await c.click('→'); snapshot('lapses-page-two','Количество сигарет: не указано');
    await c.click('Открыть срыв №1'); await c.click('Назад'); await c.click('Назад');
    await c.click('Серии без сигарет'); await c.click('→');
  });
  await withCase('settings-notifications-about', async c => {
    await c.seed({enabled:0}); await c.text(A.MENU_LABELS[4]);
    await c.click('💰 Привычка и экономия'); await c.click('🚬 Привычка'); await c.click('20');
    await c.click('💰 Стоимость и валюта'); await c.text('6 EUR');
    await c.click('📦 Размер пачки'); await c.click('25'); await c.click('⏳ Минут на сигарету'); await c.click('7');
    await c.text(A.MENU_LABELS[4]); await c.click('🌍 Часовой пояс'); await c.text('Europe/Berlin');
    await c.click('🔔 Уведомления'); await c.click('🔔 Подключить отчёты'); await c.click('08:00');
    await c.click('🔔 Уведомления'); await c.click('🕒 Изменить время'); await c.click('🕒 Указать своё время'); await c.text('06:15');
    await c.click('🔔 Уведомления'); await c.click('Открыть отчёт'); snapshot('manual-from-settings','Факт о здоровье');
    await c.click('Назад'); await c.click('🔕 Отключить рассылку'); assert.equal((await c.db.user(c.id)).enabled,0);
    await c.text(A.MENU_LABELS[4]); await c.click('ℹ️ О боте и мои данные'); await c.click('🔐 Конфиденциальность');
    await c.click('Назад'); await c.click('ℹ️ Как считаем'); await c.click('Назад'); await c.click('🔬 Источники');
    await c.click('Назад'); await c.click('🗑 Удалить мои данные'); await c.click('Отмена'); assert(await c.db.user(c.id));
  });
  await withCase('morning-manual-milestones', async c => {
    await c.seed({start:ago(3*86400)}); await c.text('/morning'); snapshot('morning','Факт о здоровье');
    await c.click('🔬 Подробнее и источники'); await c.click('Назад');
  });
  await withCase('morning-scheduled', async c => {
    await c.seed({timezone:'Asia/Tokyo',report_time:'18:00',enabled:1},now-DAY);
    await c.db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
    step='tick-due'; const before=records.length; await tick(c.env,now,api);
    assert.equal(records.slice(before).filter(r=>r.method==='sendMessage').length,1);
    snapshot('scheduled','Доброе утро!');
  });
  // The actual webhook computes the tombstone subject; no live webhook or network is invoked.
  await withCase('delete-account-webhook', async c => {
    await c.seed(); await c.db.run("UPDATE cloud_control SET value='1' WHERE key='active'");
    step='delete-prompt'; const r=await webhook(request(message(c.id,++nextSeq,'/delete',now)),c.env,now,api);
    assert.equal(r.status,200); snapshot('delete warning','Удалить все твои данные?');
    const key=getButton('Да, удалить мои данные'); const later=now+11000;
    step='delete-confirm'; const r2=await webhook(request(callback(c.id,++nextSeq,key,later)),c.env,later,api);
    assert.equal(r2.status,200); snapshot('deleted','Данные удалены');
    assert.equal(await c.db.user(c.id),null);
    assert.equal(c.sql.prepare('SELECT count(*) n FROM deleted_accounts').get().n,1);
    assert.equal(last.reply_markup.remove_keyboard,true);
  });
  assert.equal(coverage.tips.length,40);
  assert.equal(coverage.recoveryStages.length,stages.length);
  assert.equal(coverage.healthSources.length,Object.keys(healthCards).length);
  status='complete';
}
try { await run(); }
catch(e) { failure={name:e.name,message:e.message,stack:e.stack,scenario,step}; process.exitCode=1; }
finally {
  const data={schema_version:1,source_commit:COMMIT,language,status,failure,
    fixture_time_utc:new Date(now).toISOString(),node:process.version,
    note:'Raw API payloads from the localized handler. Array order, HTML, Unicode, line breaks and callback_data are captured without normalization. Nonces are generated by the real handler and intentionally vary across runs. All IDs, profiles and DB rows are synthetic. This is an API-payload reference, not a screenshot of the Telegram client.',
    coverage, counts:{api_calls:records.length,send_messages:records.filter(r=>r.method==='sendMessage').length},records};
  mkdirSync(dirname(out),{recursive:true}); writeFileSync(out,JSON.stringify(data,null,2)+'\n','utf8');
  console.log(JSON.stringify({status,output:out,counts:data.counts,coverage:{tips:coverage.tips.length,stages:coverage.recoveryStages.length,sources:coverage.healthSources.length},failure},null,2));
}
