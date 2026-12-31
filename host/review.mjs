import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {loadNotes,saveNotes,sanitizeNotes,recordRework,listProjectReviews,deleteReview,pruneReviews} from './review-store.mjs';
export {loadNotes,saveNotes,sanitizeNotes,recordRework,listProjectReviews,deleteReview,pruneReviews};
const execute=promisify(execFile);
export const MAX_DIFF_BYTES=10*1024*1024;
const oid=x=>typeof x==='string'&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(x);
const branch=/^swarm\/[a-f0-9]{12}$/;
export function buildReworkPrompt(head,notes,originalGoal=''){
  const clean=sanitizeNotes(notes);
  const entries=Object.entries(clean);
  if(!entries.length)throw Error('请先添加至少一条返工批注');
  const list=entries.map(([loc,body],i)=>(i+1)+'. '+loc+'：'+body).join('\n');
  const header='请依据以下人工 Diff 审阅批注返工并重新验收（基于提交 '+head.slice(0,12)+'）：\n'+list;
  const tail=typeof originalGoal==='string'&&originalGoal.trim()?'\n\n原任务目标：'+originalGoal.trim():'';
  const full=header+tail;
  return full.length>4000?full.slice(0,3997)+'...':full;
}
export function reviewable(entry,root){
  const last=entry?.checks?.at(-1);
  return !!root&&entry?.root===root&&entry.kind==='code'&&entry.run.status==='done'&&
    branch.test(entry.target)&&oid(entry.base)&&oid(last?.sha)&&last.test?.passed===true&&
    (!entry.plan?.acceptance||last.test.acceptance?.passed===true)&&last.test.acceptance?.passed!==false&&last.review?.approved===true&&last.review.sha===last.sha;
}
async function command(root,app,args){
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_|^GH_(HOST|REPO|DEBUG)$/i.test(k)));
  Object.assign(env,{GH_PROMPT_DISABLED:'1',GIT_TERMINAL_PROMPT:'0',GIT_NO_REPLACE_OBJECTS:'1',GCM_INTERACTIVE:'never'});
  try{
    return (await execute(app,args,{cwd:root,windowsHide:true,timeout:60000,maxBuffer:MAX_DIFF_BYTES,env})).stdout;
  }catch{
    throw Error(app==='gh'?'GitHub 请求失败，请检查 gh auth status、网络、仓库权限与分支规则':
      'Git 操作失败，请核对分支、网络、权限和差异大小（上限 10 MiB）');
  }
}
export function checksOf(pr){
  return (pr.statusCheckRollup||[]).map(c=>({name:c.name||c.context,
    result:c.conclusion||c.state||c.status,url:c.detailsUrl||c.targetUrl}));
}
export async function review(root,entry,input,run=command){
  if(!reviewable(entry,root))throw Error('没有已验收的交付');
  const {base,target}=entry,head=entry.checks.at(-1).sha;
  const git=(...args)=>run(root,'git',['-c','core.hooksPath=','-c','core.fsmonitor=false','-c','submodule.recurse=false',...args]);
  const ref=async name=>(await git('rev-parse','--verify',name)).trim();
  if(await ref('refs/heads/'+target)!==head||(await git('merge-base',base,head)).trim()!==base)
    throw Error('交付分支已改变，请重新核对');
  const {action}=input;
  const local=async()=>{
    const current=(await git('branch','--show-current')).trim();
    return current&&current!==target&&await ref('HEAD')===base&&!(await git('status','--porcelain')).trim()?current:null;
  };
  const remote=async()=>{
    try{
      const origin=(await git('remote','get-url','origin')).trim();
      const repo=/^(?:https:\/\/github\.com\/|git@github\.com:)([\w-]+\/[\w.-]+?)(?:\.git)?$/.exec(origin)?.[1];
      if(repo&&!repo.endsWith('/..')&&!repo.endsWith('/.')&&(await git('remote','get-url','--push','--all','origin')).trim()===origin)return repo;
    }catch{}
    return null;
  };
  if(action==='diff'){
    const diff=await git('-c','core.quotePath=false','diff','--no-ext-diff','--no-textconv','--no-color',
      '--src-prefix=a/','--dst-prefix=b/','--no-renames',base,head,'--');
    return {base,target,head,diff,local:await local(),repo:await remote(),notes:loadNotes(root,entry.run.id,head)};
  }
  if(input.head!==head)throw Error('提交已改变，请刷新');
  if(action==='notes'){
    return saveNotes(root,entry.run.id,head,input.notes,{base,target});
  }
  if(action==='local'){
    if(!input.local||await local()!==input.local)throw Error('本地分支或工作区已改变');
    await git('merge','--ff-only','--no-overwrite-ignore','--no-autostash',head);
    return {merged:await ref('HEAD')===head};
  }
  const repo=await remote();
  if(!repo||repo!==input.repo)throw Error('请检查 GitHub origin 和推送地址');
  const gh=(...args)=>run(root,'gh',args);
  const fields='number,url,state,headRefOid,headRefName,baseRefName,isCrossRepository,statusCheckRollup';
  const prs=JSON.parse(await gh('pr','list','--repo','github.com/'+repo,'--state','all','--head',target,'--json',fields));
  const pr=prs.find(p=>!p.isCrossRepository&&p.headRefName===target);
  if(pr&&pr.headRefOid!==head)throw Error('远程提交已变化，请在 GitHub 核对');
  if(action==='ci')return {pr:pr&&{number:pr.number,state:pr.state,base:pr.baseRefName,
    url:'https://github.com/'+repo+'/pull/'+pr.number,checks:checksOf(pr)}};
  if(action==='create'&&!pr){
    const {defaultBranchRef}=JSON.parse(await gh('repo','view','github.com/'+repo,'--json','defaultBranchRef'));
    const upstream=await gh('api','--hostname','github.com','repos/'+repo+'/commits/'+encodeURIComponent(defaultBranchRef.name),'--jq','.sha');
    if(upstream.trim()!==base)throw Error('默认分支与交付基线不一致，请先同步并重新验收');
    const existing=(await git('ls-remote','--heads','origin','refs/heads/'+target)).trim();
    if(existing&&existing.split(/\s/)[0]!==head)throw Error('远程已有同名分支');
    if(!existing)await git('push','--no-follow-tags','--recurse-submodules=no','--force-with-lease=refs/heads/'+target+':','origin',head+':refs/heads/'+target);
    await gh('pr','create','--repo','github.com/'+repo,'--head',target,'--base',defaultBranchRef.name,
      '--title','Hivantoji · '+target,'--body','Hivantoji delivery '+head);
    return {created:true};
  }
  if(!pr||pr.state!=='OPEN'||pr.number!==input.number||pr.baseRefName!==input.base)throw Error('请刷新 PR');
  if(action==='merge'){
    if(checksOf(pr).some(c=>!['SUCCESS','NEUTRAL','SKIPPED'].includes(c.result)))throw Error('CI 尚未通过');
    await gh('pr','merge',String(pr.number),'--repo','github.com/'+repo,'--match-head-commit',head,'--merge');
    return {submitted:true};
  }
  if(action==='retry'){
    const check=checksOf(pr).find(c=>c.url===input.url&&['FAILURE','TIMED_OUT','CANCELLED'].includes(c.result));
    const prefix='https://github.com/'+repo+'/actions/runs/';
    const id=check?.url?.startsWith(prefix)&&/^(\d+)(?:\/|$)/.exec(check.url.slice(prefix.length))?.[1];
    if(!id)throw Error('没有可重跑的 GitHub Actions');
    const job=JSON.parse(await gh('run','view',id,'--repo','github.com/'+repo,'--json','headSha'));
    if(job.headSha!==head)throw Error('CI 提交不匹配');
    await gh('run','rerun',id,'--failed','--repo','github.com/'+repo);
    return {submitted:true};
  }
  throw Error('请刷新交付状态');
}
