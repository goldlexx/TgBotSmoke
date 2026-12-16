import {test} from 'node:test';
import assert from 'node:assert/strict';
import {database,now,profile,callback} from './helpers.js';
import * as ru from '../src/core.js';
import * as en from '../src/en/core.js';
import {handleUpdate as russian} from '../src/bot.js';
import {handleUpdate as english} from '../src/en/bot.js';

const at=days=>ru.stamp(now+days*86400000);
for(const [lang,c,handle] of [['ru',ru,russian],['en',en,english]]) {
  test(lang+' details do not label the active streak as a lifetime total after lapse',async()=>{
    const {db,env}=database(),id=370;
    await db.register(id,id,{...profile,start:at(-10)},now);
    await db.lapse(id,(await db.streaks(id))[0].id,at(-6),at(-2),now,1);
    let text;
    await handle(callback(id,1,'progress:details'),db,env,now,async(_,method,body)=>{
      if(method==='sendMessage')text=body.text;
    },{user:await db.user(id),data:{}});
    assert.match(text,lang==='ru'?/2 дня без сигарет/:/2 days without cigarettes/);
    assert.match(text,/≈500 ₽/);
    assert.doesNotMatch(text,/Всего без сигарет|Total time without cigarettes/);
    assert.match(text,lang==='ru'?/Завершённые серии/:/Completed streaks/);
  });
  test(lang+' split currencies, partial days, rounding, reversed clock and cap at now',()=>{
    const rows=[{...profile,start:at(-4),end:at(-3),price:'250.50'},
      {...profile,start:at(-2),end:at(-1.5),price:'5.49',currency:'EUR'},
      {...profile,start:at(-0.5),daily:1,price:'10'}];
    const s=c.calculate(rows,now);
    assert.equal(s.total_seconds,172800);
    assert.equal(s.current_seconds,43200);
    assert(s.cigarettes.eq('30.5')&&s.free_minutes.eq('152.5'));
    assert(s.money.RUB.eq('250.75')&&s.money.EUR.eq('2.745'));
    assert.match(c.totals(s),/≈31 .*\n.*≈251 ₽ \+ ≈3 €/);
    const clipped=c.calculate([{...profile,start:at(-1),end:at(1)},{...profile,start:at(2)}],now);
    assert.deepEqual([clipped.total_seconds,clipped.current_seconds],[86400,0]);
  });
  test(lang+' numeric and civil-time limits, leap years, 23/25-hour days',()=>{
    for(const [field,min,max,out] of [['daily','1','200',['0','1.1','201']],['pack','1','100',['0','101']],
      ['minutes','0.1','120',['0.09','120.01']],['cost','0.01','1000000',['0','1000000.01','1e2','1.123','NaN','12 RU']]]) {
      for(const value of [min,max])assert.doesNotThrow(()=>c.parseField(field,value));
      for(const value of out)assert.throws(()=>c.parseField(field,value),c.ValidationError);
    }
    assert.deepEqual(c.parseField('cost','005,50 €'),{price:'5.50',currency:'EUR'});
    const ms=text=>Date.parse(c.parseDate(text,'Europe/Berlin',now));
    assert.equal(ms('2024-02-29 12:00'),Date.UTC(2024,1,29,11));
    assert.throws(()=>ms('1900-02-29 12:00'),c.ValidationError);
    for(const [before,after,hours] of [['03-28','03-29',23],['10-24','10-25',25]]) {
      const start=ms('2026-'+before+' 12:00'),end=ms('2026-'+after+' 12:00');
      const s=c.calculate([{...profile,start}],end);
      assert.equal(s.current_seconds,hours*3600);
      assert.equal(c.lastMilestone(s.current_seconds),hours===23?0:1);
    }
  });
}
