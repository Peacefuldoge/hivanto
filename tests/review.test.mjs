import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,mkdirSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {MAX_DIFF_BYTES,buildReworkPrompt,deleteReview,listProjectReviews,loadNotes,pruneReviews,review,saveNotes} from '../host/review.mjs';
import {batchPath,loadReviewRecord,manifestPath,projectReviewDir} from '../host/review-store.mjs';
import {serve} from '../host/server.mjs';
import {store} from '../host/store.mjs';
import {manageProject} from '../host/projects.mjs';
import {projectId} from '../host/sessions.mjs';

function makeRepo(t,content){
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-review-')));
  const prevHome=process.env.HIVANTOJI_HOME;
  process.env.HIVANTOJI_HOME=dir;
  t.after(()=>{
    if(prevHome===undefined)delete process.env.HIVANTOJI_HOME;
    else process.env.HIVANTOJI_HOME=prevHome;
    rmSync(dir,{recursive:true,force:true,maxRetries:4});
  });
  const root=join(dir,'repo');
  mkdirSync(root);
  const git=(...args)=>execFileSync('git',['-c','core.hooksPath=','-c','commit.gpgSign=false',
    '-c','user.name=Test','-c','user.email=t@example.invalid',...args],{cwd:root,encoding:'utf8',stdio:'pipe'}).trim();
  git('init','-qb','main');
  const file=join(root,'data.txt'),target='swarm/012345abcdef';
  writeFileSync(file,'initial\n');
  git('add','.');git('commit','-qm','base');
  const base=git('rev-parse','HEAD');
  git('switch','-qc',target);
  writeFileSync(file,content);
  git('commit','-qam','change');
  const sha=git('rev-parse','HEAD');
  git('switch','-q','main');
  const id=randomUUID();
  const entry={kind:'code',schema:4,root,base,target,goal:'CSV 导出',
    plan:{goal:'CSV 导出',scope:['data.txt'],team:[{id:'codex',model:'gpt-5'},{id:'deepseek',model:'deepseek-chat'}],tests:[]},
    commits:[],checks:[{sha,test:{passed:true},review:{sha,approved:true,issues:[]}}],
    run:{id,kind:'code',status:'done',mode:'federated',sessionId:'workspace:abcdef0123456789abcdef01',
      start:Date.now(),end:Date.now(),agents:{'/root':{name:'codex'}},events:[],stages:[],sessions:{},sequence:0}};
  return {dir,root,base,target,sha,id,entry};
}

test('diff limit is 10 MiB and handles diffs larger than 2 MiB',async t=>{
  assert.equal(MAX_DIFF_BYTES,10*1024*1024);
  const big=('line '.repeat(20)+'\n').repeat(26000); // ~2.6 MiB
  const {root,entry}=makeRepo(t,big);
  const out=await review(root,entry,{action:'diff'});
  assert.ok(out.diff.length>2*1024*1024);
  assert.deepEqual(out.notes,{});
});

test('review annotations persist to organized project/batch files and clean up on clear',async t=>{
  const {root,entry,sha,id}=makeRepo(t,'updated line 1\nupdated line 2\n');
  const saved=await review(root,entry,{action:'notes',head:sha,notes:{'b/data.txt:1 (+)':'检查编码','b/data.txt:2 (+)':'补充测试'}});
  assert.deepEqual(saved.notes,{'b/data.txt:1 (+)':'检查编码','b/data.txt:2 (+)':'补充测试'});
  assert.deepEqual(loadNotes(root,id,sha),saved.notes);
  assert.equal(existsSync(manifestPath(root)),true);
  assert.equal(existsSync(batchPath(root,id)),true);
  const manifest=JSON.parse(readFileSync(manifestPath(root),'utf8'));
  assert.equal(manifest.batches[id].count,2);

  const reloaded=await review(root,entry,{action:'diff'});
  assert.deepEqual(reloaded.notes,saved.notes);

  const cleared=await review(root,entry,{action:'notes',head:sha,notes:{}});
  assert.deepEqual(cleared.notes,{});
  assert.deepEqual(loadNotes(root,id,sha),{});
  assert.equal(existsSync(batchPath(root,id)),false);
  assert.equal(existsSync(projectReviewDir(root)),false);
});

test('review store manages multiple batches, deletion, and retention pruning',async t=>{
  const {root,sha}=makeRepo(t,'v1\n');
  const id1=randomUUID(),id2=randomUUID(),id3=randomUUID();
  saveNotes(root,id1,sha,{'b/data.txt:1 (+)':'note 1'});
  saveNotes(root,id2,sha,{'b/data.txt:1 (+)':'note 2'});
  saveNotes(root,id3,sha,{'b/data.txt:1 (+)':'note 3'});
  assert.equal(listProjectReviews(root).length,3);

  // Drop stale temp file and verify prune cleans it + enforces maxBatches=2
  const staleTmp=batchPath(root,id1)+'.tmp.deadbeef';
  writeFileSync(staleTmp,'{}');
  const pruned=pruneReviews(root,{maxBatches:2,maxAgeMs:90*86400000});
  assert.equal(pruned.removed,1);
  assert.equal(existsSync(staleTmp),false);
  assert.equal(listProjectReviews(root).length,2);

  // Delete remaining entries and confirm clean removal
  for(const item of listProjectReviews(root))assert.equal(deleteReview(root,item.runId),true);
  assert.equal(listProjectReviews(root).length,0);
  assert.equal(existsSync(projectReviewDir(root)),false);
});

test('buildReworkPrompt formats annotations and rejects empty notes',()=>{
  assert.throws(()=>buildReworkPrompt('a'.repeat(40),{}),/返工批注/);
  const prompt=buildReworkPrompt('0123456789abcdef'.repeat(2)+'01234567',{'b/a.js:10 (+)':'修复边界'},'原始目标');
  assert.match(prompt,/0123456789ab/);
  assert.match(prompt,/1\. b\/a\.js:10 \(\+\)：修复边界/);
  assert.match(prompt,/原任务目标：原始目标/);
});

for(const hubMode of [false,true])test('review-rework persists notes and dispatches a new rework batch via '+(hubMode?'a cold Hub':'the project server'),async t=>{
  const {dir,root,entry,sha,id}=makeRepo(t,'export const x = 1;\n');
  const dbPath=join(dir,'tasks.sqlite');
  const seed=store(dbPath);
  entry.plan={goal:'CSV 导出',team:[{id:'codex',model:'gpt-5'}],tests:[]};
  seed.save(entry);
  seed.close();
  let capturedPrompt='',detected;
  if(hubMode)await manageProject(['open',root],async()=>({}));
  const runtime={
    list:[{id:'codex',name:'Codex'}],
    scrub:String,
    validate(spec){
      assert.equal(detected,spec.model);
      assert.equal(spec.effort,'');
    },
    async probe(provider,model){detected=model||'gpt-5';return {id:provider,model:model||'gpt-5',efforts:[],models:['gpt-5'],source:'stub'};},
    async native(_rt,req){
      capturedPrompt=req.goal;
      return {result:'已按批注修复',missing:0};
    }
  };
  const host=hubMode?await serve(runtime,':memory:',null,null,null,null,null,{hubMode,tasksFile:dbPath}):await serve(runtime,dbPath,null,null,null,root);
  t.after(async()=>{await host.close();});

  const origin=new URL(host.url).origin;
  const res=await fetch(host.url+'review-rework'+(hubMode?'?projectId='+projectId(root):''),{
    method:'POST',
    headers:{'Content-Type':'application/json',Origin:origin},
    body:JSON.stringify({id,head:sha,notes:{'b/data.txt:1 (+)':'改为 const x = 2'}})
  });
  const body=await res.json();
  assert.equal(res.status,200,JSON.stringify(body));
  assert.ok(body.id&&body.id!==id);
  assert.equal(body.count,1);
  assert.deepEqual(loadNotes(root,id,sha),{'b/data.txt:1 (+)':'改为 const x = 2'});
  if(host.finished)await host.finished.catch(()=>{});
  await host.close();
  const checkDb=store(dbPath);
  const reworkRun=checkDb.read(body.id);
  checkDb.close();
  assert.equal(reworkRun?.run?.reworkOf,id);
  assert.equal(reworkRun?.run?.sessionId,entry.run.sessionId);
  assert.match(capturedPrompt,/改为 const x = 2/);
  const rec=loadReviewRecord(root,id);
  assert.equal(rec?.reworks?.length,1);
  assert.equal(rec.reworks[0].reworkId,body.id);
});
