import {DatabaseSync} from 'node:sqlite';
import {readdirSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {aggregate,sessionFields,sessionColumns} from './sessions.mjs';
import {labels} from './modes.mjs';

const token=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const sources=['deepseek','antigravity','codex'];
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
  if(!root||!token.test(id))return;
  return query(file,db=>{
    const row=db.prepare('SELECT data FROM tasks WHERE '+condition+' AND id=?').get(root,id);
    if(row)return JSON.parse(row.data);
  });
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
    for(const name of readdirSync(directory)){
      if(!/^chat-[a-f0-9]{24}\.sqlite$/.test(name))continue;
      const file=join(directory,name);
      const meta=query(file,db=>db.prepare(`SELECT id,${sessionColumns},
        json_extract(data,'$.run.start') AS start,
        json_extract(data,'$.run.previousRunId') AS previousRunId,
        json_extract(data,'$.run.inheritedFrom') AS inheritedFrom,
        json_extract(data,'$.run.inheritanceRequested') AS inheritanceRequested,
        json_extract(data,'$.run.status') AS status,
        json_extract(data,'$.run.mode') AS mode,
        coalesce(json_extract(data,'$.lead'),json_extract(data,'$.plan.team[0].id')) AS lead
        FROM tasks WHERE ${condition}`).all(root));
      for(const row of meta||[]){
        const {id,mode,lead}=row;
        if(!token.test(id)||index.has(id)||!sources.includes(lead)||!Object.hasOwn(labels,mode))continue;
        index.set(id,file);
        rows.push({...row,desktop:true,title:'桌面 · '+lead+' · '+labels[mode]+' · '+id.slice(0,8)});
      }
    }
    rows.sort((a,b)=>Number(b.status==='running')-Number(a.status==='running')||b.activity-a.activity||b.start-a.start);
    return aggregate(rows).map(row=>{
      const {id,start,status,desktop,title,lead,sessionStats}=row;
      return {id,start,status,desktop,title,lead,...sessionFields(row),sessionStats};
    });
  }
  function read(id){
    if(!token.test(id))return;
    if(!index.has(id))list();
    const file=index.get(id);
    if(!file)return;
    const state=readTask(file,root,id);
    if(state&&sources.includes(state.lead??state.plan?.team?.[0]?.id)&&Object.hasOwn(labels,state.run.mode))return state;
  }
  return {list,read,source:id=>read(id)&&index.get(id)};
}
