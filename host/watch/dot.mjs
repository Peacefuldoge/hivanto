import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash} from 'node:crypto';
import {basename,dirname,join} from 'node:path';
import {lstatSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';
import {allows,presets} from './preferences.mjs';
import {watchDirectory} from './pulse.mjs';

// One opaque local handle per execution. No listening socket, task database
// connection, provider discovery, external destination or subscription mutation
// on the Dot read path.
const valid=/^([a-f0-9]{64})-([a-f0-9]{32})$/;
const denied=()=>failure('DOT_DENIED','Dot 摘要不可用，请核对订阅编号、项目、授权和到期时间。旧版授权请在原工作台重新开放。');
const hash=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,20);
const ttl=24*60*60*1000;
export function setupDot(db){
  db.exec(`CREATE TABLE IF NOT EXISTS dot_grants(
    id TEXT PRIMARY KEY REFERENCES subscriptions(id) ON DELETE CASCADE,
    feed TEXT NOT NULL UNIQUE, execution TEXT NOT NULL, granted INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS dot_confirmations(
      id TEXT PRIMARY KEY REFERENCES dot_grants(id) ON DELETE CASCADE, feed TEXT NOT NULL, stage TEXT NOT NULL)`);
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
  return '请在我已连接的电脑上用 hivantoji-watch-dot 本地技能读取这一个批次。未安装技能或出现 DOT_ACCESS、DOT_BUSY、DOT_DATA 时，仅在已明确对应项目时委派本机该项目的新 Codex 会话，用同一编号仅调用一次 swarm_dot_read。工具缺失时提示升级至 1.9.2 并重开会话。不知道项目时先询问。DOT_DENIED 时立即停止。订阅编号 '+feed+
    ' 。首次读取请确认状态和 event 末六位（静默除外），能读取再尝试每 5 分钟检查一次，最长 24 小时。若该间隔不可用，先告诉我支持的频率，确认实际保存的计划。'+
    '只在 notify 为 true 且事件编号 event 与上次提醒不同时在 ChatGPT 中提醒我，附事件代码和 event 末六位，不要推断手机送达。正常或静默时不要发消息。'+
    '收到 finished 后停止检查。若授权失效或本机持续无法连接，告知我一次并停止。禁止改动项目、调度任务或转发到第三方。';
}

// Operator reports only. A read-only Dot cannot acknowledge delivery.
export function confirmDot(db,row,feed,stage){
  if(!row||!feed||dotInfo(db,row,true)?.feed!==feed||!['unknown','read','sent','mobile'].includes(stage))
    throw Error('请核对当前批次的 Dot 授权和确认状态');
  db.prepare('INSERT OR REPLACE INTO dot_confirmations(id,feed,stage) VALUES(?,?,?)').run(row.id,feed,stage);
}

export function dotInfo(db,row,details=false){
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='dot_grants'").get())return;
  const grant=db.prepare('SELECT feed,granted FROM dot_grants WHERE id=? AND execution=?').get(row.id,row.execution);
  if(!grant||!valid.test(grant.feed)||Date.now()-grant.granted>=ttl)return;
  const result={enabled:true};
  if(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='dot_confirmations'").get()){
    const stage=db.prepare('SELECT stage FROM dot_confirmations WHERE id=? AND feed=?').get(row.id,grant.feed)?.stage;
    if(['read','sent','mobile'].includes(stage))result.confirmation=stage;
  }
  return details?{...result,feed:grant.feed,prompt:prompt(grant.feed),expiresAt:grant.granted+ttl}:result;
}

// Rebuild from a narrow list even if a newer Watch writes additional fields.
function counters(raw={}){
  const summary={};
  for(const [key,options] of Object.entries({
    mode:['native','solo','homogeneous','federated'],
    lead:['codex','antigravity','deepseek','workbuddy','claude','kimi','opencode','local'],
    phase:['plan','observe','work','test','review','decision','done','summary','discuss','report']
  }))if(options.includes(raw[key]))summary[key]=raw[key];
  for(const key of ['members','active','pending','waiting','committed','checks','pendingMessages'])
    if(Number.isSafeInteger(raw[key])&&raw[key]>=0)summary[key]=raw[key];
  for(const key of ['partial','testsPassed','approved'])
    if(typeof raw[key]==='boolean')summary[key]=raw[key];
  return summary;
}

function summary(feed,row,now){
  if(!row||!Number.isSafeInteger(row.granted)||now>=row.granted+ttl||!Number.isSafeInteger(row.checked))
    throw denied();
  const base={checkedAt:row.checked,finished:!row.active};
  if(row.muted)return {...base,health:'muted',notify:false};
  const snapshot=row.snapshot;
  const stale=row.active&&now-row.checked>45000;
  const health=stale||!['normal','attention','decision','paused','offline','done'].includes(snapshot.health)?
    'offline':snapshot.health;
  const incidents=stale?[]:issues(snapshot);
  const relevant=incidents.filter(i=>allows(snapshot.policy,i.code));
  const event=hash([feed,health,relevant,base.finished]);
  const notify=health!=='normal'&&(relevant.length>0||
    (health==='offline'&&allows(snapshot.policy,'W11'))||
    (health==='paused'&&allows(snapshot.policy,'pause')));
  return {...base,health,event,notify,incidents,
    ...(!stale?{progress:counters(snapshot.digest)}:{})};
}

function issues(snapshot){
  return snapshot.incidents.filter(i=>(i.open||i.code==='W01')&&
    typeof i.code==='string'&&/^W(?:0[1-9]|1[0-2])$/.test(i.code)&&Number.isSafeInteger(i.at))
    .slice(0,8).map(i=>({code:i.code,at:i.at,...(typeof i.member==='string'&&/^M[1-8]$/.test(i.member)?{member:i.member}:{})}));
}

function failure(code,message){
  return Object.assign(Error(code+' · '+message),{code});
}
function classify(e){
  if(e.code?.startsWith('DOT_'))return e;
  if([5,6].includes(e.errcode&255))return failure('DOT_BUSY','Watch 数据库暂时繁忙');
  if((e.errcode&255)===14||['EPERM','EACCES','EROFS'].includes(e.code))
    return failure('DOT_ACCESS','当前环境无法读取本地摘要，请核对本机读取权限');
  if(e.code==='ENOENT')return denied();
  return failure('DOT_DATA','本地摘要损坏或版本不兼容，请刷新 Watch 并检查客户端版本');
}

function location(feed,root){
  const match=typeof feed==='string'&&valid.exec(feed);
  if(!match||(root&&match[1]!==basename(watchDirectory(root))))throw denied();
  const dir=join(dirname(watchDirectory('')),match[1]);
  if(!lstatSync(dir).isDirectory())throw denied();
  return dir;
}

// Scoped MCP fallback uses the authoritative database, never the task store.
export function readFeed(feed,now=Date.now(),root){
  let db;
  try{
    const path=join(location(feed,root),'watch.sqlite');
    if(!lstatSync(path).isFile())throw denied();
    db=new DatabaseSync(path,{readOnly:true});
    db.exec('PRAGMA busy_timeout=750; PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
    const row=db.prepare(`SELECT s.active,s.muted,s.checked,s.snapshot,g.granted
      FROM dot_grants g JOIN subscriptions s ON g.id=s.id AND g.execution=s.execution
      WHERE g.feed=?`).get(feed);
    if(row)row.snapshot=JSON.parse(row.snapshot);
    return summary(feed,row,now);
  }catch(e){throw classify(e);}
  finally{db?.close();}
}

const snapshotPath=feed=>join(location(feed),'dot-'+createHash('sha256').update(feed).digest('hex')+'.json');
export function discard(feed){
  try{unlinkSync(snapshotPath(feed));}
  catch(e){if(e.code!=='ENOENT')throw classify(e);}
}

// Publish only a per-grant allowlist. No run IDs, secret handle or raw incident text.
// The caller holds the Watch write lock, so an old poll cannot republish after revoke.
export function publish(grant,row){
  const {granted,feed}=grant;
  if(Date.now()>=granted+ttl)return discard(feed);
  const file=snapshotPath(feed),tmp=file+'.'+randomBytes(12).toString('hex');
  const data={key:hash(feed),granted,checked:row.checked,active:!!row.active,muted:!!row.muted};
  if(!row.muted){
    const s=JSON.parse(row.snapshot);
    data.snapshot={health:['normal','attention','decision','paused','offline','done'].includes(s.health)?s.health:'offline',
      policy:presets.includes(s.policy)?s.policy:'all',digest:counters(s.digest),
      incidents:issues(s).map(i=>({...i,open:true}))};
  }
  try{
    writeFileSync(tmp,JSON.stringify(data),{flag:'wx',mode:0o600});
    renameSync(tmp,file);
  }finally{try{unlinkSync(tmp);}catch{}}
}

// The installed skill needs only a regular file read, even on Windows with WAL.
export function readLocal(feed,now=Date.now()){
  try{
    const file=snapshotPath(feed);
    const stat=lstatSync(file);
    if(!stat.isFile()||stat.size>16384)throw failure('DOT_DATA','本地摘要格式无效');
    const row=JSON.parse(readFileSync(file,'utf8'));
    if(row.key!==hash(feed))throw denied();
    if(typeof row.active!=='boolean'||typeof row.muted!=='boolean')throw failure('DOT_DATA','本地摘要格式无效');
    return summary(feed,row,now);
  }catch(e){throw classify(e);}
}
