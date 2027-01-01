import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,realpathSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {serve} from '../host/server.mjs';
import {store} from '../host/store.mjs';

const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'review-ui-')));
process.env.HIVANTOJI_HOME=dir;
const root=join(dir,'Orchard');
mkdirSync(root);
const git=(...args)=>execFileSync('git',['-c','core.hooksPath=','-c','commit.gpgSign=false',
  '-c','user.name=Test','-c','user.email=t@example.invalid',...args],{cwd:root,encoding:'utf8',stdio:'pipe'}).trim();
git('init','-qb','main');
const filename=join(root,'csv.mjs'),target='swarm/012345abcdef';
writeFileSync(filename,"export const csv = rows => rows.join(',');\n");
git('add','.');git('commit','-qm','base');
const base=git('rev-parse','HEAD');
git('switch','-qc',target);
writeFileSync(filename,"export function csv(rows) {\n  return rows.map(row => row.join(',')).join('\\n');\n}\n");
git('commit','-qam','export');
const sha=git('rev-parse','HEAD');
git('switch','-q','main');
const id=randomUUID(),file=join(dir,'tasks.sqlite'),db=store(file);
const run={id,kind:'code',status:'done',mode:'federated',start:Date.now(),end:Date.now(),
  agents:{'/root':{name:'codex'}},events:[],stages:[],sessions:{},sequence:0};
db.save({kind:'code',root,base,target,run,phase:'done',goal:'CSV',plan:{team:[{id:'codex'}],tests:[]},commits:[],
  checks:[{sha,test:{passed:true},review:{sha,approved:true,issues:[]}}]});
const host=await serve({list:[{id:'codex',name:'Codex'}],scrub:String},file,null,null,null,root);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
  await page.goto(host.url+'?id='+id);
  await page.click('#reviewOpen');
  await page.locator('#diff .add').first().waitFor();
  assert.equal(await page.locator('#diff summary span').first().innerText(), '+'+await page.locator('#diff details').first().locator('.add').count());
  await page.locator('#diff .add').nth(1).click();
  const input=page.locator('.noteEditor textarea');
  await input.fill('请增加包含逗号的字段测试\n保留原有用例');
  await input.press('Control+Enter');
  await page.locator('#comments p').waitFor();
  await page.click('.commentJump');
  assert.match(await input.inputValue(),/\n保留原有用例/);
  await input.press('Escape');
  assert.equal(await input.count(),0);
  await page.locator('#reviewNote:not(:empty)').waitFor();
  assert.match(await page.innerText('#comments'),/csv.mjs:2/);
  // Reload the page and confirm the annotation was persisted to disk.
  await page.reload();
  await page.click('#reviewOpen');
  await page.locator('#comments p').waitFor();
  assert.match(await page.innerText('#comments'),/csv.mjs:2/);
  assert.equal(await page.locator('#dispatchRework').isVisible(),true);
  if(process.env.HIVANTOJI_DOC_SHOTS)await page.locator('#reviewDrawer').screenshot({path:'docs/review-21-zh.png'});
  page.once('dialog',d=>d.dismiss());
  await page.locator('#deliveryActions button').first().click();
  assert.equal(git('rev-parse','HEAD'),base);
  page.once('dialog',d=>d.accept());
  await page.locator('#deliveryActions button').first().click();
  await page.locator('#reviewNote:not(:empty)').waitFor();
  assert.equal(git('rev-parse','HEAD'),sha);
  assert.deepEqual(errors,[]);
  console.log('Diff, annotation, cancel and confirmed fast-forward passed.');
}finally{
  await browser.close();await host.close();db.close();rmSync(dir,{recursive:true,force:true,maxRetries:4});
}
