import {createHash,randomUUID} from 'node:crypto';

const retry=[30_000,120_000,600_000,1_800_000];
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const validHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const validTime=value=>Number.isSafeInteger(value)&&value>=0;

// Destinations come exclusively from local configuration, never from a task.
// Rotating a secret also invalidates queued messages for the old destination.
function credentials({url,token=''}={}){
  let endpoint;
  try{endpoint=new URL(url);}catch{}
  if(typeof url!=='string'||url.length>4096||endpoint?.protocol!=='https:'||
     endpoint.username||endpoint.password||endpoint.hash||
     typeof token!=='string'||!/^[!-~]{0,4096}$/.test(token))throw Error('Watch Webhook 配置无效');
  return {url:endpoint.href,token};
}
export function channelId(config){return digest(credentials(config));}

// This store belongs to Watch, not to the scheduler. Retain the deduplication
// key after delivery. Never persist URLs, headers, response bodies or errors.
export function setup(db){
  db.exec(`CREATE TABLE IF NOT EXISTS outbox (
    id TEXT PRIMARY KEY, run_id TEXT NOT NULL, channel TEXT NOT NULL, payload TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0,
    due INTEGER NOT NULL, lease TEXT);
    CREATE INDEX IF NOT EXISTS watch_due ON outbox(state,due);
    CREATE INDEX IF NOT EXISTS watch_delivery ON outbox(run_id);`);
}

// Rebuild on both sides of the queue. Never forward task/snapshot strings.
function metadata({code,member,at,mode,phase,lead}){
  if(typeof code!=='string'||!/^(?:W0[1-9]|W1[0-2]|test)$/.test(code)||!validTime(at))
    throw Error('未知的 Watch 事件');
  const body={code,at};
  if(typeof member==='string'&&/^M[1-8]$/.test(member))body.member=member;
  if(['solo','native','homogeneous','federated'].includes(mode))body.mode=mode;
  if(['plan','work','test','review','decision','done','observe'].includes(phase))body.phase=phase;
  if(['codex','deepseek','antigravity','workbuddy','claude','kimi','opencode','local'].includes(lead))body.lead=lead;
  return body;
}

export function enqueue(db,event,now=Date.now()){
  const {id,runId,channel}=event;
  if(!validHash(channel)||!validTime(now)||typeof id!=='string'||!id||typeof runId!=='string'||!runId)
    throw Error('缺少 Watch 通知标识');
  const payload=JSON.stringify(metadata(event));
  return db.prepare(`INSERT OR IGNORE INTO outbox(id,run_id,channel,payload,due)
    VALUES(?,?,?,?,?)`).run(digest([runId,id]),runId,channel,payload,now).changes>0;
}

export function delivery(db,runId){
  const status=db.prepare('SELECT state FROM outbox WHERE run_id=? ORDER BY rowid DESC LIMIT 1').get(runId)?.state;
  return ['queued','accepted','failed'].includes(status)?status:undefined;
}
export function hasPending(db){
  return !!db.prepare("SELECT 1 FROM outbox WHERE state='queued' LIMIT 1").get();
}
export function cancel(db,runId){
  db.prepare("UPDATE outbox SET state='cancelled',lease=NULL WHERE run_id=? AND state='queued'").run(runId);
}

// Do not flood the phone with already resolved issues after reconnecting.
export function reconcile(db,runId,incidents){
  const rows=db.prepare("SELECT id,payload FROM outbox WHERE run_id=? AND state='queued'").all(runId);
  for(const row of rows){
    const {code,member,at}=JSON.parse(row.payload);
    if(!incidents.some(i=>i.open&&i.code===code&&i.member===member&&i.at===at))
      db.prepare("UPDATE outbox SET state='cancelled',lease=NULL WHERE id=? AND state='queued'").run(row.id);
  }
}

async function send(row,{url,token},request){
  if(!validHash(row.id))return 'failed';
  let payload;
  try{payload=metadata(JSON.parse(row.payload));}catch{return 'failed';}
  const run=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(row.run_id)?
    row.run_id.slice(0,8):digest(row.run_id).slice(0,8);
  const headers={'Content-Type':'application/json','Idempotency-Key':row.id};
  if(token)headers.Authorization='Bearer '+token;
  try{
    const response=await request(url,{
      method:'POST',headers,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(5000),
      body:JSON.stringify({id:row.id,run,...payload})
    });
    response.body?.cancel().catch(()=>{});
    const status=response.status;
    if(status>=200&&status<300)return 'accepted';
    if(status<500&&![408,425,429].includes(status))return 'failed';
  }catch{/* Network failure, timeout or unknown delivery. Never log the request. */}
  return 'queued';
}

export async function drain(db,{url,token,now=Date.now(),fetch:request=globalThis.fetch}){
  const config=credentials({url,token}),channel=digest(config);
  db.prepare("UPDATE outbox SET state='failed',lease=NULL WHERE state='queued' AND channel<>?").run(channel);
  // Atomically lease a small batch. If a worker crashes, retry with the same
  // Idempotency-Key. A receiver without idempotency may see a duplicate.
  const lease=randomUUID();
  const batch=db.prepare(`UPDATE outbox SET due=?,lease=?,attempts=attempts+1 WHERE id IN
    (SELECT id FROM outbox WHERE state='queued' AND channel=? AND due<=? ORDER BY due,rowid LIMIT 4)
    RETURNING id,run_id,payload,attempts`).all(now+30_000,lease,channel,now);
  await Promise.all(batch.map(async row=>{
    let status=row.attempts>retry.length+1?'failed':await send(row,config,request);
    const delay=retry[row.attempts-1];
    if(status==='queued'&&!delay)status='failed';
    db.prepare('UPDATE outbox SET state=?,due=?,lease=NULL WHERE id=? AND lease=?')
      .run(status,now+(delay||0),row.id,lease);
  }));
}
