import './isolated-home.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const cli=fileURLToPath(new URL('../bin/hivantoji.mjs',import.meta.url));

// Exercise the real CLI, fork, private admin API and HTTP server. Replace only
// the browser in the launching process, never opening the user's desktop.
function desktop(t,name){
  const home=join(process.env.HIVANTOJI_HOME,'临时 工作台 '+name);
  mkdirSync(home);
  const preload=join(home,'模拟 浏览器.mjs'),log=join(home,'launches.jsonl');
  writeFileSync(preload,`
    import cp from 'node:child_process';
    import fs from 'node:fs';
    import {EventEmitter} from 'node:events';
    import {syncBuiltinESMExports} from 'node:module';
    const exists=fs.existsSync;
    fs.existsSync=file=>/msedge\\.exe$|microsoft-edge$|Microsoft Edge$/.test(file)||exists(file);
    cp.spawn=(file,args,options)=>{
      const child=new EventEmitter();
      child.unref=()=>{};
      const app=args[0].startsWith('--app=');
      const url=app?args[0].slice(6):args.at(-1);
      const mode=app?'app':'default';
      fs.appendFileSync(process.env.LAUNCH_LOG,JSON.stringify({mode,file,args,url,options})+'\\n');
      setImmediate(async()=>{
        if(process.env.FAIL==='both')return child.emit('error',Error('cannot start'));
        child.emit('exit',0);
        if(process.env.SILENT===mode)return;
        // A browser can hand off to a running instance and return before GET.
        await new Promise(resolve=>setTimeout(resolve,120));
        const response=await fetch(url);
        if(!response.ok||!(await response.text()).includes('workspace.js'))process.exitCode=1;
      });
      return child;
    };
    syncBuiltinESMExports();
  `);
  const env={...process.env,HOME:home,USERPROFILE:home,HIVANTOJI_HOME:home,
    APPDATA:home,LOCALAPPDATA:home,'ProgramFiles(x86)':join(home,'应用 安装位置'),
    CODEX_HOME:join(home,'.codex'),WORKBUDDY_HOME:join(home,'.workbuddy'),
    LAUNCH_LOG:log,SWARM_DB:join(home,'任务 数据.sqlite'),SWARM_CODEX:process.execPath,
    SWARM_WORKBUDDY:process.execPath};
  delete env.SWARM_BRIDGE_CONFIG;
  const run=(args,overrides={})=>JSON.parse(execFileSync(process.execPath,[
    '--import',pathToFileURL(preload).href,cli,...args
  ],{encoding:'utf8',stdio:'pipe',windowsHide:true,cwd:home,env:{...env,...overrides},timeout:25000}));
  const launches=()=>readFileSync(log,'utf8').trim().split('\n').map(line=>JSON.parse(line));
  t.after(()=>{
    run(['hub','stop']);
    for(const [, ,root] of run(['space','catalog']))run(['workspace','stop','--root',root]);
  });
  return {run,launches};
}

test('desktop hub and new space request visible windows from a path with spaces and Unicode',t=>{
  const {run,launches}=desktop(t,'windows');
  const hub=run(['hub','--open','--app']);
  const space=run(['space','create','新 工作区']);
  assert.equal(hub.browserRequested,true);
  assert.equal(space.browserRequested,true);
  const calls=launches();
  assert.deepEqual(calls.map(c=>c.mode),['app','default']);
  assert.deepEqual(calls[0].args,['--app='+calls[0].url]);
  assert.equal(new URL(calls[0].url).searchParams.get('view'),'workspace');
  assert.notEqual(calls[0].url.split('?')[0],calls[1].url);
  for(const call of calls){
    assert.equal(call.options.shell,false);
    assert.notEqual(call.options.windowsHide,true);
  }
  assert.doesNotMatch(JSON.stringify({hub,space}),/127\.0\.0\.1|https?:|adminKey/);
  assert.equal(run(['space','catalog'])[0][0],space.id);
});

test('a silent app handoff retries the same live hub once in the default browser',t=>{
  const {run,launches}=desktop(t,'hub');
  run(['hub','--open','--app']);
  const second=run(['hub','--open','--app'],{SILENT:'app'});
  assert.equal(second.reused,true);
  const calls=launches();
  assert.deepEqual(calls.map(c=>c.mode),['app','app','default']);
  assert.equal(new Set(calls.map(c=>c.url)).size,1);
});

test('new space recovers from a silent default handler without creating a second space',t=>{
  const {run,launches}=desktop(t,'space');
  const result=run(['space','create'],{SILENT:'default'});
  const calls=launches();
  assert.deepEqual(calls.map(c=>c.mode),['default','app']);
  assert.equal(calls[0].url,calls[1].url);
  assert.deepEqual(run(['space','catalog']).map(([id])=>id),[result.id]);
});

test('desktop launch failure is visible and contains no private URL',t=>{
  const {run,launches}=desktop(t,'failure');
  assert.throws(()=>run(['hub','--open','--app'],{FAIL:'both'}),error=>{
    assert.match(error.stderr,/Hivantoji · .*浏览器/);
    assert.doesNotMatch(error.stderr,/127\.0\.0\.1|https?:|adminKey/);
    return true;
  });
  assert.deepEqual(launches().map(c=>c.mode),['app','default']);
});
