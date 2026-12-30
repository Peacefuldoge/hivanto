// Repository-wide inventory for the trusted local CLI and dashboard only.
// The native side panel is intentionally limited to its own run's checkpoints.
import {execFile} from 'node:child_process';
import {promisify,parseArgs} from 'node:util';
import {basename} from 'node:path';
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

export async function listWorktrees(args){
  const {values:{root=process.cwd(),format='json'}}=parseArgs({args,options:{
    root:{type:'string'},format:{type:'string'}
  }});
  if(!['json','tsv'].includes(format))throw Error('--format 仅支持 json 或 tsv');
  const data=await inventory(root);
  process.stdout.write(format==='tsv'?worktreeTsv(data.rows):JSON.stringify(data,null,2)+'\n');
}
