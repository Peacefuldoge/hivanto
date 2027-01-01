import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,writeFileSync,readFileSync,lstatSync,unlinkSync,realpathSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fork} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {bindWatchChoice,watchDisabled,rememberWatch,forgetPendingWatch,manualWatchChoice} from './conversations.mjs';
import {colorWatch} from './colors.mjs';
import {readTask} from '../desktop-history.mjs';
import {marker,watchDirectory} from './pulse.mjs';
import {dotInfo,share,setupDot,publish,discard,confirmDot} from './dot.mjs';
import {digest} from './digest.mjs';
import {allows,presets,allowsBunnyNotice} from './preferences.mjs';
import {evaluate} from './rules.mjs';
import {setup,enqueue,delivery,cancel,reconcile,channelId,hasPending,drain} from './notify.mjs';

const path=root=>join(watchDirectory(root),'watch.sqlite');
const fetchRow=(db,id)=>db.prepare('SELECT * FROM subscriptions WHERE id=?').get(id);
const interval=10000;
export function webhook(){
  const file=join(dirname(watchDirectory('')),'webhook.json');
  try{
    const {url,token}=JSON.parse(readFileSync(file,'utf8'));
    channelId({url,token});
    return {url,token};
  }catch{throw Error('请在 Hivantoji 用户目录的 watch/webhook.json 配置 HTTPS 通知');}
}

export function connect(root){
  mkdirSync(watchDirectory(root),{recursive:true,mode:0o700});
  const db=new DatabaseSync(path(root));
  try{
    db.exec(`PRAGMA busy_timeout=1500; PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS bunny_colors(chat TEXT PRIMARY KEY,tint TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS subscriptions (
        id TEXT PRIMARY KEY, source TEXT NOT NULL, execution TEXT, channel TEXT,
        active INTEGER NOT NULL, muted INTEGER NOT NULL, checked INTEGER NOT NULL,
        next INTEGER NOT NULL, snapshot TEXT NOT NULL);`);
    setup(db);
    setupDot(db);
    return db;
  }catch(error){db.close();throw error;}
}

function project(db,row,now=Date.now(),details=false){
  if(!row)return;
  const {health,incidents,policy,tint}=JSON.parse(row.snapshot);
  const dot=dotInfo(db,row,details);
  const watch={enabled:true,tint,alerts:policy||'all',...(dot?{dot}:{}),health:row.active&&now-row.checked>45000?'offline':health,
    checkedAt:row.checked,muted:!!row.muted,active:!!row.active,incidents,
    ...(row.channel?{delivery:delivery(db,row.id)}:{})};
  watch.bunnyNotice=allowsBunnyNotice(watch);
  return watch;
}

// No creation or recovery on the read path. Watch faults cannot fail a panel refresh.
export function watchSnapshot(root,id,execution,details=false){
  if(!root||!id||!existsSync(path(root)))return;
  let db;
  try{
    db=new DatabaseSync(path(root),{readOnly:true});
    const row=fetchRow(db,id);
    if(execution&&row?.execution!==execution)return;
    return project(db,row,Date.now(),details);
  }catch{return {enabled:true,health:'offline',incidents:[],checkedAt:0};}
  finally{db?.close();}
}

function transaction(db,id,fn){
  const grant=()=>db.prepare('SELECT feed,granted FROM dot_grants WHERE id=?').get(id);
  db.exec('BEGIN IMMEDIATE');
  let value,after;
  try{
    const before=grant();
    const wasMuted=before&&fetchRow(db,id)?.muted;
    value=fn();
    after=grant();
    // Invalidate before commit. A failed removal must never report a successful revoke.
    if(before&&before.feed!==after?.feed)discard(before.feed);
    else if(before&&!wasMuted&&fetchRow(db,id)?.muted){
      // Replace sensitive fields with a muted projection without a missing-file gap.
      publish(before,fetchRow(db,id));
      after=null;
    }
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
  if(after){
    // Never publish uncommitted data. Re-read under the writer lock in case a
    // competing stop, mute or resume won the gap between transactions.
    db.exec('BEGIN IMMEDIATE');
    try{
      const current=grant();
      if(current)publish(current,fetchRow(db,id));
    }catch(e){
      if(value?.dot?.feed)throw Error('DOT_ACCESS · 无法更新本地快照，请检查写入权限或使用同项目 MCP');
      // A failed export cannot block Watch. Older snapshots become offline.
    }finally{db.exec('COMMIT');}
  }
  return value;
}

function clearPulse(root,execution){
  if(execution)try{unlinkSync(marker(root,execution));}catch{}
}

function record(db,root,row,state,now){
  const {run}=state;
  const previous=JSON.parse(row.snapshot);
  const active=run.status==='running';
  const execution=run.executionId||null;
  const reset=row.execution!==execution;
  let heartbeatAt;
  if(active&&execution){
    const pulse=marker(root,execution);
    if(!existsSync(pulse))writeFileSync(pulse,'',{flag:'wx',mode:0o600});
    heartbeatAt=Math.trunc(lstatSync(pulse).mtimeMs);
  }
  const {alerts,...snapshot}=evaluate(state,reset?null:previous,now,{heartbeatAt});
  colorWatch(db,run,snapshot,reset?null:previous);
  snapshot.digest=digest(state);
  snapshot.policy=reset?'all':previous?.policy||'all';
  if(reset||!active)cancel(db,row.id);
  else reconcile(db,row.id,snapshot.incidents);
  if(row.channel&&!row.muted){
    for(const alert of alerts.filter(a=>allows(snapshot.policy,a.code)))enqueue(db,{...alert,runId:row.id,id:randomUUID(),
      channel:row.channel,mode:run.mode,phase:state.phase,lead:state.lead||state.plan?.team?.[0]?.id},now);
  }
  db.prepare('UPDATE subscriptions SET checked=?,next=?,active=?,execution=?,snapshot=? WHERE id=?')
    .run(now,now+interval,Number(active),execution,JSON.stringify(snapshot),row.id);
  if(!active||reset)clearPulse(root,row.execution);
}

// Read without the scheduler's owner lock. Recheck subscription under a short
// transaction so an in-flight poll cannot undo a concurrent stop or mute.
export function poll(db,root,now=Date.now()){
  for(const {id,source} of db.prepare('SELECT id,source FROM subscriptions WHERE active AND next<=?').all(now)){
    try{sample(db,root,id,source,now);}
    catch{
      // One unreadable marker or malformed run must not starve other projects' notifications.
      db.prepare('UPDATE subscriptions SET next=? WHERE id=?').run(now+interval,id);
    }
  }
}

function sample(db,root,id,source,now){
    const state=readTask(source,root,id);
    transaction(db,id,()=>{
      const row=fetchRow(db,id);
      if(!row?.active||row.source!==source||row.next>now)return;
      if(state&&row.execution!==(state.run.executionId||null)){
        // Consent ends at a new execution, even if a rapid resume hid the pause.
        cancel(db,id);
        clearPulse(root,row.execution);
        db.prepare('DELETE FROM subscriptions WHERE id=?').run(id);
      }else if(state)record(db,root,row,state,now);
      else{
        // A busy or missing SQLite file is not evidence of a failed task.
        db.prepare('UPDATE subscriptions SET next=? WHERE id=?').run(now+interval,id);
      }
    });
}

export async function tick(db,root,now=Date.now()){
  poll(db,root,now);
  if(hasPending(db)){
    let config;
    try{config=webhook();}catch{db.exec("UPDATE outbox SET state='failed' WHERE state='queued'");}
    if(config)await drain(db,config);
  }
  return !!db.prepare('SELECT 1 FROM subscriptions WHERE active LIMIT 1').get()||hasPending(db);
}

function wake(root){
  return new Promise((resolve,reject)=>{
    const proc=fork(fileURLToPath(new URL('./worker.mjs',import.meta.url)),[root],{
      detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]});
    let ready=false;
    function settle(ok){
      if(ready)return;
      ready=true;clearTimeout(timer);
      if(proc.connected)proc.disconnect();
      proc.unref();
      if(ok)resolve();else reject(Error('监控未启动，请重新开启 Watch'));
    }
    const timer=setTimeout(()=>settle(false),6000);
    proc.once('message',m=>settle(m==='ready'));
    proc.once('error',()=>settle(false));
    proc.once('exit',()=>settle(false));
  });
}

// A manual subscription is visible immediately, even before identification.
export function watchForRun(root,run,details=false){
  const snapshot=watchSnapshot(root,run?.id,run?.executionId,details);
  if(!snapshot&&run?.status==='running'&&!run.sessionId&&run.watchPendingUntil){
    const pending={enabled:false,active:false,health:'waiting',manual:true};
    try{
      if(manualWatchChoice(run.id))return {enabled:false,active:false,health:'off',manualOff:true};
    }catch{/* Keep manual controls available. */}
    return pending;
  }
  return snapshot;
}

// One observer per newly launched batch. Never re-subscribe on later saves,
// including after a user has stopped Watch. Recovery and resume bypass this hook.
export function watchNewBatch(source,save,enabled){
  if(!source||source===':memory:')return save;
  let started=false,finished=false;
  return state=>{
    save(state);
    const {root,run}=state;
    if(!root||!run.executionId||finished)return;
    if(!started){
      started=true;
      if(run.status!=='running')return;
      try{
        if(run.watchPendingUntil&&!run.sessionId&&enabled===undefined)return;
        if(enabled===false||(enabled!==true&&watchDisabled(run))){
          if(enabled===false)rememberWatch(run,false);
          return;
        }
      }catch{
        finished=true;
        console.error('无法读取或保存对话监控偏好，本批次未自动监控');
        return;
      }
      // Register immediately but skip forking for jobs that finish in this turn.
      const launch=async()=>{
        await new Promise(resolve=>setImmediate(resolve));
        if(!finished)await wake(root);
      };
      control(root,source,run.id,'start',{launch,automatic:enabled!==true}).catch(()=>console.error('本机监控未启动，可在工作台重新开启'));
    }else if(run.status!=='running'){
      finished=true;
      try{forgetPendingWatch(run);}catch{/* Preference cleanup must not block completion. */}
      if(!existsSync(path(root)))return;
      // Don't leave short jobs looking active until the next 10s poll.
      let db;
      try{
        db=connect(root);
        transaction(db,run.id,()=>{
          const row=fetchRow(db,run.id);
          if(row?.active&&row.execution===run.executionId&&row.source===realpathSync.native(source))
            record(db,root,row,state,Date.now());
        });
      }catch{/* The independent worker can still read the final checkpoint. */}
      finally{db?.close();}
    }
  };
}

// Only the original discovery callback may start a newly identified execution.
export async function bindBatchWatch(root,source,run,{pending=false}={}){
  if(pending){
    const current=readTask(source,root,run.id)?.run;
    if(!current?.sessionId||current.sessionId!==run.sessionId||current.executionId!==run.executionId)return;
    if(current.status!=='running'||manualWatchChoice(current.id))return;
    if(bindWatchChoice(current))await control(root,source,run.id,'start',{automatic:true});
    return;
  }
  const enabled=bindWatchChoice(run);
  if(!watchSnapshot(root,run.id,run.executionId)?.enabled)return;
  if(!enabled)return control(root,source,run.id,'stop',{automatic:true});
  const db=connect(root);
  try{
    transaction(db,run.id,()=>{
      const row=fetchRow(db,run.id);
      if(!row||row.execution!==(run.executionId||null)||row.source!==realpathSync.native(source))return;
      const snapshot=JSON.parse(row.snapshot);
      colorWatch(db,run,snapshot,{...snapshot});
      db.prepare('UPDATE subscriptions SET snapshot=? WHERE id=?').run(JSON.stringify(snapshot),run.id);
    });
  }finally{db.close();}
}

export async function control(root,source,id,action,{automatic=false,notify=false,launch=wake,alerts,confirmation,feed}={}){
  if(!root||!id)throw Error('请选择授权项目中的批次');
  if(action==='status'||action==='incidents'){
    const run=readTask(source,root,id)?.run;
    return (run?watchForRun(root,run):watchSnapshot(root,id))??{enabled:false};
  }
  if(!['start','stop','mute','unmute','dot-enable','dot-disable','alerts','dot-confirm'].includes(action))throw Error('未知的 Watch 操作');
  const channel=notify?channelId(webhook()):null;
  const state=['start','dot-enable'].includes(action)&&readTask(source,root,id);
  if(action==='start'&&state?.run?.status!=='running')throw Error('只能监控本项目正在运行的批次');
  const db=connect(root);
  try{
    const result=transaction(db,id,()=>{
      const row=fetchRow(db,id);
      if(action==='start'){
        const file=realpathSync.native(source);
        if(row&&row.source!==file)throw Error('批次来源不匹配');
        if(!row||!row.active||row.execution!==(state.run.executionId||null)){
          cancel(db,id);
          clearPulse(root,row?.execution);
          db.prepare("INSERT OR REPLACE INTO subscriptions VALUES(?,?,NULL,?,1,0,0,0,'null')").run(id,file,channel);
        }else{
          if(channel&&row.channel!==channel)cancel(db,id);
          db.prepare('UPDATE subscriptions SET active=1,channel=coalesce(?,channel) WHERE id=?').run(channel,id);
        }
        record(db,root,fetchRow(db,id),state,Date.now());
        if(!automatic)rememberWatch(state.run,true);
      }else if(action==='dot-confirm'){
        confirmDot(db,row,feed,confirmation);
      }else if(action==='alerts'){
        if(!row||!presets.includes(alerts))throw Error('请选择有效的 Watch 通知条件');
        const snapshot=JSON.parse(row.snapshot);
        snapshot.policy=alerts;
        db.prepare('UPDATE subscriptions SET snapshot=? WHERE id=?').run(JSON.stringify(snapshot),id);
        for(const item of db.prepare("SELECT id,payload FROM outbox WHERE run_id=? AND state='queued'").all(id)){
          if(!allows(alerts,JSON.parse(item.payload).code))
            db.prepare("UPDATE outbox SET state='cancelled',lease=NULL WHERE id=?").run(item.id);
        }
      }else if(action==='dot-enable'||action==='dot-disable'){
        if(action==='dot-enable'&&(!row||state?.run?.status!=='running'||row.execution!==state.run.executionId||
            row.source!==realpathSync.native(source)))throw Error('请先为当前运行中的批次开启 Watch');
        share(db,root,row,action==='dot-enable');
      }else if(action==='stop'){
        const task=!automatic&&readTask(source||row?.source,root,id);
        if(task)rememberWatch(task.run,false);
        cancel(db,id);
        db.prepare('DELETE FROM subscriptions WHERE id=?').run(id);
        clearPulse(root,row?.execution);
        return {enabled:false};
      }else{
        if(!row)throw Error('请先开启 Watch');
        if(action==='mute')cancel(db,id);
        db.prepare('UPDATE subscriptions SET muted=? WHERE id=?').run(Number(action==='mute'),id);
      }
      return project(db,fetchRow(db,id),Date.now(),action==='dot-enable');
    });
    if(action==='start'){
      try{await launch(root);}
      catch(error){
        transaction(db,id,()=>{
          const row=fetchRow(db,id);
          if(row?.checked!==result.checkedAt)return;
          cancel(db,id);
          db.prepare('DELETE FROM subscriptions WHERE id=?').run(id);
          clearPulse(root,row.execution);
        });
        throw error;
      }
    }
    return result;
  }finally{db.close();}
}

export function list(root,executions){
  if(!existsSync(path(root)))return [];
  const db=new DatabaseSync(path(root),{readOnly:true});
  try{return db.prepare('SELECT * FROM subscriptions ORDER BY checked DESC').all()
    .filter(row=>!executions||executions.has(row.id)&&(executions.get(row.id)??null)===row.execution)
    .map(row=>({id:row.id,...project(db,row)}));}
  finally{db.close();}
}
