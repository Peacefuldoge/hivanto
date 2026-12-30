import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {resident} from '../src/resident.js';
import {sourceDraft} from '../src/source-draft.js';
import {setTimeout as delay} from 'node:timers/promises';
import {archive} from '../src/archive.js';
import {Engine} from '../src/engine.js';

const provider={id:'peer',kind:'acp',command:process.execPath,available:true,
  args:[fileURLToPath(new URL('./fixtures/agent.mjs',import.meta.url)),'simple']};
test('ACP reuses one session, serializes prompts and closes permanently',async t=>{
  let starts=0;
  const s=resident({provider,model:'m2',timeoutMs:7000,onSession:()=>starts++});
  t.after(()=>s.close());
  const signal=AbortSignal.timeout(9000);
  const first=s.ask('alpha',signal);
  await assert.rejects(s.ask('concurrent',signal),/并发/);
  assert.equal(await first,'reply m2 alpha');
  assert.equal(await s.ask('beta',signal),'reply m2 beta');
  assert.equal(starts,1);
  await s.close();
  await assert.rejects(s.ask('gamma',signal),/关闭/);
});
test('source delivery preserves Python keywords while normal output is scrubbed',async t=>{
  const raw=JSON.stringify({files:{'a.py':'with self.subTest(token=token):\n    pass'}});
  for(const sourceFiles of [true,false]){
    const s=resident({provider,sourceFiles});
    t.after(()=>s.close());
    const result=await s.ask(raw,AbortSignal.timeout(9000));
    if(sourceFiles)assert.ok(result.endsWith(raw));
    else assert.match(result,/\[hidden\]/);
  }
});
test('draft only decodes scoped file values, including safe prefixes of incomplete strings',()=>{
  const parse=text=>sourceDraft(text,['a.js','b.js']);
  for(const text of [
    '{"prompt":"wrong","files":{"a.js":"no"}}',
    '{"files":{"unknown":{"a.js":"no"}}}',
    '{"files":{"a.js":"\\u0000"}}',
    '{"files":{"a.js":"\\q"}}',
    '{"files":{"a.js":"'+'x'.repeat(32001)+'"}}'
  ])assert.deepEqual(parse(text),{});
  assert.deepEqual(parse('{"files":{"a.js":"escaped \\" and \\\\ backslash","b.js":"bee\\ud83d'),{
    'a.js':'escaped " and \\ backslash','b.js':'bee'
  });
  assert.deepEqual(parse('{"files":{"b.js":"bee\\ud83d\\udc1d\\'),{'b.js':'bee🐝'});
  assert.deepEqual(parse('{"files":{"a.js":"ok"},"b.js":"private"}'),{'a.js':'ok'});
  const files={'a.js':'line\n"\\\\🎉\u0002test','b.js':'原任务\n"x"'};
  const data=JSON.stringify({files:{...files,'secret.js':'HIDDEN'},advice:'HIDDEN'});
  for(let i=0;i<=data.length;i++){
    for(const [path,value] of Object.entries(parse(data.slice(0,i)))){
      assert.ok(Object.hasOwn(files,path)&&files[path].startsWith(value));
      assert.doesNotMatch(value,/[\ud800-\udbff]$/);
    }
  }
  assert.deepEqual(parse(data),files);
});
for(const kind of ['acp','codex'])test(kind+' handoff captures only visible scoped drafts and stops one session',
  {timeout:15000},async t=>{
    const args=kind==='acp'?[provider.args[0],'draft']:
      [fileURLToPath(new URL('./fixtures/app-server.mjs',import.meta.url))];
    const spec={...provider,id:kind,kind,args};
    const worker=resident({provider:spec,sourceFiles:true});
    const peer=resident({provider:spec,sourceFiles:true});
    t.after(()=>Promise.all([worker.close(),peer.close()]));
    const deadline=AbortSignal.timeout(9000);
    const active=new AbortController();
    const answer=kind==='acp'?'reply m1 ok':'final answer';
    assert.equal(await worker.ask('ok',deadline),answer);
    const files=['a.js','b.js'];
    assert.deepEqual(worker.draft(files),{});
    const rejected=assert.rejects(worker.ask('hang',active.signal),/handoff/);
    assert.equal(await peer.ask('ok',deadline),answer);
    while(!worker.draft(files)['b.js'])await delay(20,undefined,{signal:deadline});
    assert.deepEqual(worker.draft(files),{'a.js':'first','b.js':'work\nin progress'});
    active.abort(Error('handoff'));
    await Promise.all([rejected,worker.close()]);
    assert.deepEqual(worker.draft(files),{});
    await assert.rejects(worker.ask('late',deadline),/handoff/);
    assert.equal(await peer.ask('ok',deadline),answer);
  });
test('shared archive persists only a public projection and survives reopening',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'archive-'));
  const file=join(dir,'tasks.sqlite');
  const engine=new Engine({limit:1,demo:true,timeoutMs:5000,providers:new Map([['peer',provider]])},
    async ctx=>ctx.write('PRIVATE_OUTPUT'));
  const close=archive(engine,file);
  const id=await engine.start({title:'Review',provider:'peer',prompt:'PRIVATE_PROMPT'});
  await engine.wait(id,5000);
  close();
  const db=new DatabaseSync(file);
  const {data}=db.prepare('SELECT data FROM bridge_runs').get();
  db.close();
  await unlink(file);
  await rmdir(dir);
  assert.doesNotMatch(data,/PRIVATE_OUTPUT|PRIVATE_PROMPT/);
  assert.equal(JSON.parse(data).status,'done');
});
