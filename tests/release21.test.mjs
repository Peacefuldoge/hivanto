import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,realpathSync,rmSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {review,reviewable} from '../host/review.mjs';
import {setupRoots,needsRepair} from '../host/setup.mjs';
import {sameNetwork,phoneView,sharing} from '../host/mobile.mjs';
function fixture(t){
  const root=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-review-')));
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:5}));
  const git=(...args)=>execFileSync('git',['-c','core.hooksPath=','-c','commit.gpgSign=false',
    '-c','user.name=Test','-c','user.email=t@example.invalid',...args],{cwd:root,encoding:'utf8',stdio:'pipe'}).trim();
  git('init','-qb','main');
  writeFileSync(join(root,'one.txt'),'old\n');
  git('add','.');git('commit','-qm','base');
  const base=git('rev-parse','HEAD'),target='swarm/0123456789ab';
  git('switch','-qc',target);
  writeFileSync(join(root,'one.txt'),'new\n');
  git('commit','-qam','change');
  const head=git('rev-parse','HEAD');
  git('switch','-q','main');
  const entry={kind:'code',root,base,target,run:{status:'done'},checks:[{sha:head,test:{passed:true},review:{sha:head,approved:true}}]};
  return {root,git,base,target,head,entry};
}
test('setup accepts a committed root, preserves grants and detects missing or mismatched packages',t=>{
  const {root}=fixture(t);
  assert.deepEqual(setupRoots(root,{allowDirs:['known']}),['known',root]);
  assert.deepEqual(setupRoots(root,{allowDirs:[root]}),[root]);
  mkdirSync(join(root,'sub'));
  assert.throws(()=>setupRoots(join(root,'sub'),{}));
  assert.throws(()=>setupRoots('',{}));
  writeFileSync(join(root,'package-lock.json'),JSON.stringify({packages:{'node_modules/x':{version:'1'}}}));
  assert.equal(needsRepair(root),true);
  const path=join(root,'node_modules/x');mkdirSync(path,{recursive:true});
  writeFileSync(join(path,'package.json'),'{"version":"1"}');
  assert.equal(needsRepair(root),false);
  writeFileSync(join(path,'package.json'),'{"version":"2"}');
  assert.equal(needsRepair(root),true);
});
test('review is restricted to the verified project, target and head, with clean ff-only local merge',async t=>{
  const {root,entry,git,head,target,base}=fixture(t);
  assert.equal(reviewable(entry,'other'),false);
  assert.equal(reviewable({...entry,run:{status:'failed'}},root),false);
  const view=await review(root,entry,{action:'diff'});
  assert.match(view.diff,/-old\s+\+new/);
  assert.equal(view.local,'main');
  const input={local:'main',head,action:'local'};
  await assert.rejects(review(root,entry,{...input,head:base}));
  const original=readFileSync(join(root,'one.txt'));
  writeFileSync(join(root,'one.txt'),'dirty');
  await assert.rejects(review(root,entry,input));
  writeFileSync(join(root,'one.txt'),original);
  assert.equal(git('status','--porcelain'),'');
  assert.equal((await review(root,entry,input)).merged,true);
  assert.equal(git('rev-parse','HEAD'),head);
  git('branch','-f',target,base);
  await assert.rejects(review(root,entry,{action:'diff'}),/改变/);
});
test('GitHub workflow verifies the accepted head, PR, base and checks before a write',async t=>{
  const {root,head,base,target,entry}=fixture(t);
  const repo='example/repo',url='https://github.com/example/repo/actions/runs/123/job/2';
  const pr={headRefOid:head,headRefName:target,number:7,state:'OPEN',baseRefName:'main',
    statusCheckRollup:[{name:'test',conclusion:'FAILURE',detailsUrl:url}]};
  let prs=[];
  const calls=[];
  const fake=async(_,exe,args)=>{
    calls.push([exe,...args]);
    if(exe==='git'){
      if(args.includes('rev-parse'))return head;
      if(args.includes('merge-base'))return base;
      if(args.includes('remote'))return 'https://github.com/'+repo+'.git';
      if(args.includes('ls-remote')||args.includes('push'))return '';
    }
    if(args[1]==='list')return JSON.stringify(prs);
    if(args[0]==='repo')return '{"defaultBranchRef":{"name":"main"}}';
    if(args[0]==='api')return base;
    if(args[0]==='run'&&args[1]==='view')return JSON.stringify({headSha:head});
    if(['merge','create','rerun'].includes(args[1]))return '';
    throw Error('unexpected command');
  };
  const call=action=>review(root,entry,{action,head,repo,number:7,base:'main',url},fake);
  assert.ok((await call('create')).created);
  assert.ok(calls.some(a=>a.includes(head+':refs/heads/'+target)));
  prs=[pr];
  assert.equal((await call('ci')).pr.checks[0].result,'FAILURE');
  await assert.rejects(call('merge'),/CI/);
  assert.ok((await call('retry')).submitted);
  pr.statusCheckRollup[0].conclusion='SUCCESS';
  assert.ok((await call('merge')).submitted);
  assert.deepEqual(calls.at(-1).slice(-3),['--match-head-commit',head,'--merge']);
  pr.headRefOid=base;
  await assert.rejects(call('merge'),/远程/);
});
test('phone projection excludes chat, code, paths and instructions, and limits peers to the chosen subnet',async()=>{
  const network={address:'192.168.0.9',netmask:'255.255.255.0'};
  assert.ok(sameNetwork(network,'192.168.0.4'));
  for(const ip of ['192.168.1.4','8.8.8.8','127.0.0.1','::1'])assert.ok(!sameNetwork(network,ip));
  const state={root:'private',goal:'private',run:{status:'running',agents:{'/root':{name:'private',duty:'private'}},
    events:[{who:'/root',kind:'message',source:'visible',messageId:'1',text:'private target token=hidden'}]}};
  for(const kind of ['code','observation',undefined]){
    const s=phoneView({...state,kind},!!kind);
    assert.doesNotMatch(JSON.stringify(s),/private|hidden/);
  }
  assert.match(phoneView(state,true).messages[0].text,/private target …/);
  const share=sharing(()=>state,String,{interfaces:()=>[network]});
  assert.equal(share.enabled,false);
  await assert.rejects(share.start({address:'0.0.0.0',minutes:15}));
  for(const minutes of [90,0,-1,null,undefined,'120','0',Infinity])await assert.rejects(share.start({...network,minutes}));
  const failedKnown=phoneView({kind:'discussion',run:{status:'failed',result:'M1 · 429 rate limit exceeded for /secret',
    agents:{'/root':{name:'antigravity'}},events:[{who:'/root',kind:'failed',text:'M1 · 429 rate limit exceeded for /secret',t:1}]}});
  assert.equal(failedKnown.failure,'M1 · 模型额度不足或请求频率受限');
  assert.doesNotMatch(JSON.stringify(failedKnown),/secret/);
  const failedPrivate=phoneView({kind:'discussion',run:{status:'failed',result:'private internal error',
    agents:{'/root':{name:'antigravity'}},events:[{who:'/root',kind:'failed',text:'private internal error',t:1}]}});
  assert.equal(failedPrivate.failure,undefined);
  assert.doesNotMatch(JSON.stringify(failedPrivate),/private/);
});
