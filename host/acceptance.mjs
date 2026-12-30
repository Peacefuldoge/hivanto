import {createHash} from 'node:crypto';
import {lstat,readFile,realpath} from 'node:fs/promises';
import {join} from 'node:path';

const hash=data=>createHash('sha256').update(data).digest('hex');
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const requireValid=ok=>{if(!ok)throw Error('验收契约无效，请核对范围、入口摘要和每组独立正反例');};

// Only read explicitly pinned local inputs. Their bytes are never appended to
// a prompt or test report. A workspace entry need not exist in the Git index.
async function verifyInput(root,{path,sha256}){
  try{
    let file=root;
    for(const part of path.split('/')){
      file=join(file,part);
      if((await lstat(file)).isSymbolicLink())throw Error();
    }
    const stat=await lstat(file);
    if(!stat.isFile()||stat.nlink!==1||stat.size>8*1024*1024||await realpath(file)!==file||
       hash(await readFile(file))!==sha256)throw Error();
  }catch{throw Error('验收依据缺失、已改变或路径不安全，请核对后重新规划');}
}

export function checkScope(acceptance,files){
  if(acceptance&&files.some(f=>acceptance.protectedFiles.has(f.toLowerCase())))
    throw Error('成员不能改写独立验收用例、样本或已锁定的入口');
}

// A contract can only add checks. Nothing in a model reply may relax it.
// Existing plans keep their old gate and explicitly show unverified coverage.
export async function loadAcceptance(state,bridge,root){
  const {plan}=state;
  if(plan.acceptance===undefined){
    if(state.acceptance)throw Error('续作缺少原验收依据');
    return;
  }
  const {rules,entries,families}=plan.acceptance||{};
  requireValid(typeof rules==='string'&&rules.trim()&&rules.length<=3000&&Array.isArray(entries)&&
    entries.length>0&&entries.length<=8&&Array.isArray(families)&&families.length>0&&families.length<=6);
  const scope=plan.scope||['.'];
  const store=await realpath(root);
  const base=await bridge.explore(store,scope);
  const protectedFiles=new Set(),names=new Set(),checks=[];
  const protect=(file,entry=false)=>{
    requireValid(typeof file==='string'&&file.length<=180);
    // Batch scripts are fingerprinted only, never run as acceptance tests.
    requireValid(bridge.inScope(file,scope,{entry})&&!protectedFiles.has(file.toLowerCase()));
    protectedFiles.add(file.toLowerCase());
  };
  for(const item of entries){
    requireValid(digest(item?.sha256));
    protect(item.path,true);
  }
  for(const family of families){
    requireValid(typeof family?.name==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(family.name)&&!names.has(family.name));
    names.add(family.name);
    const {artifact}=family;
    if(artifact!==undefined){
      requireValid(digest(artifact?.sha256));
      protect(artifact.fixture);
      requireValid(base.index.includes(artifact.fixture));
    }
    for(const kind of ['positive','negative',...(artifact?['artifact']:[])]){
      const file=kind==='artifact'?artifact.test:family[kind];
      protect(file);
      requireValid(bridge.language(file)==='node'&&base.index.includes(file));
      // Confirm the baseline is an ordinary blob, not a symlink.
      await base.read([file]);
      checks.push({name:family.name,kind,file,artifact:kind==='artifact'?artifact:null});
    }
  }
  const verify=async()=>{
    for(const item of entries)await verifyInput(store,item);
  };
  await verify();
  const fingerprint=hash(JSON.stringify({base:base.base,rules,entries,families}));
  if((state.acceptance&&state.acceptance.fingerprint!==fingerprint)||
     (['review','decision'].includes(state.phase)&&state.checks?.at(-1)?.test?.acceptance?.fingerprint!==fingerprint))
    throw Error('续作验收依据已改变');
  state.acceptance={fingerprint,context:{rules,entries:entries.map(({path,sha256})=>({path,sha256})),
    families:[...names],instruction:'遵循本批次的验收规则，覆盖指定的正反例。遇到未定义的行为时说明缺少的依据。'}};
  return {base:base.base,verify,protectedFiles,async validate(cwd,test,signal){
    await verify();
    const results=[];
    for(const {name,kind,file,artifact} of checks){
      signal.throwIfAborted();
      if(artifact)await verifyInput(cwd,{path:artifact.fixture,sha256:artifact.sha256});
      // Separate processes prevent one passing suite masking an empty one.
      const result=await bridge.runTests(cwd,[file],signal);
      results.push({name,kind,passed:result.passed});
      if(!result.passed)test.passed=false;
      // Raw output, paths and fixture data from independent tests stay local.
    }
    const artifacts=results.filter(c=>c.kind==='artifact');
    test.acceptance={fingerprint,results,passed:results.every(c=>c.passed),
      artifacts:artifacts.some(c=>!c.passed)?'failed':artifacts.length===families.length?'verified':'unverified'};
    test.log=[...results.map(c=>c.name+' '+c.kind+' '+(c.passed?'PASS':'FAIL')),test.log].join('\n').slice(0,20000);
  }};
}

export function coverage(state){
  const last=state.checks?.at(-1),gate=last?.test?.acceptance;
  return {contract:!!state.plan?.acceptance,families:state.acceptance?.context?.families?.length||0,
    passed:typeof gate?.passed==='boolean'?gate.passed:null,
    artifacts:['verified','failed'].includes(gate?.artifacts)?gate.artifacts:'unverified',
    merged:state.run.status==='done'&&last?.review?.approved===true&&state.git?.target?.head===last.sha};
}
