import {DatabaseSync} from 'node:sqlite';
import {readdirSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {aggregate,isWorkspaceSession,sessionFields,sessionColumns,projectId} from './sessions.mjs';
import {labels} from './modes.mjs';

const token=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const sources=['deepseek','antigravity','codex','workbuddy','claude','kimi','opencode'];
const condition="json_valid(data) AND json_extract(data,'$.root')=? AND json_extract(data,'$.run.id')=id";

function query(file,fn){
  let db;
  try{
    if(!lstatSync(file).isFile())return;
    db=new DatabaseSync(file,{readOnly:true});
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
    return fn(db);
  }catch{/* A busy, old or missing store does not block the current dashboard. */}
  finally{db?.close();}
}

// Internal only: the caller resolves the file, never accept a filename from a client.
export function readTask(file,root,id){
  if(!root||typeof id!=='string'||!token.test(id))return;
  return query(file,db=>{
    const row=db.prepare('SELECT data FROM tasks WHERE '+condition+' AND id=?').get(root,id);
    if(row)return JSON.parse(row.data);
  });
}

// Never include a chat's goal, credentials, execution handle or transcript in
// the overview. Only the local user's own workspace tasks have public titles.
function summaries(file,root,local=false){
  return query(file,db=>db.prepare(`SELECT id,${sessionColumns},
    json_extract(data,'$.run.start') AS start,
    json_extract(data,'$.run.previousRunId') AS previousRunId,
    json_extract(data,'$.run.inheritedFrom') AS inheritedFrom,
    json_extract(data,'$.run.inheritanceRequested') AS inheritanceRequested,
    json_extract(data,'$.run.executionId') AS executionId,
    json_extract(data,'$.run.status') AS status,
    json_extract(data,'$.run.mode') AS mode,
    ${local?"substr(json_extract(data,'$.goal'),1,128) AS title,":''}
    coalesce(json_extract(data,'$.lead'),json_extract(data,'$.plan.team[0].id'),json_extract(data,'$.team[0].id')) AS lead
    FROM tasks WHERE ${condition} ORDER BY start DESC`).all(root))||[];
}

// The shared tasks.sqlite can also contain legacy, unscoped rows. Leave
// those intact but never guess their project, even on a direct lookup.
export function workspaceHistory(file,root,scrub=String){
  const project=projectId(root);
  const match="json_valid(data) AND json_extract(data,'$.projectId')=? AND json_extract(data,'$.id')=id";
  function latest(){
    return query(file,db=>db.prepare(`SELECT id FROM tasks WHERE ${condition}
      ORDER BY json_extract(data,'$.run.start') DESC LIMIT 1`).get(root)?.id);
  }
  function list(){
    const rows=summaries(file,root,true).filter(row=>token.test(row.id)).map(row=>{
      const {id,start,end,status,activity,mode,lead,executionId,tokens,partial}=row;
      const title=scrub(String(row.title??''),48).replace(/[\p{C}\s]+/gu,' ').trim().slice(0,48);
      return {id,start,end,status,activity,mode,lead,executionId,tokens,partial,
        ...(isWorkspaceSession(row.sessionId)?{sessionId:row.sessionId}:{}),
        title:!title||/[\\/@=<>]|bearer|token|password|secret|api[-_ ]?key|密钥|密码|口令|[A-Za-z0-9_-]{22,}/i.test(title)?'任务 '+id.slice(0,8):title};
    });
    const archives=query(file,db=>db.prepare(`SELECT 'bridge-'||id AS id,json_extract(data,'$.start') AS start,
      'archive' AS status,'Bridge · '||json_extract(data,'$.title') AS title FROM bridge_runs WHERE ${match}`).all(project));
    return rows.concat(archives||[]).sort((a,b)=>b.start-a.start);
  }
  function read(id){
    if(typeof id!=='string')return;
    if(!id.startsWith('bridge-'))return readTask(file,root,id);
    return query(file,db=>{
      const row=db.prepare(`SELECT data FROM bridge_runs WHERE ${match} AND id=?`).get(project,id.slice(7));
      if(!row)return;
      const run=JSON.parse(row.data);
      return {archive:true,run:{...run,id,result:'Bridge 只读快照 · '+run.title+' · '+run.status}};
    });
  }
  return {list,read,latest};
}

// A dashboard must never acquire the scheduler lock or run recovery on a desktop
// database. Discover only known chat stores inside this installation. The browser
// selects an opaque run id, never a filename, and every read rechecks the project.
export function desktopHistory(directory,root){
  if(!directory||!root)return;
  const index=new Map();
  function list(){
    const rows=[];
    index.clear();
    let files;
    try{files=readdirSync(directory);}catch{return [];}
    for(const name of files){
      if(!/^chat-[a-f0-9]{24}\.sqlite$/.test(name))continue;
      const file=join(directory,name);
      for(const row of summaries(file,root)){
        const {id,mode,lead}=row;
        if(!token.test(id)||index.has(id)||!sources.includes(lead)||!Object.hasOwn(labels,mode))continue;
        index.set(id,file);
        rows.push({...row,desktop:true,title:'桌面 · '+lead+' · '+labels[mode]+' · '+id.slice(0,8)});
      }
    }
    rows.sort((a,b)=>Number(b.status==='running')-Number(a.status==='running')||b.activity-a.activity||b.start-a.start);
    return aggregate(rows).map(row=>{
      const {id,start,end,activity,status,desktop,title,lead,mode,tokens,partial,executionId,sessionStats}=row;
      return {id,start,end,activity,status,desktop,title,lead,mode,tokens,partial,executionId,...sessionFields(row),sessionStats};
    });
  }
  function read(id){
    if(typeof id!=='string'||!token.test(id))return;
    if(!index.has(id))list();
    const file=index.get(id);
    if(!file)return;
    const state=readTask(file,root,id);
    if(state&&sources.includes(state.lead??state.plan?.team?.[0]?.id)&&Object.hasOwn(labels,state.run.mode))return state;
  }
  return {list,read,source:id=>read(id)&&index.get(id)};
}
