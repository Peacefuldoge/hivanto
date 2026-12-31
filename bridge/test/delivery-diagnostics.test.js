import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateDelivery} from '../src/delivery.js';
import {runTests,suiteSummary} from '../src/runners.js';

test('delivery validation names the failed field without retaining the key or value',()=>{
  const files=['tests/a.test.mjs','b.md'];
  const payload=value=>({[files[0]]:value});
  const validate=out=>validateDelivery('M3',out,files);
  for(const [out,code,field] of [
    [undefined,'EMPTY'],[{},'EMPTY'],[[],'FORMAT'],['sensitive','FORMAT'],
    [{'../sensitive':'secret'},'OUT_OF_SCOPE'],[payload(42),'NOT_STRING','F1'],
    [payload(' \r\n'),'BLANK','F1'],[payload('sensitive\0'),'NUL','F1'],
    [{'b.md':'😀'.repeat(16000)+'X'},'TOO_LONG','F2']
  ]){
    assert.throws(()=>validate(out),error=>{
      assert.equal(error.code,'DELIVERY_'+code);
      assert.equal(error.rejection.file,field??null);
      assert.equal(error.rejection.member,'M3');
      assert.equal(error.rejection.allowedCount,2);
      assert.equal(error.rejection.limit,32000);
      if(code==='TOO_LONG')assert.equal(error.rejection.length,32001);
      assert.doesNotMatch(error.message+JSON.stringify(error),/sensitive|secret|tests\/a\.test|😀/);
      return true;
    });
  }
  assert.throws(()=>validateDelivery('M3',payload('ok'),files,true),e=>
    e.code==='DELIVERY_MISSING'&&e.rejection.file==='F2');
  assert.deepEqual(validate(payload('😀'.repeat(16000))),[files[0]]);
});

test('TAP failures survive clipping and retain only trusted numeric locations',()=>{
  const path='tests/a.test.mjs';
  const long='SENSITIVE'.repeat(1400);
  const locations=['C:\\Users\\中文 名\\tests\\a.test.mjs','C:\\\\Users\\\\private\\\\tests\\\\a.test.mjs',
    'file:///home/alice/project%20name/tests/a.test.mjs','<PROJECT>/tests/a.test.mjs','tests/a.test.mjs','/home/alice/other/file.js'];
  const output=[4,6,7,8,9,11].map((n,i)=>[
    'not ok '+n+' - '+long,
    '  ---',
    "  location: '"+locations[i]+":12:2'",
    "  error: 'unreadable: "+long+(i===0?' ERR_ACCESS_DENIED':'')+"'",
    "  code: '"+(i===0?'DONE_UNREADABLE':n===11?'ERR_ASSERTION':'ERR_ACCESS_DENIED')+"'",
    '  ...'
  ].join('\n')).join('\n')+'\n# pass 15\n# fail 6\n';
  const result=suiteSummary('node',output,[path],false);
  assert.deepEqual(result.failures.map(f=>f.id),[4,6,7,8,9,11]);
  assert.ok(result.failures.slice(0,5).every(f=>f.location==='T1:12:2'&&f.code==='ERR_ACCESS_DENIED'));
  assert.equal(result.failures.at(-1).code,'ERR_ASSERTION');
  assert.equal(result.failures.at(-1).location,undefined);
  assert.doesNotMatch(JSON.stringify(result),/SENSITIVE|private|PROJECT|中文|alice|Users|a\.test/);
});

test('real Node runner separates denied writes and assertions without leaking test output',async t=>{
  const root=await mkdtemp(join(tmpdir(),'hivantoji diagnostics '));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  await writeFile(join(root,'sample.test.mjs'),[
    "import test from 'node:test';import assert from 'node:assert/strict';import {writeFileSync} from 'node:fs';",
    "test('SENSITIVE',()=>writeFileSync('SENSITIVE','sensitive'));",
    "test('hidden',()=>assert.equal('token=SENSITIVE','secret'));"
  ].join('\n'));
  const result=await runTests(root,['sample.test.mjs'],AbortSignal.timeout(10000));
  assert.equal(result.passed,false);
  assert.deepEqual(result.suites[0].failures.map(f=>f.code),['ERR_ACCESS_DENIED','ERR_ASSERTION']);
  assert.doesNotMatch(JSON.stringify(result),/SENSITIVE|hidden|hivantoji diagnostics|token|secret/);
});
