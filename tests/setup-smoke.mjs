// Launch against an isolated checkout with a recording client, never a real profile.
import {execFileSync} from 'node:child_process';
import {cpSync,existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,basename} from 'node:path';
import assert from 'node:assert/strict';
const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji setup ')));
try{
  for(const name of ['bin','host','tools','bridge','skills','native-swarm','package.json','package-lock.json'])
    cpSync(name,join(dir,name),{recursive:true,filter:path=>!['node_modules','.swarm-local','__pycache__'].includes(basename(path))});
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(GIT_|SWARM_)/i.test(k)));
  Object.assign(env,{CODEX_HOME:join(dir,'fake'),HIVANTOJI_HOME:dir,SWARM_CODEX:process.execPath});
  writeFileSync(join(dir,'config.json'),'{"clients":["codex"]}');
  writeFileSync(join(dir,'mcp'),"import fs from 'node:fs'; fs.writeFileSync('registered.json',JSON.stringify(process.argv.slice(2)));");
  const setup=(...args)=>execFileSync(process.execPath,['bin/hivantoji.mjs','setup',...args],
    {cwd:dir,env,windowsHide:true,stdio:'inherit'});
  setup('--dry-run');
  assert.ok(!existsSync(join(dir,'node_modules')));
  setup();
  const recorded=JSON.parse(readFileSync(join(dir,'registered.json')));
  assert.deepEqual(recorded.slice(0,2),['add','hivantoji']);
  assert.ok(recorded.includes('--registered'));
  assert.ok(recorded.includes('--projects'));
  assert.ok(!recorded.includes('--root')&&!recorded.includes('--allow-dir'));
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'config.json'))).allowDirs,[]);
  assert.ok(existsSync(join(dir,'fake/skills/hivantoji/SKILL.md')));
  const pkg=join(dir,'node_modules/qrcode-generator/package.json');
  writeFileSync(pkg,'{}');
  setup();
  assert.equal(JSON.parse(readFileSync(pkg)).version,'2.0.4');
  console.log('Clean setup, registration and repair passed.');
}finally{rmSync(dir,{recursive:true,force:true,maxRetries:5});}
