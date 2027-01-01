// Browser coverage for navigation, refresh, targeted actions and out-of-order replies.
import './isolated-home.mjs';
import test from 'node:test';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {manageProject} from '../host/projects.mjs';
import {serve} from '../host/server.mjs';
import {store} from '../host/store.mjs';
import {projectId} from '../host/sessions.mjs';

test('Hub navigation, delayed replies and project-scoped commands',{timeout:60000},async()=>{
const dir=process.env.HIVANTOJI_HOME;
const [first,second,empty,desktopDir]=['Orchard','Grove','Empty','desktop'].map(name=>join(dir,name));
for(const root of [first,second,empty,desktopDir]){
  mkdirSync(root);
  if(root!==desktopDir)await manageProject(['open',root],async()=>({}));
}
const tasksFile=join(dir,'tasks.sqlite');
const db=store(tasksFile);
const turn=(root,sessionId,goal,start,lead='codex')=>{
  const id=randomUUID();
  db.save({root,lead,goal,mode:'solo',run:{
    id,sessionId,title:goal,start,end:start+1,status:'done',mode:'solo',agents:{'/root':{name:lead,role:'lead'}},
    sessions:{},sequence:1,events:[{seq:1,kind:'start',who:'/root',t:start,text:goal}],stages:[],result:goal
  }});
  return id;
};
const pair='workspace:'+'f'.repeat(24);
const older=turn(first,pair,'orchardneedle',1000);
const newer=turn(first,pair,'orchard follow-up',2000);
for(let i=0;i<21;i++)turn(first,'workspace:'+String(i).padStart(24,'0'),'recent item '+i,3000+i);
const original=turn(first,'workbuddy:'+'a'.repeat(24),'desktop original',5000,'workbuddy');
const otherChat='workspace:'+'d'.repeat(24);
const other=turn(second,otherChat,'Grove note',6000);
db.close();
const gate=Promise.withResolvers(),received=Promise.withResolvers(),sent=[];
let reads=0;
const runtime={
  async readQuota(){
    reads++;
    return reads===1?{
      kimi:{noLimits:true},
      opencode:{stats:{sessions:2,input:1234,output:56,prompts:3}}
    }:{
      kimi:{windows:[{group:'kimi',label:'5 小时',remaining:70}]},
      opencode:{plan:'Go',windows:[{group:'opencode',label:'每周',remaining:0}]}
    };
  },
  list:['codex','workbuddy'].map(id=>({id,name:id})),scrub:String,validate(){},
  probe:async()=>({model:'test',models:['test'],efforts:[],source:'mock'}),
  turn:async()=>'mock completed'
};
const host=await serve(runtime,':memory:',null,null,null,null,desktopDir,{
  hubMode:true,tasksFile,
  async replyRunner(call){
    sent.push(call);
    if(sent.length===1){received.resolve();await gate.promise;}
    return 'answer for '+call.rawPrompt;
  }
});
let browser,localHost;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  const open=async name=>page.locator('#workspaceCards .hub-card-title b').getByText(name,{exact:true}).click();
  const waitBatch=async id=>page.waitForFunction(id=>document.querySelector('#history').value===id&&
    new URL(document.querySelector('iframe').src).searchParams.get('id')===id,id);
  const back=async()=>page.click('#backToWorkspace');
  const sessions=page.locator('#sessions .conversation');
  await page.route('**/hub/quotas',route=>route.abort(),{times:1});
  await page.goto(host.url);
  await page.locator('#quotaUpdatedAt').filter({hasText:'刷新失败'}).waitFor();
  await page.click('#wsRefreshQuotas');
  await page.locator('#quotaGrid .hub-quota-item').first().waitFor();
  const cards=page.locator('#quotaGrid .hub-quota-item');
  assert.equal(await cards.count(),6);
  const kimi=cards.filter({hasText:'Kimi Code'}),openCode=cards.filter({hasText:'OpenCode'});
  assert.match(await kimi.innerText(),/未返回套餐额度/);
  assert.match(await openCode.innerText(),/1,234/);
  assert.equal(await openCode.locator('.hub-quota-bar').count(),0);
  for(const width of [360,960,1280,1800]){
    await page.setViewportSize({width,height:900});
    assert.ok(await cards.evaluateAll(items=>items.every(el=>el.scrollWidth<=el.clientWidth+1)));
    const cols=await cards.evaluateAll(items=>new Set(items.map(el=>el.offsetLeft)).size);
    assert.ok([1,2,3,6].includes(cols));
  }
  await page.setViewportSize({width:1280,height:720});
  await page.click('#wsRefreshQuotas');
  await kimi.getByText('70%',{exact:true}).waitFor();
  assert.equal(await openCode.locator('.hub-quota-fill').getAttribute('data-low'),'true');
  assert.doesNotMatch(await openCode.innerText(),/本机用量/);
  await page.locator('#workspaceCards .hub-card').first().waitFor();
  const fresh=join(dir,'Fresh');
  mkdirSync(fresh);
  await manageProject(['open',fresh],async()=>({}));
  await page.click('#sync');
  await page.locator('#workspaceCards .hub-card-title').getByText('Fresh',{exact:true}).waitFor();
  await open('Orchard');
  await waitBatch(original);
  assert.equal(await sessions.count(),20);
  await page.fill('#search','orchardneedle');
  await page.waitForFunction(()=>document.querySelectorAll('#sessions .conversation').length===1);
  await sessions.first().click();
  await waitBatch(newer);
  await page.selectOption('#history',older);
  await page.click('#tabChatStream');
  await page.locator('.chat-batch-card.is-active[data-batch-id="'+older+'"]').waitFor();
  await page.click('#spaceManage');
  await page.click('#uploadOptions summary');
  await page.selectOption('#filePermission','chat');
  await page.waitForFunction(id=>Array.from(document.querySelector('#fileChat').options).some(o=>o.value===id),pair);
  await page.selectOption('#fileChat',pair);
  await page.locator('#spaceUpload').setInputFiles({name:'second.txt',mimeType:'text/plain',buffer:Buffer.from('orchardneedle only')});
  await page.locator('#privateFiles li').waitFor();
  await page.locator('#privateFiles button').filter({hasText:'权限'}).click();
  await page.locator('#accessDialog').waitFor();
  assert.equal(await page.isVisible('#grantProject'),false);
  assert.equal(await page.locator('#grantList button').count(),1);
  await page.keyboard.press('Escape');
  await page.click('#fileSkills');
  await page.locator('#skillsDrawer').waitFor();
  assert.match(await page.innerText('#skillTarget'),/ffffffff/);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.fill('#chatReplyInput','unfinished draft');
  const refreshed=page.waitForResponse(r=>r.url().includes('hub/project-chats?'));
  await page.click('#sync');
  await refreshed;
  await waitBatch(older);
  assert.equal(await page.inputValue('#chatReplyInput'),'unfinished draft');
  await page.click('#tabBatchPanel');
  await waitBatch(older);
  const separate=new URL(await page.getAttribute('#separate','href'),host.url);
  assert.equal(separate.searchParams.get('projectId'),projectId(first));
  await page.goto(separate.href);
  await waitBatch(older);
  await page.click('#home');
  await page.locator('.activity').first().waitFor();
  assert.equal(await page.locator('.activity').count(),24);
  await page.click('#monitor');
  await page.getByText('暂无监控记录').waitFor();
  await back();
  await page.keyboard.press('Control+k');
  await page.fill('#globalSearchInput','orchardneedle');
  await page.locator('#globalSearchResults button').filter({hasText:'orchardneedle'}).first().click();
  await waitBatch(older);
  await back();
  await open('Orchard');
  await waitBatch(original);
  await page.click('#tabChatStream');
  await page.getByRole('button',{name:'打开 WorkBuddy',exact:true}).waitFor();
  assert.equal(await page.isVisible('#chatReplyForm'),false);
  assert.equal(await page.locator('#unlockNativeReplyBtn').count(),0);
  await back();
  await page.click('#libraryOpen');
  await page.locator('#managedFiles button').filter({hasText:'second.txt'}).click();
  await page.locator('#projectChecks label').filter({hasText:'Grove'}).locator('input').check();
  await page.click('#grantSave');
  await page.locator('#managedFiles li').filter({hasText:'Grove'}).waitFor();
  await page.locator('#spaceDrawer').screenshot({path:'dist/files282.png'});
  await page.keyboard.press('Escape');
  await open('Orchard');
  await waitBatch(original);
  await page.fill('#search','orchardneedle');
  await page.waitForFunction(()=>document.querySelectorAll('#sessions .conversation').length===1);
  await sessions.first().click();
  await waitBatch(newer);
  await page.click('#tabChatStream');
  await page.click('#chatSkills');
  await page.locator('#skillUpload').setInputFiles({name:'SKILL.md',mimeType:'text/markdown',buffer:Buffer.from('---\nname: test-orchard\n---\norchard skill instructions')});
  await page.click('#bindSkill');
  await page.locator('#boundSkills .skillRow').waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.querySelector('#chatSkills').textContent.includes('test-orchard'));
  await page.click('#replyFiles');
  assert.equal(await page.inputValue('#filePermission'),'chat');
  await page.locator('#spaceUpload').setInputFiles({name:'private.txt',mimeType:'text/plain',buffer:Buffer.from('only orchard')});
  await page.locator('#privateFiles li').waitFor();
  assert.equal(await page.locator('#spaceFiles [title$="private.txt"]').count(),0);
  await page.locator('#privateFiles li').filter({hasText:'private.txt'}).locator('button').first().click();
  await page.locator('#replyAttachments button').waitFor();
  await page.fill('#chatReplyInput','first');
  const done=page.waitForResponse(r=>r.url().endsWith('hub/chat-reply'));
  await page.click('#chatReplySend');
  await Promise.race([received.promise,done.then(()=>{throw Error('Reply did not reach the mock runner');})]);
  await back();
  await open('Grove');
  await waitBatch(other);
  await page.click('#tabChatStream');
  await page.locator('#chatReplyForm').waitFor();
  gate.resolve();
  await done;
  await page.fill('#chatReplyInput','second');
  await page.click('#chatReplySend');
  await page.getByText('answer for second',{exact:true}).waitFor();
  assert.doesNotMatch(sent[0].prompt,/only orchard/);
  assert.match(sent[0].prompt,/private\.txt/);
  assert.match(sent[0].prompt,/orchard skill instructions/);
  assert.doesNotMatch(sent[1].prompt,/orchard skill instructions/);
  assert.doesNotMatch(sent[1].prompt,/only orchard/);
  assert.deepEqual(sent.map(r=>[r.cwd,r.lead,r.prepared.chatId]),[
    [first,'codex',pair],[second,'codex',otherChat]
  ]);
  await back();
  await open('Empty');
  await page.locator('#empty').waitFor();
  async function startSolo(root){
    await page.click('#newTeam');
    await page.locator('#advancedTeam > summary').click();
    await page.selectOption('#runMode','solo');
    await page.fill('#goal','mock solo');
    await page.uncheck('#autoWatch');
    await page.locator('#team button').first().click();
    await page.waitForFunction(()=>!document.querySelector('#team select[aria-label="模型"]').disabled);
    const start=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/start'));
    await page.click('#start');
    const result=await start;
    assert.equal(new URL(result.url()).searchParams.get('projectId'),projectId(root));
    assert.ok(result.ok(),await result.text());
    await waitBatch((await result.json()).id);
    await page.click('#info');
    await page.getByText('mock completed',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
  }
  await startSolo(empty);
  localHost=await serve(runtime,tasksFile,null,null,null,first,desktopDir);
  await page.goto(localHost.url+'?id='+older);
  await waitBatch(older);
  await page.click('#tabChatStream');
  await page.locator('.chat-batch-card.is-active[data-batch-id="'+older+'"]').waitFor();
  await back();
  await open('Grove');
  await waitBatch(other);
  await startSolo(second);
  await back();
  await open('Orchard');
  await page.locator('#home[aria-current=true]').waitFor();
  await page.fill('#search','orchardneedle');
  await sessions.first().click();
  await waitBatch(older);
  assert.deepEqual(errors,[]);
}finally{
  gate.resolve();
  await browser?.close();
  await localHost?.close();
  await host.close();
}
});
