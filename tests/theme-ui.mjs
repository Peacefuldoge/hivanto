// Browser-only checks, using synthetic events and no client credentials.
import {chromium} from 'playwright-core';
import {strict as assert} from 'node:assert';
import {readFile,writeFile,mkdtemp,cp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {serve} from '../host/server.mjs';
import {checkHistory} from './panel-history-ui.mjs';
import {sidePanel,documentCard,cardPage} from '../host/card.mjs';

const run={id:'test',title:'原生蜂群',kind:'observation',mode:'native',status:'done',capture:'closed',start:1000,end:5000,
  agents:{'/root':{name:'codex',role:'主控'},'/root/M1':{name:'codex',role:'M1 · 原生成员',parent:'/root',native:true}},
  metrics:{members:1,messages:1,sessions:2,peerMessages:0},
  stages:[{t:1000,label:'委派开发'}],
  events:[{t:1000,kind:'start',who:'/root',text:'委派开发'},{t:2000,kind:'start',who:'/root/M1',text:'开始'},
    {t:3000,kind:'message',who:'/root/M1',to:'/root',text:'提交完成'},{t:4000,kind:'done',who:'/root/M1',text:'已交付'},
    {t:5000,kind:'done',who:'/root',text:'已完成'}]};
const card={run,lead:'codex',commits:1,nodes:[],checks:[],status:'done',phase:'done'};
const shape=svg=>svg.match(/<path [^>]+>/g);
const logo=shape(await readFile(new URL('../docs/hivanto.svg',import.meta.url),'utf8'));
const hero=await readFile(new URL('../docs/hivanto-hero.svg',import.meta.url),'utf8');
const errors=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
const host=await serve({list:[{id:'codex',name:'Codex'}],scrub:String},':memory:');
const side=await sidePanel(()=>card);
try{
  await checkHistory(browser);
  const page=await browser.newPage({viewport:{width:1280,height:920},colorScheme:'light'});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  const bg=target=>target.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor);
  const fit=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  const mark=async()=>assert.deepEqual(await page.locator('header svg').first().evaluate(el=>Array.from(el.querySelectorAll('path'),p=>p.getAttribute('d'))),logo.map(p=>p.match(/ d="([^"]+)"/)[1]));
  const bannerShape=await page.evaluate(source=>{
    const svg=new DOMParser().parseFromString(source,'image/svg+xml');
    return Array.from(svg.querySelectorAll('#mark path'),p=>p.getAttribute('d'));
  },hero);
  assert.deepEqual(bannerShape,logo.map(p=>p.match(/ d="([^"]+)"/)[1]),'README banner uses the dashboard logo');
  await page.goto(host.url);
  await mark();
  const frame=page.frameLocator('iframe');
  await frame.locator('#theme').waitFor({state:'attached'});
  assert.equal(await frame.locator('#theme').isVisible(),false);
  const light=await bg(page);
  assert.equal(await bg(frame),light);
  await page.selectOption('#theme','dark');
  const dark=await bg(page);
  assert.notEqual(dark,light);
  assert.equal(await bg(frame),dark);
  await page.reload();
  assert.equal(await bg(frame),dark);
  assert.equal(await page.inputValue('#theme'),'dark');
  await page.selectOption('#theme','system');
  assert.equal(await bg(frame),light);
  await page.emulateMedia({colorScheme:'dark'});
  assert.equal(await bg(frame),dark);
  await page.setViewportSize({width:320,height:860});
  assert.ok(await fit());
  await page.goto(side.url);
  await page.waitForFunction(()=>document.getElementById('releaseLine').textContent.includes('自动更新'));
  const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  assert.ok((await page.locator('#releaseLine').innerText()).startsWith('v'+version+' · '));
  await page.locator('#board').waitFor();
  await mark();
  assert.equal(await bg(page),dark);
  await page.selectOption('#theme','light');
  assert.equal(await bg(page),light);
  await page.reload();
  assert.equal(await page.inputValue('#theme'),'light');
  await page.selectOption('#theme','dark');
  for(const tab of ['map','messages','flow','worktrees','resources','delivery']){
    await page.click('[data-tab="'+tab+'"]');
    assert.ok(await fit(),tab+' overflows');
  }
  assert.equal(await bg(page),dark);
  await page.goto('about:blank');
  await page.setContent(documentCard(card));
  await mark();
  assert.equal(await bg(page),dark);
  await page.setContent('<iframe title="card"></iframe>');
  await page.evaluate(({src,card})=>{
    window.addEventListener('message',e=>{
      if(e.data?.method!=='ui/initialize')return;
      e.source.postMessage({jsonrpc:'2.0',id:1,result:{hostContext:{theme:'light'}}},'*');
      e.source.postMessage({jsonrpc:'2.0',method:'ui/notifications/tool-result',params:{structuredContent:{card,project:'demo'}}},'*');
    });
    document.querySelector('iframe').srcdoc=src;
  },{src:cardPage,card});
  await frame.locator('#board').waitFor();
  assert.equal(await bg(frame),light);
  await frame.locator('#theme').selectOption('dark');
  assert.equal(await bg(frame),dark);
  // Exercise an already-visible webview across a version change, without
  // modifying the active installation or restarting its HTTP endpoint.
  const dir=await mkdtemp(join(tmpdir(),'hivanto-reload-'));
  let panel;
  try{
    for(const file of ['host','native-swarm/assets/panel'])
      await cp(new URL('../'+file,import.meta.url),join(dir,file),{recursive:true});
    const manifest=join(dir,'package.json');
    await writeFile(manifest,'{"version":"1.3.1"}');
    const source=await import(pathToFileURL(join(dir,'host/card.mjs')));
    panel=await source.sidePanel(()=>card);
    await page.goto(panel.url);
    await page.locator('#releaseLine[data-release="1.3.1"]').waitFor();
    await writeFile(join(dir,'host/report.css'),'body{--new-release: yes}',{flag:'a'});
    await writeFile(manifest,'{"version":"1.3.2"}');
    panel.notify();
    await page.locator('#releaseLine[data-release="1.3.2"]').waitFor({timeout:12000});
    assert.equal(page.url(),panel.url);
    assert.equal(await page.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--new-release').trim()),'yes');
    console.log('Live version and CSS changed without replacing the panel URL');
  }finally{
    panel?.close();
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  }
  assert.deepEqual(errors,[]);
  console.log('Theme controls, synchronized iframe, persisted choice, narrow views, offline report, MCP host preferences and brand verified');
}finally{
  side.close();
  await browser.close();
  await host.close();
}
