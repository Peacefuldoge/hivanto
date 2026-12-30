import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {control,watchSnapshot} from './watch/service.mjs';
import {store} from './store.mjs';
import {summarize} from './metrics.mjs';
import {worktrees} from './worktrees.mjs';
import {repositorySnapshot} from './inventory.mjs';
import {taskMaps} from './graph-stats.mjs';
import {desktopHistory} from './desktop-history.mjs';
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
  ['',asset('index.html')],['host.css',asset('host.css')+'\n'+asset('history-view.css')],
  ['host.js',asset('host.js')+'\n'+asset('history-view.js')],
  ['panel/',asset(panel+'index.html').replace('<html ','<html data-federated ').replace(' · Codex',' · 联合协作')
    .replace(/<section id="about"[^>]*>[\s\S]*?<\/section>/,
      '<section id="about" hidden class="info">本机联合协作 · 仅显示本次分工、定向消息和交付。<span id="checked"></span><button id="closeAbout">收起</button><button hidden id="shutdown"></button></section>')],
  ['panel/panel.js',asset(panel+'panel.js').replace('等待本对话启动蜂群','等待派发任务')
    .replace('每 2 秒检查本机记录 · 可见性受事件落盘时间影响','实时同步 · 断线后定时刷新')],
  ['panel/panel.css',asset(panel+'panel.css')]
]);

export async function serve(runtime,file=':memory:',code,lead,onSave,inventoryRoot,desktopDir) {
  if(lead&&!runtime.list.some(p=>p.id===lead))throw Error('指定的主控不可用 · '+lead);
  const db=store(file);
  const desktop=desktopHistory(desktopDir,inventoryRoot);
  const repository=repositorySnapshot(inventoryRoot||code?.root);
  function history(){
    const local=db.list();
    if(!desktop)return local;
    const ids=new Set(local.map(t=>t.id));
    return local.concat(desktop.list().filter(t=>!ids.has(t.id))).sort((a,b)=>b.start-a.start);
  }
  let current,origin,busy=false,closing=false;
  const compatible=state=>!!code&&state?.schema===4&&state.root===realpathSync.native(code.root)
    &&JSON.stringify(state.plan)===JSON.stringify(code.plan);
  const clients=new Set();
  function persist(state){
    if(inventoryRoot&&!state.root)state.root=inventoryRoot;
    db.save(state);
    if(onSave)onSave(state);
    for(const res of clients)res.write('data: '+state.run.sequence+'\n\n');
  }
  const latest=db.list().find(t=>t.status!=='archive');
  if(latest)current={run:db.read(latest.id).run};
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
    if ('http://'+req.headers.host!==origin || !req.url.startsWith(prefix) ||
        (req.headers.origin && req.headers.origin!==origin)) return json({},403);
    const [route,query]=req.url.slice(prefix.length).split('?');
    const selected=new URLSearchParams(query).get('id');
    try {
      if (req.method==='GET') {
        if (pages.has(route)) {
          const type=route.endsWith('.js')?'text/javascript':route.endsWith('.css')?'text/css':'text/html';
          res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});
          return res.end(pages.get(route));
        }
        if(route==='worktrees'&&inventoryRoot){
          // Never accept a path from the browser. Only the startup project is visible.
          const {inventory}=await import('./inventory.mjs');
          try{return json(await inventory(inventoryRoot,{compact:true}));}
          catch{return json({error:'无法读取 Git 工作树，请检查启动目录和 Git 版本。'},422);}
        }
        if(route==='inventory-enabled')return json(!!inventoryRoot);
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
        const local=selected?db.read(selected):null;
        const remote=selected&&!local?desktop?.read(selected):null;
        const entry=local||remote;
        const view=selected?entry?.run:current?.run;
        const watch=watchSnapshot(inventoryRoot,view?.id,view?.executionId,route==='status');
        if(route==='metrics')return view?json(summarize(view)):json({error:'没有可导出的批次'},404);
        if(route==='panel/quota'&&req.headers['x-swarm-view']==='1'){
          if(!entry||entry.archive)return json({});
          return json(await quotasFor({resources:resources(entry)},runtime.readQuota,
            new URLSearchParams(query).get('force')==='1'));
        }
        if (route==='panel/state' && req.headers['x-swarm-view']==='1') {
          if (!view) return json({runs:[]});
          const {result,...run}=remote?progress(remote):view;
          if(watch)run.watch=watch;
          run.repository=await repository.refresh();
          if(!remote&&!entry?.archive&&run.kind!=='code')run.resources=resources(entry||db.read(run.id));
          if(!remote&&run.kind==='code'){
            const safe=progress(entry||db.read(run.id));
            Object.assign(run,{resources:safe.resources,worktrees:safe.worktrees,acceptance:safe.acceptance,pendingJobs:safe.pendingJobs,
              rejections:safe.rejections,reassignments:safe.reassignments,
              events:run.events.map((e,i)=>safe.events[i]?.rejection||safe.events[i]?.text==='复用原集成分支'?safe.events[i]:e)});
            run.plans=taskMaps(run);
          }
          if(run.status==='paused')run.status='stop';
          return json({runs:[run]});
        }
        if (route==='status') {
          const {id,status='idle',result='',sessions={}}=view||{};
          const record=entry||(id&&db.read(id));
          const isCode=record?.kind==='code';
          const safe=isCode?progress(record):null;
          const watchAvailable=!!(inventoryRoot&&record?.root===inventoryRoot&&!record.archive&&(remote||file!==':memory:')&&(status==='running'||watch));
          const diagnostics=isCode?{acceptance:safe.acceptance,rejections:safe.rejections,reassignments:safe.reassignments}:{};
          const checks=isCode?record.checks.map(({sha,test,review})=>({
            sha,passed:test.passed,contractPassed:test.acceptance?.passed,approved:review?.approved,suites:safeSuites(test.suites)
          })):[];
          if(remote)return json({id,status,desktop:true,readOnly:true,...diagnostics,watch,watchAvailable,checks,sessions,worktrees:worktrees(remote),
            result:'桌面对话记录 · 只读 · 请在原对话查看正文或继续任务',running:current?.run.status==='running'});
          return json({id,status:entry?.archive?'archive':status,result,sessions,readOnly:record?.kind==='observation'||isCode&&!compatible(record),
            graph:view?.graph,pending:isCode?Object.keys(record.pending||{}):[],phase:record?.phase,
            ...diagnostics,watch,watchAvailable,checks,worktrees:worktrees(record),running:current?.run.status==='running'});
        }
      }
      if (req.method!=='POST' || req.headers.origin!==origin ||
          req.headers['content-type']!=='application/json') return json({},403);
      let body='';
      req.setEncoding('utf8');
      for await (const part of req) {
        body+=part;
        if (body.length>16000) return json({},413);
      }
      const data=JSON.parse(body);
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
      const prior=route==='resume'?db.read(data.id):null;
      if(code&&(route==='code'||(route==='resume'&&prior?.kind==='code'))){
        if(busy||closing||current?.run.status==='running')return json({error:'已有任务运行'},409);
        if(prior&&(!compatible(prior)||!['paused','failed'].includes(prior.run.status)))throw Error('原计划或仓库不匹配');
        if(prior&&code.reassign)applyReassignment(prior,code.reassign,runtime.list.map(p=>p.id));
        const ctrl=new AbortController();
        const job={pause:()=>ctrl.abort(),cancel:()=>ctrl.abort(Error('cancel'))};
        const ready=Promise.withResolvers();
        busy=true;
        job.finished=develop(code.plan,runtime,state=>{
          if(code.session)Object.assign(state.run,code.session.fields);
          job.run=state.run;
          persist(state);
          ready.resolve();
        },ctrl.signal,code.root,prior,prior?undefined:code.pauseAfter,job).catch(e=>{
          ready.reject(e);
          console.error(runtime.scrub(e.message,300));
        });
        try{
          await ready.promise;
          if(closing){job.pause();throw Error('服务正在关闭');}
          current=job;
          return json({id:job.run.id});
        }finally{busy=false;}
      }
      if (route==='start'||route==='resume') {
        if (busy||closing||current?.run.status==='running') return json({error:'请先结束当前批次'},409);
        busy=true;
        try {
          let checkpoint;
          if(route==='resume'){
            checkpoint=db.read(data.id);
            if(['code','observation'].includes(checkpoint?.kind)||checkpoint?.archive||!['paused','failed'].includes(checkpoint?.run.status))throw Error('任务不可恢复');
            for(const spec of checkpoint.team)await runtime.probe(spec.id,spec.model);
          }
          if(closing)throw Error('服务正在关闭');
          if(!checkpoint&&data.mode==='native'){
            if(!Array.isArray(data.team)||data.team.length!==1||typeof data.goal!=='string'||!data.goal.trim()||data.goal.length>1200)
              throw Error('原生模式请选择一名主控并说明目标');
            const spec=data.team[0],maxMembers=data.maxMembers??2;
            runtime.validate(spec);
            if(!['deepseek','codex','antigravity'].includes(spec.id))throw Error('原生模式不支持此客户端');
            if(!Number.isInteger(maxMembers)||maxMembers<1||maxMembers>8||data.nested&&maxMembers<2)
              throw Error('成员上限应为 1–8，嵌套至少需要两名成员');
            const observer=await startObservation({lead:spec.id,root:inventoryRoot},runtime,data,
              {mode:'native',driver:'session',spec,maxMembers,nested:data.nested===true},()=>{},{save:persist});
            current={run:observer.snapshot().run,finished:observer.finished,cancel:()=>observer.close()};
          }else current=startTeam(checkpoint||data,runtime,persist,checkpoint);
          current.finished.catch(()=>console.error('未能保存任务，请检查数据库与磁盘空间'));
          return json({id:current.run.id});
        } finally {busy=false;}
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
  return {url:origin+prefix,
    async handoff(input){
      if(closing||current?.run.status!=='running'||!current.handoff)throw Error('没有运行中的代码交付');
      return current.handoff(input);
    },
    get finished(){return current?.finished;},snapshot:()=>current?.run.id?db.read(current.run.id):null,async close(){
    if(closing)return;
    closing=true;
    if(current?.run.status==='running')(current.pause||current.cancel)();
    server.close();
    for(const res of clients)res.end();
    server.closeAllConnections();
    try{await current?.finished;}finally{db.close();}
  }};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const opts=options(process.argv.slice(2));
  const code=opts.plan?opts:undefined;
  const host=await serve(await providers(),process.env.SWARM_DB ||
    fileURLToPath(new URL('../.swarm-local/tasks.sqlite',import.meta.url)),code,opts.lead,undefined,realpathSync.native(opts.root||process.cwd()),
    process.env.SWARM_DB?undefined:fileURLToPath(new URL('../.swarm-local/',import.meta.url)));
  console.log('本机蜂群工作台（私有地址，请勿分享）\n'+host.url+'\nCtrl+C 停止');
  process.once('SIGINT',host.close);
  process.once('SIGTERM',host.close);
}
