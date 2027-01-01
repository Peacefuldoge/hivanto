import {sessionFields} from './sessions.mjs';
import {modelName,resources} from './resources.mjs';
import {coverage} from './acceptance.mjs';
import {summarize} from './metrics.mjs';
import {traffic} from './traffic.mjs';
import {taskMaps} from './graph-stats.mjs';
import {worktrees} from './worktrees.mjs';

// Only project orchestration metadata. Task text, source files, review evidence,
// stdout, credentials, absolute paths and the control URL stay in the host.
export const visual=Symbol('workstation progress');

function languages(files){
  const names={mjs:'JS',cjs:'JS',js:'JS',ts:'TS',py:'Python',rs:'Rust',go:'Go',java:'Java',css:'CSS',html:'HTML'};
  return [...new Set(files.map(f=>names[f.split('.').at(-1)]).filter(n=>typeof n==='string'))].join(' / ');
}

const safeMember=id=>typeof id==='string'&&/^M[1-8]$/.test(id);
const number=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const rejectionCodes=/^DELIVERY_(?:EMPTY|FORMAT|OUT_OF_SCOPE|NOT_STRING|BLANK|NUL|TOO_LONG|MISSING|JSON|UNKNOWN)$/;
function rejection(r){
  if(!safeMember(r?.member)||typeof r.code!=='string'||!rejectionCodes.test(r.code))return;
  return {member:r.member,attempt:number(r.attempt),code:r.code,
    file:typeof r.file==='string'&&/^F(?:[1-9]|1\d|20)$/.test(r.file)?r.file:null,
    actualCount:number(r.actualCount),allowedCount:number(r.allowedCount),
    length:number(r.length),limit:number(r.limit),retrying:r.retrying===true};
}

function transfers(run){
  const allowed=p=>['deepseek','antigravity','codex','workbuddy','claude','kimi','opencode','local'].includes(p);
  return (run.reassignments||[]).filter(r=>safeMember(r?.id)&&allowed(r.from)&&allowed(r.to))
    .map(r=>({id:r.id,from:r.from,to:r.to,seq:number(r.seq),t:number(r.t),afterCommits:number(r.afterCommits),
      ...(r.live===true?{live:true,units:number(r.units),completed:number(r.completed)}:{}),
      ...(Array.isArray(r.decisions)?{decisions:r.decisions.slice(0,8).map(d=>({
        action:['keep','edit','rewrite'].includes(d?.action)?d.action:'edit',count:number(d?.count),
        ...(typeof d?.child==='string'&&/^H[1-8]$/.test(d.child)?{child:d.child}:{})}))}:{}),
      head:typeof r.head==='string'&&/^[a-f0-9]{40,64}$/.test(r.head)?r.head.slice(0,8):undefined}));
}

export function safeSuites(suites){
  return suites?.map(({kind,passed,failures})=>({kind:['node','python','rust'].includes(kind)?kind:'test',
    passed:passed===true,...(Array.isArray(failures)?{failures:failures.map(f=>({
      id:number(f.id),code:typeof f.code==='string'&&/^(?:ERR_(?:ACCESS_DENIED|ASSERTION|MODULE_NOT_FOUND|TEST_FAILURE|TEST_TIMEOUT|TEST_SKIPPED)|RUNNER_(?:UNAVAILABLE|OUTPUT_LIMIT|FAILED))$/.test(f.code)?f.code:'RUNNER_FAILED',
      location:typeof f.location==='string'&&/^T\d+:\d+:\d+$/.test(f.location)?f.location:undefined
    }))}:{})}));
}

const safeFailurePatterns=[
  /^(?:(?:M[1-8]|lead) · )?(?:收件人处理次数已耗尽，未投递|消息条数不合法|无效或重复的收件人|模型未返回要求的 JSON，未派发消息|缺少文本或超过 \d+ 字符|上下文过长，请缩短任务|代码或审查上下文过长|决策上下文过长|方案格式错误|修订不符合要求，未派发|没有可调度的任务|达到集成上限，未合并|审查与提交或测试不一致|无法确定返工责任人|计划漏项|必须由 M1 实现，M2 独立编写测试|原生子智能体执行失败，未确认完整交付|尚未观察到原生成员，不得标记成功|尚未观察到下级委派，不得标记嵌套成功|原生会话未公开可核验的下级委派，不能确认嵌套完成|事件过多，请结束本批次|无法恢复所选模型|讨论轮次上限应为 1–6 的整数|maxTurns 只用于文字讨论)$/,
  /^M[1-8] 未返回合法 JSON$/,
  /^已熔断 · (?:calls|messages|tokens|seconds)$/,
  /^本机模型服务 HTTP \d{3}$/,
  /^(?:(?:M[1-8]|lead) · )?(?:Codex|DeepSeek|Antigravity|WorkBuddy|ACP) (?:执行失败|工具执行失败，任务结果未验证|会话中断|超时|额度已耗尽)$/
];
const safeFailureCategories=[
  [/\b(?:429|rate[_\s-]?limit(?:ed)?|too many requests|quota(?:\s+exceeded|\s+exhausted)?|resource[_\s-]?exhausted|insufficient[_\s_]?quota)\b|额度(?:不足|已耗尽|用尽)|请求过于频繁|限流/i,'模型额度不足或请求频率受限'],
  [/\b(?:401|403|unauthorized|unauthenticated|forbidden|invalid[_\s-]?api[_\s-]?key|auth(?:entication)?[_\s-]?(?:failed|error|expired|required)|token[_\s-]?expired)\b|未登录|鉴权失败|认证失败|登录已过期/i,'客户端未登录或鉴权失效'],
  [/\b(?:etimedout|timed?\s*out|timeout|deadline[_\s-]?exceeded|504)\b|超时/i,'模型请求或执行超时'],
  [/\b(?:econnrefused|econnreset|enotfound|ehostunreach|enetunreach|fetch failed|network error|socket hang up|502|503|service unavailable|bad gateway)\b|连接中断|无法连接|网络错误|服务不可用/i,'模型服务连接失败或暂不可用'],
  [/\b(?:context[_\s-]?length[_\s-]?exceeded|maximum context length|prompt is too long|token limit)\b|上下文(?:长度)?超限/i,'模型上下文长度超限']
];
export function safeFailure(text){
  if(typeof text!=='string')return '';
  const clean=text.trim();
  if(safeFailurePatterns.some(re=>re.test(clean)))return clean;
  const prefix=clean.match(/^(M[1-8]|lead) · /)?.[0]||'';
  const body=prefix?clean.slice(prefix.length):clean;
  for(const [re,label] of safeFailureCategories)if(re.test(body))return prefix+label;
  return '';
}

export function describe(e,code){
  // Only fixed lifecycle labels from the observer may reach the native panel.
  if(['reported','native'].includes(e.source)){
    const safe=['原生委派','原生成员已启动','原生定向消息','原生公告板发言','原生成员完成','原生成员失败','原生成员停止',
      '主控已结束','主控未完成','已连接原生会话','核对原生成员交付','分析中','处理中','验证中','汇总中','原生成员继续执行'];
    return safe.includes(e.text)?e.text:e.kind==='start'?'开始观察':'状态更新';
  }
  const lead=e.who==='/root';
  const generic={start:'开始执行',resume:'继续执行',progress:'更新进度',done:'交付完成',
    message:'定向消息',stop:'已停止',failed:'执行失败，请在主控对话查看原因'};
  if(e.kind==='failed'){
    const reason=safeFailure(e.text);
    if(reason)return '执行失败：'+reason;
  }
  if(!code){
    const t=e.text||'';
    if(e.kind==='done'&&/^已处理 · 发出 \d+ 条同伴消息，跳过 \d+ 条（收件人已达轮次上限）$/.test(t))return t;
    if(e.kind==='progress'&&t==='剩余消息的收件人已达轮次上限，进入汇总')return t;
    return generic[e.kind]||'状态更新';
  }
  const t=e.text||'';
  if(['委派接手步骤','执行接手步骤','交回接手步骤','子成员交付完成','子成员已停止'].includes(t))return t;
  if(e.kind==='reassign'&&/^M[1-8] (?:换人|移交) · (deepseek|antigravity|codex|workbuddy|claude|kimi|opencode|local) → (deepseek|antigravity|codex|workbuddy|claude|kimi|opencode|local)$/.test(t))return t;
  if(e.kind==='resume'&&t==='接手原工作树与任务')return t;
  if(e.kind==='progress'&&/^(?:移交后拆分为 [1-8] 项|接手进度 [1-8]\/[1-8])$/.test(t))return t;
  if(e.kind==='replan')return /^分工调整 · 新增 [0-8] · 移除 [0-8] · 调整 [0-8]$/.test(t)?t:'主控调整分工';
  if(e.kind==='progress'&&['主控评估剩余分工','调整方案不可用，沿用已校验的分工'].includes(t))return t;
  if(e.kind==='message'){
    if(t.startsWith('下级委派 · '))return '向下委派任务';
    if(lead)return t.startsWith('swarm/')?'派发独立工作树任务':'发送审查意见与返工要求';
    return e.to==='/root'?'提交交付':'依赖交接';
  }
  if(e.kind==='progress'){
    if(/^(?:已规划 \d+ 名成员，依赖图通过校验|索引授权范围内 \d+ 个文件(?:（已截断）)?|第 \d+ 次集成与测试|独立审查通过|审查退回 · \d+ 项)$/.test(t))return t;
    if(/^(原生对话)?已检查 /.test(t))return '主控检查项目文件';
    if(/^(向下委派 M[1-8]|(?:已核对下级提交|原生咨询结束) · [1-8] 名)$/.test(t))return t;
    if(t.startsWith('复用集成分支 '))return '复用原集成分支';
    if(/^调整方案不可用，沿用已校验的分工 · REPLAN_(DECISION|LOCKED|SCOPE|GRAPH|WORKTREE|PROVIDER)$/.test(t))return t;
    if(t.startsWith('集成分支 '))return '创建独立集成分支';
    const check=t.match(/^(测试通过|测试失败) · ([a-f0-9]{8,64})$/);
    if(check)return check[1];
  }
  if(e.kind==='done')return lead?'审查完成，已合并到专用分支':'工作树提交完成';
  if(e.kind==='resume'&&!lead)return t==='根据拒收原因补交'?t:'按审查意见返工';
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
    const role=a.handoffChild?'移交子成员':a.native?'原生成员':!job?'协作':job.files.every(f=>tests.includes(f))?'测试':
      job.files.some(f=>tests.includes(f))?'开发与测试':'开发';
    const duty=[modelName(spec?.model),spec?.effort,job&&languages(job.files),job&&job.files.length+' 个文件',
      job?.dependsOn.length&&'依赖 '+job.dependsOn.join(' + '),
      run.sessions?.[id]&&run.sessions[id]+' 次会话'].filter(Boolean).join(' · ');
    agents[key]={name:a.name,
      ...(id==='lead'&&spec?.model?{model:modelName(spec.model),effort:spec.effort||''}:{}),
      role:id==='lead'?'主控':id+' · '+role,
      parent:id==='lead'?'':a.parent||'/root',native:!!a.native,...(a.handoffChild?{handoffChild:true}:{}),duty:duty||(a.native?'原生子智能体':code?'等待分工':'当前会话')};
  }
  let integration,resuming=false;
  const events=run.events.map((e,i)=>{
    // Old checkpoints logged the same label on creation and resume. Compare
    // the exact branch and base, without exposing either in the panel.
    let reused=false;
    if(code&&e.who==='/root'){
      if(e.kind==='resume')resuming=true;
      if(e.kind==='progress'&&/^集成分支 swarm\/[a-f0-9]{12} · [a-f0-9]{40,64}$/.test(e.text)){
        reused=resuming&&integration===e.text;
        integration=e.text;
        resuming=false;
      }
    }
    // Preserve old receipt sequence numbers. Attach only a proven legacy
    // rejection, never infer the missing subreason or a responsible provider.
    const legacy=code&&e.who==='/root'&&e.kind==='failed'&&
      /^无效文件或越权交付 (M[1-8])$/.exec(e.text||((i===run.events.length-1)&&run.result));
    const reason=code&&rejection(e.rejection||(legacy?{member:legacy[1],code:'DELIVERY_UNKNOWN'}:null));
    return {who:e.who,to:e.to,kind:e.kind,t:e.t,seq:number(e.seq)??i+1,...(e.board?{board:true}:{}),
      text:reused?'复用原集成分支':reason?reason.member+' 交付拒收 · '+reason.code+(reason.retrying?' · 补交中':''):describe(e,code),
      ...(reason?{rejection:reason}:{}),source:['native','reported'].includes(e.source)?e.source:'summary',
      ...(e.evidence==='declared'?{evidence:'declared'}:{})};
  });
  const stages=events.filter(e=>e.kind!=='message').map(e=>({t:e.t,label:e.text,detail:agents[e.who]?.role}));
  const lastFailed=run.status==='failed'?events.findLast(e=>e.kind==='failed'):null;
  const lastRawFailed=run.status==='failed'?run.events.findLast(e=>e.kind==='failed'):null;
  const failure=run.status==='failed'?(lastFailed?.rejection?lastFailed.rejection.member+' 交付拒收 · '+lastFailed.rejection.code:
    safeFailure(lastRawFailed?.text)||safeFailure(run.result)||''):'';
  return {id:run.id,...sessionFields(run),title:run.title+' · '+agents['/root']?.name,start:run.start,end:run.end,
    ...(failure?{failure}:{}),
    ...(code?{pendingJobs:Object.keys(state.pending||{}).filter(safeMember),acceptance:coverage(state),
      reassignments:transfers(run),rejections:events.flatMap(e=>e.rejection?[e.rejection]:[]),adaptive:!!run.adaptive,assessments:run.assessments||0,revisions:revisions(run),plans:taskMaps(run)}:{}),
    ...(run.mode==='native'?{traffic:traffic(events)}:{}),
    kind:run.kind,mode:run.mode,driver:run.driver,capture:run.capture,unattributed:run.unattributed,status:run.status,agents,events,stages,metrics:summarize(run),resources:resources(state),worktrees:worktrees(state)};
}

export function cardData(s){
  return {status:s.status,phase:s.phase,update:s.update,lead:s.lead,commits:s.commits?.length||0,
    run:s[visual],acceptance:s[visual]?.acceptance,branch:/^swarm\/[a-f0-9]+$/.test(s.branch)?s.branch:undefined,
    nodes:(s.graph||[]).map(n=>({id:n.id,provider:n.provider,after:n.dependsOn,
      waiting:s.pending?.includes(n.id),count:n.files.length,language:languages(n.files),
      commits:(s.commits||[]).filter(c=>c.id===n.id).map(c=>c.sha.slice(0,8))})),
    checks:(s.checks||[]).map(c=>({sha:c.sha.slice(0,8),passed:c.passed,approved:c.approved,
      contractPassed:typeof c.contractPassed==='boolean'?c.contractPassed:undefined,suites:safeSuites(c.suites),issues:c.issues?.length}))};
}
