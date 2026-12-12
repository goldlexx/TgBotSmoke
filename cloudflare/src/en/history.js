// GENERATED from the approved catalogs and control commit; do not edit by hand.
import {seriesDuration,dateLabel,esc,ValidationError,zoneLabel,calculate,totals} from './core.js';

const habitFields=['daily','price','currency','pack','minutes'];
const date=(value,zone)=>dateLabel(value,zone).replace(' ', ', ');
const elapsed=(start,end)=>seriesDuration(Math.max(0,(new Date(end)-new Date(start))/1000));
export function historyTarget(rows,kind,key) {
  const index=rows.findIndex(row=>row.id===key);
  const first=rows[index],second=rows[index+1];
  if(!first||(kind==='initial'?index!==0:!first.end||!second))throw new ValidationError("This record has already changed or is unavailable. Open your history again.");
  return {first,second:kind==='initial'?undefined:second,index};
}
export const historySnapshot=({first,second})=>JSON.stringify([first,second].map(row=>row&&[
  row.id,row.start,row.end,row.lapse_count,...habitFields.map(field=>row[field])
]));

export function validateHistoryChange(rows,change,now) {
  const {first,second}=historyTarget(rows,change.kind,change.key);
  if(change.snapshot!==historySnapshot({first,second}))throw new ValidationError("This record has already changed. Open your history again.");
  const instant=value=>Date.parse(value);
  const valid=value=>Number.isFinite(value)&&value<=now;
  if(change.kind==='initial') {
    const start=instant(change.start);
    if(!valid(start)||(first.end&&start>instant(first.end)))throw new ValidationError("Tracking must start no later than the first lapse and cannot start in the future.");
    return {first,updated:{...first,start:change.start}};
  }
  const begin=instant(change.kind==='remove'?first.end:change.begin);
  const last=instant(change.kind==='remove'?second.start:change.last);
  if(!valid(begin)||!valid(last)||!valid(instant(first.start))||begin<instant(first.start)||last<begin||
    (second.end&&(!valid(instant(second.end))||last>instant(second.end)))) {
    throw new ValidationError("Check the order of the dates. The lapse must fall between the boundaries of adjacent streaks, and the dates cannot be in the future.");
  }
  if(change.kind==='remove') {
    if(!habitFields.every(field=>first[field]===second[field]))throw new ValidationError("This lapse cannot be deleted: the adjacent streaks have different smoking habit settings. Merging them would lose historical data. You can edit the dates and quantity.");
    return {first,second,updated:{...second,start:first.start}};
  }
  if(change.kind!=='edit'||(change.count!==null&&(!Number.isSafeInteger(change.count)||change.count<1||change.count>10000))) {
    throw new ValidationError("Enter a number from 1 to 10 000 or leave it unknown.");
  }
  return {first,second,updated:{...first,end:change.begin,lapse_count:change.count},following:{...second,start:change.last}};
}

export function historyReport(rows,zone,now) {
  const active=rows.at(-1),count=rows.filter(row=>row.end).length;
  return ["📅 <b>Progress history</b>",`🌍 Time zone: ${esc(zoneLabel(zone))}`,
    `<b>Current streak:</b> ${elapsed(active.start,now)}`,
    `<b>Tracking started:</b> ${date(rows[0].start,zone)}`,
    count?`Lapses recorded: <b>${count}</b>`:"No lapses recorded."].join('\n\n');
}
export const episodeFields=(begin,last,count,zone)=>[
  `First cigarette: ${begin?date(begin,zone):"not specified"}`,
  `Last cigarette: ${date(last,zone)}`,
  `Number of cigarettes: ${count??"not specified"}`
].join('\n');
export const episodeReport=({first,second,index},zone)=>
  `📅 <b>Lapse #${index+1}</b>\n\n${episodeFields(first.end,second.start,first.lapse_count,zone)}`;
export const seriesReport=(row,zone,now)=>
  `${row.end?"⚪ <b>Completed streak</b>":"🟢 <b>Current streak</b>"}\n<b>${elapsed(row.start,row.end||now)}</b>\n${date(row.start,zone)} → ${row.end?date(row.end,zone):"now"}\n${totals(calculate([row],now))}`;
