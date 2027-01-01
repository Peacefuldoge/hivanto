// Project Bunny: 1 per Project or Logical Project Group.
// - 0-token real-time Watch status aggregation across all leads/chats
// - 0-token structured project briefing (lead activity, pending decisions/incidents, recent deliveries & space outputs)
// - Explicit on-demand narrative summary hook (NEVER auto-triggered)
import {basename,join} from 'node:path';
import {existsSync} from 'node:fs';
import {list as watchList} from './watch/service.mjs';
import {workspaceHistory,desktopHistory} from './desktop-history.mjs';
import {filesOf,findSpace} from './spaces.mjs';
import {projectId} from './sessions.mjs';
import {canonicalPath} from './project-groups.mjs';
import {allowsBunnyNotice} from './watch/preferences.mjs';

// Keep muted tasks in the visual status, but out of proactive notices. Never
// attach a task title, path, feed, incident text or credential to these counts.
export function watchNoticeCounts(watches){
  const counts={attention:0,offline:0,decision:0,done:0};
  for(const watch of watches){
    if(allowsBunnyNotice(watch))counts[watch.health]++;
  }
  return counts;
}

// The list of chats is cached independently from Watch. Decorate just this
// page, matching the current execution and omitting private Watch fields.
export function withWatchFlowers(root,chats,rows){
  if(!chats.length)return chats;
  let watches;
  try{
    const executions=new Map(rows.map(r=>[r.id,r.executionId]));
    watches=new Map(watchList(root,executions).map(w=>[w.id,w]));
  }catch{return chats;}
  if(!watches.size)return chats;
  return chats.map(chat=>({...chat,batches:chat.batches.map(batch=>{
    const watch=watches.get(batch.id);
    if(!watch)return batch;
    const {health,tint,bunnyNotice}=watch;
    return {...batch,watch:{enabled:true,health,tint,bunnyNotice}};
  })}));
}

export const STATUS_PRIORITY=Object.freeze({
  error:5,
  disconnected:5,
  'needs-decision':4,
  running:3,
  done:2,
  idle:1,
});

export const BUNNY_META=Object.freeze({
  error:{priority:5,mood:'ears-up',label:'异常',severity:'critical'},
  disconnected:{priority:5,mood:'droop',label:'失联',severity:'critical'},
  'needs-decision':{priority:4,mood:'tilt',label:'等待决策',severity:'warning'},
  running:{priority:3,mood:'blink',label:'进行中',severity:'active'},
  done:{priority:2,mood:'wave',label:'刚交付完成',severity:'success'},
  idle:{priority:1,mood:'nap',label:'空闲',severity:'idle'},
});

const OFFLINE_CODES=new Set(['W11','W12']);
const ERROR_CODES=new Set(['W02','W04','W05','W06','W07','W08','W09','W10']);

// Scrub common secret/token patterns so briefings stay safe for UI, Dot, and Webhooks.
export function scrubBriefingText(value,maxLength=240){
  const text=String(value??'')
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi,'[REDACTED]')
    .replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{12,}|AIza[A-Za-z0-9_-]{20,})\b/g,'[REDACTED]')
    .replace(/\b(api[-_ ]?key|token|secret|password|passwd|credential)\s*[:=]\s*['"]?[^\s'",;]{4,}['"]?/gi,'$1=[REDACTED]')
    .replace(/[\p{C}]+/gu,' ')
    .trim();
  return text.slice(0,maxLength);
}

function openIncidentsOf(item){
  const list=Array.isArray(item?.incidents)?item.incidents:Array.isArray(item?.watch?.incidents)?item.watch.incidents:[];
  return list.filter(i=>i&&i.open!==false&&typeof i.code==='string');
}

export function classifyWatchItem(item){
  if(!item||typeof item!=='object')return 'idle';
  const watch=item.watch&&typeof item.watch==='object'?item.watch:item;
  const health=watch.health;
  const status=item.status;
  const open=openIncidentsOf(item);

  // Priority 5: error / disconnected
  if(health==='offline'||health==='disconnected'||status==='disconnected'||open.some(i=>OFFLINE_CODES.has(i.code))){
    return 'disconnected';
  }
  if(health==='attention'||health==='error'||status==='failed'||status==='error'||open.some(i=>ERROR_CODES.has(i.code))){
    return 'error';
  }

  // Priority 4: needs-decision
  if(health==='decision'||status==='needs-decision'||item.needsDecision===true||item.needsInput===true||
     (status==='paused'&&item.guardReason)||open.some(i=>i.code==='W03')){
    return 'needs-decision';
  }

  // Priority 3: running
  if(status==='running'||(health==='normal'&&watch.active!==false)||health==='waiting'){
    return 'running';
  }

  // Priority 2: done
  if(health==='done'||status==='done'){
    return 'done';
  }

  // Priority 1: idle
  return 'idle';
}

function normalizeLead(item){
  const raw=item?.lead||item?.watch?.digest?.lead||item?.digest?.lead||'workspace';
  return typeof raw==='string'&&raw.trim()?raw.trim().toLowerCase():'workspace';
}

function timestampOf(item){
  const candidates=[item?.updatedAt,item?.activity,item?.checkedAt,item?.watch?.checkedAt,item?.end,item?.start];
  for(const t of candidates){
    if(Number.isSafeInteger(t)&&t>0)return t;
  }
  return 0;
}

function betterStatus(current,candidate){
  const curP=STATUS_PRIORITY[current]??1;
  const candP=STATUS_PRIORITY[candidate]??1;
  if(candP!==curP)return candP>curP?candidate:current;
  // Tie-break at priority 5: error takes display precedence over disconnected while counts report both.
  if(curP===5&&candidate==='error')return 'error';
  return current;
}

// ---------------------------------------------------------------------------
// 0-Token Real-Time Watch Status Aggregation
// Priority: error/disconnected > needs-decision > running > done > idle
// ---------------------------------------------------------------------------
export function aggregateWatchStatus(items=[]){
  const list=Array.isArray(items)?items:[];
  const counts={error:0,disconnected:0,needsDecision:0,running:0,done:0,idle:0,total:0};
  const leads={};
  let overall='idle';
  const normalized=[];

  for(const raw of list){
    if(!raw||typeof raw!=='object')continue;
    const state=classifyWatchItem(raw);
    const lead=normalizeLead(raw);
    const updatedAt=timestampOf(raw);
    const openIncidents=openIncidentsOf(raw);

    counts.total++;
    if(state==='error')counts.error++;
    else if(state==='disconnected')counts.disconnected++;
    else if(state==='needs-decision')counts.needsDecision++;
    else if(state==='running')counts.running++;
    else if(state==='done')counts.done++;
    else counts.idle++;

    overall=betterStatus(overall,state);

    if(!leads[lead]){
      leads[lead]={
        lead,
        status:'idle',
        mood:BUNNY_META.idle.mood,
        label:BUNNY_META.idle.label,
        total:0,
        active:0,
        latestAt:0,
        counts:{error:0,disconnected:0,needsDecision:0,running:0,done:0,idle:0},
      };
    }
    const bucket=leads[lead];
    bucket.total++;
    if(state==='running'||state==='needs-decision')bucket.active++;
    bucket.latestAt=Math.max(bucket.latestAt,updatedAt);
    if(state==='error')bucket.counts.error++;
    else if(state==='disconnected')bucket.counts.disconnected++;
    else if(state==='needs-decision')bucket.counts.needsDecision++;
    else if(state==='running')bucket.counts.running++;
    else if(state==='done')bucket.counts.done++;
    else bucket.counts.idle++;
    bucket.status=betterStatus(bucket.status,state);
    bucket.mood=BUNNY_META[bucket.status].mood;
    bucket.label=BUNNY_META[bucket.status].label;

    normalized.push({
      id:raw.id||raw.runId||raw.chatId||null,
      chatId:raw.chatId||raw.sessionId||raw.id||null,
      runId:raw.runId||raw.id||null,
      root:raw.root||null,
      lead,
      mode:raw.mode||raw.watch?.digest?.mode||null,
      title:raw.title?scrubBriefingText(raw.title,80):null,
      status:state,
      priority:STATUS_PRIORITY[state],
      mood:BUNNY_META[state].mood,
      label:BUNNY_META[state].label,
      updatedAt,
      openIncidents,
      guardReason:raw.guardReason?scrubBriefingText(raw.guardReason,120):null,
    });
  }

  normalized.sort((a,b)=>b.priority-a.priority||b.updatedAt-a.updatedAt);

  const meta=BUNNY_META[overall];
  const badgeCount=overall==='idle'?0
    :overall==='error'||overall==='disconnected'?counts.error+counts.disconnected
    :overall==='needs-decision'?counts.needsDecision
    :overall==='running'?counts.running
    :counts.done;

  return {
    status:overall,
    priority:meta.priority,
    mood:meta.mood,
    label:meta.label,
    severity:meta.severity,
    badgeCount,
    counts,
    leads,
    items:normalized,
    tokenCost:0,
  };
}

// ---------------------------------------------------------------------------
// Read-Only Live Collector (reads watch.sqlite, task history, and space files)
// ---------------------------------------------------------------------------
function normalizeTarget(target){
  if(typeof target==='string'){
    const root=canonicalPath(target);
    return {id:projectId(root),name:basename(root),roots:[root],spaceIds:[]};
  }
  if(Array.isArray(target)){
    const roots=target.filter(r=>typeof r==='string'&&r).map(canonicalPath);
    for(const id of spaceIds){
      const space=findSpace(id);
      if(!space||space.archived)continue;
      const root=canonicalPath(space.root);
      if(root&&!roots.includes(root))roots.push(root);
    }
    const primary=roots[0]||'';
    return {id:primary?projectId(primary):'group',name:primary?basename(primary):'Project Group',roots,spaceIds:[]};
  }
  if(target&&typeof target==='object'){
    const roots=[];
    if(typeof target.root==='string')roots.push(canonicalPath(target.root));
    if(typeof target.primaryRoot==='string'&&!roots.includes(canonicalPath(target.primaryRoot)))
      roots.push(canonicalPath(target.primaryRoot));
    for(const r of target.roots||[]){
      if(typeof r==='string'&&r){
        const c=canonicalPath(r);
        if(!roots.includes(c))roots.push(c);
      }
    }
    const spaceIds=new Set();
    for(const s of target.boundSpaces||[])if(s?.id)spaceIds.add(s.id);
    for(const m of target.members||[]){
      if(m?.type==='project'&&m.key){
        const c=canonicalPath(m.key);
        if(!roots.includes(c))roots.push(c);
      }else if(m?.type==='space'&&m.key){
        spaceIds.add(m.key);
      }
    }
    for(const id of target.spaceIds||[])if(typeof id==='string')spaceIds.add(id);
    const primary=roots[0]||'';
    return {
      id:target.id||(primary?projectId(primary):'group'),
      name:target.name||(primary?basename(primary):'Project Group'),
      roots,
      spaceIds:[...spaceIds],
    };
  }
  return {id:'unknown',name:'Project',roots:[],spaceIds:[]};
}

export function collectProjectWatchData(target,options={}){
  const spec=normalizeTarget(target);
  const items=[];
  const seenRuns=new Set();
  const spaceOutputs=[];

  for(const root of spec.roots){
    // 1) Watch subscriptions (watch.sqlite, strictly read-only)
    let watches=[];
    try{watches=watchList(root);}catch{}
    const watchById=new Map(watches.map(w=>[w.id,w]));

    // 2) Optional workspace & desktop history (read-only, never takes .owner.sqlite lock)
    const tasksFile=options.tasksFile??join(root,'.swarm-local','tasks.sqlite');
    if(existsSync(tasksFile)){
      try{
        const hist=workspaceHistory(tasksFile,root,scrubBriefingText);
        for(const row of hist.list()){
          if(row.status==='archive')continue;
          const watch=watchById.get(row.id);
          seenRuns.add(root+'::'+row.id);
          items.push({
            id:row.id,
            runId:row.id,
            chatId:row.sessionId||row.id,
            root,
            lead:row.lead||'workspace',
            mode:row.mode,
            title:row.title,
            status:row.status,
            start:row.start,
            end:row.end,
            activity:row.activity,
            watch,
          });
        }
      }catch{}
    }

    const desktopDir=options.desktopDir===undefined?join(root,'.swarm-local'):options.desktopDir;
    if(desktopDir&&existsSync(desktopDir)){
      try{
        const desk=desktopHistory(desktopDir,root);
        for(const row of desk?.list()||[]){
          if(seenRuns.has(root+'::'+row.id))continue;
          const watch=watchById.get(row.id);
          seenRuns.add(root+'::'+row.id);
          items.push({
            id:row.id,
            runId:row.id,
            chatId:row.sessionId||row.id,
            root,
            lead:row.lead,
            mode:row.mode,
            title:row.title,
            status:row.status,
            start:row.start,
            end:row.end,
            activity:row.activity,
            watch,
          });
        }
      }catch{}
    }

    // 3) Any Watch subscription not yet matched in task history
    for(const w of watches){
      if(seenRuns.has(root+'::'+w.id))continue;
      items.push({
        id:w.id,
        runId:w.id,
        chatId:w.id,
        root,
        lead:w.digest?.lead||'workspace',
        mode:w.digest?.mode||null,
        status:w.active?'running':w.health==='done'?'done':'idle',
        checkedAt:w.checkedAt,
        watch:w,
      });
    }
  }

  // 4) Free-space outputs & shared artifacts (read-only)
  for(const spaceId of spec.spaceIds){
    const space=findSpace(spaceId);
    if(!space)continue;
    try{
      for(const entry of filesOf(space)){
        if(!entry.file.startsWith('outputs/')&&!entry.file.startsWith('shared/'))continue;
        spaceOutputs.push({
          spaceId:space.id,
          spaceName:space.name,
          file:entry.file,
          bytes:entry.bytes,
        });
      }
    }catch{}
  }

  return {project:spec,items,spaceOutputs};
}

export function getProjectBunny(target,options={}){
  const {project,items}=collectProjectWatchData(target,options);
  return {
    project,
    ...aggregateWatchStatus(items),
  };
}

// ---------------------------------------------------------------------------
// 0-Token Structured Project Briefing
//   1) leadActivity (各主控动态)
//   2) pendingDecisionsAndIncidents (待你介入/告警)
//   3) recentDeliveries (近期交付与自由空间新产物)
// ---------------------------------------------------------------------------
export function formatBriefingText(briefing){
  const lines=[];
  const {project,bunny,sections}=briefing;
  lines.push(`# ${scrubBriefingText(project?.name||'Project',80)} · 项目小兔简报`);
  lines.push(`状态：${bunny.label}（${bunny.status}，待处理/活跃计数：${bunny.badgeCount}）`);

  lines.push('');
  lines.push('## 各主控动态');
  if(!sections.leadActivity.length){
    lines.push('- 当前暂无主控活动。');
  }else{
    for(const entry of sections.leadActivity){
      lines.push(`- ${entry.lead}：${entry.label}（共 ${entry.totalCount} 条，活跃 ${entry.activeCount} 条）`);
    }
  }

  lines.push('');
  lines.push('## 待你介入 / 告警');
  if(!sections.pendingDecisionsAndIncidents.length){
    lines.push('- 暂无待决策或异常告警。');
  }else{
    for(const alert of sections.pendingDecisionsAndIncidents){
      const tag=alert.kind==='decision'?'待决策':'告警';
      const code=alert.code?` [${alert.code}]`:'';
      const member=alert.member?` (${alert.member})`:'';
      lines.push(`- [${tag}] ${alert.lead}${code}${member}：${alert.summary}`);
    }
  }

  lines.push('');
  lines.push('## 近期交付与自由空间新产物');
  const {batches,spaceOutputs}=sections.recentDeliveries;
  if(!batches.length&&!spaceOutputs.length){
    lines.push('- 暂无近期交付或自由空间新产物。');
  }else{
    for(const b of batches){
      lines.push(`- 批次交付 (${b.lead})：${b.title||b.runId}`);
    }
    for(const f of spaceOutputs){
      lines.push(`- 自由空间产物 (${scrubBriefingText(f.spaceName||f.spaceId,40)})：${f.file} (${f.bytes} B)`);
    }
  }
  return lines.join('\n');
}

export function buildProjectBriefing(input,options={}){
  const now=options.now??Date.now();
  const maxDeliveries=options.maxDeliveries??20;
  const project=normalizeTarget(input?.project??input);
  const items=Array.isArray(input?.items)?input.items:[];
  const spaceOutputs=Array.isArray(input?.spaceOutputs)?input.spaceOutputs:[];

  const bunny=aggregateWatchStatus(items);

  // Section 1: Per-lead activity
  const chatsByLead=new Map();
  for(const item of bunny.items){
    if(!chatsByLead.has(item.lead))chatsByLead.set(item.lead,[]);
    chatsByLead.get(item.lead).push({
      chatId:item.chatId,
      runId:item.runId,
      root:item.root,
      mode:item.mode,
      title:item.title,
      status:item.status,
      label:item.label,
      updatedAt:item.updatedAt,
    });
  }
  const leadActivity=Object.values(bunny.leads)
    .sort((a,b)=>(STATUS_PRIORITY[b.status]-STATUS_PRIORITY[a.status])||b.latestAt-a.latestAt)
    .map(l=>({
      lead:l.lead,
      status:l.status,
      mood:l.mood,
      label:l.label,
      activeCount:l.active,
      totalCount:l.total,
      latestAt:l.latestAt,
      counts:l.counts,
      chats:chatsByLead.get(l.lead)||[],
    }));

  // Section 2: Pending decisions & open incidents
  const pendingDecisionsAndIncidents=[];
  for(const item of bunny.items){
    if(item.status==='needs-decision'){
      const w03=item.openIncidents.find(i=>i.code==='W03');
      pendingDecisionsAndIncidents.push({
        kind:'decision',
        severity:'warning',
        status:item.status,
        lead:item.lead,
        chatId:item.chatId,
        runId:item.runId,
        root:item.root,
        code:w03?.code||'W03',
        member:w03?.member||null,
        at:w03?.at||item.updatedAt,
        summary:item.guardReason||item.title||'等待用户决策确认',
      });
    }else if(item.status==='error'||item.status==='disconnected'){
      if(item.openIncidents.length){
        for(const inc of item.openIncidents){
          pendingDecisionsAndIncidents.push({
            kind:'incident',
            severity:'critical',
            status:item.status,
            lead:item.lead,
            chatId:item.chatId,
            runId:item.runId,
            root:item.root,
            code:inc.code,
            member:inc.member||null,
            at:inc.at||item.updatedAt,
            summary:item.title||`${BUNNY_META[item.status].label} (${inc.code})`,
          });
        }
      }else{
        pendingDecisionsAndIncidents.push({
          kind:'incident',
          severity:'critical',
          status:item.status,
          lead:item.lead,
          chatId:item.chatId,
          runId:item.runId,
          root:item.root,
          code:item.status==='disconnected'?'W11':'W02',
          member:null,
          at:item.updatedAt,
          summary:item.title||BUNNY_META[item.status].label,
        });
      }
    }
  }
  pendingDecisionsAndIncidents.sort((a,b)=>
    (a.severity===b.severity?0:a.severity==='critical'?-1:1)||b.at-a.at);

  // Section 3: Recent deliveries & free-space outputs
  const batches=bunny.items
    .filter(item=>item.status==='done')
    .sort((a,b)=>b.updatedAt-a.updatedAt)
    .slice(0,maxDeliveries)
    .map(item=>({
      runId:item.runId,
      chatId:item.chatId,
      root:item.root,
      lead:item.lead,
      mode:item.mode,
      title:item.title,
      completedAt:item.updatedAt,
    }));

  const normalizedOutputs=spaceOutputs.slice(0,maxDeliveries).map(o=>({
    spaceId:o.spaceId,
    spaceName:scrubBriefingText(o.spaceName||o.spaceId,80),
    file:o.file,
    bytes:Number(o.bytes)||0,
  }));

  const briefing={
    kind:'structured',
    tokenCost:0,
    generatedAt:now,
    project,
    bunny,
    sections:{
      leadActivity,
      pendingDecisionsAndIncidents,
      recentDeliveries:{
        batches,
        spaceOutputs:normalizedOutputs,
      },
    },
  };
  briefing.text=formatBriefingText(briefing);
  return briefing;
}

export function getProjectBriefing(target,options={}){
  const collected=collectProjectWatchData(target,options);
  return buildProjectBriefing(collected,options);
}

// ---------------------------------------------------------------------------
// Explicit On-Demand Narrative Summary Builder Hook (NEVER auto-triggered)
// ---------------------------------------------------------------------------
export function buildNarrativePrompt(briefing,options={}){
  if(!briefing||briefing.kind!=='structured'||!briefing.sections)
    throw Error('请提供有效的结构化项目简报');
  const language=options.language||'zh-CN';
  const facts={
    projectName:scrubBriefingText(briefing.project?.name||'Project',80),
    status:briefing.bunny.status,
    statusLabel:briefing.bunny.label,
    counts:briefing.bunny.counts,
    leadActivity:briefing.sections.leadActivity.map(({lead,status,label,activeCount,totalCount})=>
      ({lead,status,label,activeCount,totalCount})),
    pendingCount:briefing.sections.pendingDecisionsAndIncidents.length,
    pending:briefing.sections.pendingDecisionsAndIncidents.slice(0,12).map(({kind,lead,code,summary})=>
      ({kind,lead,code,summary:scrubBriefingText(summary,120)})),
    recentDeliveries:{
      batches:briefing.sections.recentDeliveries.batches.slice(0,12).map(({lead,title,runId})=>
        ({lead,title:scrubBriefingText(title||runId,80)})),
      spaceOutputs:briefing.sections.recentDeliveries.spaceOutputs.slice(0,12).map(({spaceName,file,bytes})=>
        ({spaceName:scrubBriefingText(spaceName,60),file,bytes})),
    },
  };
  return {
    language,
    system:'你是 Hivantoji 项目小兔。请仅基于以下已脱敏的结构化项目事实生成简洁清晰的阶段进展汇报，不要编造未出现的事实。',
    user:`请将以下项目状态整理为一段简洁的阶段汇报（${language}）：\n\n${briefing.text}`,
    facts,
  };
}

export async function generateNarrativeSummary(briefing,options={}){
  if(options?.explicit!==true&&options?.confirmed!==true){
    throw Error('阶段汇报总结必须由用户显式触发，禁止后台自动调用模型');
  }
  const invoke=options.generate??options.invoke;
  if(typeof invoke!=='function'){
    throw Error('请提供本机客户端总结生成函数（generate）');
  }
  const prompt=buildNarrativePrompt(briefing,options);
  const raw=await invoke(prompt);
  const text=scrubBriefingText(typeof raw==='string'?raw:raw?.text??'',4000);
  return {
    kind:'narrative',
    explicit:true,
    client:options.client||'local',
    generatedAt:options.now??Date.now(),
    text,
    prompt,
    briefing,
  };
}
