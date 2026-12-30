import {DatabaseSync} from 'node:sqlite';
import {readdirSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {labels} from './modes.mjs';

const token=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const sources=['deepseek','antigravity','codex'];
const condition="json_valid(data) AND json_extract(data,'$.root')=? AND json_extract(data,'$.run.id')=id";

// A dashboard must never acquire the scheduler lock or run recovery on a desktop
// database. Discover only known chat stores inside this installation. The browser
// selects an opaque run id, never a filename, and every read rechecks the project.
export function desktopHistory(directory,root){
  if(!directory||!root)return;
  const index=new Map();
  const query=(file,fn)=>{
    let db;
    try{
      if(!lstatSync(file).isFile())return;
      db=new DatabaseSync(file,{readOnly:true});
      db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
      return fn(db);
    }catch{/* A busy, old or missing store does not block the current dashboard. */}
    finally{db?.close();}
  };
  function list(){
    const rows=[];
    index.clear();
    for(const name of readdirSync(directory)){
      if(!/^chat-[a-f0-9]{24}\.sqlite$/.test(name))continue;
      const file=join(directory,name);
      const meta=query(file,db=>db.prepare(`SELECT id,
        json_extract(data,'$.run.start') AS start,
        json_extract(data,'$.run.status') AS status,
        json_extract(data,'$.run.mode') AS mode,
        coalesce(json_extract(data,'$.lead'),json_extract(data,'$.plan.team[0].id')) AS lead
        FROM tasks WHERE ${condition}`).all(root));
      for(const {id,start,status,mode,lead} of meta||[]){
        if(!token.test(id)||index.has(id)||!sources.includes(lead)||!Object.hasOwn(labels,mode))continue;
        index.set(id,file);
        rows.push({id,start,status,desktop:true,title:'桌面 · '+lead+' · '+labels[mode]+' · '+id.slice(0,8)});
      }
    }
    return rows;
  }
  function read(id){
    if(!token.test(id))return;
    if(!index.has(id))list();
    const file=index.get(id);
    if(!file)return;
    return query(file,db=>{
      const row=db.prepare('SELECT data FROM tasks WHERE '+condition+' AND id=?').get(root,id);
      if(!row)return;
      const state=JSON.parse(row.data);
      if(sources.includes(state.lead??state.plan?.team?.[0]?.id)&&Object.hasOwn(labels,state.run.mode))return state;
    });
  }
  return {list,read};
}
