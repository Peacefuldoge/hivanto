import './isolated-home.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,rmSync,realpathSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {connection,desktopPatch} from '../host/chat.mjs';
import {binding} from '../host/native.mjs';
import {validate} from '../host/settings.mjs';
import {serve} from '../host/server.mjs';
import {checkout,finishWorktree} from '../bridge/src/workspace.js';

const bin=fileURLToPath(new URL('../bin/hivantoji.mjs',import.meta.url));
function fixture(t){
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji home ')));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_')&&!k.startsWith('SWARM_')));
  env.SWARM_BRIDGE_HOME=join(dir,'removed-v0-checkout');
  const run=(cmd,...args)=>execFileSync(cmd,args,{env,cwd:dir,windowsHide:true,encoding:'utf8',stdio:'pipe'});
  return {dir,run,cli:(...args)=>run(process.execPath,bin,...args)};
}

test('single CLI validates installation scope and does not write during a dry run', t=>{
  const {dir,cli}=fixture(t);
  assert.equal(cli('--version').trim(),'2.8.0');
  const data=JSON.parse(cli('init','--dry-run','--client','deepseek','--client','codex','--max-members','2','--no-open'));
  assert.deepEqual(data.allowDirs,[]);
  assert.equal(data.maxMembers,2);
  assert.equal(data.autoOpen,false);
  assert.deepEqual(data.clients,['deepseek','codex']);
  assert.ok(!existsSync(data.file));
  assert.throws(()=>validate({env:{NODE_OPTIONS:'--inspect'}}));
  assert.throws(()=>validate({allowDirs:['../']}));
  assert.throws(()=>validate({clients:['unknown']}));
  assert.throws(()=>validate({maxMembers:9}));
  const conn=connection(binding(['deepseek','--unified','--allow-dir',dir]));
  assert.equal(conn.args[0],bin);
  assert.equal(conn.args[1],'mcp');
  assert.equal(conn.args[conn.args.indexOf('--schema')+1],'2.3.0');
  assert.equal(binding(['deepseek','--schema','1.5']).lead,'deepseek');
  assert.equal(binding(conn.args.slice(2)).lead,'deepseek');
  const old='# BEGIN swarm-workstation\n- {"insert":[{"id":"mcp-workstation"}]}\n# END swarm-workstation\n';
  const patch=desktopPatch(old,conn);
  assert.ok(patch.startsWith(old));
  assert.match(patch,/"serverName":"hivantoji"/);
  assert.equal(desktopPatch(patch,conn),patch);
});

test('worktrees CLI previews cleanup, preserves branches and restores an isolated checkout',async t=>{
  const {dir,run,cli}=fixture(t);
  const repo=join(dir,'example project');
  const git=(...args)=>run('git','-C',repo,...args).trim();
  run('git','init','-q','-b','main',repo);
  git('-c','user.name=Test','-c','user.email=test@example.invalid','-c','core.hooksPath=',
    '-c','commit.gpgSign=false','commit','--allow-empty','-qm','first');
  const base=git('rev-parse','HEAD');
  const id='12ab34cd56ef';
  const trees=(...args)=>JSON.parse(cli('worktrees',...args,'--root',repo));
  assert.deepEqual(trees('managed'),[]);
  await checkout(repo,id,base);
  await finishWorktree(repo,id,'failed');
  const [tree]=trees('managed');
  assert.equal(tree.status,'failed');
  assert.equal(tree.id,id);
  assert.ok(existsSync(tree.cwd));
  assert.throws(()=>trees('clean','--id',''),/编号/);
  assert.throws(()=>trees('restore','../example'),/编号/);
  assert.equal(trees('clean','--dry-run')[0].action,'would-remove');
  assert.ok(existsSync(tree.cwd));
  assert.equal(trees('clean','--id',id)[0].action,'removed');
  assert.ok(!existsSync(tree.cwd));
  assert.equal(git('rev-parse',tree.branch),base);
  assert.equal(trees('managed')[0].status,'removed');
  const restored=trees('restore',id);
  assert.equal(restored.status,'restored');
  assert.ok(existsSync(restored.cwd));
  writeFileSync(join(restored.cwd,'local.txt'),'keep me');
  assert.equal(trees('clean','--id',id)[0].action,'skipped');
  assert.ok(existsSync(join(restored.cwd,'local.txt')));
});

test('dashboard inventory uses the startup repository, redacts paths and tracks a locked worktree',async t=>{
  const {dir,run,cli}=fixture(t);
  const repo=join(dir,'project'), extra=join(dir,'第二个 worktree');
  run('git','init','-q','-b','main',repo);
  const git=(...args)=>run('git','-C',repo,'-c','user.name=Test','-c','user.email=test@example.invalid',
    '-c','core.hooksPath=','-c','commit.gpgSign=false',...args);
  git('commit','--allow-empty','-qm','first');
  git('worktree','add','-q','--detach',extra);
  git('worktree','lock','--reason','not for dashboard',extra);
  const data=JSON.parse(cli('worktrees','--root',repo));
  assert.equal(data.stats.total,2);
  assert.equal(data.stats.detached,1);
  assert.equal(data.stats.locked,1);
  assert.ok(data.rows.some(t=>t.path.endsWith('第二个 worktree')));
  assert.equal(cli('worktrees','--root',repo,'--format','tsv').trimEnd().split('\n').length,3);
  const host=await serve({list:[],scrub:String},':memory:',undefined,undefined,undefined,repo);
  t.after(()=>host.close());
  const res=await fetch(host.url+'worktrees?root='+encodeURIComponent(tmpdir()));
  const compact=await res.json();
  assert.equal(compact.stats.total,2);
  assert.equal(compact.rows[1].name,'第二个 worktree');
  assert.equal(compact.rows[0].head.length,8);
  assert.ok(!JSON.stringify(compact).includes('hivantoji home'));
  assert.ok(!JSON.stringify(compact).includes('not for dashboard'));
  git('worktree','unlock',extra);
  assert.equal((await (await fetch(host.url+'worktrees')).json()).stats.locked,0);
});
