import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readdirSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {join,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {allocateNative} from '../host/native-trees.mjs';
import {controls} from '../host/native.mjs';
import {visual} from '../host/progress.mjs';

const git=(cwd,...args)=>execFileSync('git',['-c','core.hooksPath=','-c','commit.gpgSign=false',...args],
  {cwd,encoding:'utf8',windowsHide:true}).trim();
function fixture(t,ignored=true){
  const outer=realpathSync(mkdtempSync(join(tmpdir(),'hivantoji-isolation-')));
  t.after(()=>rmSync(outer,{recursive:true,force:true,maxRetries:4}));
  const root=join(outer,'a repo');
  mkdirSync(root);
  git(root,'init','-q');
  git(root,'config','user.name','Test');
  git(root,'config','user.email','test@example.invalid');
  writeFileSync(join(root,'tracked.txt'),'base');
  if(ignored)writeFileSync(join(root,'.gitignore'),'/.swarm-local/\n');
  git(root,'add','.');
  git(root,'commit','-qm','base');
  return {root,outer};
}

test('a native turn delegates into actual checkouts, shows dirty files and commits but exposes no paths to the panel',async t=>{
  const {root}=fixture(t);
  writeFileSync(join(root,'existing.txt'),'private work');
  const before=git(root,'status','--porcelain');
  let done=false;
  const api=await controls({root,file:':memory:',max:2,lead:'codex'},{
    list:[],scrub:String,createWatcher({emit}){
      let started=false;
      return {async poll(){
        if(!started){for(const id of ['M1','M2'])emit({kind:'spawn',id});started=true;}
        if(done)for(const id of ['M1','M2'])emit({kind:'done',id});
        return {bound:true,done};
      }};
    }
  });
  t.after(()=>api.close());
  const start=await api.start({goal:'原生蜂群',isolate:true});
  assert.equal(start.isolate,true);
  assert.match(start.action,/assignments/);
  const [a,b]=start.assignments;
  assert.equal(a.id,'M1');
  assert.equal(b.id,'M2');
  assert.ok(a.cwd.startsWith(join(root,'.swarm-local','native-')));
  assert.notEqual(a.cwd,b.cwd);
  assert.notEqual(a.branch,b.branch);
  assert.equal(git(a.cwd,'branch','--show-current'),a.branch);
  assert.equal(git(b.cwd,'branch','--show-current'),b.branch);
  assert.equal(git(root,'worktree','list','--porcelain').split('worktree ').length-1,3);
  writeFileSync(join(a.cwd,'tracked.txt'),'edited');
  writeFileSync(join(a.cwd,'private-name.txt'),'private details');
  assert.equal(readFileSync(join(b.cwd,'tracked.txt'),'utf8'),'base');
  writeFileSync(join(b.cwd,'tracked.txt'),'delivered');
  git(b.cwd,'commit','-qam','deliver');
  done=true;
  const deadline=Date.now()+16000;
  let last;
  do{await new Promise(resolve=>setTimeout(resolve,80));last=await api.status();}
  while(last.status==='running'&&Date.now()<deadline);
  assert.equal(last.status,'done',last.result);
  const [,first,second]=last[visual].worktrees;
  assert.deepEqual([first.status,first.files,first.dirty,first.commits],['dirty',2,2,0]);
  assert.deepEqual([second.status,second.files,second.dirty,second.commits],['submitted',1,0,1]);
  assert.equal(second.head,git(b.cwd,'rev-parse','HEAD').slice(0,8));
  assert.doesNotMatch(JSON.stringify(last[visual]),/private|hivantoji-isolation-|tracked\.txt/);
  assert.equal(git(root,'status','--porcelain'),before);
  assert.equal(readFileSync(join(root,'tracked.txt'),'utf8'),'base');
  assert.equal(readFileSync(join(root,'existing.txt'),'utf8'),'private work');
});

function homeForTest(t,home){
  const prior=process.env.HIVANTOJI_HOME;
  process.env.HIVANTOJI_HOME=home;
  t.after(()=>{
    if(prior===undefined)delete process.env.HIVANTOJI_HOME;
    else process.env.HIVANTOJI_HOME=prior;
  });
}

test('native isolation refuses an out-of-scope fallback, groups trees under an authorized parent and detects replaced branches',async t=>{
  const {root,outer}=fixture(t,false);
  homeForTest(t,join(root,'local-home'));
  await assert.rejects(allocateNative({root,scope:['src']},1),/整仓/);
  await assert.rejects(allocateNative({root,allowedRoots:[root]},1),/授权项目上级/);
  const plan=await allocateNative({root,allowedRoots:[outer]},1);
  const {cwd}=plan.initial.slots[0];
  assert.ok(cwd.startsWith(join(outer,'.hivantoji','worktrees')+sep));
  assert.deepEqual(readdirSync(outer).sort(),['.hivantoji','a repo']);
  const before=await plan.refresh(true);
  assert.equal(before.sourceChanged,false);
  writeFileSync(join(root,'changed.txt'),'external');
  git(cwd,'switch','-q','-c','different');
  const after=await plan.refresh(true);
  assert.equal(after.sourceChanged,true);
  assert.equal(after.slots[0].invalid,true);
  assert.equal(readFileSync(join(root,'changed.txt'),'utf8'),'external');
});

test('native isolation prefers a separately authorized Hivantoji home and keeps native branches accessible',async t=>{
  const {root,outer}=fixture(t,false);
  const home=join(outer,'custom home');
  mkdirSync(home);
  homeForTest(t,home);
  const plan=await allocateNative({root,allowedRoots:[root,home]},2);
  const {slots,sourceChanged}=await plan.refresh(true);
  assert.equal(sourceChanged,false);
  for(const {cwd,branch} of slots){
    assert.ok(cwd.startsWith(join(home,'worktrees')+sep));
    assert.equal(git(cwd,'branch','--show-current'),branch);
  }
  assert.deepEqual(readdirSync(outer).sort(),['a repo','custom home']);
});

test('native isolation rejects a redirected worktree directory before creating any nested folders',async t=>{
  const {root,outer}=fixture(t,false);
  const home=join(outer,'home'),outside=join(outer,'outside');
  mkdirSync(home);
  mkdirSync(outside);
  homeForTest(t,home);
  symlinkSync(outside,join(home,'worktrees'),process.platform==='win32'?'junction':'dir');
  await assert.rejects(allocateNative({root,allowedRoots:[root,home]},1),/符号链接/);
  assert.deepEqual(readdirSync(outside),[]);
  assert.equal(git(root,'worktree','list','--porcelain').split('worktree ').length-1,1);
});
