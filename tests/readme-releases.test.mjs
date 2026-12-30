import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('both release READMEs keep the current and two previous summaries',()=>{
  const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const version=JSON.parse(read('package.json')).version;
  const lists=['README.md','README.en.md'].map(file=>
    [...read(file).matchAll(/^\*\*(?:New in )?v(\d+\.\d+\.\d+)(?: 新增)?\*\*/gm)].map(m=>m[1]));
  assert.deepEqual(...lists);
  assert.equal(new Set(lists[0]).size,3);
  assert.equal(lists[0].length,3);
  assert.equal(lists[0][0],version);
  assert.deepEqual(lists[0],[...lists[0]].sort((a,b)=>b.localeCompare(a,'en',{numeric:true})));
});
