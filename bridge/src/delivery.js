import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join, dirname } from 'node:path';
export { beginDelivery } from './workspace.js';
import { checkout, verifyWorktree, gitBase, resumeWorktree } from './workspace.js';
import { locate } from './config.js';
import { scrub } from './process.js';
import { language, runTests } from './runners.js';
export { language, runTests };

const limit=32000;
const issues={
  JSON:'未返回合法 JSON',
  EMPTY:'files 未包含文件',
  FORMAT:'files 必须是路径到文本的对象',
  OUT_OF_SCOPE:'越权交付，请仅使用分配的文件路径',
  MISSING:'初次提交漏交文件',
  NOT_STRING:'文件内容必须是字符串',
  BLANK:'文件内容不可为空白',
  NUL:'文件内容不可包含 NUL',
  TOO_LONG:'文件超过 32000 个 UTF-16 码元'
};

// Only validate before disk writes. A retry may be requested for these
// deterministic errors, never for a partially written or committed change.
export class DeliveryRejection extends Error {
  constructor(member,reason,allowed,count=0,index=-1,value){
    const file=index<0?null:'F'+(index+1);
    const length=typeof value==='string'?value.length:null;
    const code='DELIVERY_'+reason;
    super(member+' '+code+' · '+issues[reason]+(file?' · '+file:'')+
      (reason==='TOO_LONG'?' · '+length+'/'+limit:''));
    this.code=code;
    this.rejection={member,code,file,actualCount:count,allowedCount:allowed.length,length,limit};
  }
}

export function validateDelivery(id,output,allowed,first=false){
  if(output==null)throw new DeliveryRejection(id,'EMPTY',allowed);
  if(typeof output!=='object'||Array.isArray(output))throw new DeliveryRejection(id,'FORMAT',allowed);
  const keys=Object.keys(output);
  if(!keys.length)throw new DeliveryRejection(id,'EMPTY',allowed);
  for(const key of keys){
    const index=allowed.indexOf(key);
    if(index<0)throw new DeliveryRejection(id,'OUT_OF_SCOPE',allowed,keys.length);
    const value=output[key];
    const issue=typeof value!=='string'?'NOT_STRING':!value.trim()?'BLANK':
      value.includes('\0')?'NUL':value.length>limit?'TOO_LONG':null;
    if(issue)throw new DeliveryRejection(id,issue,allowed,keys.length,index,value);
  }
  const missing=first?allowed.findIndex(file=>!Object.hasOwn(output,file)):-1;
  if(missing>=0)throw new DeliveryRejection(id,'MISSING',allowed,keys.length,missing);
  return keys;
}

const exec=promisify(execFile);
const artifact=()=>randomBytes(6).toString('hex');
async function git(cwd,...args){
  const env={...process.env,GIT_TERMINAL_PROMPT:'0',GIT_LITERAL_PATHSPECS:'1'};
  for(const key of Object.keys(env))
    if(/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/i.test(key))delete env[key];
  const result=await exec(locate('git'),['-c','core.hooksPath=','-c','core.fsmonitor=false',
    '-c','commit.gpgSign=false',...args],{cwd,env,windowsHide:true,timeout:60000,maxBuffer:1024*1024});
  return result.stdout.trimEnd();
}

// Only explicit ordinary text files may enter prompts or worker commits.
export function paths(files) {return checkPaths(files,false);}
function checkPaths(files,entry) {
  if(!Array.isArray(files)||!files.length||files.length>20)throw Error('需要 1–20 个明确的文件路径');
  const seen=new Set();
  for(const file of files){
    if(typeof file!=='string'||file.length>180||
      (!/\.(?:[cm]?[jt]sx?|json|css|html|md|py|txt|rs|toml)$/.test(file)&&!(entry&&/\.(?:bat|cmd|ps1|sh)$/.test(file)))
      ||file.split('/').some(s=>!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(s)||s.endsWith('.')||
        /^(?:con|nul|prn|aux|com\d|lpt\d)(?:\.|$)/i.test(s))
      ||seen.has(file.toLowerCase()))throw Error('路径不合法或重复');
    seen.add(file.toLowerCase());
  }
  return files;
}
async function safeFile(root,file){
  let cursor=root;
  for(const part of file.split('/')){
    cursor=join(cursor,part);
    const stat=await lstat(cursor).catch(e=>{if(e.code!=='ENOENT')throw e;});
    if(stat && (stat.isSymbolicLink() || (await realpath(cursor))!==cursor ||
       (cursor===join(root,file)?!stat.isFile()||stat.nlink!==1:!stat.isDirectory())))
      throw Error('不允许链接或特殊文件 '+file);
  }
  return cursor;
}
async function clean(tree,project,head){
  await verifyWorktree(project,tree);
  if(await git(tree.cwd,'status','--porcelain','--untracked-files=all') ||
    await git(tree.cwd,'rev-parse','HEAD')!==head)throw Error('工作树存在额外改动或提交已移动');
}
async function snapshot(tree,files) {
  const result={};
  for(const file of files){
    const path=await safeFile(tree.cwd,file);
    const text=await readFile(path,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
    if(text!==null && (text.includes('\0')||text.replace(/\r\n/g,'\n').length>limit))throw Error('只支持小型文本文件');
    result[file]=text;
  }
  return result;
}

export function inScope(file,scope,{entry=false}={}){
  try{checkPaths([file],entry);}catch{return false;}
  return Array.isArray(scope)&&scope.some(prefix=>prefix==='.'||file===prefix||file.startsWith(prefix+'/'))&&
    !/(?:^|\/)(?:node_modules|target|dist|vendor|build|secrets?|credentials?|private|tokens?)(?:[./_-]|$)/i.test(file);
}
export async function explore(root,scope){
  const project=await realpath(root);
  const base=await gitBase(project,true);
  if(!base)throw Error('未找到有效 Git 仓库');
  const names=(await git(project,'ls-tree','-r','-z','--name-only',base)).split('\0').filter(f=>inScope(f,scope));
  const index=names.slice(0,1500);
  async function read(selected){
    if(!Array.isArray(selected)||selected.length>8)throw Error('单次最多读取 8 个文件');
    const data={};
    for(const f of selected){
      if(!index.includes(f))throw Error('越界读取 '+f);
      const entry=await git(project,'ls-tree',base,'--',f);
      if(!/^100(?:644|755) blob /.test(entry))throw Error('仅允许普通文件');
      const size=Number(await git(project,'cat-file','-s',base+':'+f));
      if(size>120000){data[f]='[大文件略过]';continue;}
      const content=await git(project,'show',base+':'+f);
      data[f]=content.includes('\0')?'[二进制略过]':scrub(content,6000);
    }
    return data;
  }
  return {project,base,index,read,truncated:index.length<names.length};
}
// The integration branch is created here, never inferred from the user's checkout.
export async function repository(root,files,testFiles,signal,prior,lifecycle,acceptance){
  paths(files);
  paths(testFiles);
  for(const file of testFiles){if(!files.includes(file))throw Error('测试文件越界');language(file);}
  const project=await realpath(root);
  const base=await gitBase(project,true);
  if(!base)throw Error('需要有提交的 Git 仓库根目录');
  if(acceptance&&acceptance.base!==base)throw Error('独立验收基线已改变');
  if(prior&&(prior.project!==project||prior.base!==base))throw Error('恢复失败：仓库或基线已改变');
  async function restore(ref){
    if(!/^[0-9a-f]{12}$/.test(ref.id))throw Error('工作树编号错误');
    const {cwd,branch}=await resumeWorktree(project,ref.id,lifecycle,ref.head);
    const tree={id:ref.id,branch,cwd,head:ref.head};
    await clean(tree,project,ref.head);
    return tree;
  }
  const make=async()=>{
    signal.throwIfAborted();
    const id=artifact();
    const tree=await checkout(project,id,base,lifecycle?.batch);
    lifecycle?.track(id);
    return {id,...tree,head:base};
  };
  const target=prior?.target?await restore(prior.target):await make();
  const owners=new Map();
  const initial=await snapshot(target,files);
  const workers=new Map();
  let checked;
  async function allocate(id,allowed){
    paths(allowed);
    if(workers.has(id)||allowed.some(f=>!files.includes(f)||owners.has(f)))throw Error('文件越界或所有权冲突');
    const tree=prior?.workers?.[id]?await restore(prior.workers[id]):await make();
    workers.set(id,{tree,allowed});
    for(const f of allowed)owners.set(f,id);
    return tree.branch;
  }
  async function apply(id,output,first=false,kept=[]){
    checked=null;
    const {tree,allowed}=workers.get(id);
    await clean(tree,project,tree.head);
    signal.throwIfAborted();
    // A keep decision refers only to an existing, clean file in this
    // checkout. Never normalize its whitespace or copy unverified drafts.
    if(kept.length){
      if(kept.some(f=>!allowed.includes(f))||new Set(kept).size!==kept.length)
        throw Error('保留文件超出成员范围或重复');
      const existing=await snapshot(tree,kept);
      if(kept.some(f=>existing[f]===null))throw Error('不能保留不存在的文件');
    }
    const writable=allowed.filter(f=>!kept.includes(f));
    const unchanged=first&&!writable.length&&output&&typeof output==='object'&&!Array.isArray(output)&&!Object.keys(output).length;
    const filesOut=unchanged?[]:validateDelivery(id,output,writable,first);
    for(const f of filesOut){
      const path=await safeFile(tree.cwd,f);
      await mkdir(dirname(path),{recursive:true});
      const text=output[f].replace(/\r\n/g,'\n').trimEnd();
      await writeFile(path,text.length===limit?text:text+'\n','utf8');
    }
    if(unchanged){
      // Preserve the per-member receipt and downstream dependency SHA.
      await clean(tree,project,tree.head);
      signal.throwIfAborted();
      await git(tree.cwd,'commit','--allow-empty','-m','Verify existing files for '+id);
      tree.head=await git(tree.cwd,'rev-parse','HEAD');
      await clean(tree,project,tree.head);
      return tree.head;
    }
    await git(tree.cwd,'add','--',...filesOut);
    await git(tree.cwd,'diff','--cached','--check');
    const changed=(await git(tree.cwd,'diff','--cached','--name-only')).split('\n');
    if(changed.some(f=>!allowed.includes(f)))throw Error('没有实际改动或存在额外暂存文件');
    await git(tree.cwd,'commit','-m','Implement '+id+' changes for '+changed.join(', '));
    tree.head=await git(tree.cwd,'rev-parse','HEAD');
    await clean(tree,project,tree.head);
    return tree.head;
  }
  async function candidate(observe){
    checked=null;
    const tree=await make();
    observe?.({branch:tree.branch,sha:tree.head,integrated:false});
    if(owners.size!==files.length)throw Error('分工未覆盖全部文件');
    for(const {tree:worker} of workers.values()){
      await clean(worker,project,worker.head);
      if(worker.head===base)throw Error('成员没有交付提交');
      await git(tree.cwd,'merge','--no-ff','--no-edit',worker.head);
    }
    tree.head=await git(tree.cwd,'rev-parse','HEAD');
    await clean(tree,project,tree.head);
    const names=(await git(tree.cwd,'diff','--name-only',base,tree.head)).split('\n');
    if(names.some(f=>f&&!owners.has(f)))throw Error('候选分支含越界文件');
    const diff=await git(tree.cwd,'diff','--no-ext-diff','--no-textconv',base,tree.head,'--',...files);
    if(diff.length>60000)throw Error('差异超出审查上限');
    const contents=await snapshot(tree,files);
    observe?.({branch:tree.branch,sha:tree.head,integrated:true});
    const test=await runTests(tree.cwd,testFiles,signal);
    if(acceptance)await acceptance.validate(tree.cwd,test,signal);
    await clean(tree,project,tree.head);
    if(test.passed)checked={...tree};
    return {sha:tree.head,branch:tree.branch,contents,diff,test};
  }
  async function merge(sha,review){
    if(!checked||sha!==checked.head||review?.sha!==sha||review.approved!==true||
      !Array.isArray(review.issues)||review.issues.length)throw Error('缺少针对当前测试提交的通过审查');
    await clean(checked,project,sha);
    for(const {tree} of workers.values())await clean(tree,project,tree.head);
    await clean(target,project,base);
    if(acceptance)await acceptance.verify();
    signal.throwIfAborted();
    await git(target.cwd,'merge','--ff-only',sha);
    await clean(target,project,sha);
    checked=null;
    return {branch:target.branch,sha};
  }
  function checkpoint(){
    const ref=({id,head})=>({id,head});
    return {base,project,target:ref(target),workers:Object.fromEntries([...workers].map(([id,w])=>[id,ref(w.tree)]))};
  }
  async function outputs(id){
    const {tree,allowed}=workers.get(id);
    await clean(tree,project,tree.head);
    return snapshot(tree,allowed);
  }
  async function restoreCandidate(check){
    const tree=await restore({id:check.branch.slice(6),head:check.sha});
    if(check.test.passed)checked=tree;
    return {sha:tree.head,branch:tree.branch,test:check.test,contents:await snapshot(tree,files),
      diff:await git(tree.cwd,'diff','--no-ext-diff','--no-textconv',base,tree.head,'--',...files)};
  }
  return {base,target,initial,allocate,apply,candidate,merge,checkpoint,outputs,restoreCandidate};
}
