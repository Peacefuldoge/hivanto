import {postDecision,respond,raise} from './guard.mjs';
import {sharing} from './mobile.mjs';
import {review,reviewable,loadNotes,saveNotes,recordRework,buildReworkPrompt} from './review.mjs';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {disabledWorkspaceChats} from './watch/conversations.mjs';
import {control,watchNewBatch,watchForRun,list as watchList} from './watch/service.mjs';
import {bunnySvg,bunnyCss} from './watch/bunny.mjs';
import {deliveryHtml,deliveryClient,deliveryStyle,workspaceDelivery} from './delivery.mjs';
import {buildOutcome} from './outcome.mjs';
import {store,schedulerIdle} from './store.mjs';
import {summarize} from './metrics.mjs';
import {worktrees} from './worktrees.mjs';
import {repositorySnapshot} from './inventory.mjs';
import {taskMaps} from './graph-stats.mjs';
import {historyIndex} from './history-index.mjs';
import {desktopHistory,workspaceHistory} from './desktop-history.mjs';
import {projectId,aggregate,isWorkspaceSession,sessionFields} from './sessions.mjs';
import {workspaceFor,workspaceInfo,activeSpace,spaceView,spaceCommand,captureDelivery,addInput} from './spaces.mjs';
import {resources,quotasFor} from './resources.mjs';
import {progress,safeSuites} from './progress.mjs';
import {develop} from './code.mjs';
import {applyReassignment} from './reassign.mjs';
import {options,bounds} from './planner.mjs';
import {providers} from './providers.mjs';
import {startTeam} from './team.mjs';
import {startObservation} from './observation.mjs';
import {checkUpdate,setAutoUpdate} from './update.mjs';
import {desktopStatus} from './desktop-update.mjs';

const asset = path => readFileSync(new URL(path,import.meta.url),'utf8');
const panel = '../native-swarm/assets/panel/';
const pages = new Map([
  ...['labels.js','language.js'].flatMap(file=>[[file,asset(panel+file)],['panel/'+file,asset(panel+file)]]),
  ['',asset('index.html').replace('</html>',()=>'<template id="watchBunny">'+bunnySvg+'</template></html>')],
  ['host.css',asset('host.css')+'\n'+asset('history-view.css')+'\n'+bunnyCss],
  ['actions.js',asset('actions.js')],['workspace.js',asset('workspace.js')],['workspace.css',asset('workspace.css')],
  ['host.js',asset('decisions.js')+'\n'+asset('space-view.js')+'\n'+asset('host.js')+'\n'+asset('history-view.js')],
  ['panel/',deliveryHtml(asset(panel+'index.html')).replace('<html ','<html data-federated ').replace(' · Codex',' · 联合协作')
    .replace(/<section id="about"[^>]*>[\s\S]*?<\/section>/,
      '<section id="about" hidden class="info">本机联合协作 · 仅显示本次分工、定向消息和交付。<span id="checked"></span><button id="closeAbout">收起</button><button hidden id="shutdown"></button></section>')],
  ['panel/panel.js',deliveryClient+'\n'+asset(panel+'panel.js').replace('等待本对话启动蜂群','等待派发任务')
    .replace('每 2 秒检查本机记录 · 可见性受事件落盘时间影响','实时同步 · 断线后定时刷新')],
  ['panel/panel.css',asset(panel+'panel.css')+'\n'+deliveryStyle]
]);

export async function serve(runtime,file=':memory:',code,lead,onSave,inventoryRoot,desktopDir,{adminKey,onClose,phoneOptions}={}) {
  if(lead&&!runtime.list.some(p=>p.id===lead))throw Error('指定的主控不可用 · '+lead);
  // Internal schedulers keep the original exclusive owner lifecycle. A project
  // browser only leases the local scheduler for a job it actually starts.
  const scoped=!!inventoryRoot&&file!==':memory:';
  const db=scoped?workspaceHistory(file,inventoryRoot,runtime.scrub):store(file);
  let writer;
  function acquire(recover){
    if(!scoped)return;
    if(writer)throw Error('请先结束当前批次');
    try{writer=store(file,{root:inventoryRoot,recover});}
    catch(error){
      if(error.errcode===5)throw Error('已有其他调度器正在使用此任务库，请稍后再试');
      throw error;
    }
  }
  function release(){
    writer?.close();
    writer=undefined;
  }
  function track(job){
    current=job;
    if(scoped)job.finished.then(release,release);
  }
  const desktop=desktopHistory(desktopDir,inventoryRoot);
  const index=scoped&&desktop?historyIndex(desktopDir,inventoryRoot,()=>{
    for(const res of clients)res.write('data: history\n\n');
  }):null;
  const repository=repositorySnapshot(inventoryRoot||code?.root);
  function history(){
    const local=db.list();
    if(inventoryRoot){
      const titles=new Map();
      for(const row of local){
        if(!scoped){
          const sessionId=db.read(row.id)?.run?.sessionId;
          if(isWorkspaceSession(sessionId))row.sessionId=sessionId;
        }
        if(isWorkspaceSession(row.sessionId))titles.set(row.sessionId,row.title);
      }
      if(titles.size){
        for(const row of local)if(titles.has(row.sessionId))row.workspaceTitle=titles.get(row.sessionId);
        aggregate(local);
      }
    }
    const ids=new Set(local.map(t=>t.id));
    const rows=desktop?local.concat((index?index.projectRows(desktop.list()):desktop.list()).filter(t=>!ids.has(t.id))):local;
    if(scoped||desktop)rows.sort((a,b)=>(b.activity||b.end||b.start)-(a.activity||a.end||a.start));
    if(!inventoryRoot||!rows.length)return rows;
    const executions=new Map(rows.map(t=>[t.id,t.executionId]));
    for(const row of rows)delete row.executionId;
    try{
      const watches=new Map(watchList(inventoryRoot,executions).map(({id,...watch})=>[id,watch]));
      for(const row of rows)if(watches.has(row.id))row.watch=watches.get(row.id);
      if(scoped){
        const disabled=disabledWorkspaceChats();
        for(const row of local)if(isWorkspaceSession(row.sessionId))row.autoWatch=!disabled.has(row.sessionId);
      }
    }catch{/* An unavailable Watch database must not hide project history. */}
    return rows;
  }
  let current,origin,busy=false,closing=false,lastAccess=Date.now();
  const active=()=>!!(busy||writer||current?.run.status==='running');
  const compatible=state=>!!code&&state?.schema===4&&state.root===realpathSync.native(code.root)
    &&JSON.stringify(state.plan)===JSON.stringify(code.plan);
  const clients=new Set();
  const initial=inventoryRoot&&workspaceFor(inventoryRoot);
  let workspaceKind=initial?.kind,recheck=Date.now()+5000;
  function currentSpace(){
    if(initial.kind==='free')activeSpace(initial.id);
    if(Date.now()>=recheck){workspaceKind=undefined;recheck=Date.now()+5000;}
    const s=workspaceFor(inventoryRoot,undefined,workspaceKind);
    if(initial.registered&&!s.registered)throw Error('项目授权已移除');
    workspaceKind=s.kind;
    return s;
  }
  function persist(state){
    if(initial&&state.kind!=='code'&&(initial.registered||scoped&&state.run.sessionId)){
      try{captureDelivery(initial,state,state.maxMembers??Math.max(0,Object.keys(state.run.agents).length-1));}
      catch{state.run.deliveryWarning='空间文件暂不可用，批次仍保留在历史中';}
    }
    if(inventoryRoot&&!state.root)state.root=inventoryRoot;
    if(scoped){
      if(state.root!==inventoryRoot||!writer)throw Error('批次与当前项目不匹配');
      state.run.projectId=projectId(inventoryRoot);
    }
    (scoped?writer:db).save(state);
    if(onSave)onSave(state);
    for(const res of clients)res.write('data: '+state.run.sequence+'\n\n');
  }
  if(!scoped){
    const latest=db.list().find(t=>t.status!=='archive');
    if(latest)current={run:db.read(latest.id).run};
  }
  const lookup=id=>{
    if(!inventoryRoot||typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))return;
    const entry=db.read(id)||desktop?.read(id);
    if(entry?.root===inventoryRoot&&entry.run.id===id&&!entry.archive)return entry;
  };
  function decide(id,data){
    if(initial)currentSpace();
    if(current?.run.id===id&&current.run.status==='running')return respond(current.run,data);
    const entry=lookup(id);
    if(!entry)throw Error('批次不存在');
    const source=db.read(id)?file:desktop?.source(id);
    if(!source||source===':memory:')throw Error('批次已结束');
    postDecision(source,entry.run,data);
  }
  const mobile=sharing(lookup,runtime.scrub,{...phoneOptions,decide});
  let publishing=false;
  const prefix='/'+randomBytes(24).toString('hex')+'/';
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
    const json=(data,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    if('http://'+req.headers.host!==origin)return json({},403);
    // Separate process capability for the local launcher. Never exposed to
    // the browser, never accepted with an Origin, never part of the page URL.
    if(adminKey&&req.method==='POST'&&req.url.startsWith('/admin/')){
      if(req.headers.origin!==undefined||req.headers['x-hivantoji-admin']!=='1'||
        req.headers.authorization!=='Bearer '+adminKey)return json({},403);
      if(req.url==='/admin/status')return json({active:active()||publishing||mobile.enabled,clients:clients.size,url:origin+prefix});
      if(req.url==='/admin/stop'){
        if(active()||publishing||mobile.enabled)return json({active:true},409);
        res.once('finish',()=>void close());
        return json({stopped:true});
      }
      return json({},404);
    }
    if (closing||!req.url.startsWith(prefix) ||
        (req.headers.origin && req.headers.origin!==origin)) return json({},403);
    lastAccess=Date.now();
    const [route,query]=req.url.slice(prefix.length).split('?');
    const selected=new URLSearchParams(query).get('id');
    try {
      if (req.method==='GET') {
        if (pages.has(route)) {
          const type=route.endsWith('.js')?'text/javascript':route.endsWith('.css')?'text/css':'text/html';
          res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});
          return res.end(pages.get(route));
        }
        if(route==='worktrees'&&inventoryRoot&&currentSpace().kind==='git'){
          // Never accept a path from the browser. Only the startup project is visible.
          const {inventory}=await import('./inventory.mjs');
          try{return json(await inventory(inventoryRoot,{compact:true}));}
          catch{return json({error:'无法读取 Git 工作树，请检查启动目录和 Git 版本。'},422);}
        }
        if(route==='mobile'&&inventoryRoot)return json(mobile.info());
        if(route==='panel/mobile'&&inventoryRoot&&req.headers['x-swarm-view']==='1')return json(mobile.info());
        if(route==='inventory-enabled')return json(!!inventoryRoot&&currentSpace().kind==='git');
        if(route==='space'&&initial)return json(spaceView(currentSpace()));
        if(route==='workspace')return json(initial?{...workspaceInfo(currentSpace()),watchAvailable:scoped,
          free:initial.kind==='free'?initial.id:undefined,projectId:projectId(inventoryRoot),sharing:mobile.enabled,index:index?.status()}:{});
        if(route==='update'&&inventoryRoot)return json(desktopStatus());
        if (route==='providers') return json(runtime.list);
        if(route==='lead')return json(lead||code?.plan.team[0].id||null);
        if (route==='code-plan') return json(code?{
          root:code.root,goal:code.plan.goal,files:code.plan.scope||code.plan.files,change:code.plan.change,
          limits:code.plan.scope?bounds(code.plan):{min:2,max:2},
          providers:code.plan.team.map(p=>p.id)
        }:null);
        if (route==='events') {
          res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'});
          res.write(': connected\n\n');
          clients.add(res);
          res.on('close',()=>clients.delete(res));
          return;
        }
        if(route==='history')return json(history());
        const localId=selected||current?.run.id||db.latest?.();
        const local=localId?db.read(localId):null;
        const remote=selected&&!local?desktop?.read(selected):null;
        const entry=local||remote;
        const view=entry?.run;
        const watch=watchForRun(inventoryRoot,view,route==='status');
        if(route==='metrics')return view?json(summarize(view)):json({error:'没有可导出的批次'},404);
        if(route==='panel/quota'&&req.headers['x-swarm-view']==='1'){
          if(!entry||entry.archive)return json({});
          return json(await quotasFor({resources:resources(entry)},runtime.readQuota,
            new URLSearchParams(query).get('force')==='1'));
        }
        if (route==='panel/decision' && req.headers['x-swarm-view']==='1') {
          const g=entry?.run?.guard;
          if (!entry||!g||entry.run.status!=='running') return json({pending:[]});
          return json({id:entry.run.id,epoch:g.epoch,pause:g.held?null:g.pause,held:!!g.held,pending:g.pending||[]});
        }
        if (route==='panel/outcome' && req.headers['x-swarm-view']==='1') {
          if (!entry) return json({error:'没有匹配的批次'},404);
          return json(buildOutcome(entry,{raw:new URLSearchParams(query).get('raw')==='1',scrub:runtime.scrub}));
        }
        if (route==='panel/state' && req.headers['x-swarm-view']==='1') {
          if (!view) return json({runs:[]});
          const {result,...run}=remote?progress(remote):view;
          if(watch)run.watch=watch;
          run.repository=await repository.refresh();
          if(!remote&&!entry.archive&&run.kind!=='code')run.resources=resources(entry);
          if(!remote&&run.kind==='code'){
            const safe=progress(entry);
            const scrubSha=text=>typeof text==='string'?text
              .replace(/^(集成分支 swarm\/[a-f0-9]{12}) · [a-f0-9]{40,64}$/,'$1')
              .replace(/^((?:依赖)?交付) [a-f0-9]{40,64}$/,'$1')
              .replace(/^(测试(?:通过|失败)) · [a-f0-9]{40,64}$/,'$1')
              .replace(/ @ [a-f0-9]{40,64}\b/g,'')
              .replace(/\b[a-f0-9]{40,64}\b/g,'')
              .replace(/\s+·\s*$/,'')
              .trim():text;
            Object.assign(run,{resources:safe.resources,worktrees:safe.worktrees,acceptance:safe.acceptance,pendingJobs:safe.pendingJobs,
              rejections:safe.rejections,reassignments:safe.reassignments,
              events:run.events.map((e,i)=>safe.events[i]?.rejection||safe.events[i]?.text==='复用原集成分支'?safe.events[i]:{...e,text:scrubSha(e.text)}),
              stages:(run.stages||[]).map(s=>({...s,label:scrubSha(s.label)}))});
            run.plans=taskMaps(run);
          }
          if(run.status==='paused')run.status='stop';
          run.delivery=workspaceDelivery(entry);
          return json({runs:[run]});
        }
        if (route==='status') {
          const {id,status='idle',result='',sessions={}}=view||{};
          const record=entry;
          const isCode=record?.kind==='code';
          const safe=isCode?progress(record):null;
          const watchAvailable=!!(inventoryRoot&&record?.root===inventoryRoot&&!record.archive&&(remote||file!==':memory:')&&(status==='running'||watch));
          const conversationWatch=!!(view&&(isWorkspaceSession(view.sessionId)||sessionFields(view).sessionId));
          const diagnostics=isCode?{reviewable:reviewable(record,inventoryRoot),acceptance:safe.acceptance,rejections:safe.rejections,reassignments:safe.reassignments}:{};
          const checks=isCode?record.checks.map(({sha,test,review})=>({
            sha,passed:test.passed,contractPassed:test.acceptance?.passed,approved:review?.approved,suites:safeSuites(test.suites)
          })):[];
          if(remote)return json({id,status,guard:view?.guard,routing:view?.routing,desktop:true,readOnly:true,...diagnostics,watch,watchAvailable,conversationWatch,checks,sessions,worktrees:worktrees(remote),
            result:'桌面对话记录 · 只读 · 请在原对话查看正文或继续任务',running:current?.run.status==='running'});
          const foreignOwner=status==='running'&&(current?.run.status!=='running'||current.run.id!==id);
          const recoverable=scoped&&foreignOwner&&!entry.archive&&!active()&&schedulerIdle(file);
          return json({id,guard:view?.guard,routing:view?.routing,status:entry?.archive?'archive':status,result,sessions,foreignOwner,recoverable,readOnly:!!entry?.archive||foreignOwner||record?.kind==='observation'||isCode&&!compatible(record),
            graph:view?.graph,pending:isCode?Object.keys(record.pending||{}):[],phase:record?.phase,
            ...diagnostics,watch,watchAvailable,conversationWatch,checks,worktrees:worktrees(record),running:current?.run.status==='running'});
        }
      }
      if(initial&&route==='space-input'&&req.method==='POST'&&req.headers.origin===origin&&
         req.headers['content-type']==='application/octet-stream'){
        const chunks=[];
        let size=0;
        for await (const chunk of req){
          size+=chunk.length;
          if(size>8*1024*1024)return json({error:'文件超过 8 MiB'},413);
          chunks.push(chunk);
        }
        const name=new URLSearchParams(query).get('name');
        return json({file:addInput(currentSpace(),name,Buffer.concat(chunks))});
      }
      if (req.method!=='POST' || req.headers.origin!==origin ||
          req.headers['content-type']!=='application/json') return json({},403);
      let body='';
      req.setEncoding('utf8');
      for await (const part of req) {
        body+=part;
        if (body.length>65536) return json({},413);
      }
      const data=JSON.parse(body);
      if(closing)return json({},409);
      if(route==='space'&&initial)return json(spaceCommand(currentSpace(),data));
      if(route==='decision'||route==='panel/decision'){decide(data.id,data);return json({accepted:true});}
      if(inventoryRoot&&(route==='mobile'||route==='panel/mobile')){
        if(data.action==='stop'){mobile.stop();return json(mobile.info());}
        if(data.action==='start')return json(await mobile.start(data));
        return json({},400);
      }
      if(inventoryRoot&&route==='review'){
        if(publishing)return json({error:'请稍后再试'},409);
        publishing=true;
        try{return json(await review(inventoryRoot,lookup(data.id),data));}
        finally{publishing=false;}
      }
      if(inventoryRoot&&route==='review-rework'){
        if(currentSpace().kind!=='git')throw Error('当前空间不是 Git 项目');
        const entry=lookup(data.id);
        if(!reviewable(entry,inventoryRoot))throw Error('没有已验收的交付');
        const head=entry.checks.at(-1).sha;
        if(data.head!==head)throw Error('提交已改变，请刷新');
        const savedNotes=data.notes!==undefined?saveNotes(inventoryRoot,entry.run.id,head,data.notes,{base:entry.base,target:entry.target}).notes:loadNotes(inventoryRoot,entry.run.id,head);
        const reworkGoal=buildReworkPrompt(head,savedNotes,entry.goal);
        if(active()||closing)return json({error:'已有任务运行，请先结束当前批次'},409);
        const available=new Set(runtime.list.map(p=>p.id));
        const origPlan=entry.plan||{};
        const origTeam=Array.isArray(origPlan.team)?origPlan.team:[];
        const canCode=origTeam.length>=2&&origTeam.every(p=>available.has(p.id))&&(origPlan.scope||origTeam.length===3);
        const saveRework=watchNewBatch(file,state=>{
          state.run.reworkOf=entry.run.id;
          if(entry.run.sessionId)state.run.sessionId=entry.run.sessionId;
          persist(state);
        },data.watch);
        acquire();
        busy=true;
        try{
          if(canCode){
            const change=Object.entries(savedNotes).map(([k,v])=>k+'：'+v).join('\n').slice(0,1200);
            const reworkPlan={...origPlan,goal:reworkGoal,change};
            const ctrl=new AbortController();
            const job={pause:()=>ctrl.abort(),cancel:()=>ctrl.abort(Error('cancel'))};
            const ready=Promise.withResolvers();
            job.finished=develop(reworkPlan,runtime,state=>{
              job.run=state.run;
              saveRework(state);
              ready.resolve();
            },ctrl.signal,inventoryRoot,null,undefined,job).catch(e=>{
              ready.reject(e);
              console.error(runtime.scrub(e.message,300));
            });
            await ready.promise;
            if(closing){job.pause();await job.finished;throw Error('服务正在关闭');}
            track(job);
            recordRework(inventoryRoot,entry.run.id,head,{reworkId:job.run.id,mode:'code',count:Object.keys(savedNotes).length});
            return json({id:job.run.id,mode:'code',count:Object.keys(savedNotes).length});
          }
          const nativeIds=['codex','antigravity','deepseek','workbuddy'];
          const leadSpec=origTeam.find(p=>available.has(p.id)&&nativeIds.includes(p.id))||
            runtime.list.find(p=>nativeIds.includes(p.id));
          if(!leadSpec)throw Error('当前没有可用的返工执行客户端');
          const spec={id:leadSpec.id,...(leadSpec.model?{model:leadSpec.model}:{}),...(leadSpec.effort?{effort:leadSpec.effort}:{})};
          runtime.validate?.(spec);
          const observer=await startObservation({lead:spec.id,root:inventoryRoot},runtime,
            {goal:reworkGoal.slice(0,1200),mode:'native',team:[spec],maxMembers:2},
            {mode:'native',driver:'session',spec,maxMembers:2,nested:false},()=>{},{save:saveRework});
          track({run:observer.snapshot().run,finished:observer.finished,cancel:()=>observer.close()});
          recordRework(inventoryRoot,entry.run.id,head,{reworkId:current.run.id,mode:'native',count:Object.keys(savedNotes).length});
          return json({id:current.run.id,mode:'native',count:Object.keys(savedNotes).length});
        }catch(error){release();throw error;}finally{busy=false;}
      }
      if(index&&route==='history-index'){
        const result=index.configure(data,desktop.list());
        return result?json(result):json({error:'无法更新对话索引'},409);
      }
      if(scoped&&route==='recover'){
        const record=db.read(data.id);
        if(!record||record.archive||record.run.status!=='running'||active()||closing||!schedulerIdle(file))
          return json({error:'当前批次无法整理，请刷新后重试'},409);
        acquire(data.id);
        try{return json({id:data.id,status:db.read(data.id)?.run.status});}
        finally{release();}
      }
      if(inventoryRoot&&route==='watch'){
        const record=db.read(data.id);
        const source=record?file:desktop?.source(data.id);
        if(!source||source===':memory:'||(record&&record.root!==inventoryRoot))
          return json({error:'请选择本项目的有效批次'},400);
        const watch=await control(inventoryRoot,source,data.id,data.action,{alerts:data.alerts,confirmation:data.confirmation,feed:data.feed});
        return json({watch});
      }
      if(inventoryRoot&&route==='check-update'){await checkUpdate();return json(desktopStatus());}
      if(inventoryRoot&&route==='auto-update'){setAutoUpdate(data.enabled);return json(desktopStatus());}
      if (route==='probe') return json(await runtime.probe(data.id,data.model));
      const save=route==='start'||route==='code'?watchNewBatch(file,persist,data.watch):persist;
      let prior=route==='resume'?db.read(data.id):null;
      if(route==='resume'&&(!prior||prior.archive))throw Error('任务不可恢复');
      if(code&&(route==='code'||(route==='resume'&&prior?.kind==='code'))){
        if(active()||closing)return json({error:'已有任务运行'},409);
        acquire();
        busy=true;
        try {
          if(prior&&scoped)prior=db.read(data.id);
          if(route==='resume'&&!prior)throw Error('任务不可恢复');
          if(prior&&(!compatible(prior)||!['paused','failed'].includes(prior.run.status)))throw Error('原计划或仓库不匹配');
          if(prior)raise(prior.run,data.limits);
          if(prior&&code.reassign)applyReassignment(prior,code.reassign,runtime.list.map(p=>p.id));
          const ctrl=new AbortController();
          const job={pause:()=>ctrl.abort(),cancel:()=>ctrl.abort(Error('cancel'))};
          const ready=Promise.withResolvers();
          job.finished=develop(code.plan,runtime,state=>{
            if(prior)delete state.run.watchPendingUntil;
            else if(code.session)Object.assign(state.run,code.session.fields);
            job.run=state.run;
            save(state);
            ready.resolve();
          },ctrl.signal,code.root,prior,prior?undefined:code.pauseAfter,job).catch(e=>{
            ready.reject(e);
            console.error(runtime.scrub(e.message,300));
          });
          await ready.promise;
          if(closing){job.pause();await job.finished;throw Error('服务正在关闭');}
          track(job);
          return json({id:job.run.id});
        }catch(error){release();throw error;}finally{busy=false;}
      }
      if (route==='start'||route==='resume') {
        if(initial)currentSpace();
        let sessionId;
        if(route==='start'&&data.conversation!==undefined){
          if(!initial)throw Error('请先打开空间');
          if(data.conversation==='new')sessionId='workspace:'+randomBytes(12).toString('hex');
          else{
            if(!isWorkspaceSession(data.conversation)||!history().some(r=>!r.desktop&&r.sessionId===data.conversation))
              throw Error('请选择当前空间的工作台对话');
            sessionId=data.conversation;
          }
        }
        const record=state=>{
          if(sessionId)state.run.sessionId=sessionId;
          save(state);
        };
        if (active()||closing) return json({error:'请先结束当前批次'},409);
        acquire();
        busy=true;
        try {
          let checkpoint;
          if(route==='resume'){
            checkpoint=db.read(data.id);
            if(['code','observation'].includes(checkpoint?.kind)||checkpoint?.archive||!['paused','failed'].includes(checkpoint?.run.status))throw Error('任务不可恢复');
            raise(checkpoint.run,data.limits);
            for(const spec of checkpoint.team)await runtime.probe(spec.id,spec.model);
          }
          if(closing)throw Error('服务正在关闭');
          if(!checkpoint&&data.mode==='native'){
            if(data.decisions||data.limits)throw Error('原生观察不支持执行护栏');
            if(!Array.isArray(data.team)||data.team.length!==1||typeof data.goal!=='string'||!data.goal.trim()||data.goal.length>1200)
              throw Error('原生模式请选择一名主控并说明目标');
            const spec=data.team[0],maxMembers=data.maxMembers??2;
            runtime.validate(spec);
            if(!['deepseek','codex','antigravity','workbuddy'].includes(spec.id))throw Error('原生模式不支持此客户端');
            if(!Number.isInteger(maxMembers)||maxMembers<1||maxMembers>8||data.nested&&maxMembers<2)
              throw Error('成员上限应为 1–8，嵌套至少需要两名成员');
            const observer=await startObservation({lead:spec.id,root:inventoryRoot},runtime,data,
              {mode:'native',driver:'session',spec,maxMembers,nested:data.nested===true},()=>{},{save:record});
            track({run:observer.snapshot().run,finished:observer.finished,cancel:()=>observer.close()});
          }else track(startTeam(checkpoint||data,runtime,record,checkpoint));
          current.finished.catch(()=>console.error('未能保存任务，请检查数据库与磁盘空间'));
          return json({id:current.run.id});
        }catch(error){release();throw error;}finally{busy=false;}
      }
      if (route==='cancel'||route==='pause') {
        if(current?.run.status!=='running'||data.id!==current.run.id)throw Error('当前批次已改变，请刷新');
        if(!current[route])throw Error('当前批次不支持此操作');
        current[route]();
        await current.finished;
        return json({});
      }
      json({},404);
    } catch(e) { json({error:runtime.scrub(e.message,240)},400); }
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  origin='http://127.0.0.1:'+server.address().port;
  async function close(){
    if(closing)return;
    closing=true;
    mobile.stop();
    if(current?.run.status==='running')(current.pause||current.cancel)();
    server.close();
    for(const res of clients)res.end();
    server.closeAllConnections();
    await index?.close();
    try{await current?.finished;}finally{
      release();
      db.close?.();
      onClose?.();
    }
  }
  return {url:origin+prefix,close,
    get active(){return active()||publishing||mobile.enabled;},get clients(){return clients.size;},get lastAccess(){return lastAccess;},
    append(update){return !closing&&current?.append?.(update);},
    async handoff(input){
      if(closing||current?.run.status!=='running'||!current.handoff)throw Error('没有运行中的代码交付');
      return current.handoff(input);
    },
    get finished(){return current?.finished;},snapshot:()=>current?.run.id?db.read(current.run.id):null};
}

export async function serveProject(root,lead,code,config){
  return serve(await providers(),process.env.SWARM_DB ||
    fileURLToPath(new URL('../.swarm-local/tasks.sqlite',import.meta.url)),code,lead,undefined,realpathSync.native(root),
    process.env.SWARM_DB?undefined:fileURLToPath(new URL('../.swarm-local/',import.meta.url)),config);
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const opts=options(process.argv.slice(2));
  const code=opts.plan?opts:undefined;
  const host=await serveProject(opts.root||process.cwd(),opts.lead,code);
  console.log('本机项目协作空间（私有地址，请勿分享）\n'+host.url+'\nCtrl+C 停止');
  process.once('SIGINT',host.close);
  process.once('SIGTERM',host.close);
}
