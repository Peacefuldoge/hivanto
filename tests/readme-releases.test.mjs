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
  for(const [file,language] of [['README.md','zh'],['README.en.md','en']]){
    const body=read(file);
    const headings=[...body.matchAll(/^## (.+)$/gm)].map(m=>m[1]);
    assert.deepEqual(headings.slice(0,4),language==='zh'?
      ['核心特性','安装与升级','第一次协作','从哪里打开 Hivantoji']:
      ['Features','Install and upgrade','Your first task','Where to open Hivantoji']);
    assert.ok(body.includes('/releases/tag/v'+version+'"'));
    assert.ok(body.includes('start --open --root'));
    assert.ok(body.includes('node bin/hivantoji.mjs init'));
    for(const name of ['Project Workspace','Conversation Panel','Inline Card'])assert.ok(body.includes(name));
    for(const kind of ['workspace','overview','delivery','card','free-space','space-overview']){
      const path='docs/'+kind+'-'+version.split('.').slice(0,2).join('')+'-'+language+'.png';
      assert.ok(body.includes(path));
      assert.ok(readFileSync(new URL('../'+path,import.meta.url)).length>0);
    }
    assert.ok(body.includes('docs/watch-bunny.gif'));
  }
});
