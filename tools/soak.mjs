// Offline endurance test. Only committed snapshots of trusted local repositories.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
const {values,positionals}=parseArgs({allowPositionals:true,options:{rounds:{type:'string',default:'10'}}});
const rounds=Number(values.rounds);
if(!Number.isSafeInteger(rounds)||rounds<1||!positionals.length)throw Error('soak --rounds 10 <repo> ...');
const home=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-soak-')));
process.env.HIVANTOJI_HOME=home;
for(const key of Object.keys(process.env))if(/^(SWARM_|GIT_)/i.test(key))delete process.env[key];
const {develop}=await import('../host/code.mjs');
const {store}=await import('../host/store.mjs');
const {serve}=await import('../host/server.mjs');
const start=Date.now(),times=[];
let reads=0;
const plan={goal:'offline validation',team:[{id:'lead'},{id:'builder'},{id:'qa'}],
  files:['hv-soak.mjs','hv-soak.test.mjs'],tests:['hv-soak.test.mjs']};
const git=(cwd,...args)=>execFileSync('git',['-c','core.hooksPath=','-c','protocol.allow=never','-c','protocol.file.allow=always',...args],
  {cwd,stdio:'pipe',encoding:'utf8',windowsHide:true}).trim();
function offline(){
  let attempts=0;
  return {list:[],scrub:String,validate(){},probe:()=>({model:'offline'}),open(spec){return {close(){},ask(prompt){
    const {sha,test}=JSON.parse(prompt.split('\n').at(-1));
    if(spec.id==='builder')return JSON.stringify({files:{'hv-soak.mjs':'export default '+(++attempts)}});
    if(spec.id==='qa')return JSON.stringify({files:{'hv-soak.test.mjs':"import n from './hv-soak.mjs'; if(n!==2)throw Error('retry')"}});
    if(sha)return JSON.stringify({sha,approved:test.passed,issues:test.passed?[]:[{file:'hv-soak.mjs',reason:'return 2'}]});
    return JSON.stringify({M1:{files:[plan.files[0]],task:'build'},M2:{files:plan.tests,task:'test'}});
  }}}};
}
async function exercise(path,i){
  const root=join(home,'repo'+i),file=join(home,i+'.sqlite');
  git(home,'clone','--no-hardlinks','--single-branch','--',realpathSync.native(path),root);
  for(const [k,v] of [['user.name','Soak'],['user.email','test@example.invalid'],['commit.gpgSign','false']])git(root,'config',k,v);
  const base=git(root,'rev-parse','HEAD');
  assert.equal(git(root,'ls-files','--',...plan.files),'');
  const signal=new AbortController().signal;
  for(let n=0;n<rounds;n++){
    const rt=offline(),before=Date.now();
    let db=store(file),host;
    try{
      host=await serve(rt,file,undefined,undefined,undefined,root);
      const read=async(route)=>{
        const r=await fetch(host.url+route,{signal:AbortSignal.timeout(15000)});
        assert.equal(r.status,200);reads++;
        return r.json();
      };
      const paused=await develop(plan,rt,db.save,signal,root,null,'review');
      const id=paused.run.id;
      assert.equal(paused.checks[0].test.passed,false);
      assert.equal((await read('status?id='+id)).status,'paused');
      db.close();db=store(file);
      const [done]=await Promise.all([develop(plan,rt,db.save,signal,root,db.read(id)),read('history'),read('worktrees')]);
      assert.equal(done.run.status,'done');
      assert.equal(done.checks.length,2);
      assert.equal(git(root,'rev-parse',done.target),done.checks[1].sha);
      assert.equal(git(root,'rev-parse','HEAD'),base);
      assert.equal((await read('status?id='+id)).status,'done');
      assert.equal((await read('history')).length,n+1);
      assert.equal(git(root,'status','--porcelain'),'');
      times.push(Date.now()-before);
      console.log(JSON.stringify({project:i+1,round:n+1,ms:times.at(-1),reads}));
    }finally{await host?.close();db.close();}
  }
}
try{
  const results=await Promise.allSettled(positionals.map(exercise));
  for(const r of results)if(r.status==='rejected')throw r.reason;
  times.sort((a,b)=>a-b);
  console.log(JSON.stringify({passed:times.length,reads,p95ms:times[Math.ceil(times.length*.95)-1],elapsedMs:Date.now()-start}));
}finally{rmSync(home,{recursive:true,force:true,maxRetries:5});}
