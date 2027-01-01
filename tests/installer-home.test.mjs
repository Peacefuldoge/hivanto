import test from 'node:test';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';

// Compile the real WinForms handlers against a temporary CLI. No installed
// Hivantoji files, user projects, browser, or network are used by this test.
test('Windows Home shortcut works with fnm outside PATH and during startup refresh', {
  skip: process.platform !== 'win32', timeout: 40000
}, t => {
  const dir = mkdtempSync(join(tmpdir(),'hivantoji-home-clicks-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}));
  const fnm = join(dir,'fnm test');
  const alias = join(fnm,'aliases','default');
  mkdirSync(alias,{recursive:true});
  mkdirSync(join(dir,'bin'));
  writeFileSync(join(dir,'bin','hivantoji.mjs'),'');
  // Small stand-in resources let the test run even before an installer build.
  const frame = Buffer.alloc(40+32*32*4+32*4);
  frame.writeUInt32LE(40,0);
  frame.writeUInt32LE(32,4);
  frame.writeUInt32LE(64,8);
  frame.writeUInt16LE(1,12);
  frame.writeUInt16LE(32,14);
  const icon = Buffer.from([0,0,1,0,1,0,32,32,0,0,1,0,32,0,0,0,0,0,22,0,0,0]);
  icon.writeUInt32LE(frame.length,14);
  writeFileSync(join(dir,'app.ico'),Buffer.concat([icon,frame]));
  writeFileSync(join(dir,'hero.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'));

  const compiler = join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  execFileSync(compiler,['/nologo','/codepage:65001','/target:exe','/main:HomeSmoke',
    '/reference:System.Web.Extensions.dll','/reference:Microsoft.CSharp.dll',
    '/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',
    '/resource:hero.png,hero.png','/resource:app.ico,app.ico','/out:fixture.exe',
    resolve('installer/Setup.cs'),resolve('installer/Home.cs'),resolve('tests/installer-home.cs')
  ],{cwd:dir,windowsHide:true,stdio:'inherit'});
  copyFileSync(join(dir,'fixture.exe'),join(alias,'node.exe'));
  const env = {...process.env,FNM_DIR:fnm};
  for (const name of Object.keys(env)) if (name.toUpperCase()==='PATH') delete env[name];
  env.PATH = join(process.env.SystemRoot,'System32');
  execFileSync(join(dir,'fixture.exe'),[],{cwd:dir,env,windowsHide:true,timeout:30000,stdio:'inherit'});
});
