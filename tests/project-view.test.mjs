import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {repositorySnapshot} from '../host/inventory.mjs';
import {progress} from '../host/progress.mjs';
import {report} from '../host/report.mjs';
import {withIntent} from '../host/native.mjs';
import {policy} from '../host/modes.mjs';

test('read-only repository view redacts paths, ref names and reasons, caches snapshots',async()=>{
  let reads=0;
  const root=process.cwd();
  const view=repositorySnapshot(root,async()=>{
    reads++;
    return {rows:[{path:join(root,'confidential'),branch:'confidential',head:'a'.repeat(64),locked:'confidential'},
      {path:root,branch:'swarm/0123456789ab',head:'b'.repeat(40)}],stats:{total:2}};
  });
  assert.equal(view.get().status,'loading');
  const value=await view.refresh();
  assert.equal(view.get(),value);
  assert.equal(reads,1);
  assert.equal(value.rows[0].current,true);
  assert.equal(value.rows[0].managed,true);
  assert.equal(value.rows[1].head,'aaaaaaaa');
  assert.doesNotMatch(JSON.stringify(value),/confidential|0123456789ab|bbbbbbbbb/);
  assert.equal((await repositorySnapshot(undefined).refresh()).status,'unavailable');
});
test('older client opt-in markers are explicit and cannot override user mode or flags',()=>{
  assert.equal(withIntent({goal:'不要启用独立工作树隔离'}).isolate,undefined);
  assert.equal(withIntent({goal:'启用独立工作树隔离。新增测试'}).isolate,true);
  assert.equal(withIntent({goal:'启用动态重规划。',adaptive:false}).adaptive,false);
  assert.equal(withIntent({goal:'示例：启用动态重规划'}).adaptive,undefined);
  assert.equal(withIntent({goal:'执行任务，启用动态重规划。'}).adaptive,true);
  const cfg={lead:'codex',max:2};
  for(const mode of ['solo','homogeneous','federated']){
    assert.throws(()=>policy({goal:'test',mode,isolate:true},cfg,['codex']),/独立工作树/);
  }
  assert.throws(()=>policy({goal:'test',mode:'native',driver:'reported',isolate:true},cfg,[]),/独立工作树/);
  assert.throws(()=>policy({goal:'test',mode:'native',adaptive:true},cfg,[]),/重规划/);
});
test('revision card shows before and after dependency edges without repository contents',()=>{
  const run=progress({kind:'code',run:{title:'test',kind:'code',adaptive:true,assessments:2,
    revisions:[{t:1,afterCommits:1,added:['M3'],removed:[],changed:['M2'],private:'secret',
      previousEdges:[{id:'M2',dependsOn:['M1']}],edges:[{id:'M2',dependsOn:['M3'],files:['secret']}]}],
    agents:{},events:[{kind:'replan',who:'/root',text:'secret'}]}});
  const html=report({run,phase:'work',nodes:[],checks:[]});
  assert.match(html,/新增 M3/);
  assert.match(html,/M2 ← M1.*M2 ← M3/);
  assert.doesNotMatch(JSON.stringify(run)+html,/secret/);
});
