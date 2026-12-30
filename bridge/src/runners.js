import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,cp,mkdir} from 'node:fs/promises';
import {basename,dirname,join,isAbsolute} from 'node:path';
import {tmpdir,homedir} from 'node:os';
import {locate} from './config.js';
const exec=promisify(execFile);
export function language(path){
  if(/\.test\.[cm]?js$/.test(path))return 'node';
  if(/(?:^|\/)(?:test[\w-]*|[\w-]+_test)\.py$/.test(path))return 'python';
  if(path.endsWith('.rs'))return 'rust';
  throw Error('不支持的测试文件 '+path);
}
function failureCode(detail){
  if (/\b(?:ERR_ACCESS_DENIED|EACCES|EPERM|PermissionError)\b/.test(detail)) return 'ERR_ACCESS_DENIED';
  if (/\b(?:ERR_ASSERTION|AssertionError)\b|assertion .* failed/.test(detail)) return 'ERR_ASSERTION';
  if (/\b(?:ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|ModuleNotFoundError)\b/.test(detail)) return 'ERR_MODULE_NOT_FOUND';
  if (/\btestTimeoutFailure\b/.test(detail)) return 'ERR_TEST_TIMEOUT';
  if (/^# (?:skipped|todo|cancelled) [1-9]|skipped=[1-9]|[1-9]\d* ignored;/m.test(detail)) return 'ERR_TEST_SKIPPED';
  return 'ERR_TEST_FAILURE';
}

function location(detail,files){
  const line=detail.match(/^\s*location:\s*['"]?([^\r\n]+?):(\d{1,8}):(\d{1,8})['"]?\s*$/m);
  if(!line)return;
  let path=line[1];
  try{path=decodeURIComponent(path);}catch{/* Ignore malformed file URIs. */}
  path=path.replace(/\\+/g,'/');
  const index=files.findIndex(f=>path===f||path.endsWith('/'+f));
  if(index>=0)return 'T'+(index+1)+':'+line[2]+':'+line[3];
}

// The process output is untrusted. Extract the complete failure list before
// clipping the display text. Do not persist names, assertions, paths or stdout.
export function suiteSummary(kind,output,files,passed,runnerError){
  const failures=[];
  const summary=[];
  if(kind==='node'){
    let current;
    const finish=()=>{
      if(!current)return;
      const {id,lines}=current;
      const detail=lines.join('\n');
      const at=location(detail,files);
      failures.push({id,code:failureCode(detail),...(at?{location:at}:{})});
    };
    for(const line of output.split(/\r?\n/)){
      const test=line.match(/^\s*(not ok|ok) (\d{1,8})\b/);
      if(test){
        finish();
        current=test[1]==='ok'?null:{id:Number(test[2]),lines:[]};
      }else if(current)current.lines.push(line);
      if(/^# (?:tests|pass|fail|skipped|todo|cancelled) \d{1,8}$/.test(line))summary.push(line);
    }
    finish();
  }else{
    const results=kind==='python'?/^Ran \d{1,8} tests? in /gm:/^test result: (?:ok|FAILED)\. \d{1,8} passed; \d{1,8} failed;/gm;
    summary.push(...output.match(results)||[]);
  }
  if(!passed&&(runnerError||!failures.length)){
    failures.push({id:0,code:runnerError||failureCode(output)});
  }
  const log=[...summary,...failures.map(f=>'#'+f.id+' '+f.code+(f.location?' '+f.location:''))].join('\n');
  return {kind,passed,failures,log:log.slice(0,5600)};
}

export async function runTests(cwd,files,signal){
  const env={};
  for(const key of ['SystemRoot','TEMP','TMP','TMPDIR','LANG'])if(process.env[key])env[key]=process.env[key];
  const results=[];
  const parent=process.env.SWARM_TEST_TMPDIR||tmpdir();
  if(!isAbsolute(parent))throw Error('SWARM_TEST_TMPDIR 需要绝对路径');
  if(process.env.SWARM_TEST_TMPDIR)await mkdir(parent,{recursive:true,mode:0o700});
  const scratch=await mkdtemp(join(parent,'swarm-check-'));
  if(process.env.SWARM_TEST_TMPDIR)env.TEMP=env.TMP=env.TMPDIR=scratch;
  const copy=join(scratch,'project');
  async function run(kind,bin,args,dir,options,passed){
    signal.throwIfAborted();
    let ok=false,log='',runnerError;
    try {
      if(!bin)throw Error('未找到 '+kind+' 测试工具');
      const {stdout,stderr}=await exec(bin,args,{cwd:dir,env:options,signal,timeout:120000,windowsHide:true,maxBuffer:512000});
      log=stdout+'\n'+stderr;
      ok=passed(log);
      if(!ok)runnerError=failureCode(log);
    }catch(e){
      signal.throwIfAborted();
      log=[e.stdout,e.stderr].filter(Boolean).join('\n');
      if(!bin||e.code==='ENOENT')runnerError='RUNNER_UNAVAILABLE';
      else if(e.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER')runnerError='RUNNER_OUTPUT_LIMIT';
      else if(e.killed)runnerError='ERR_TEST_TIMEOUT';
      else if(!log)runnerError='RUNNER_FAILED';
    }
    results.push(suiteSummary(kind,log,files,ok,runnerError));
  }
  try {
    const of=kind=>files.filter(f=>language(f)===kind);
    const js=of('node'),py=of('python'),rs=of('rust');
    if(js.length)await run('node',process.execPath,['--permission','--allow-fs-read='+cwd,'--test','--test-isolation=none',
      '--test-reporter=tap',...js],cwd,env,s=>/^# pass [1-9]\d*\s*$/m.test(s)&&/^# fail 0\s*$/m.test(s)&&!/^# (?:skipped|todo|cancelled) [1-9]/m.test(s));
    if(py.length||rs.length){
      await cp(cwd,copy,{recursive:true,filter:p=>!['.git','node_modules','target','.venv','__pycache__'].includes(basename(p))});
    }
    for(const file of py){
      const python=process.env.SWARM_PYTHON||
        [locate('python3'),locate('python'),locate('python',[join(homedir(),'Work','miniforge3','python.exe')])]
          .find(bin=>bin&&!/WindowsApps[\\/]python/i.test(bin));
      await run('python',python,['-B','-E','-s','-m','unittest','discover','-s',dirname(file),'-p',basename(file)],
        copy,env,s=>/^Ran [1-9]\d* tests? in /m.test(s)&&/^OK\s*$/m.test(s)&&!/skipped=/.test(s));
    }
    if(rs.length){
      const cargoEnv={...env};
      for(const key of ['PATH','USERPROFILE','HOME','CARGO_HOME','RUSTUP_HOME','LIB','INCLUDE','PATHEXT'])
        if(process.env[key])cargoEnv[key]=process.env[key];
      const cargo=process.env.SWARM_CARGO||locate('cargo',[join(homedir(),'.cargo','bin',process.platform==='win32'?'cargo.exe':'cargo')]);
      await run('rust',cargo,['test','--workspace','--offline','--color','never'],
        copy,cargoEnv,s=>/^test result: ok\. [1-9]\d* passed;/m.test(s)&&!/[1-9]\d* ignored;/.test(s));
    }
    return {passed:results.length>0&&results.every(r=>r.passed),log:results.map(r=>r.kind+'\n'+r.log).join('\n').slice(0,20000),
      suites:results.map(({kind,passed,failures})=>({kind,passed,failures}))};
  }finally{await rm(scratch,{recursive:true,force:true,maxRetries:3});}
}
