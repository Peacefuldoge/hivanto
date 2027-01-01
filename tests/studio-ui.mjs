import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {join} from 'node:path';
import {mkdirSync} from 'node:fs';
import {manageProject} from '../host/projects.mjs';
import {createGroup} from '../host/project-groups.mjs';
import {serve} from '../host/server.mjs';
import {providers} from '../host/providers.mjs';

test('Quick chat creates a space, follows up locally and wakes the composer without dispatching',{timeout:55000},async t=>{
  const home=process.env.HIVANTOJI_HOME;
  const real=process.env.TEST_LOCAL_QWEN==='1';
  const sent=[];
  const rt=real?await providers():{
    list:['kimi','opencode','local'].map(id=>({id,name:id})),scrub:String,validate(){},
    async probe(id){assert.equal(id,'local');return {model:'qwen4',models:['qwen4'],efforts:[],source:'mock'};},
    open(spec,started,_files,_usage,opts){
      assert.equal(spec.id,'local');
      assert.equal(spec.model,'qwen4');
      return {async ask(prompt){
        started('local');
        sent.push(prompt);
        opts.onDelta?.('5');
        opts.onDelta?.('6');
        return '56';
      },close(){}};
    }
  };
  const host=await serve({...rt,readQuota:undefined,list:rt.list.filter(p=>p.id==='local'||!real)},':memory:',null,null,null,null,null,{
    hubMode:true,tasksFile:join(home,'tasks.sqlite')
  });
  t.after(host.close);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(host.url);
  await page.selectOption('#quickClient','local');
  await page.fill('#quickGoal','Hi vantoji，7 乘以 8 是多少？只输出数字');
  await page.click('#quickSend');
  await page.locator('#chatReplyInput').waitFor();
  await page.locator('#chatStreamMessages').getByText(/56/).first().waitFor();
  await page.fill('#chatReplyInput','再算一遍 7 乘以 8，只输出数字。');
  await page.click('#chatReplySend');
  await page.locator('.chat-msg-assistant:not(.chat-msg-pending)').getByText(/56/).first().waitFor();
  for(const name of ['hivantoji','Hi vantoji','vantoji','万朵叽','嗨万朵叽']){
    await page.fill('#chatReplyInput',name+'，核对一下');
    await page.click('#chatReplySend');
    await page.locator('#create[open]').waitFor();
    assert.equal(await page.inputValue('#goal'),'核对一下');
    assert.equal(await page.inputValue('#primaryClient'),'local');
    assert.equal(await page.isVisible('#team'),false);
    await page.keyboard.press('Escape');
  }
  if(!real)assert.equal(sent.length,2);
  assert.deepEqual(errors,[]);
});

test('Workspace groups contain their projects and quick chat retains the chosen model and effort',{timeout:55000},async t=>{
  const home=process.env.HIVANTOJI_HOME;
  const roots=['Atlas Web','Atlas API','Notes'].map(name=>join(home,name));
  for(const root of roots){
    mkdirSync(root);
    await manageProject(['open',root],async()=>({}));
  }
  createGroup('Atlas',roots.slice(0,2).map(key=>({type:'project',key})));
  const sent=[],late=Promise.withResolvers(),startedProbe=Promise.withResolvers();
  const rt={
    list:[{id:'codex',name:'Codex'},{id:'kimi',name:'Kimi Code'},{id:'opencode',name:'OpenCode'}],
    scrub:String,validate(){},
    async probe(id,model){
      if(id==='kimi'){startedProbe.resolve();await late.promise;}
      if(id!=='codex')return {model:id,models:[id],efforts:[]};
      const models=['gpt-6.2-sol','gpt-6.3-astra'];
      return {model:model||models[0],models,efforts:model===models[1]?['low','high']:['medium']};
    },
    open(spec,started){
      sent.push({...spec});
      return {async ask(){started('test');return 'Atlas reply '+sent.length;},close(){}};
    }
  };
  const host=await serve(rt,':memory:',null,null,null,null,null,{hubMode:true,tasksFile:join(home,'atlas.sqlite')});
  t.after(host.close);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(host.url);
  const cluster=page.locator('.workspace-cluster'),side=page.locator('.sidebar-cluster');
  await cluster.waitFor();
  assert.equal(await cluster.locator('.hub-card').count(),2);
  assert.equal(await page.locator('#workspaceCards > .hub-card').filter({hasText:'Atlas'}).count(),0);
  assert.equal(await side.locator('.hub-side-item').count(),2);
  assert.equal(await page.locator('#hubProjectList > .hub-side-item').filter({hasText:'Atlas'}).count(),0);
  assert.equal(await page.locator('#quickProject optgroup[label="Atlas"] option').count(),2);
  await side.locator('.group-toggle').click();
  assert.equal(await side.locator('.hub-side-item').count(),0);
  await page.fill('#hubSidebarSearch','API');
  assert.equal(await side.locator('.hub-side-item').count(),1);
  await page.fill('#hubSidebarSearch','');
  await side.locator('.group-toggle').click();
  await cluster.locator('.cluster-manage').click();
  assert.equal(await cluster.locator('.hub-group-remove:visible').count(),2);
  await cluster.locator('.cluster-manage').click();
  const notes=page.locator('#hubProjectList > .hub-side-item').filter({hasText:'Notes'});
  await notes.dragTo(cluster.locator('.cluster-heading'));
  const moved=cluster.locator('.hub-card').filter({hasText:'Notes'});
  await moved.waitFor();
  assert.equal(await notes.count(),0);
  assert.equal(await side.locator('.hub-side-item').count(),3);
  await cluster.locator('.cluster-manage').click();
  await moved.locator('.hub-group-remove').click();
  await notes.waitFor();
  assert.equal(await moved.count(),0);
  assert.equal(await side.locator('.hub-side-item').count(),2);
  await cluster.locator('.cluster-manage').click();
  await page.selectOption('#quickProject',{label:'Atlas Web'});
  await page.selectOption('#quickClient','kimi');
  await startedProbe.promise;
  await page.selectOption('#quickClient','opencode');
  await page.locator('#quickModel option[value="opencode"]').waitFor({state:'attached'});
  assert.equal(await page.isVisible('#quickEffort'),false);
  await page.selectOption('#quickClient','codex');
  await page.locator('#quickEffort option[value="medium"]').waitFor({state:'attached'});
  await page.selectOption('#quickModel','gpt-6.3-astra');
  await page.selectOption('#quickEffort','low');
  const finished=page.waitForEvent('requestfinished',r=>r.url().includes('/probe')&&r.postDataJSON()?.id==='kimi');
  late.resolve();
  await finished;
  assert.equal(await page.inputValue('#quickModel'),'gpt-6.3-astra');
  assert.equal(await page.inputValue('#quickEffort'),'low');
  assert.equal(await page.locator('#quickEffort option[value="medium"]').count(),0);
  for(const width of [360,820,1280]){
    await page.setViewportSize({width,height:830});
    for(const selector of ['.quick-tools','.workspace-cluster']){
      assert.ok(await page.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector+' overflow at '+width);
    }
    if(process.env.HIVANTOJI_STUDIO_SHOTS)
      await page.screenshot({path:join(process.env.HIVANTOJI_STUDIO_SHOTS,'workspace-'+width+'.png')});
  }
  await page.fill('#quickGoal','整理项目进度');
  await page.click('#quickSend');
  await page.locator('#chatStreamMessages').getByText(/Atlas reply 1/).first().waitFor();
  assert.equal(await page.innerText('#crumbGroup'),'Atlas');
  assert.equal(await page.innerText('#projectName'),'Atlas Web');
  assert.equal(await page.locator('#sidebarBunny .project-parent').innerText(),'Atlas');
  assert.equal(await page.innerText('#replyDiscover'),'gpt-6.3 astra · low');
  await page.fill('#chatReplyInput','继续');
  await page.click('#chatReplySend');
  await page.locator('#chatStreamMessages').getByText(/Atlas reply 2/).first().waitFor();
  assert.equal(sent.length,2);
  for(const spec of sent){
    assert.equal(spec.id,'codex');
    assert.equal(spec.model,'gpt-6.3-astra');
    assert.equal(spec.effort,'low');
  }
  await page.click('#replyDiscover');
  await page.locator('#replyEffort').waitFor();
  assert.equal(await page.inputValue('#replyEffort'),'low');
  if(process.env.HIVANTOJI_STUDIO_SHOTS)
    await page.screenshot({path:join(process.env.HIVANTOJI_STUDIO_SHOTS,'conversation.png')});
  await page.selectOption('#replyModel','gpt-6.2-sol');
  await page.selectOption('#replyEffort','medium');
  await page.fill('#chatReplyInput','换一个模型');
  await page.click('#chatReplySend');
  await page.locator('#chatStreamMessages').getByText(/Atlas reply 3/).first().waitFor();
  assert.equal(sent[2].model,'gpt-6.2-sol');
  assert.equal(sent[2].effort,'medium');
  await page.reload();
  await page.locator('#replyDiscover').waitFor();
  assert.equal(await page.innerText('#replyDiscover'),'gpt-6.2 sol · medium');
  await page.fill('#chatReplyInput','再继续');
  await page.click('#chatReplySend');
  await page.locator('#chatStreamMessages').getByText(/Atlas reply 4/).first().waitFor();
  assert.equal(sent[3].model,'gpt-6.2-sol');
  assert.equal(sent[3].effort,'medium');
  assert.deepEqual(errors,[]);
});
