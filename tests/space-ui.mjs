// Offline desktop workflow, no installation or provider calls.
import {chromium} from 'playwright-core';
import {mkdtempSync,realpathSync,rmSync,mkdirSync,readdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const root=process.env.HIVANTOJI_HOME=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-space-ui-')));
const {serve}=await import('../host/server.mjs');
const {ensureSpace,layouts,saveArtifact,findSpace}=await import('../host/spaces.mjs');
const {manageProject}=await import('../host/projects.mjs');
const target=join(root,'ResearchHub');
mkdirSync(target);
await manageProject(['open',target],async()=>({}));
const english=process.env.HIVANTOJI_DOC_SHOTS==='en';
const space=ensureSpace(null,'数据分析方案'),run=randomUUID();
layouts(space,run,2);
saveArtifact(space,{run,member:'M1',file:'outline.md',text:'proposal'});
saveArtifact(space,{run,file:'plan.md',text:'<b>Preview as text</b>'});
const firstTurn=Promise.withResolvers();
const runtime={list:['codex','deepseek','antigravity'].map(id=>({id,name:id})),scrub:String,validate(){},turn:async()=>firstTurn.promise,
  probe:async()=>({models:['demo'],model:'demo',source:'本地演示',efforts:[]})};
const server=await serve(runtime,join(root,'records.sqlite'),undefined,undefined,undefined,space.root);
let browser,folder;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  const page=await browser.newPage({viewport:{width:1240,height:850}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',dialog=>dialog.accept());
  page.setDefaultTimeout(5000);
  await page.goto(server.url);
  assert.ok((await page.locator('#spaceManage').boundingBox()).height<60);
  await page.locator('#spaceManage').click();
  await page.locator('#spaceUpload').setInputFiles({name:'brief.txt',mimeType:'text/plain',buffer:Buffer.from('demo')});
  await page.locator('[title="inputs/brief.txt"]').waitFor();
  await page.locator('#spaceUpload').setInputFiles(['memo.txt','info.txt'].map(name=>({name,mimeType:'text/plain',buffer:Buffer.from(name)})));
  await page.locator('[title="inputs/info.txt"]').waitFor();
  await page.fill('#fileSearch','memo');
  assert.equal(await page.locator('#spaceFiles li:visible').count(),1);
  await page.click('[title="inputs/memo.txt"]');
  await page.click('#editFile');
  await page.fill('#fileName','renamed.txt');
  await page.click('#saveFileName');
  await page.locator('[title="inputs/renamed.txt"]').waitFor();
  await page.click('#removeFile');
  await page.locator('[title="inputs/renamed.txt"]').waitFor({state:'detached'});
  await page.click('[title="inputs/info.txt"]');
  await page.click('#fileAccess');
  await page.selectOption('#grantChat','*');
  await page.click('#grantAdd');
  await page.click('#grantSave');
  await page.locator('#managedFiles button').filter({hasText:'info.txt'}).waitFor();
  await page.locator('[title="inputs/info.txt"]').waitFor({state:'detached'});
  await page.locator('#spaceFiles .publish').click();
  await page.waitForFunction(()=>document.querySelectorAll('#spaceFiles input').length===2);
  await page.locator('#spaceFiles button').filter({hasText:'plan.md'}).click();
  await page.locator('#spacePreview').waitFor();
  assert.equal(await page.locator('#spacePreview').textContent(),'<b>Preview as text</b>');
  assert.equal(await page.locator('#spacePreview b').count(),0);
  const name=english?'Study design':'研究方案';
  await page.locator('#spaceDrawer').screenshot({path:'dist/project282.png'});
  await page.click('#spaceSettings > summary');
  await page.locator('#spaceName').fill(name);
  await page.locator('#spaceRename').click();
  await page.waitForFunction(n=>document.querySelector('#projectName').textContent===n,name);
  await page.locator('#bindingOptions summary').click();
  await page.locator('#spacePolicy').selectOption({index:2});
  await page.locator('#spaceBind').click();
  await page.waitForFunction(()=>document.querySelector('#spaceTarget').selectedIndex===1);
  assert.equal(findSpace(space.id).target,target);
  await page.locator('#spaceFiles li').filter({hasText:'plan.md'}).locator('input').check();
  await page.screenshot({path:'dist/space-23.png'});
  await page.locator('#spaceImport').click();
  await page.waitForFunction(()=>document.querySelector('#spaceMessage').textContent.endsWith('1'));
  assert.equal(readFileSync(join(target,readdirSync(target)[0],'plan.md'),'utf8'),'<b>Preview as text</b>');
  await page.setViewportSize({width:390,height:760});
  await page.locator('#spaceDrawer').evaluate(el=>el.scrollTop=0);
  await page.locator('#spaceDrawer').screenshot({path:'dist/narrow282.png'});
  assert.equal(await page.locator('#spaceDrawer').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1240,height:850});
  async function create(title,{followUp=false,demo=false,reenable=false,expected=false}={}){
    await page.click('#newTeam');
    if(!await page.isVisible('#watchOption'))await page.locator('#advancedTeam > summary').click();
    await page.locator('#watchOption').waitFor();
    assert.equal(await page.locator('#autoWatch').isChecked(),true);
    await page.selectOption('#runMode','solo');
    if(followUp){
      await page.selectOption('#conversation',{index:1});
      assert.equal(await page.locator('#autoWatch').isChecked(),expected);
      if(reenable)await page.locator('#autoWatch').check();
      assert.ok(await page.locator('#conversationNote').isVisible());
    }
    await page.fill('#goal',title);
    await page.locator('#team button').first().click();
    await page.waitForFunction(()=>!document.querySelector('#team select[aria-label="模型"]').disabled);
    if(demo){
      const drawer=page.locator('#create');
      await drawer.screenshot({path:'dist/watch-default-23.png'});
      const clip=await drawer.boundingBox();
      clip.height=(await page.locator('#modeHelp').boundingBox()).y-clip.y;
      await page.screenshot({path:'dist/watch-option-23.png',clip});
    }
    await page.click('#start');
    if(demo){
      try{
        await page.locator('#status[data-status=running]').waitFor();
        const watch=page.frameLocator('iframe').locator('#watch[data-health=normal]');
        await watch.waitFor();
        await page.screenshot({path:'dist/watch-active-23.png'});
        await watch.locator('summary').click();
        await page.locator('#watchToggle:text("关闭本对话监控")').waitFor();
        assert.equal(await page.locator('#dotShare').isVisible(),false);
        await page.click('#watchToggle');
        await page.locator('#watchToggle:text("开启本对话监控")').waitFor();
        await page.keyboard.press('Escape');
      }finally{firstTurn.resolve('done');}
    }
    await page.locator('#status[data-status=done]').waitFor();
    const current=await (await fetch(new URL('status',page.url()))).json();
    assert.equal(current.watch?.enabled,demo||(followUp&&!expected&&!reenable)?undefined:true);
    await page.click('#home');
  }
  await create(english?'Literature review':'文献评审',{demo:true});
  await create(english?'Revise study plan':'补充研究计划',{followUp:true});
  await page.reload();
  await page.locator('#sessions .conversation').first().waitFor();
  await create(english?'Review inclusion criteria':'恢复本对话监控',{followUp:true,reenable:true});
  await create(english?'Update study timeline':'补充研究计划二',{followUp:true,expected:true});
  await create(english?'Validate results':'结果复核');
  await page.waitForFunction(()=>document.querySelector('#totals strong')?.textContent==='2');
  assert.equal(await page.locator('#sessions .conversation').count(),2);
  assert.match(await page.locator('#sessions').innerText(),/4 个批次/);
  assert.match(await page.locator('#activityList').innerText(),english?/Revise study plan/:/补充研究计划/);
  await page.screenshot({path:'dist/space-overview-23.png'});
  if(process.env.HIVANTOJI_DOC_SHOTS==='1'||english){
    const suffix=english?'en':'zh';
    await page.selectOption('#language',english?'en':'zh-CN');
    const shot=name=>page.screenshot({path:'docs/'+name+'-28-'+suffix+'.png',animations:'disabled'});
    await shot('space-overview');
    await page.click('#spaceManage');
    const binding=page.locator('#bindingOptions');
    if(!await binding.evaluate(el=>el.open))await binding.locator('summary').click();
    await page.locator('#spaceFiles li').filter({hasText:'plan.md'}).locator('input').check();
    await page.waitForFunction(()=>document.querySelector('#spaceTarget').selectedIndex===1);
    await shot('free-space');
    await page.keyboard.press('Escape');
    await page.selectOption('#language','zh-CN');
  }
  folder=await serve(runtime,join(root,'records.sqlite'),undefined,undefined,undefined,target);
  await page.goto(folder.url);
  await page.locator('#spaceManage').waitFor();
  assert.ok(await page.locator('#trees').isHidden());
  await create('项目评审');
  await page.click('#spaceManage');
  await page.locator('#spaceFiles [title$="summary.md"]').waitFor();
  assert.ok(await page.locator('#bindingOptions').isHidden());
  await page.keyboard.press('Escape');
  assert.equal(readdirSync(target).length,1);
  await manageProject(['init-git',target,'--confirm']);
  execFileSync('git',['-c','core.hooksPath=','-c','user.name=Test','-c','user.email=t@example.invalid',
    '-c','commit.gpgSign=false','commit','--allow-empty','-qm','demo'],{cwd:target,stdio:'pipe'});
  await page.locator('#trees').waitFor({timeout:18000});
  await page.click('#trees');
  await page.locator('#treeList li').first().waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#sessions .conversation').count(),1);
  assert.deepEqual(errors,[]);
  console.log('Verified unified workspace conversations, files, binding, import and live Git capability changes');
}finally{
  firstTurn.resolve('done');
  await browser?.close();
  await server.close();await folder?.close();
  rmSync(root,{recursive:true,force:true,maxRetries:3});
}
