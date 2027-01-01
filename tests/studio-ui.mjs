import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {join} from 'node:path';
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
