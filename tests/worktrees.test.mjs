import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {worktrees} from '../host/worktrees.mjs';
import {serve} from '../host/server.mjs';
import {progress} from '../host/progress.mjs';

test('worktrees project only generated identities and whitelisted hashes',()=>{
  assert.equal(worktrees({kind:'team'}),undefined);
  const base='a'.repeat(64);
  const state={kind:'code',base,root:'/private/path',target:'private',run:{
    status:'paused',events:[],graph:[{id:'M1',files:['private.js'],dependsOn:['private']},
      {id:'private',files:[]}]},pending:{M1:'private'},git:{
      target:{id:'private',head:'private'},workers:{M1:{id:'../../private',head:base}}},
    checks:[{branch:'private',sha:'private',review:{approved:false,issues:['private']}}]};
  const rows=worktrees(state);
  assert.deepEqual(rows.map(r=>r.status),['ready','paused','rejected','paused']);
  assert.equal(rows[1].head,'aaaaaaaa');
  assert.doesNotMatch(JSON.stringify(rows),/private/);
  state.run.status='running';
  state.run.events.push({who:'/root/M1',kind:'resume'});
  assert.equal(worktrees(state)[1].status,'working');
});

test('desktop and host show the same real Git refs through rework and approval',{timeout:90000},async t=>{
  const folder=await realpath(await mkdtemp(join(tmpdir(),'hivantoji-trees-')));
  t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:3}));
  const root=join(folder,'example');
  execFileSync('git',['init','-q','-b','private-name',root]);
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
  git('config','user.name','Test');
  git('config','user.email','test@example.invalid');
  await writeFile(join(root,'private.txt'),'Initial');
  await writeFile(join(root,'.git','info','exclude'),'private.local\n');
  git('add','private.txt');
  git('-c','commit.gpgSign=false','commit','-qm','Base');
  const base=git('rev-parse','HEAD');
  const jobs=[
    {id:'M1',provider:'builder',task:'private',files:['value.mjs'],dependsOn:[]},
    {id:'M2',provider:'qa',task:'private',files:['value.test.mjs'],dependsOn:['M1']}
  ];
  const plan={goal:'private',scope:['.'],team:['lead','builder','qa'].map(id=>({id})),
    native:{base,read:[],jobs,tests:jobs[1].files}};
  let attempt=0,protectedFile;
  const rt={validate(){},scrub:String,probe:()=>({model:'local'}),open:()=>({
    close(){},async ask(prompt){
      const {job,sha,test}=JSON.parse(prompt.split('\n').at(-1));
      if(sha&&!test.passed){
        // An ignored local file can appear between testing and review.
        const candidate=git('worktree','list','--porcelain','-z').split('\0\0')
          .find(block=>block.includes('HEAD '+sha+'\0'));
        protectedFile=join(candidate.split('\0')[0].slice('worktree '.length),'private.local');
        await writeFile(protectedFile,'preserve me');
      }
      if(sha)return JSON.stringify({sha,approved:test.passed,issues:test.passed?[]:
        [{file:'value.mjs',reason:'private'}]});
      return JSON.stringify({files:{[job.files[0]]:job.files[0]==='value.mjs'?'export const v='+(++attempt)+';':
        "import assert from 'node:assert/strict'; import {v} from './value.mjs'; assert.equal(v,2);"}});
    }
  })};
  const snapshots=[];
  const host=await serve(rt,':memory:',{root,plan},undefined,s=>snapshots.push(progress(s).worktrees));
  t.after(()=>host.close());
  const response=await fetch(host.url+'code',{method:'POST',headers:{
    origin:new URL(host.url).origin,'content-type':'application/json'},body:'{}'});
  assert.equal(response.status,200);
  await host.finished;
  const state=host.snapshot();
  assert.equal(state.run.status,'done',state.run.result);
  const rows=progress(state).worktrees;
  assert.deepEqual(rows.map(r=>[r.id,r.status]),[
    ['base','ready'],['M1','submitted'],['M2','submitted'],['C1','rejected'],['C2','approved'],['target','merged']
  ]);
  assert.ok(snapshots.some(s=>s.find(r=>r.id==='M1')?.status==='working'));
  assert.ok(snapshots.some(s=>s.find(r=>r.id==='M1')?.status==='rework'));
  assert.ok(snapshots.some(s=>s.find(r=>r.id==='C2')?.status==='testing'));
  assert.equal(rows[1].commits,2);
  assert.deepEqual(rows[2].after,['M1']);
  assert.deepEqual(rows.at(-1).after,['C2']);
  assert.equal(rows.at(-1).head,rows[4].head);
  assert.equal(git('rev-parse','HEAD'),base);
  assert.doesNotMatch(JSON.stringify(rows),/private|example/);
  const actual=git('worktree','list','--porcelain');
  assert.equal(await readFile(protectedFile,'utf8'),'preserve me');
  assert.equal(actual.match(/^worktree /gm).length,2);
  for(const {id,branch,head} of rows.slice(1)){
    assert.equal(actual.includes('branch refs/heads/'+branch),id==='C1');
    assert.equal(git('rev-parse',branch).slice(0,8),head);
  }
  const status=await (await fetch(host.url+'status')).json();
  const panel=await (await fetch(host.url+'panel/state?id='+state.run.id,{headers:{'X-Swarm-View':'1'}})).json();
  assert.deepEqual(status.worktrees,rows);
  assert.deepEqual(panel.runs[0].worktrees,rows);
});
