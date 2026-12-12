import {local,minute,stamp,milestones,A,nextDue,ValidationError} from './core.js';
import {validateHistoryChange} from './history.js';
import {sameTimezone} from './features/timezone.js';
export class Database {
  constructor(db) {this.db=db;}
  stmt(sql,...args) {return this.db.prepare(sql).bind(...args);}
  async one(sql,...args) {return this.stmt(sql,...args).first();}
  async all(sql,...args) {return (await this.stmt(sql,...args).all()).results;}
  async run(sql,...args) {if(this.plan){this.plan.push(this.stmt(sql,...args));return;}return this.stmt(sql,...args).run();}
  async batch(statements) {if(this.plan){this.plan.push(...statements);return;}if(statements.length) return this.db.batch(statements);}
  user(id) {return this.registered?.user_id===id?this.registered:this.preloaded?.id===id?this.preloaded.user:this.one('SELECT * FROM users WHERE user_id=?',id);}
  async streaks(id) {
    if(this.registered?.user_id===id)return [this.registeredStreak];
    if(this.plan&&this.streakCache?.id===id)return this.streakCache.rows;
    const rows=await this.all('SELECT * FROM streaks WHERE user_id=? ORDER BY id',id);
    if(this.plan)this.streakCache={id,rows};return rows;
  }
  begin() {this.plan=[];}
  async commit(extra=[]) {const statements=[...this.plan,...extra];this.plan=null;return this.db.batch(statements);}
  async active() {return (await this.one("SELECT value FROM cloud_control WHERE key='active'"))?.value==='1';}
  async lock(id,owner,now,activeOnly=false) {
    const insert=activeOnly?"INSERT INTO user_locks SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM cloud_control WHERE key='active' AND value='1')":"INSERT INTO user_locks VALUES (?,?,?)";
    const r=await this.run(insert+' ON CONFLICT(user_id) DO UPDATE SET owner=excluded.owner,expires=excluded.expires WHERE expires < ?',id,owner,now+120000,now);
    return r.meta.changes===1;
  }
  unlock(id,owner) {return this.stmt('DELETE FROM user_locks WHERE user_id=? AND owner=?',id,owner).run();}
  newStreak(id,start,p) {return this.stmt('INSERT INTO streaks(user_id,start,daily,price,currency,pack,minutes) VALUES (?,?,?,?,?,?,?)',id,start,p.daily,p.price,p.currency,p.pack,p.minutes);}
  skip(id,p,now) {
    const l=local(now,p.timezone);
    return l.clock>=p.report_time?[this.stmt("INSERT OR IGNORE INTO reports(user_id,local_date,status,created_at) VALUES (?,?,'skipped',?)",id,l.day,stamp(now))]:[];
  }
  async nextReportDue(id,zone,clock,now) {
    const day=local(now,zone).day;
    const used=await this.one('SELECT 1 FROM reports WHERE user_id=? AND local_date=?',id,day);
    return nextDue(now,zone,clock,used?day:null);
  }
  async register(id,chat,p,now) {
    const enabled=p.enabled===1?1:0,due=enabled?nextDue(now,p.timezone,p.report_time):null;
    const language=this.language??(p.language==='en'?'en':'ru');
    await this.batch([this.stmt('INSERT INTO users(user_id,chat_id,daily,price,currency,pack,minutes,timezone,report_time,enabled,next_due_at,language) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',id,chat,...['daily','price','currency','pack','minutes','timezone','report_time'].map(k=>p[k]),enabled,due,language),this.newStreak(id,p.start,p),...(enabled?this.skip(id,p,now):[])]);
    if(this.plan){this.registered={...p,user_id:id,chat_id:chat,enabled,next_due_at:due,language};this.registeredStreak={...p,user_id:id,id:-1,end:null};}
    this.pendingLanguage=false;
  }
  awardStatements(id,streaks,now) {
    const list=[];
    for(const s of streaks) for(const days of milestones) {
      const earned=+new Date(s.start)+days*86400000;
      if(earned<=+new Date(s.end||now)) list.push(this.stmt('INSERT OR IGNORE INTO achievements VALUES (?,?,?)',id,days,stamp(earned)));
    }
    return list;
  }
  async awards(id,now) {
    const streaks=await this.streaks(id);
    await this.batch(this.awardStatements(id,streaks,now));
    const rows=await this.all('SELECT * FROM achievements WHERE user_id=?',id);
    if(this.plan)for(const s of streaks)for(const days of milestones) {
      const earned=+new Date(s.start)+days*86400000;
      if(earned<=+new Date(s.end||now)&&!rows.some(a=>a.days===days))rows.push({user_id:id,days,earned_at:stamp(earned)});
    }
    return rows;
  }
  async change(id,field,value,now) {
    if(![...A.FIELDS,'price','currency'].includes(field)) throw new ValidationError('Неизвестная настройка.');
    const p=await this.user(id);
    if(field==='timezone'&&sameTimezone(p.timezone,value))return;
    const streaks=await this.streaks(id),active=streaks.at(-1);
    const stmts=field==='timezone'?[]:this.awardStatements(id,[active],now);
    if(field==='start') {
      let v=minute(value);
      if(v>minute(now)) throw new ValidationError('Последняя сигарета не может быть в будущем.');
      const previous=streaks.filter(s=>s.end).at(-1)?.end;
      if(previous&&v<minute(previous)) throw new ValidationError('Дата не может быть раньше окончания предыдущей серии.');
      if(previous) v=Math.max(v,+new Date(previous));
      stmts.push(this.stmt('UPDATE streaks SET start=? WHERE id=?',stamp(v),active.id));
    } else if(field==='cost') {
      stmts.push(this.stmt('UPDATE users SET price=?,currency=? WHERE user_id=?',value.price,value.currency,id),this.stmt('UPDATE streaks SET price=?,currency=? WHERE id=?',value.price,value.currency,active.id));
    } else {
      stmts.push(this.stmt(`UPDATE users SET ${field}=? WHERE user_id=?`,value,id));
      if(['daily','pack','minutes'].includes(field)) stmts.push(this.stmt(`UPDATE streaks SET ${field}=? WHERE id=?`,value,active.id));
      if(['report_time','timezone'].includes(field)) {
        const changed={...p,[field]:value};
        const due=p.enabled?await this.nextReportDue(id,changed.timezone,changed.report_time,now):null;
        stmts.push(...(p.enabled?this.skip(id,changed,now):[]),this.stmt('UPDATE users SET next_due_at=? WHERE user_id=?',due,id),this.stmt('DELETE FROM report_retries WHERE user_id=?',id));
        stmts.push(this.stmt("UPDATE reports SET status='cancelled' WHERE user_id=? AND status='retry'",id));
      }
    }
    await this.batch(stmts);
  }
  async lapse(id,streakId,began,last,now,count=null) {
    let b=minute(began),l=minute(last);
    if(l<b||l>minute(now)) throw new ValidationError('Последняя сигарета должна быть не раньше начала срыва и не в будущем.');
    const active=(await this.streaks(id)).at(-1);
    if(active.id!==streakId||active.end) throw new ValidationError('Серия уже изменилась. Открой настройки заново.');
    if(b<minute(active.start)) throw new ValidationError('Начало срыва не может быть раньше начала текущей серии.');
    b=Math.max(b,+new Date(active.start));l=Math.max(l,b);
    await this.batch([...this.awardStatements(id,[active],b),this.stmt('UPDATE streaks SET end=?,lapse_count=? WHERE id=?',stamp(b),count,active.id),this.newStreak(id,stamp(l),await this.user(id))]);
  }
  async clearHistory(id,streakId,now) {
    const rows=await this.streaks(id),active=rows.at(-1);
    if(!active||active.end||active.id!==streakId)return false;
    await this.batch([this.stmt('DELETE FROM streaks WHERE user_id=? AND end IS NOT NULL',id),
      this.stmt('DELETE FROM achievements WHERE user_id=?',id),...this.awardStatements(id,[active],now)]);
    if(this.streakCache?.id===id)this.streakCache={id,rows:[active]};
    return true;
  }
  async changeHistory(id,change,now) {
    const {first,second,updated,following}=validateHistoryChange(await this.streaks(id),change,now);
    const datesChanged=change.kind==='remove'||(following?updated.end!==first.end||following.start!==second.start:updated.start!==first.start);
    if(!datesChanged&&(!following||updated.lapse_count===first.lapse_count))return;
    const statements=[];
    if(change.kind==='remove')statements.push(this.stmt('DELETE FROM streaks WHERE user_id=? AND id=?',id,first.id));
    if(following) {
      statements.push(this.stmt('UPDATE streaks SET end=?,lapse_count=? WHERE user_id=? AND id=?',updated.end,updated.lapse_count,id,first.id),
        this.stmt('UPDATE streaks SET start=? WHERE user_id=? AND id=?',following.start,id,second.id));
    }else statements.push(this.stmt('UPDATE streaks SET start=? WHERE user_id=? AND id=?',updated.start,id,updated.id));
    if(datesChanged) {
      // A final rejection after multiple attempts can still follow an ambiguous send.
      statements.push(this.stmt("UPDATE reports SET milestone=NULL WHERE user_id=? AND status IN ('rejected','blocked') AND attempts=1 AND milestone IS NOT NULL",id));
      statements.push(...this.awardStatements(id,following?[updated,following]:[updated],now));
    }
    await this.batch(statements);
  }
  fsmKey(id,botId) {return '['+[botId,id,id,null,null,'default'].map(v=>JSON.stringify(v)).join(', ')+']';}
  async state(id,botId) {
    if(this.preloaded?.id===id)return this.preloaded.state;
    const row=await this.one('SELECT * FROM fsm WHERE key=?',this.fsmKey(id,botId));
    return row?{state:row.state,...JSON.parse(row.data)}:{};
  }
  async saveState(id,botId,data) {
    const {state,...rest}=data;
    if(!state) return this.run('DELETE FROM fsm WHERE key=?',this.fsmKey(id,botId));
    // Until registration completes, keep language in the existing form JSON only.
    if(this.language!==undefined){if(this.pendingLanguage&&this.language==='en')rest.language='en';else delete rest.language;}
    await this.run('INSERT INTO fsm VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET state=excluded.state,data=excluded.data',this.fsmKey(id,botId),state,JSON.stringify(rest));
  }
  async notifications(id,enabled,now,clock) {
    const p=await this.user(id);
    const report_time=clock??p.report_time;
    const next_due_at=enabled?await this.nextReportDue(id,p.timezone,report_time,now):null;
    await this.batch([this.stmt('UPDATE users SET enabled=?,report_time=?,next_due_at=? WHERE user_id=?',enabled?1:0,report_time,next_due_at,id),this.stmt('DELETE FROM report_retries WHERE user_id=?',id),this.stmt("UPDATE reports SET status='cancelled' WHERE user_id=? AND status='retry'",id),...(enabled?this.skip(id,{...p,report_time},now):[])]);
    return {...p,enabled:enabled?1:0,report_time,next_due_at};
  }
  async deleteAccount(id,botId,subject,now) {
    this.deleting=true;
    await this.batch(['achievements','reports','streaks','report_retries','delivery_outbox','webhook_updates','users'].map(table=>this.stmt(`DELETE FROM ${table} WHERE user_id=?`,id)));
    await this.batch([this.stmt('DELETE FROM fsm WHERE key=?',this.fsmKey(id,botId)),this.stmt('DELETE FROM rate_limits WHERE subject=?',subject),this.stmt('INSERT INTO deleted_accounts VALUES (?,?) ON CONFLICT(subject) DO UPDATE SET deleted_at=excluded.deleted_at',subject,Math.floor(now/1000))]);
  }
  async claim(id,day,now) {
    return (await this.run("INSERT INTO reports(user_id,local_date,status,created_at) VALUES (?,?,'reserved',?) ON CONFLICT(user_id,local_date) DO UPDATE SET status='reserved',created_at=excluded.created_at WHERE reports.status='retry'",id,day,stamp(now))).meta.changes===1;
  }
}
