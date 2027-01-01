import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';

test('both release READMEs keep the current and two previous summaries',()=>{
  const readDir=readdirSync(new URL('../docs/',import.meta.url));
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
      ['功能演示','安装与升级','第一次协作','从哪里打开 Hivantoji']:
      ['Product tour','Install and upgrade','Your first task','Where to open Hivantoji']);
    assert.ok(body.includes('/releases/tag/v'+version+'"'));
    assert.ok(body.includes('start --open --root'));
    assert.ok(body.includes('node bin/hivantoji.mjs init'));
    for(const name of ['Project Workspace','Conversation Panel','Inline Card'])assert.ok(body.includes(name));
    for(const kind of ['workspace','overview','delivery','card','free-space','space-overview']){
      // The docs refresh scripts version the screenshots independently
      // from the CLI, and both languages must use the latest checked-in set.
      const prefix='docs/'+kind+'-',suffix='-'+language+'.png';
      const versions=readDir.filter(f=>f.startsWith(kind+'-')&&f.endsWith(suffix))
        .map(f=>f.slice(kind.length+1,-suffix.length)).filter(v=>/^2\d+$/.test(v)).sort((a,b)=>Number(b)-Number(a));
      assert.ok(versions.length,'Missing screenshots: '+kind+' '+language);
      const path=prefix+versions[0]+suffix;
      assert.ok(body.includes(path));
      assert.ok(readFileSync(new URL('../'+path,import.meta.url)).length>0);
    }
    assert.ok(body.includes('docs/watch-bunny.gif'));
  }
});

test('all six README tours pair features with local GIFs and the current installer',()=>{
  const file=path=>readFileSync(new URL('../'+path,import.meta.url));
  const {version}=JSON.parse(file('package.json'));
  for(const pkg of ['bridge/package.json','host/dsh-workstation/package.json','package-lock.json'])
    assert.equal(JSON.parse(file(pkg)).version,version);
  assert.ok(file('Install-Hivantoji.cmd').toString().includes('"'+version+'"'));
  assert.ok(file('CHANGELOG.md').toString().includes('/releases/tag/v'+version+')'));
  for(const path of ['README.md','README.zh-TW.md','README.en.md','README.ja.md','README.ko.md','README.ms.md']){
    const md=file(path).toString();
    assert.ok(md.includes('/releases/download/v'+version+'/Hivantoji-Setup.exe'),path);
    assert.ok(md.includes('href="CHANGELOG.md"'));
    assert.doesNotMatch(md,/^## 核心特性$/m);
    const rows=md.split('<table>')[1].split('</table>')[0].split('<tr>').slice(1);
    assert.equal(rows.length,6,path);
    const seen=new Set();
    for(const row of rows){
      assert.equal(row.match(/<td /g)?.length,2);
      assert.match(row,/<h3>.+<\/h3>/);
      const src=row.match(/<img src="(docs\/tour\/[\w-]+\.gif)" alt="[^"]+"/)?.[1];
      assert.ok(src,path);
      assert.equal(file(src).subarray(0,6).toString(),'GIF89a');
      seen.add(src);
    }
    assert.equal(seen.size,6);
  }
});
