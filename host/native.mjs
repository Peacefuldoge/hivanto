import {wakeGoal} from './wake.mjs';
import {parseArgs} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {isAbsolute,join,dirname,relative,sep} from 'node:path';
import {realpathSync,statSync,existsSync} from 'node:fs';
import {cardPage,sidePanel,cardData} from './card.mjs';
import {buildOutcome} from './outcome.mjs';
import {respond,postDecision} from './guard.mjs';
import {sharing} from './mobile.mjs';
import {visual,progress} from './progress.mjs';
import {protect,ready,activity} from './desktop-lease.mjs';
import {desktopStatus,watchUpdates} from './desktop-update.mjs';
import {repositorySnapshot} from './inventory.mjs';
import {setTimeout as sleep} from 'node:timers/promises';
import {serve} from './server.mjs';
import {delivery,providers,load,bridge as bridgeHome} from './providers.mjs';
import {refreshable} from './refresh.mjs';
import {projectList,requireRepo,privateSpacePath} from './projects.mjs';
import {graph,bounds} from './planner.mjs';
import {readFeed} from './watch/dot.mjs';
import {manualWatchChoice} from './watch/conversations.mjs';
import {bindBatchWatch,control,watchForRun} from './watch/service.mjs';
import {store} from './store.mjs';
import {previewReassignment} from './reassign.mjs';
import {modes,policy,providerSpec,chooseMode} from './modes.mjs';
import {startObservation,actionFor} from './observation.mjs';
import {sidebarGroups} from './project-groups.mjs';
import {projectId,sessionManager,sessionFields,aggregate,sessionColumns} from './sessions.mjs';
import {DatabaseSync} from 'node:sqlite';
import {workspace} from './workspace-launch.mjs';
import {spaceRouter} from './space-router.mjs';
import {search as runSearch} from './query-engine.mjs';
import {logicalGroupRoots} from './search-index.mjs';

export const harnesses=['deepseek','antigravity','codex','workbuddy','claude','kimi','opencode'];
// Some MCP clients filter KEY_* variables but retain Git's indexed count.
// Preserve every complete pair, never combine keys with a different value.
export function repairGitEnv(env){
  const count=Number(env.GIT_CONFIG_COUNT);
  if(!Number.isInteger(count)||count<1||count>1024)return;
  let next=0;
  for(let i=0;i<count;i++){
    const key=env['GIT_CONFIG_KEY_'+i],value=env['GIT_CONFIG_VALUE_'+i];
    if(key!==undefined&&value!==undefined){
      env['GIT_CONFIG_KEY_'+next]=key;
      env['GIT_CONFIG_VALUE_'+next++]=value;
    }
  }
  for(let i=next;i<count;i++){
    delete env['GIT_CONFIG_KEY_'+i];
    delete env['GIT_CONFIG_VALUE_'+i];
  }
  env.GIT_CONFIG_COUNT=String(next);
}
export function binding(args){
  const {values:v,positionals:[lead,...rest]}=parseArgs({args,allowPositionals:true,options:{
    root:{type:'string'},scope:{type:'string',multiple:true},'max-members':{type:'string'},schema:{type:'string'},
    projects:{type:'boolean'},unified:{type:'boolean'},'no-open':{type:'boolean'},registered:{type:'boolean'},'allow-dir':{type:'string',multiple:true}
  }});
  if(!harnesses.includes(lead)||rest.length)throw Error('请选择客户端 · '+harnesses.join(' / '));
  if(v.schema&&!['1.1','1.2','1.3','1.5','1.6','1.8','1.9','1.9.1','1.9.2','1.10.0','1.10.1','2.0.0','2.0.1','2.1.0','2.1.1','2.1.2','2.2.0','2.3.0'].includes(v.schema))throw Error('不兼容的工具版本，请重新运行 hivantoji init');
  if(v.root&&(v['allow-dir']||v.projects))throw Error('固定仓库和自动识别不可同时启用');
  const allowed=(v['allow-dir']||(v.projects?[]:undefined))?.map(p=>{
    const dir=realpathSync.native(p);
    if(!statSync(dir).isDirectory()||dir===dirname(dir))throw Error('请指定项目目录，不能授权整块磁盘');
    return dir;
  });
  const root=realpathSync.native(v.root||process.cwd()),scope=v.scope||['.'];
  const {max}=bounds({maxMembers:Number(v['max-members']??4)});
  const key=createHash('sha256').update(JSON.stringify([root,scope,lead,max])).digest('hex').slice(0,24);
  const file=join(fileURLToPath(new URL('../.swarm-local/',import.meta.url)),'chat-'+key+'.sqlite');
  return {root,scope,lead,max,file,allowed,projects:v.projects,quiet:!!v['no-open'],registered:v.registered,unified:v.unified};
}

export function panelAction(lead){
  const open={
    codex:'Immediately open sideUrl in this conversation’s native browser using open_in_codex (target browser, placement right). A queued reply is not a loaded panel. Check the in-app browser in THIS thread via cua_repl. If absent, create a visible tab with cua.createBrowserTab("iab",sideUrl,{visible:true}). Verify Hivantoji and 已连接 during work, including the 工作树 tab and 交付 when finished. Keep the tab visible.',
    antigravity:'Immediately open sideUrl in this conversation’s Antigravity native browser panel using your built-in browser tool. Keep it open during work and confirm the dashboard loads.',
    deepseek:'The Workstation sidebar plugin opens sideUrl automatically in this DeepSeek conversation. Leave the built-in tab open. No browser action is required.'
  };
  return (open[lead]||'Use the Hivantoji panel if your client provides an embedded browser. Otherwise keep the user informed in this conversation.')+' Never launch a system browser, use shell commands or publish the URL. Poll swarm_status until finished. Report missing native support honestly.';
}

export function withIntent(input){
  const result={...input};
  result.goal=wakeGoal(input.goal)??input.goal;
  const clauses=(result.goal||'').split(/[，。；、,;\n]/).map(s=>s.trim());
  if(result.isolate===undefined&&clauses.some(s=>/^(?:请)?启用独立工作树隔离$/.test(s)))result.isolate=true;
  if(result.adaptive===undefined){
    if(clauses.some(s=>/^(?:请)?(?:固定分工|关闭动态重规划)$/.test(s)))result.adaptive=false;
    else if(clauses.some(s=>/^(?:请)?启用动态重规划$/.test(s)))result.adaptive=true;
  }
  return result;
}

// Keep history out of the tool's text result. Only the read-only panel receives
// these already-redacted cards, never the scheduler state or another binding.
const panelCards=Symbol('authorized project cards');

export async function controls(config,rt){
  const {root,lead,file,scope,max}=config;
  const repository=repositorySnapshot(root);
  const bridge=await delivery();
  const available=rt.list.map(p=>p.id);
  const workers=[...harnesses,'local'].filter(p=>p!==lead&&available.includes(p));
  let host,index,read=[],busy=false,ownId,closing;
  const panels=new Map(),spaceViews=new Map();
  function authorized(state){
    if(state?.root!==root)return false;
    if(state.kind==='code')return state.plan?.team?.[0]?.id===lead&&
      JSON.stringify(state.plan.scope)===JSON.stringify(scope)&&state.plan.maxMembers<=max;
    return ['observation','discussion'].includes(state.kind)&&state.lead===lead&&
      (state.maxMembers??0)<=max;
  }
  const conversations=sessionManager(config,rt,authorized,state=>{
    bindBatchWatch(root,file,state.run,{pending:true}).catch(()=>console.error('无法同步对话监控偏好')).finally(preview);
  });
  function latest(db){
    // A resumed batch keeps its original rowid and start time. Order by
    // activity, with insertion order to disambiguate same-millisecond starts.
    const rows=db.prepare(`SELECT id,data FROM tasks WHERE json_valid(data)
      ORDER BY json_extract(data,'$.run.status')='running' DESC,
        json_extract(data,'$.run.events[#-1].t') DESC, rowid DESC`).iterate();
    for(const {id,data} of rows){
      const state=JSON.parse(data);
      if(id===state.run?.id&&state.run.events?.length&&authorized(state))return state;
    }
  }
  function recentCards(view){
    const anchor=view.id;
    if(file===':memory:'||!existsSync(file))return {currentId:anchor,history:[]};
    const db=new DatabaseSync(file,{readOnly:true});
    try{
      // Select only metadata for totals. Load full cards for a bounded window.
      const rows=db.prepare(`SELECT id,${sessionColumns},json_extract(data,'$.run.start') AS start,
        json_extract(data,'$.run.status') AS status FROM tasks WHERE json_valid(data)
        AND json_extract(data,'$.root')=? AND json_extract(data,'$.run.id')=id
        AND json_extract(data,'$.run.events[0]') IS NOT NULL
        AND CASE json_extract(data,'$.kind') WHEN 'code' THEN
          json_extract(data,'$.plan.team[0].id')=? AND json_extract(data,'$.plan.scope')=?
          AND json_extract(data,'$.plan.maxMembers')<=?
        ELSE json_extract(data,'$.kind') IN ('discussion','observation')
          AND json_extract(data,'$.lead')=? AND coalesce(json_extract(data,'$.maxMembers'),0)<=? END
        ORDER BY status='running' DESC,activity DESC,rowid DESC`).all(root,lead,JSON.stringify(scope),max,lead,max);
      const key=view.sessionId??null,counts=new Map([[key,0]]),history=[];
      const read=db.prepare('SELECT data FROM tasks WHERE id=?');
      let currentId;
      for(const row of aggregate(rows)){
        if(row.sessionId===key)currentId??=row.id;
        if(row.id===anchor){view.sessionStats=row.sessionStats;continue;}
        if(!counts.has(row.sessionId)&&counts.size>=8)continue;
        const n=counts.get(row.sessionId)||0;
        if(n>=8)continue;
        const state=JSON.parse(read.get(row.id).data);
        if(!authorized(state))continue;
        counts.set(row.sessionId,n+1);
        const card=cardData(summary(state));
        card.run.sessionStats=row.sessionStats;
        history.push(card);
      }
      return {currentId:currentId??anchor,history:history.reverse()};
    }finally{db.close();}
  }
  function panelState(id=ownId){
    const active=host?.snapshot();
    if(active&&(!id||id===active.run.id))return active;
    // Another MCP session may own this scheduler. Viewing a run must never
    // acquire its owner lock or perform interrupted-task recovery.
    if(file===':memory:'||!existsSync(file))return;
    const db=new DatabaseSync(file,{readOnly:true});
    try{
      if(!id)return latest(db);
      const row=db.prepare('SELECT data FROM tasks WHERE id=?').get(id);
      if(!row)return;
      const state=JSON.parse(row.data);
      if(state.run?.id===id&&authorized(state))return state;
    }finally{db.close();}
  }
  const submitDecision=(runId,data)=>{
    const s=panelState(runId);
    if(!s?.run?.guard)throw Error('没有运行中的受管批次');
    try{respond(s.run,data);}
    catch(e){
      if(file===':memory:'||!existsSync(file))throw e;
      postDecision(file,s.run,data);
    }
  };
  const phone=sharing(runId=>panelState(runId),rt.scrub,{decide:submitDecision});
  async function show(result){
    const {id}=result;
    try{
      // Keep the original batch addressable while following project activity.
      if(!panels.has(id)){
        if(panels.size>=8){
          const oldest=panels.keys().next().value;
          panels.get(oldest).then(p=>p.close(),()=>{});
          panels.delete(oldest);
        }
        panels.set(id,sidePanel(history=>{
          const card=cardData(summary(panelState(id)));
          if(spaceViews.has(id))card.space=spaceViews.get(id)();
          if(history){
            const spaceId=card.space?.execution==='free'?card.space.spaceId:null;
            card.sidebar={id:spaceId||projectId(root),groups:sidebarGroups(root,spaceId)};
          }
          return history?{...card,...recentCards(card.run)}:card;
        },frame=>{
          if(file===':memory:'||!existsSync(file))return;
          const db=new DatabaseSync(file);
          try{
            db.exec('CREATE TABLE IF NOT EXISTS panel_frames(id TEXT,events INTEGER,status TEXT,at INTEGER,PRIMARY KEY(id,events,status))');
            db.prepare('INSERT OR IGNORE INTO panel_frames VALUES(?,?,?,?)').run(frame.runId,frame.events,frame.status,frame.at);
          }finally{db.close();}
        },rt.readQuota,(runId,raw)=>{
          const s=panelState(runId||id);
          return s?buildOutcome(s,{raw,scrub:rt.scrub}):null;
        },{
          read(runId){
            const s=panelState(runId||id);
            const g=s?.run?.guard;
            if(!s||!g||s.run.status!=='running')return {pending:[]};
            return {id:s.run.id,epoch:g.epoch,pause:g.held?null:g.pause,held:!!g.held,pending:g.pending||[]};
          },
          submit(runId,data){submitDecision(runId||id,data);}
        },{
          info:()=>phone.info(),
          start:data=>phone.start({...data,id:data.id||id}),
          stop:()=>{phone.stop();return phone.info();}
        },{
          open:runId=>workspace(root,{action:'open',view:'current',id:runId||id},rt.openBrowser)
        }));
      }
      const panel=await panels.get(id);
      const action=panelAction(lead);
      return {...result,sideUrl:panel.url,autoOpen:'native',panelAction:result.action?
        action.split(' Poll swarm_status')[0]+' '+result.action:action};
    }catch{
      panels.delete(id);
      return {...result,panelError:'面板暂不可用，请用 swarm_panel side 重试，勿重复启动任务'};
    }
  }
  const error=e=>rt.scrub(e.message||String(e),400);
  function archived(id){
    const db=store(file);
    try{return db.read(id||db.list()[0]?.id);}finally{db.close();}
  }
  function summary(s){
    if(!s)return {status:'idle'};
    // Symbol survives object spreads but stays out of tool text and JSON logs.
    const view=progress(s);
    const watch=watchForRun(root,s.run);
    if(watch)view.watch=watch;
    view.repository=repository.get();
    function member([key,a]){
      const info={id:key==='/root'?'lead':key.slice(6),provider:a.name,parent:a.parent==='/root'?'lead':a.parent?.slice(6)||undefined};
      if(s.kind==='code'){
        const last=view.events.findLast(e=>(e.who===key&&['start','resume','done','failed','stop'].includes(e.kind))||
          (e.kind==='reassign'&&e.to===key)||e.rejection?.member===info.id);
        const status=key==='/root'?view.status:last?.kind==='reassign'?'ready':last?.rejection&&!last.rejection.retrying?'failed':
          ['done','failed','stop'].includes(last?.kind)?last.kind:view.end&&last?'unknown':last?'running':'ready';
        return {...info,status};
      }
      if(view.mode!=='native')return info;
      const last=view.events.findLast(e=>e.who===key&&['start','resume','done','failed','stop'].includes(e.kind));
      const terminal=['done','failed','stop'].includes(last?.kind);
      const status=key==='/root'?view.status:terminal?last.kind:view.end?'unknown':last?'running':'ready';
      return {...info,status,...(last?.evidence?{evidence:last.evidence}:{}),
        sent:view.events.filter(e=>e.kind==='message'&&e.who===key).length,
        received:view.events.filter(e=>e.kind==='message'&&e.to===key).length};
    }
    const g=s.run.guard;
    return {[visual]:view,...(g?{execution:{routing:s.run.routing,limits:g.limits,used:g.used,partial:g.partial,reason:g.reason,pending:g.pending.length}}:{}),...(watch?{watch}:{}),id:s.run.id,status:s.run.status,phase:s.phase,lead,project:root,...sessionFields(s.run),graph:s.run.graph,
      mode:s.run.mode||'federated',driver:s.run.driver,sequence:s.run.sequence,
      members:Object.entries(view.agents).map(member),
      ...(s.isolation?{isolate:true,assignments:s.isolation.slots}:{}),
      ...(s.kind==='code'?{adaptive:view.adaptive,assessments:view.assessments,revisions:view.revisions,
        acceptance:view.acceptance,rejections:view.rejections,reassignments:view.reassignments}:{}),
      ...(view.traffic?{traffic:view.traffic}:{}),
      metrics:view.metrics,unattributed:s.run.unattributed,
      capture:s.run.capture,...(s.run.deliveryWarning?{deliveryWarning:s.run.deliveryWarning}:{}),
      ...(['conversation','reported'].includes(s.run.driver)&&s.run.status==='running'?{action:actionFor(s.run)}:{}),
      pending:Object.keys(s.pending||{}),commits:s.commits,branch:s.target,result:s.run.result,
      checks:(s.checks||[]).map(c=>({sha:c.sha,passed:c.test.passed,contractPassed:c.test.acceptance?.passed,suites:c.test.suites,approved:c.review?.approved,
        issues:c.review?.issues.slice(0,8).map(i=>({file:i.file,reason:rt.scrub(i.reason,320)}))}))};
  }
  function preview(){
    for(const p of panels.values())p.then(panel=>panel.notify(),()=>{});
  }
  async function release(){
    const previous=host;
    host=null;
    if(previous)closing=previous.close();
    await closing;
  }
  async function launch(input,id,reassign,limits){
    if(busy||host?.snapshot()?.run.status==='running')throw Error('已有批次运行，请查询 swarm_status');
    busy=true;
    try{
      let plan,session;
      // Older desktop clients can retain the previous MCP schema until restart.
      // Accept explicit opt-ins in the goal even on those connections.
      if(!id)input=withIntent(input);
      const selected=id?null:policy(input,config,available);
      const discussion=id&&panelState(id)?.kind==='discussion'?panelState(id):null;
      if(selected?.driver&&input.taskType!=='discussion'&&(input.decisions||input.limits))throw Error('原生观察不支持执行护栏');
      const managed=selected&&(!selected.driver||input?.taskType==='discussion');
      const effectiveDecisions=managed?(input?.decisions??true):input?.decisions;
      if(!discussion&&(config.projects||config.free)&&(id||input.isolate||!selected?.driver&&input.taskType!=='discussion'))requireRepo(root);
      const prepareSession=async()=>{
        const session=await conversations.prepare(input);
        const {mode,driver,maxMembers,nested}=selected;
        session.fields.preferences={mode,driver,maxMembers,nested,isolate:input.isolate,
          taskType:input.taskType,members:input.members,adaptive:input.adaptive};
        return session;
      };
      if(discussion){
        if(!authorized(discussion)||discussion.run.status!=='paused'||reassign||discussion.team.length>max+1)throw Error('讨论不可恢复');
        await release();
        host=await startObservation(config,rt,{taskType:'discussion',resumeId:id,limits},{mode:discussion.mode},preview);
        ownId=id;
      }else if(selected&&(selected.driver||input.taskType==='discussion')){
        if(input.acceptance!==undefined||input.repairAttempts!==undefined)throw Error('交付修复与验收契约仅用于代码任务');
        await release();
        session=await prepareSession();
        host=await startObservation({...config,session,deliverySpace:input.deliverySpace},rt,{...input,decisions:effectiveDecisions},selected,preview);
        index=null;
        ownId=host.snapshot().run.id;
      }else{
        if(id){
          if(reassign!==undefined){
            const state=panelState(id);
            if(!state||!authorized(state)||state.run.id!==id)throw Error('没有匹配的可续作任务');
            const change=previewReassignment(state,reassign,available);
            if(reassign.confirm===undefined)return change;
            if(reassign.confirm!==change.confirm)throw Error('确认码不匹配或批次已变化，请重新预览换人');
          }
          await release();
          const prior=archived(id);
          if(!prior||prior.kind!=='code'||!prior.plan.native||prior.root!==root||
             prior.plan.team[0].id!==lead||JSON.stringify(prior.plan.scope)!==JSON.stringify(scope)||
             prior.plan.maxMembers>max||!['paused','failed'].includes(prior.run.status))
            throw Error('没有匹配的可续作任务');
          plan=prior.plan;
        }else{
          if(!index)throw Error('请先调用 swarm_explore');
          const team=[lead,...selected.workers].map(id=>providerSpec(id));
          const {goal,jobs,tests,maxMembers=max}=input;
          if(maxMembers>max)throw Error('超过本机人数上限');
          if(!!jobs!==!!tests)throw Error('请同时提供 jobs 和 tests，或都省略');
          plan={goal,scope,team,limits:input.limits,decisions:effectiveDecisions,maxMembers,mode:selected.mode,nested:selected.nested,
            ...(input.nested===false?{handoffChildren:false}:{}),adaptive:input.adaptive??!jobs,
            ...(input.acceptance!==undefined?{acceptance:input.acceptance}:{}),
            ...(input.repairAttempts!==undefined?{repairAttempts:input.repairAttempts}:{}),native:{base:index.base,read,jobs,tests}};
          if(jobs)graph(plan.native,plan,bridge);
          if((await bridge.explore(root,scope)).base!==index.base)throw Error('仓库已改变，请重新探索');
          await release();
        }
        if(!id){
          session=await prepareSession();
          if(session.context)plan.inheritedContext=session.context;
        }
        host=await serve(rt,file,{plan,root,reassign,session},undefined,preview);
        const response=await fetch(host.url+(id?'resume':'code'),{method:'POST',
          headers:{origin:new URL(host.url).origin,'content-type':'application/json'},
          body:JSON.stringify(id?{id,limits}:{watch:input.watch})});
        const body=await response.json();
        if(!response.ok)throw Error(body.error);
        index=null;
        ownId=body.id;
      }
      await repository.refresh();
      const state=host.snapshot();
      if(session)conversations.follow(state,session.fields,host.finished,manualWatchChoice);
      const result=summary(state);
      if(input?.spaceView)spaceViews.set(result.id,input.spaceView);
      if(state.run.layout){
        result.layout=state.run.layout;
        if(result.action&&!config.free)result.action+=' Use swarm_space write with the batch id for workspace deliverables. Do not place reports in the checkout.';
        if(result.action&&config.free)result.action+=' Use only the returned free space layout. Write via swarm_space write with the batch id, member and relative file. Publish accepted candidates only. Never use the caller project as fallback.';
      }
      if(session?.context)result.inheritedContext=session.context;
      // Release the scheduler lock on completion, even when this desktop
      // keeps its stdio process and the read-only panel alive indefinitely.
      const owner=host;
      if(file!==':memory:')owner.finished.finally(async()=>{
        if(host===owner)await release();
      }).catch(e=>console.error(error(e)));
      if(config.quiet)return {...result,autoOpen:'disabled'};
      let workspaceOpened=false;
      if(input?.openWorkspace!==false&&file!==':memory:'&&(rt.openBrowser||(config.autoWorkspace&&!process.env.SWARM_DB))){
        try{
          const ws=await workspace(root,{action:'open',view:'current',id:result.id},rt.openBrowser);
          workspaceOpened=!!ws?.browserRequested;
        }catch{/* Workspace browser launch must never fail task start. */}
      }
      const shown=await show(result);
      return workspaceOpened?{...shown,workspaceOpened:true}:shown;
    }catch(e){
      if(host&&host.snapshot()?.run.status!=='running')await release();
      throw e;
    }finally{busy=false;}
  }
  return {
    error,
    registered:config.registered,
    verify(project){
      if(config.registered&&(!isAbsolute(project||'')||realpathSync.native(project)!==root))
        throw Error('当前项目与注册的 Git 根目录不匹配，请在目标项目重新注册');
    },
    context:input=>conversations.issue('swarm_context',input?.verifiedOwner),
    async explore({read:selection,verifiedOwner}){
      if(config.projects||config.free)requireRepo(root);
      if(!selection||!index){index=await bridge.explore(root,scope);read=[];}
      const chosen=[...new Set([...read,...(selection||[])])];
      const sources=await index.read(chosen);
      read=chosen;
      return {...conversations.issue('swarm_explore',verifiedOwner),base:index.base,workers,scope,maxMembers:max,modes,
        homogeneous:[lead],nativeDrivers:['session','conversation'],
        planHint:'For code pass jobs and tests together. Each job requires id (M1 onward), provider, task, files (own paths only), dependsOn ([] or earlier IDs). Optional parent denotes supervisor, nativeChildren reserves additional helpers. Set nested=true when using either. tests is an array of relative paths from jobs, never commands. Omit members for code.',
        ...(selection?{sources}:{index:index.index,truncated:index.truncated})};
    },
    turn:input=>conversations.turn(input,(id,update)=>{
      if(busy||host?.snapshot()?.run.id!==id||!host.append)return false;
      return host.append(rt.scrub(update,1000));
    }),
    start:input=>launch(input),
    async observe(input){
      if(!host?.record||busy)throw Error('只有当前对话的独立或原生观察任务能回报事件');
      host.record(input.summary?{...input,summary:rt.scrub(input.summary,600)}:input);
      const result=summary(host.snapshot());
      if(result.status!=='running')delete result.action;
      return result;
    },
    async watch({id,action,alerts}){
      const state=panelState(id);
      if(!state||state.run.id!==id||!authorized(state)||(ownId&&ownId!==id))
        throw Error('请选择当前会话获准观察的批次');
      const watch=await control(root,file,id,action,{alerts});
      preview();
      return {id,watch};
    },
    async handoff(input){
      const owner=host;
      if(!owner?.handoff)throw Error('请在启动代码批次的原对话中移交运行中的成员');
      const transfer=await owner.handoff(input);
      return {...summary(owner.snapshot()),transfer};
    },
    resume:({id,reassign,limits})=>launch(null,id,reassign,limits),
    async status({waitSeconds=0,includeHistory=false,anchorId}={}){
      const until=Date.now()+waitSeconds*1000;
      let s;
      const anchor=includeHistory?anchorId:undefined;
      try{s=panelState(anchor);}
      catch(e){if(e.errcode!==5)throw e;s=panelState(anchor);}
      while(s?.run.status==='running'&&!s.run.needsInput&&!['conversation','reported'].includes(s.run.driver)&&Date.now()<until){
        await sleep(400);
        s=panelState(anchor);
      }
      const result=summary(s);
      if(includeHistory&&s){
        const history=recentCards(result[visual]);
        // A panel anchor selects a redacted card only. Never expose an arbitrary
        // archived result, graph or review through the tool's text response.
        if(anchor&&anchor!==ownId)return {status:result.status,[panelCards]:{...cardData(result),...history}};
        result[panelCards]=history;
      }
      for(const panel of panels.values()){
        const frame=(await panel.catch(()=>null))?.rendered();
        if(frame&&frame.runId===result.id&&(!result.panel||frame.at>result.panel.at))result.panel=frame;
      }
      return result;
    },
    async workspace({action,id,contextKey,view=id||contextKey?'current':'overview'}){
      if(action==='status')return workspace(root,{action});
      if(action!=='open'||!['overview','current','delivery'].includes(view)||id&&contextKey||
          view==='overview'&&(id||contextKey))throw Error('项目协作空间参数不匹配');
      let session;
      if(view!=='overview'){
        if(process.env.SWARM_DB)throw Error('自定义 SWARM_DB 不汇总原生对话，请打开项目总览');
        if(contextKey){
          const {fields}=await conversations.prepare({contextKey});
          if(!fields.sessionId||!fields.previousRunId)throw Error('未找到本对话的已绑定批次，请提供本对话的批次编号或打开项目总览');
          session=fields.sessionId;
        }else if(!id||!panelState(id)){
          // MCP transports can be reused across conversations. Never select
          // the connection's last launch or the last project row implicitly.
          throw Error('请提供本对话的授权批次编号或新的 swarm_context 凭据');
        }
      }
      return workspace(root,{action,view,id,session},rt.openBrowser);
    },
    async panel({view='inline',id,spaceView}={}){
      if(!['inline','side'].includes(view))throw Error('仅支持原生面板 side 或 inline');
      const state=(id?panelState(id):null)||panelState();
      if(!state)throw Error('当前仓库尚无蜂群记录');
      const result=summary(state);
      if(spaceView)spaceViews.set(result.id,spaceView);
      return view==='side'?show(result):{...result,[panelCards]:recentCards(result[visual])};
    },
    active:()=>busy||host?.snapshot()?.run.status==='running',
    async close(){
      phone.stop();
      conversations.close();
      await Promise.allSettled([...panels.values()].map(async p=>(await p).close()));
      panels.clear();
      await release();
      await repository.drain();
    }
  };
}

const within=(parent,path)=>{
  const rel=relative(parent,path);
  return rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel);
};
export function projectRoot(allowed,project,roots=[],projects=[]){
  if(!allowed.length&&!projects.length)throw Error('尚未授权任何项目，请从 Hivantoji 首页打开文件夹或导入仓库');
  const permitted=p=>!privateSpacePath(p)&&(projects.includes(p)||allowed.some(a=>within(a,p)));
  function local(path){
    if(!isAbsolute(path)||/^[/\\]{2}/.test(path))throw Error('需要本地绝对路径');
    const dir=realpathSync.native(path);
    if(!statSync(dir).isDirectory()||!permitted(dir))throw Error('项目不在已授权的开发目录内');
    return dir;
  }
  function git(dir){
    while(permitted(dir)){
      if(projects.includes(dir)||existsSync(join(dir,'.git')))return dir;
      dir=dirname(dir);
    }
    throw Error('工作区不是已授权的 Git 仓库');
  }
  const workspaces=[];
  for(const uri of roots){
    try{
      const u=new URL(uri);
      if(u.protocol==='file:'&&!u.host)workspaces.push(local(fileURLToPath(u)));
    }catch{/* Reject untrusted or non-local roots. */}
  }
  if(roots.length&&!workspaces.length)throw Error('客户端没有提供已授权的本地工作区');
  if(!project){
    if(workspaces.length!==1)throw Error('请从当前对话工作区取得项目绝对路径并传入 project，不能猜测或使用上个项目');
    return git(workspaces[0]);
  }
  const root=git(local(project));
  if(workspaces.length&&!workspaces.some(w=>within(w,root)||within(root,w)))
    throw Error('项目与客户端工作区不匹配');
  return root;
}

export function resolveProject(config,input,roots){
  return config.allowed?projectRoot(config.allowed,input.project,roots,config.projects?projectList():[]):config.root;
}

export async function router(config,rt){
  const sessions=new Map();
  const spaces=spaceRouter(config,rt,(project,roots)=>resolveProject(config,{project},roots));
  let lastStarted=null;
  return {
    registered:config.registered,dynamic:!!config.allowed,plainResults:config.lead==='claude',cardPage,
    cardData:result=>({...cardData(result),...result[panelCards],space:result.space}),
    error:e=>rt.scrub(e.message||String(e),400),
    async invoke(name,input,roots=[]){
      if(name==='context'&&input.space)return spaces.issue(input,roots);
      const resolving=name==='space'&&input.action==='resolve';
      const resolved=resolving?await spaces.resolve(input,roots):null;
      const h=resolved?.h||(input.spaceKey?spaces.get(input.spaceKey,roots,name):null);
      if(name==='space'&&!resolving){
        if(!h)throw Error('请提供本对话的空间凭据');
        return spaces.action(h,input,roots);
      }
      if(h){
        if(h.workspace.kind!=='git'&&name==='start'&&!input.taskType&&!input.jobs&&!input.tests&&
           ['federated','homogeneous'].includes(chooseMode(input,config.lead)))input={...input,taskType:'discussion'};
        if(input.project&&relative(h.root,input.project))throw Error('空间与指定项目不一致');
        if(resolving)name='context';
        spaces.before(h,name,input);
        input={...input,verifiedOwner:h.owner,deliverySpace:h.files?h.workspace:undefined,spaceView:()=>spaces.info(h),clientRoot:h.client};
      }
      if(name==='query'){
        const scopeMode=input.scope||'current';
        const wantsExternal=scopeMode==='all'||Boolean(input.sources?.length)||(Array.isArray(input.scopes)&&input.scopes.includes('external'));
        const defaultScopes=wantsExternal?undefined:['tasks','chats','projects','spaces','artifacts'];
        const effectiveScopes=Array.isArray(input.scopes)&&input.scopes.length
          ? (input.sources?.length&&!input.scopes.includes('external')?[...input.scopes,'external']:input.scopes)
          : defaultScopes;
        if(!config.allowed){
          if(config.registered&&(!isAbsolute(input.project||'')||realpathSync.native(input.project)!==config.root))
            throw Error('当前项目与注册的 Git 根目录不匹配，请在目标项目重新注册');
          if(!config.registered&&input.project&&(!isAbsolute(input.project)||realpathSync.native(input.project)!==config.root))
            throw Error('固定目录模式仅允许查询当前已绑定仓库');
          const res=await runSearch({
            query:input.query,
            scopes:effectiveScopes,
            sources:[],
            limit:input.limit??20,
            pinnedRoots:[config.root],
            allowedSpaces:[],
            nativeMcp:true
          });
          return {...res,scope:'current'};
        }
        const allowedSpaces=h?.id?[h.id]:[];
        const catalog=config.projects?projectList():[];
        let allowedRoots,pinnedRoots;
        if(h?.free){
          allowedRoots=scopeMode==='current'?[]:catalog;
        }else if(scopeMode==='current'){
          const currentRoot=h?.root||resolveProject(config,input,roots);
          const group=logicalGroupRoots(currentRoot).filter(r=>r===currentRoot||catalog.includes(r)||config.allowed.some(a=>within(a,r)));
          pinnedRoots=[...new Set([currentRoot,...group])];
        }else{
          if(input.project)resolveProject(config,input,roots);
          if(catalog.length){
            allowedRoots=catalog;
          }else{
            const fallback=h?.root||resolveProject(config,input,roots);
            pinnedRoots=[fallback];
          }
        }
        const res=await runSearch({
          query:input.query,
          scopes:effectiveScopes,
          sources:input.sources,
          limit:input.limit??20,
          allowedRoots,
          pinnedRoots,
          allowedSpaces,
          nativeMcp:true
        });
        return {...res,scope:scopeMode};
      }
      const followActive=name==='panel'&&!h&&lastStarted&&sessions.has(lastStarted.root);
      const root=h?.root||(followActive?lastStarted.root:resolveProject(config,input,roots));
      if(followActive&&!input.id)input={...input,id:lastStarted.id};
      // Dot only sees a grant-scoped projection. Do not attach the project path,
      // session context, update metadata or a panel when servicing a read.
      if(name==='dot_read')return readFeed(input.feed,Date.now(),root);
      const scoped=config.allowed?binding([config.lead,'--registered','--root',root,'--max-members',String(config.max),
        ...config.scope.flatMap(s=>['--scope',s])]):config;
      scoped.projects=config.projects;
      scoped.free=h?.free?{id:h.id,root}:undefined;
      scoped.quiet=config.quiet;
      scoped.autoWorkspace=config.autoWorkspace;
      scoped.allowedRoots=config.allowed;
      if(!sessions.has(root))sessions.set(root,controls(scoped,rt));
      const api=await sessions.get(root);
      api.verify(config.allowed||followActive?root:input.project);
      const result=await api[name](input);
      if(name==='workspace')return result;
      if(name==='start'&&result?.id)lastStarted={root,id:result.id,spaceKey:input.spaceKey||resolved?.key||null};
      if(h&&name==='start'){
        try{spaces.started(h,result);}catch{result.historyWarning='批次已启动，空间索引暂不可用，请勿重复启动';}
      }
      return {...result,project:root,update:desktopStatus(),...(h?{space:spaces.info(h)}:{}),
        ...(resolving?{spaceKey:resolved.key}:{})};
    },
    active:async()=> (await Promise.all([...sessions.values()].map(async p=>(await p).active()))).some(Boolean),
    close:()=>Promise.allSettled([...sessions.values()].map(async p=>(await p).close()))
  };
}

export async function makeRouter(config){return router(config,await providers());}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  // stdout belongs exclusively to the MCP transport.
  console.log=console.error;
  repairGitEnv(process.env);
  if(process.platform==='win32')process.env.SWARM_TEST_TMPDIR??=
    fileURLToPath(new URL('../.swarm-local/runner-temp',import.meta.url));
  const {serveWorkstation,createBridgeSessions}=await load('native');
  const config=binding(process.argv.slice(2));
  config.autoWorkspace=true;
  const rt=await providers();
  const initial=await router(config,rt);
  const sessions=config.unified?createBridgeSessions({
    activity:config.registered?activity:undefined,
    project:(input,roots)=>{
      const root=resolveProject(config,input,roots);
      return config.projects?requireRepo(root):root;
    },
    scope:config.scope,maxMembers:config.max,providers:rt.list.map(({id})=>rt.client(id))
  }):undefined;
  const api=config.registered?protect(refreshable(initial,bridgeHome,config)):initial;
  if(config.registered&&config.unified){
    ready();
    const {reportTools}=await import('./tool-status.mjs');
    api.reportTools=reportTools(config.lead);
    watchUpdates(api.checkTools);
  }
  const close=()=>Promise.allSettled([api.close(),sessions?.close()]).finally(()=>process.exit(0));
  process.stdin.once('end',close);
  process.once('SIGINT',close);
  process.once('SIGTERM',close);
  await serveWorkstation(api,sessions);
}
