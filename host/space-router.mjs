import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {homedir} from 'node:os';
import {basename,isAbsolute,join,relative} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {discoverSession} from './session-discovery.mjs';
import {sessionKey} from './sessions.mjs';
import {projectList} from './projects.mjs';
import {conversationRuns,workspaceFor,workspaceInfo,changeWorkspace,activeSpace,ensureSpace,findSpace,filesOf,saveArtifact,previewFile,recordRun,timeline} from './spaces.mjs';

// Optional desktop hint only. A sidebar change never grants access to the pending location.
export function codexMovement(id,home=process.env.CODEX_HOME||join(homedir(),'.codex')){
  if(!/^[\da-f-]{36}$/i.test(id))return;
  let db;
  try{
    db=new DatabaseSync(join(home,'.codex-global-state.sqlite'),{readOnly:true});
    const rows=db.prepare("SELECT value FROM settings WHERE key=? AND scope LIKE 'electron-owner-atoms:%' LIMIT 2")
      .all('thread-workspace-state-v1:'+id);
    if(rows.length!==1)return;
    const {pending,applied}=JSON.parse(rows[0].value);
    if(!isAbsolute(applied?.cwd||''))return;
    return {cwd:applied.cwd,pending:!!pending,next:isAbsolute(pending?.cwd||'')?pending.cwd:undefined};
  }catch{/* Optional, private client format. Never infer a root from an unreadable record. */}
  finally{db?.close();}
}

export function spaceRouter(config,rt,authorize){
  const tickets=new Map(),handles=new Map();
  const movement=rt?.codexMovement||codexMovement;
  const move=h=>h.native&&config.lead==='codex'?movement(h.native):undefined;
  function issue(input,roots){
    if(!config.allowed)throw Error('固定目录连接不支持自由空间');
    if(!['auto','outside','free'].includes(input.space))throw Error('请选择工作空间');
    const source=input.space==='auto'?authorize(input.project,roots):null;
    const root=input.project||source||config.root;
    if(!isAbsolute(root)||/^[/\\]{2}/.test(root))throw Error('请提供当前对话的本地绝对路径');
    if(config.lead==='deepseek'&&!input.project)throw Error('请提供 DeepSeek 当前工作目录');
    const id=randomUUID();
    if(tickets.size>=64)tickets.delete(tickets.keys().next().value);
    tickets.set(id,{id,start:Date.now(),root,lead:config.lead,tool:'swarm_context',space:input.space,source});
    return {contextKey:id,project:root,lead:config.lead,next:'Call swarm_space action=resolve with this contextKey. This is a receipt only. Do not use it to start work.'};
  }
  function access(h,roots){
    const s=h.id?activeSpace(h.id):null;
    if(h.free)return s;
    if(h.pinned&&!projectList().includes(h.root))throw Error('原项目授权已移除');
    if(authorize(h.root,roots)!==h.root)throw Error('项目已改变，请重新识别');
    return s;
  }
  function info(h){
    const s=h.id?findSpace(h.id):null;
    const state=move(h);
    let phase=h.free?'FREE':'PROJECT',next;
    if(s?.archived||!h.forced&&s?.policy==='pinned'&&!projectList().includes(s.target))phase='DETACHED';
    else if(!h.forced&&s?.policy!=='free'){
      if(s?.policy==='pinned'&&!h.outside&&!h.free&&relative(h.root,s.target))phase='CONFLICT';
      else if(s?.policy==='pinned'&&h.free){phase='CHANGED';next=s.target;}
      else if(state?.pending){phase='PENDING';next=state.next;}
      else if(state?.cwd&&relative(state.cwd,h.client)){
        // Only a fresh, authorized receipt can select the new root for a new run.
        phase='CHANGED';next=state.cwd;
      }
    }
    const meta=workspaceInfo(h.workspace);
    return {phase,execution:h.free?'free':'project',name:h.free?s?.name:meta.name,
      kind:meta.kind,workspaceId:meta.id,capabilities:{...meta.capabilities,files:h.files,rename:h.files&&meta.capabilities.rename},
      next:next&&basename(next),policy:s?.policy||'auto',temporary:!h.native,
      ...(s?{spaceId:s.id}:{})};
  }
  async function resolve(input,roots){
    const t=tickets.get(input.contextKey);
    tickets.delete(input.contextKey);
    if(!t||Date.now()-t.start>900000)throw Error('空间凭据已使用或过期，请重新调用 swarm_context');
    const until=Date.now()+(rt.discoveryTimeout??3500);
    let native;
    do{
      try{native=await (rt.discoverSession||discoverSession)(t);}catch{}
      if(native||Date.now()>=until)break;
      await sleep(170);
    }while(true);
    const owner=native?sessionKey(config.lead,native):null;
    let s=owner?findSpace(owner):null;
    const forced=t.space==='free',outside=t.space==='outside';
    const pinned=!forced&&s?.policy==='pinned';
    const free=forced||s?.policy==='free'||outside&&!pinned;
    if(free&&!s)s=ensureSpace(owner,input.name);
    const root=free?s.root:pinned?s.target:t.source;
    const h={id:s?.id,owner,native,root,client:t.root,free,pinned,forced,outside,at:Date.now()};
    if(h.pinned&&t.source===h.root)h.clientProject=t.source;
    access(h,roots);
    h.workspace=workspaceFor(root);
    h.files=free||config.scope.length===1&&config.scope[0]==='.'&&h.workspace.registered;
    if(pinned&&t.source&&relative(t.source,root))throw Error('CONFLICT · 固定项目与客户端不一致，请在自由空间管理中选择跟随客户端或原项目');
    const key=randomUUID();
    for(const [k,v] of handles)if(Date.now()-v.at>86400000)handles.delete(k);
    if(handles.size>=128)throw Error('空间连接过多，请在任务结束后重连');
    handles.set(key,h);
    return {key,h};
  }
  function get(key,roots,name){
    const h=handles.get(key);
    if(!h||Date.now()-h.at>86400000)throw Error('空间连接已失效，请重新识别当前对话');
    access(h,roots);
    if(!h.free&&['start','explore','resume','space'].includes(name)){
      h.workspace=workspaceFor(h.root);
      h.files=config.scope.length===1&&config.scope[0]==='.'&&h.workspace.registered;
    }
    h.at=Date.now();
    return h;
  }
  function before(h,name,input){
    if(!['start','resume','explore'].includes(name))return;
    const state=info(h);
    if(['PENDING','CHANGED','CONFLICT','DETACHED'].includes(state.phase))
      throw Error(state.phase+' · 工作区已变化，请在新一轮核对后再启动，原批次保持原目录');
    if(h.id){
      const now=activeSpace(h.id);
      if(!h.forced&&(now.policy==='pinned'&&h.root!==now.target||now.policy==='free'&&!h.free||h.pinned&&now.policy!=='pinned'||now.policy==='auto'&&h.free&&!h.outside))
        throw Error('空间绑定已更新，请重新识别');
    }
    if(h.free&&(name!=='start'||input.isolate||input.taskType==='code'||input.jobs||input.tests))
      throw Error('自由空间支持文字协作与独立文件交付，Git 编排需先转为已提交的项目');
    if(h.pinned&&!h.clientProject&&relative(h.client,h.root)&&name==='start'&&
       ((!input.taskType&&input.driver!=='session')||['native','solo'].includes(input.mode)&&input.driver!=='session'))
      throw Error('当前客户端目录与绑定项目不同。请在目标项目打开对话或使用独立执行模式');
  }
  function action(h,input,roots){
    const s=h.id?activeSpace(h.id):null;
    const store=h.free?s:h.workspace;
    if(input.action==='status'){
      const source=s||store;
      const allowed=new Set([h.run,...conversationRuns(source,h.owner)]);
      return {space:info(h),history:timeline(source).filter(r=>allowed.has(r.run))};
    }
    if(!h.files)throw Error('当前授权范围不支持空间文件');
    if(['files','preview'].includes(input.action)){
      // Only the local control page can browse all project conversations.
      const allowed=new Set([h.run,...conversationRuns(store,h.owner)].filter(Boolean));
      const visible=file=>{
        const [area,memberOrRun,run]=String(file).split('/');
        if(h.free&&['shared','inputs'].includes(area))return true;
        if(area==='members')return allowed.has(run);
        return (area==='outputs'||h.free&&area==='runs')&&allowed.has(memberOrRun);
      };
      if(input.action==='files')return {files:filesOf(store).filter(f=>visible(f.file))};
      if(!visible(input.file))throw Error('文件不属于当前对话');
      return {text:previewFile(store,input.file)};
    }
    if(['write','publish'].includes(input.action)){
      if(!h.run||h.run!==input.id||!input.file||input.member&&input.member!=='lead'&&!h.members.includes(input.member))
        throw Error('请使用本连接、本批次的成员和文件名');
      return {file:saveArtifact(store,{run:h.run,member:input.member,file:input.file,text:input.text,publish:input.action==='publish'})};
    }
    if(!['bind','auto','free','rename'].includes(input.action)||input.confirm!==true)throw Error('请先确认更改空间设置');
    if(!h.free&&input.action!=='rename')throw Error('请先进入原自由空间');
    if(input.action==='bind')authorize(input.target,roots);
    changeWorkspace(store.id,input.action,input.action==='rename'?input.name:input.target);
    h.workspace=workspaceFor(h.root);
    return {space:info(h),next:'Recheck with swarm_context before the next batch. Current runs keep their original execution root.'};
  }
  function started(h,result){
    h.run=result.id;
    h.members=result.layout?.members.map(m=>m.id)||[];
    if(h.id&&!h.free)recordRun({id:h.id},{id:result.id,sessionId:h.owner,mode:result.mode,start:Date.now()},h.root);
    if(!h.free&&h.files&&!result.layout)recordRun(h.workspace,{id:result.id,sessionId:h.owner,mode:result.mode,start:Date.now()},h.root);
  }
  return {issue,resolve,get,info,before,action,started};
}
