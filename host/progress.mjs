import {summarize} from './metrics.mjs';
import {traffic} from './traffic.mjs';
import {taskMaps} from './graph-stats.mjs';
import {worktrees} from './worktrees.mjs';

// Only project orchestration metadata. Task text, source files, review evidence,
// stdout, credentials, absolute paths and the control URL stay in the host.
export const visual=Symbol('workstation progress');

function modelName(id){
  if(!id?.startsWith('['))return id;
  try{
    const pair=JSON.parse(id);
    if(Array.isArray(pair)&&typeof pair[1]==='string')return pair[1];
  }catch{/* Plain provider model name. */}
  return id;
}

function languages(files){
  const names={mjs:'JS',cjs:'JS',js:'JS',ts:'TS',py:'Python',rs:'Rust',go:'Go',java:'Java',css:'CSS',html:'HTML'};
  return [...new Set(files.map(f=>names[f.split('.').at(-1)]).filter(n=>typeof n==='string'))].join(' / ');
}

function describe(e,code){
  // Only fixed lifecycle labels from the observer may reach the native panel.
  if(['reported','native'].includes(e.source)){
    const safe=['原生委派','原生成员已启动','原生定向消息','原生公告板发言','原生成员完成','原生成员失败','原生成员停止',
      '主控已结束','主控未完成','已连接原生会话','核对原生成员交付','分析中','处理中','验证中','汇总中','原生成员继续执行'];
    return safe.includes(e.text)?e.text:e.kind==='start'?'开始观察':'状态更新';
  }
  const lead=e.who==='/root';
  const generic={start:'开始执行',resume:'继续执行',progress:'更新进度',done:'交付完成',
    message:'定向消息',stop:'已停止',failed:'执行失败，请在主控对话查看原因'};
  if(!code)return generic[e.kind]||'状态更新';
  const t=e.text||'';
  if(e.kind==='replan')return /^分工调整 · 新增 [0-8] · 移除 [0-8] · 调整 [0-8]$/.test(t)?t:'主控调整分工';
  if(e.kind==='progress'&&['主控评估剩余分工','调整方案不可用，沿用已校验的分工'].includes(t))return t;
  if(e.kind==='message'){
    if(t.startsWith('下级委派 · '))return '向下委派任务';
    if(lead)return t.startsWith('swarm/')?'派发独立工作树任务':'发送审查意见与返工要求';
    const sha=t.match(/^(?:依赖)?交付 ([a-f0-9]{8,64})$/)?.[1];
    return (e.to==='/root'?'提交交付':'依赖交接')+(sha?' · '+sha.slice(0,8):'');
  }
  if(e.kind==='progress'){
    if(/^(?:已规划 \d+ 名成员，依赖图通过校验|索引授权范围内 \d+ 个文件(?:（已截断）)?|第 \d+ 次集成与测试|独立审查通过|审查退回 · \d+ 项)$/.test(t))return t;
    if(/^(原生对话)?已检查 /.test(t))return '主控检查项目文件';
    if(/^(向下委派 M[1-8]|(?:已核对下级提交|原生咨询结束) · [1-8] 名)$/.test(t))return t;
    if(t.startsWith('集成分支 '))return '创建独立集成分支';
    const check=t.match(/^(测试通过|测试失败) · ([a-f0-9]{8,64})$/);
    if(check)return check[1]+' · '+check[2].slice(0,8);
  }
  if(e.kind==='done')return lead?'审查完成，已合并到专用分支':'工作树提交完成';
  if(e.kind==='resume'&&!lead)return '按审查意见返工';
  if(e.kind==='start')return lead?'主控开始规划':'开始首次交付';
  return generic[e.kind]||'状态更新';
}

// The full previous graph includes private instructions and file paths.
// Publish only validated member labels and the dependency edges.
function revisions(run){
  const id=x=>typeof x==='string'&&/^M[1-8]$/.test(x);
  const ids=xs=>Array.isArray(xs)?xs.filter(id).slice(0,8):[];
  const edges=xs=>Array.isArray(xs)?xs.filter(x=>id(x?.id)).slice(0,8)
    .map(x=>({id:x.id,dependsOn:ids(x.dependsOn)})):[];
  return (run.revisions||[]).map(r=>({
    t:Number(r.t),afterCommits:Number(r.afterCommits),added:ids(r.added),removed:ids(r.removed),
    changed:ids(r.changed),edges:edges(r.edges),previousEdges:edges(r.previousEdges)
  }));
}

export function progress(state){
  const {run,models={},tests=[]}=state;
  const agents={},code=state.kind==='code';
  for(const [key,a] of Object.entries(run.agents)){
    const id=key==='/root'?'lead':key.split('/').pop();
    const job=run.graph?.find(j=>j.id===id);
    const spec=models[id]||state.team?.[id==='lead'?0:Number(id.slice(1))];
    const role=a.native?'原生成员':!job?'协作':job.files.every(f=>tests.includes(f))?'测试':
      job.files.some(f=>tests.includes(f))?'开发与测试':'开发';
    const duty=[modelName(spec?.model),spec?.effort,job&&languages(job.files),job&&job.files.length+' 个文件',
      job?.dependsOn.length&&'依赖 '+job.dependsOn.join(' + '),
      run.sessions?.[id]&&run.sessions[id]+' 次会话'].filter(Boolean).join(' · ');
    agents[key]={name:a.name,role:id==='lead'?'主控':id+' · '+role,
      parent:id==='lead'?'':a.parent||'/root',native:!!a.native,duty:duty||(a.native?'原生子智能体':code?'等待分工':'当前会话')};
  }
  const events=run.events.map(e=>({who:e.who,to:e.to,kind:e.kind,t:e.t,...(e.board?{board:true}:{}),
    text:describe(e,code),source:['native','reported'].includes(e.source)?e.source:'summary',
    ...(e.evidence==='declared'?{evidence:'declared'}:{})}));
  const stages=events.filter(e=>e.kind!=='message').map(e=>({t:e.t,label:e.text,detail:agents[e.who]?.role}));
  return {id:run.id,title:run.title+' · '+agents['/root']?.name,start:run.start,end:run.end,
    ...(code?{adaptive:!!run.adaptive,assessments:run.assessments||0,revisions:revisions(run),plans:taskMaps(run)}:{}),
    ...(run.mode==='native'?{traffic:traffic(events)}:{}),
    kind:run.kind,mode:run.mode,driver:run.driver,capture:run.capture,unattributed:run.unattributed,status:run.status,agents,events,stages,metrics:summarize(run),worktrees:worktrees(state)};
}

export function cardData(s){
  return {status:s.status,phase:s.phase,update:s.update,lead:s.lead,commits:s.commits?.length||0,
    run:s[visual],branch:/^swarm\/[a-f0-9]+$/.test(s.branch)?s.branch:undefined,
    nodes:(s.graph||[]).map(n=>({id:n.id,provider:n.provider,after:n.dependsOn,
      waiting:s.pending?.includes(n.id),count:n.files.length,language:languages(n.files),
      commits:(s.commits||[]).filter(c=>c.id===n.id).map(c=>c.sha.slice(0,8))})),
    checks:(s.checks||[]).map(c=>({sha:c.sha.slice(0,8),passed:c.passed,approved:c.approved,
      suites:c.suites?.map(({kind,passed})=>({kind,passed})),issues:c.issues?.length}))};
}
