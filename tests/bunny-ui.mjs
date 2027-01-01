// A real isolated Hub with synthetic Watch subscriptions. No providers,
// desktop clients, Webhooks, system notifications or models are contacted.
import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {manageProject} from '../host/projects.mjs';
import {serve} from '../host/server.mjs';
import {store} from '../host/store.mjs';
import {connect} from '../host/watch/service.mjs';

test('project companions, six flower poses and private actionable Watch updates',{timeout:60000},async t=>{
  const home=process.env.HIVANTOJI_HOME;
  const root=join(home,'Orchard QA'),desktop=join(home,'desktop'),tasksFile=join(home,'tasks.sqlite');
  for(const folder of [desktop,root,join(home,'Moonbeam'),join(home,'Snowdrop')]){
    mkdirSync(folder);
    if(folder!==desktop)await manageProject(['open',folder],async()=>({}));
  }
  const tasks=store(tasksFile),db=connect(root);
  t.after(()=>db.close());
  const healths=['normal','attention','decision','done','paused','offline'];
  const ids=healths.map(()=>randomUUID()),executions=healths.map(()=>randomUUID());
  function setWatch(i,health,muted=false,policy='all'){
    const now=Date.now();
    const snapshot={health,policy,incidents:[],digest:{lead:'codex',mode:'solo'}};
    if(health==='decision')snapshot.incidents.push({code:'W03',open:true,at:now});
    db.prepare('INSERT OR REPLACE INTO subscriptions VALUES(?,?,?,?,?,?,?,?,?)').run(
      ids[i],tasksFile,executions[i],null,Number(health==='normal'),Number(muted),now,now+100000,JSON.stringify(snapshot));
  }
  const titles=['Release notes','Layout tests','Review changes','Weekly digest','Data export','Index refresh'];
  try{
    for(const [i,health] of healths.entries()){
      const start=Date.now()-(i+1)*30000;
      tasks.save({root,lead:'codex',mode:'solo',goal:titles[i],run:{
        id:ids[i],executionId:executions[i],sessionId:'workspace:'+String(i).padStart(24,'0'),
        title:titles[i],mode:'solo',status:['running','failed','paused','done','paused','running'][i],start,end:start+500,
        agents:{'/root':{name:'codex',role:'lead'}},sessions:{},sequence:1,stages:[],
        events:[{seq:1,kind:'start',who:'/root',t:start,text:'private text'}],result:'private result'
      }});
      // The scheduler assigns a fresh execution id when a run becomes active.
      executions[i]=tasks.read(ids[i]).run.executionId;
      setWatch(i,health);
    }
  }finally{tasks.close();}
  const host=await serve({list:[{id:'codex',name:'Codex'}],scrub:String},':memory:',null,null,null,null,desktop,{hubMode:true,tasksFile});
  t.after(()=>host.close());
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1320,height:900},colorScheme:'light',reducedMotion:'no-preference'});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install();
  const shot=async name=>{
    const path=process.env.HIVANTOJI_BUNNY_SHOTS;
    if(path)await page.screenshot({path:join(path,name+'.png'),animations:'disabled'});
  };
  const sync=()=>page.evaluate(()=>workspace.refreshHub());
  await page.goto(host.url);
  const companions=page.locator('#hubProjectList .project-bunny');
  await companions.first().waitFor();
  assert.equal(await companions.count(),3);
  assert.ok((await companions.first().boundingBox()).width>=50);
  assert.ok(await companions.first().locator('.ear').first().isVisible());
  // Sample a copy at the sidebar's actual size without changing any live project.
  const companionsByState=await companions.first().evaluate((original,states)=>{
    const copy=original.cloneNode(true);
    original.after(copy);
    const part=selector=>copy.querySelector(selector);
    try{
      return states.map((health,i)=>{
        copy.dataset.health=health;
        copy.style.setProperty('--bunny-1',['#8e60df','#c74b8d','#298dcc','#149773','#b658d3','#5065cf'][i]);
        const tint=getComputedStyle(part('.ear-tip')).fill;
        const flower=part('.held-flower'),eyes=flower.querySelector('g');
        const blink=eyes.getAnimations()[0];
        const body=part('.bunny'),paws=part('.paws'),plant=part('.flower-plant');
        const running=copy.getAnimations({subtree:true});
        for(const a of running)a.pause();
        const time=t=>{
          for(const a of running){
            const {delay,duration}=a.effect.getTiming();
            a.currentTime=delay+(8+t)*duration;
          }
        };
        const heights=[.12,.30,.32].map(t=>{
          time(t);
          return new DOMMatrix(getComputedStyle(eyes).transform).d;
        });
        const x=[],y=[],grips=new Set(),ears=new Set();
        let attached=true;
        for(let step=0;step<=40;step++){
          time(step/40);
          const center=new DOMPoint(32,34).matrixTransform(body.getScreenCTM());
          x.push(center.x);y.push(center.y);
          const grip=getComputedStyle(paws).transform;
          attached&&=grip===getComputedStyle(plant).transform;
          grips.add(grip);ears.add(getComputedStyle(part('.near-ear')).transform);
        }
        return {pose:getComputedStyle(body).animationName,tint,fill:getComputedStyle(flower.firstElementChild).fill,
          heights,blink:blink.animationName,attached,grips:grips.size,ears:ears.size,
          dx:Math.max(...x)-Math.min(...x),dy:Math.max(...y)-Math.min(...y)};
      });
    }finally{copy.remove();}
  },healths);
  assert.equal(new Set(companionsByState.map(c=>c.pose)).size,6);
  assert.equal(new Set(companionsByState.map(c=>c.tint)).size,6);
  for(const c of companionsByState){
    assert.equal(c.fill,c.tint);
    assert.equal(c.blink,'flowerBlink');
    assert.ok(c.heights[0]===1&&c.heights[1]<.2&&c.heights[2]===1);
    assert.ok(c.attached&&c.grips>2&&c.ears>2,c.pose+' should keep the flower in moving paws');
  }
  const [,alertRabbit,,happyRabbit]=companionsByState;
  assert.ok(alertRabbit.dx>4&&alertRabbit.dy<.1);
  assert.ok(happyRabbit.dy>6&&happyRabbit.dx<.1);
  const notice=page.locator('#bunnyNotice');
  assert.equal(await notice.count(),0,'existing alerts must not pop on entry');
  setWatch(0,'decision',true);
  await sync();
  await page.clock.fastForward(400);
  assert.equal(await notice.count(),0,'muted tasks stay quiet');
  setWatch(0,'normal');
  await sync();
  setWatch(0,'decision',false,'completion');
  await sync();
  await page.clock.fastForward(400);
  assert.equal(await notice.count(),0,'notification policy must apply to the Hub');
  setWatch(0,'normal');
  await sync();
  assert.equal(await notice.count(),0,'muted and filtered alerts stay quiet');
  setWatch(0,'decision');
  await sync();
  await notice.waitFor();
  assert.equal(await notice.getAttribute('data-health'),'decision');
  assert.doesNotMatch(await notice.evaluate(n=>n.outerHTML),/Orchard|private|Release notes|sqlite|127\.0\.0\.1|[a-f0-9]{24}/);
  await shot('bunny-hub');
  await notice.locator('.bunny-notice-open').click();
  await page.locator('#projectBunnyDrawer[open] .bunny-summary-text').waitFor();
  assert.match(await page.innerText('#projectBunnyTitle'),/Orchard QA/);
  await page.keyboard.press('Escape');
  await sync();
  assert.equal(await notice.count(),0,'unchanged polling must not repeat a notice');
  setWatch(0,'normal');
  await sync();
  await page.locator('#workspaceCards .hub-card-title b').getByText('Orchard QA',{exact:true}).click();
  await page.locator('#sidebarBunny .project-bunny').waitFor();
  await page.locator('#sessions .task-flower').first().waitFor();
  assert.equal(await page.locator('#sessions .task-flower').count(),6);
  const panel=page.frameLocator('iframe');
  await panel.locator('#watch[data-health=normal] .held-flower').waitFor();
  assert.ok(await panel.locator('#watch .flower-sprig').isVisible());
  assert.equal(await page.locator('#sidebarBunny .project-bunny .flower-sprig').first().isVisible(),false);
  assert.equal(await panel.locator('#watch .ear').first().isVisible(),false);
  await page.click('#monitor');
  await page.locator('.activity .task-flower').first().waitFor();
  const flowers=page.locator('.activity .task-flower');
  const mark=readFileSync(new URL('../docs/hivantoji.svg',import.meta.url),'utf8');
  const brand=await page.evaluate(source=>{
    const doc=new DOMParser().parseFromString(source,'text/html');
    return doc.querySelector('svg').innerHTML.replace(/>\s+</g,'><').trim();
  },mark);
  const poses=await flowers.evaluateAll(list=>list.map(node=>({
    health:node.dataset.health,
    animation:getComputedStyle(node.querySelector('.held-flower')).animationName,
    icon:node.querySelector('.held-flower').innerHTML.replace(/>\s+</g,'><').trim(),
    badge:node.querySelector('svg>.'+node.dataset.health).getBoundingClientRect().width>0,
    rabbit:node.querySelector('.ear').getBoundingClientRect().width>0
  })));
  assert.deepEqual(poses.map(p=>p.health),healths);
  for(const pose of poses)assert.equal(pose.icon,brand);
  assert.ok(poses.every(p=>p.badge&&!p.rabbit&&p.animation.startsWith('flower')));
  assert.equal(new Set(poses.map(p=>p.animation)).size,6);
  // Sample an entire cycle so a still leaf or a single moving parent cannot pass.
  const motion=await flowers.evaluateAll(nodes=>nodes.map(node=>
    ['.flower-plant','.flower-stem','.left-leaf','.right-leaf','.held-flower'].map(selector=>{
      const part=node.querySelector(selector),animation=part.getAnimations()[0];
      if(!animation)return false;
      const samples=new Set();
      for(let i=0;i<12;i++){
        animation.currentTime=animation.effect.getTiming().duration*i/12;
        samples.add(getComputedStyle(part).transform);
      }
      return samples.size>=3;
    })));
  for(const [i,parts] of motion.entries())assert.ok(parts.every(Boolean),healths[i]+' needs full plant motion');
  // Compare actual movement, not just keyframe names, at the monitor's icon size.
  const tracks=await flowers.evaluateAll(nodes=>nodes.map(node=>{
    const head=node.querySelector('.held-flower'),eyes=head.querySelector('g');
    const animations=node.getAnimations({subtree:true});
    const blink=eyes.getAnimations()[0];
    for(const anim of animations)anim.pause();
    // Sample a later cycle to keep currentTime positive for staggered negative delays.
    const eyeHeight=t=>{
      const {duration,delay}=blink.effect.getTiming();
      blink.currentTime=delay+(2+t)*duration;
      return new DOMMatrix(getComputedStyle(eyes).transform).d;
    };
    const open=eyeHeight(.12),closed=eyeHeight(.30),again=eyeHeight(.32);
    const x=[],y=[],angles=[],sizes=[];
    for(let i=0;i<=40;i++){
      for(const anim of animations){
        const {duration,delay}=anim.effect.getTiming();
        anim.currentTime=delay+duration*(2+i/40);
      }
      const matrix=head.getScreenCTM(),center=new DOMPoint(16,16).matrixTransform(matrix);
      x.push(center.x);y.push(center.y);
      angles.push(Math.atan2(matrix.b,matrix.a)*180/Math.PI);
      sizes.push(Math.hypot(matrix.a,matrix.b));
    }
    const range=values=>Math.max(...values)-Math.min(...values);
    return {open,closed,again,blinkDelay:blink.effect.getTiming().delay,
      dx:range(x),dy:range(y),min:Math.min(...angles),max:Math.max(...angles),
      growth:Math.max(...sizes)/Math.min(...sizes)};
  }));
  for(const track of tracks)assert.ok(track.open===1&&track.closed<.2&&track.again===1);
  assert.ok(new Set(tracks.map(track=>track.blinkDelay)).size>=4);
  const [,alarm,thinking,success]=tracks;
  assert.ok(alarm.dx>4&&alarm.dy<1&&alarm.growth<1.01,'attention shakes sideways at constant size');
  assert.ok(success.dx<.1&&success.dy>4&&success.growth>1.5,'completion grows straight up');
  assert.ok(thinking.min>=-14&&thinking.min<-8&&thinking.max<.1,'decision tilts gently in one direction');
  await shot('bunny-watch');
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:'dark'});
  assert.equal(await flowers.evaluateAll(list=>list.some(n=>n.getAnimations({subtree:true}).length)),false);
  assert.equal(await page.locator('#sidebarBunny .project-bunny').evaluate(n=>n.getAnimations({subtree:true}).length),0);
  assert.ok(await flowers.nth(1).locator('.alert-sign').isVisible());
  assert.ok(await flowers.nth(2).locator('.decision .state-mark').isVisible());
  assert.ok(await flowers.nth(3).locator('.success-check').isVisible());
  await page.clock.fastForward(8500);
  setWatch(0,'done');
  await sync();
  await notice.waitFor();
  assert.equal(await notice.getAttribute('data-health'),'done');
  await shot('bunny-dark');
  await notice.locator('.bunny-notice-open').click();
  await page.locator('#watchDrawer[open]').waitFor();
  assert.equal(await page.locator('#watchHeadline .task-flower').getAttribute('data-batch'),ids[0]);
  await page.keyboard.press('Escape');
  setWatch(0,'offline');
  await sync();
  assert.equal(await notice.count(),0,'rapid changes are throttled');
  await page.setViewportSize({width:360,height:760});
  await page.clock.fastForward(8500);
  await notice.waitFor();
  const bounds=await notice.boundingBox();
  assert.ok(bounds.x>=0&&bounds.x+bounds.width<=360);
  assert.equal(await notice.getAttribute('data-health'),'offline');
  await shot('bunny-phone');
  await notice.locator('.bunny-notice-close').click();
  await sync();
  assert.equal(await notice.count(),0);
  if(!await page.locator('#sidebarBunny').isVisible())await page.click('#navigation');
  await page.locator('#sidebarBunny').waitFor();
  await page.click('#sidebarBunny');
  await page.locator('#projectBunnyDrawer[open] .bunny-summary-text').waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:670,height:400});
  if(!await page.locator('#sidebarBunny').isVisible())await page.click('#navigation');
  await page.locator('#sessions .conversation').last().scrollIntoViewIfNeeded();
  assert.ok(await page.locator('#sessions .conversation').last().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
});
