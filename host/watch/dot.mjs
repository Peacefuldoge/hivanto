import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash} from 'node:crypto';
import {basename,dirname,join} from 'node:path';
import {lstatSync} from 'node:fs';
import {allows} from './preferences.mjs';
import {watchDirectory} from './pulse.mjs';

// One opaque local handle per execution. No listening socket, task database
// connection, provider discovery, external destination or subscription mutation
// on the Dot read path.
const valid=/^([a-f0-9]{64})-([a-f0-9]{32})$/;
const denied=()=>Error('Dot 摘要不可用，授权可能已撤销或到期。请在原工作台核对。');
const hash=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,20);
const ttl=24*60*60*1000;
export function setupDot(db){
  db.exec(`CREATE TABLE IF NOT EXISTS dot_grants(
    id TEXT PRIMARY KEY REFERENCES subscriptions(id) ON DELETE CASCADE,
    feed TEXT NOT NULL UNIQUE, execution TEXT NOT NULL, granted INTEGER NOT NULL)`);
}

export function share(db,root,row,enable,now=Date.now()){
  if(!row)throw Error('请先开启 Watch');
  if(!enable){
    db.prepare('DELETE FROM dot_grants WHERE id=?').run(row.id);
    return;
  }
  if(!row.active||!row.execution||now-row.checked>45000)
    throw Error('请先为当前执行开启 Watch 并核实本机连接');
  const feed=basename(watchDirectory(root))+'-'+randomBytes(16).toString('hex');
  db.prepare(`INSERT INTO dot_grants VALUES(?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET feed=excluded.feed, execution=excluded.execution, granted=excluded.granted
    WHERE dot_grants.execution!=excluded.execution OR dot_grants.granted<=?`)
    .run(row.id,feed,row.execution,now,now-ttl);
}

function prompt(feed){
  return '请在我已连接的电脑上用 hivanto-watch-dot 本地技能读取这一个批次。若未安装技能，请委派已连接电脑上对应项目的 Codex，仅调用 swarm_dot_read。订阅编号 '+feed+
    ' 。先核对能否读取，能读取再尝试每 5 分钟检查一次，最长 24 小时。若该间隔不可用，先告诉我支持的频率，确认实际保存的计划。'+
    '只在 notify 为 true 且事件编号 event 与上次提醒不同时在 ChatGPT 中提醒我。正常或静默时不要发消息。'+
    '收到 finished 后停止检查。若授权失效或本机持续无法连接，告知我一次并停止。禁止改动项目、调度任务或转发到第三方。';
}

export function dotInfo(db,row,details=false){
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='dot_grants'").get())return;
  const grant=db.prepare('SELECT feed,granted FROM dot_grants WHERE id=? AND execution=?').get(row.id,row.execution);
  if(!grant||!valid.test(grant.feed)||Date.now()-grant.granted>=ttl)return;
  return details?{enabled:true,feed:grant.feed,prompt:prompt(grant.feed),expiresAt:grant.granted+ttl}:{enabled:true};
}

// Rebuild from a narrow list even if a newer Watch writes additional fields.
function counters(raw={}){
  const summary={};
  for(const [key,options] of Object.entries({
    mode:['native','solo','homogeneous','federated'],
    lead:['codex','antigravity','deepseek','local'],
    phase:['plan','observe','work','test','review','decision','done','summary','discuss','report']
  }))if(options.includes(raw[key]))summary[key]=raw[key];
  for(const key of ['members','active','pending','waiting','committed','checks','pendingMessages'])
    if(Number.isSafeInteger(raw[key])&&raw[key]>=0)summary[key]=raw[key];
  for(const key of ['partial','testsPassed','approved'])
    if(typeof raw[key]==='boolean')summary[key]=raw[key];
  return summary;
}

export function readFeed(feed,now=Date.now(),root){
  const match=typeof feed==='string'&&valid.exec(feed);
  if(!match||(root&&match[1]!==basename(watchDirectory(root))))throw denied();
  const dir=join(dirname(watchDirectory('')),match[1]);
  const path=join(dir,'watch.sqlite');
  let db;
  try{
    if(!lstatSync(dir).isDirectory()||!lstatSync(path).isFile())throw denied();
    db=new DatabaseSync(path,{readOnly:true});
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
    const row=db.prepare(`SELECT s.active,s.muted,s.checked,s.snapshot,g.granted
      FROM dot_grants g JOIN subscriptions s ON g.id=s.id AND g.execution=s.execution
      WHERE g.feed=?`).get(feed);
    if(!row||!Number.isSafeInteger(row.granted)||now>=row.granted+ttl||!Number.isSafeInteger(row.checked))
      throw denied();
    const base={checkedAt:row.checked,finished:!row.active};
    if(row.muted)return {...base,health:'muted',notify:false};
    const snapshot=JSON.parse(row.snapshot);
    const stale=row.active&&now-row.checked>45000;
    const health=stale||!['normal','attention','decision','paused','offline','done'].includes(snapshot.health)?
      'offline':snapshot.health;
    const incidents=stale?[]:snapshot.incidents.filter(i=>(i.open||i.code==='W01')&&
      typeof i.code==='string'&&/^W(?:0[1-9]|1[0-2])$/.test(i.code)&&Number.isSafeInteger(i.at))
      .slice(0,8).map(i=>({code:i.code,at:i.at,...(typeof i.member==='string'&&/^M[1-8]$/.test(i.member)?{member:i.member}:{})}));
    // Filtering affects reminders, never the user's on-demand view.
    const relevant=incidents.filter(i=>allows(snapshot.policy,i.code));
    const event=hash([feed,health,relevant,base.finished]);
    const notify=health!=='normal'&&(relevant.length>0||
      (health==='offline'&&allows(snapshot.policy,'W11'))||
      (health==='paused'&&allows(snapshot.policy,'pause')));
    return {...base,health,event,notify,incidents,
      ...(!stale?{progress:counters(snapshot.digest)}:{})};
  }catch{throw denied();}
  finally{db?.close();}
}
