import {execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {lstat,mkdir,readFile,realpath} from 'node:fs/promises';
import {homedir} from 'node:os';
import {dirname,isAbsolute,join,relative,sep} from 'node:path';
import {promisify} from 'node:util';
import {load} from './providers.mjs';

const exec=promisify(execFile);
const oid=/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const within=(root,path)=>{
  const diff=relative(root,path);
  return diff!=='..'&&!isAbsolute(diff)&&!diff.startsWith('..'+sep);
};

async function git(cwd,...args){
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
  Object.assign(env,{GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0'});
  const {stdout}=await exec('git',['-c','core.hooksPath=','-c','core.fsmonitor=false',
    '-c','submodule.recurse=false',...args],{cwd,env,windowsHide:true,maxBuffer:4*1024*1024,timeout:30000});
  return stdout;
}

// Check each component before creating children. A junction must not turn
// an authorized folder into permission to create directories elsewhere.
async function prepare(anchor,dir){
  async function check(path){
    if(!(await lstat(path)).isDirectory()||relative(path,await realpath(path)))
      throw Error('隔离工作树目录不可使用符号链接');
  }
  let current=anchor;
  await check(current);
  for(const part of relative(anchor,dir).split(sep).filter(Boolean)){
    current=join(current,part);
    try{await mkdir(current,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
    await check(current);
  }
  return key=>join(dir,'native-'+key);
}

// Native clients must have access to each assignment. Prefer an ignored
// location in the project, then authorized shared storage outside it.
async function location(root,allowed){
  let ignored=true;
  try{await git(root,'check-ignore','-q','--','.swarm-local/');}
  catch(e){if(e.code!==1)throw e;ignored=false;}
  if(ignored)return prepare(root,join(root,'.swarm-local'));
  const {projectKey}=await load('worktree-store');
  const home=process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji');
  for(const base of [home,join(dirname(root),'.hivantoji')]){
    if(!isAbsolute(base))continue;
    const dir=join(base,'worktrees',projectKey(root));
    if(within(root,dir))continue;
    const anchor=allowed?.find(parent=>within(parent,dir));
    if(anchor)return prepare(anchor,dir);
  }
  throw Error('请先在项目 .git/info/exclude 中忽略 /.swarm-local/、授权 Hivantoji 工作树目录或授权项目上级目录，再启用原生工作树');
}

const status=cwd=>git(cwd,'status','--porcelain=v2','--branch','-z','--no-renames',
  '--ignore-submodules=none','--untracked-files=all');
const records=text=>text.split('\0').filter(Boolean);
const metadata=rows=>({
  head:rows.find(line=>line.startsWith('# branch.oid '))?.slice(13),
  branch:rows.find(line=>line.startsWith('# branch.head '))?.slice(14)
});

async function marker(cwd){
  const path=join(cwd,'.git');
  if(relative(cwd,await realpath(cwd))||!(await lstat(path)).isFile())throw Error('工作树目录已变化');
  return readFile(path,'utf8');
}

async function snapshot(slot,base,identity){
  const {cwd,id,branch}=slot;
  try{
    if(await marker(cwd)!==identity)throw Error('工作树已替换');
    const rows=records(await status(cwd));
    const {head,branch:current}=metadata(rows);
    if(!oid.test(head)||current!==branch)throw Error('工作树分支已变化');
    const dirty=rows.filter(line=>!line.startsWith('# ')).length;
    let commits=0;
    if(head!==base){
      await git(cwd,'merge-base','--is-ancestor',base,head);
      commits=Number(await git(cwd,'rev-list','--count',base+'..'+head,'--'));
    }
    // Count each changed path once, even after a commit followed by a new edit.
    const files=new Set(rows.filter(line=>line.startsWith('? ')).map(line=>line.slice(2)));
    if(commits||dirty){
      const diff=await git(cwd,'diff','--no-textconv','--no-ext-diff','--name-only','--no-renames','-z',base,'--');
      for(const path of records(diff))files.add(path);
    }
    return {cwd,id,branch,head,commits,dirty,files:files.size};
  }catch{return {cwd,id,branch,invalid:true};}
}

export async function allocateNative({root,allowedRoots,scope=['.']},limit){
  if(!Number.isInteger(limit)||limit<1||limit>8)throw Error('原生工作树数量必须为 1–8');
  if(!scope.includes('.'))throw Error('原生工作树需要整仓授权');
  const top=(await git(root,'rev-parse','--show-toplevel')).trimEnd();
  root=await realpath(root);
  if(relative(root,await realpath(top)))throw Error('请从 Git 根目录启用原生工作树');
  const initial=await status(root);
  const {head:base}=metadata(records(initial));
  if(!oid.test(base))throw Error('原生工作树需要项目已有提交');
  const target=await location(root,allowedRoots);
  const slots=[],markers=[];
  for(let i=0;i<limit;i++){
    const key=randomBytes(6).toString('hex'),branch='swarm/'+key,cwd=target(key);
    try{
      // worktree add accepts an existing empty directory. Reserve it ourselves
      // before checkout so we never repurpose another worktree or directory.
      await mkdir(cwd,{mode:0o700});
      await git(root,'worktree','add','-q','-b',branch,cwd,base);
      markers.push(await marker(cwd));
      slots.push({id:'M'+(i+1),branch,cwd,head:base,commits:0,dirty:0,files:0});
    }catch{
      throw Error('创建原生隔离工作树失败，未派发。已创建的目录予以保留，请用 git worktree list 核对');
    }
  }
  // Neither original status paths nor .git control metadata enter the archive.
  return {initial:{base,slots},async refresh(final=false){
    const updated=await Promise.all(slots.map((slot,i)=>snapshot(slot,base,markers[i])));
    let sourceChanged;
    if(final){
      try{sourceChanged=initial!==await status(root);}catch{sourceChanged=true;}
    }
    return {base,slots:updated,sourceChanged};
  }};
}
