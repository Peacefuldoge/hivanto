// Only the local CLI and dashboard receive the full repository inventory.
import {existsSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify,parseArgs} from 'node:util';
import {basename,relative,join} from 'node:path';
import {parseWorktrees} from '../tools/parseWorktrees.mjs';
import {worktreeStats} from '../tools/worktreeStats.mjs';
import {worktreeTsv} from '../tools/worktreeTsv.mjs';

export async function inventory(root,{compact=false}={}){
  const env={...process.env};
  for(const name of Object.keys(env)){
    if(/^GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/i.test(name))delete env[name];
  }
  const {stdout}=await promisify(execFile)('git',['-c','core.hooksPath=','-c','core.fsmonitor=false',
    'worktree','list','--porcelain','-z'],{cwd:root,env,windowsHide:true,timeout:8000,maxBuffer:4*1024*1024});
  const rows=parseWorktrees(stdout);
  const stats=worktreeStats(rows);
  if(compact)return {stats,rows:rows.map(({path,branch,head,detached,locked,prunable,bare})=>({
    name:basename(path),branch,head:head.slice(0,8),detached,locked,prunable,bare
  }))};
  return {stats,rows};
}

// Side panels may be embedded in a client. Keep unrelated branch names,
// directory paths, lock reasons and other Git output off those surfaces.
export function repositorySnapshot(root,read=inventory){
  let data={rows:[],status:root?'loading':'unavailable'},next=0,inflight;
  async function refresh(){
    if(!root||Date.now()<next)return data;
    if(!inflight)inflight=(async()=>{
      try{
        if(read===inventory&&!existsSync(join(root,'.git')))throw Error('Not a Git root');
        const {stats,rows}=await read(root);
        const safe=rows.map((row,i)=>({
          id:'W'+(i+1),current:relative(root,row.path)==='',primary:i===0,
          head:/^[0-9a-f]{40,64}$/.test(row.head)?row.head.slice(0,8):'',
          managed:/^swarm\/[a-f0-9]{12}$/.test(row.branch),
          locked:!!row.locked,prunable:!!row.prunable,detached:!!row.detached,bare:!!row.bare
        }));
        data={stats,rows:safe.sort((a,b)=>Number(b.current)-Number(a.current)),status:'ready'};
      }catch{data={rows:[],status:'unavailable'};}
      next=Date.now()+5000;
      return data;
    })().finally(()=>{inflight=null;});
    return inflight;
  }
  return {refresh,get(){void refresh();return data;},drain:()=>inflight};
}

export async function listWorktrees(args){
  const {values:{root=process.cwd(),format='json'}}=parseArgs({args,options:{
    root:{type:'string'},format:{type:'string'}
  }});
  if(!['json','tsv'].includes(format))throw Error('--format 仅支持 json 或 tsv');
  const data=await inventory(root);
  process.stdout.write(format==='tsv'?worktreeTsv(data.rows):JSON.stringify(data,null,2)+'\n');
}
