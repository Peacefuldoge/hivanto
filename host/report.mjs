// Shared by the live delivery tab and DeepSeek's script-free document viewer.
// Keep this function self-contained so the MCP resource can use it offline.
export function report(card,documentMode=false){
  const {run,nodes,checks}=card;
  const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const inlineMd=x=>{
    const codes=[];
    let s=esc(x).replace(/`([^`\n]+)`/g,(_,c)=>{codes.push(c);return '\u0000'+(codes.length-1)+'\u0000';});
    s=s.replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>')
       .replace(/__([^_\n]+)__/g,'<strong>$1</strong>')
       .replace(/(^|[^\w*])\*([^*\n]+)\*(?=[^\w*]|$)/g,'$1<em>$2</em>');
    return s.replace(/\u0000(\d+)\u0000/g,(_,i)=>'<code class="md-code">'+codes[i]+'</code>');
  };
  const renderMd=x=>{
    const lines=String(x??'').replace(/\r\n?/g,'\n').split('\n');
    const out=[];
    let i=0;
    const isTableSep=l=>/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(l);
    const splitRow=l=>l.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>inlineMd(c.trim()));
    while(i<lines.length){
      const line=lines[i];
      if(!line.trim()){i++;continue;}
      if(/^\s*```/.test(line)){
        i++;
        const buf=[];
        while(i<lines.length&&!/^\s*```/.test(lines[i]))buf.push(lines[i++]);
        if(i<lines.length)i++;
        out.push('<pre class="md-pre"><code>'+esc(buf.join('\n'))+'</code></pre>');
        continue;
      }
      const h=line.match(/^\s*(#{1,4})\s+(.+)$/);
      if(h){
        const tag=h[1].length<=2?'h3':'h4';
        out.push('<'+tag+' class="md-h">'+inlineMd(h[2].trim())+'</'+tag+'>');
        i++;continue;
      }
      if(line.includes('|')&&i+1<lines.length&&isTableSep(lines[i+1])){
        const head=splitRow(line);
        i+=2;
        const rows=[];
        while(i<lines.length&&lines[i].trim()&&lines[i].includes('|'))rows.push(splitRow(lines[i++]));
        out.push('<table class="md-table"><thead><tr>'+head.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+
          rows.map(r=>'<tr>'+head.map((_,k)=>'<td>'+(r[k]||'')+'</td>').join('')+'</tr>').join('')+'</tbody></table>');
        continue;
      }
      if(/^\s*>\s?/.test(line)){
        const buf=[];
        while(i<lines.length&&/^\s*>\s?/.test(lines[i]))buf.push(lines[i++].replace(/^\s*>\s?/,''));
        out.push('<blockquote class="md-quote">'+buf.map(inlineMd).join('<br>')+'</blockquote>');
        continue;
      }
      if(/^\s*[-*•]\s+/.test(line)){
        const items=[];
        while(i<lines.length&&/^\s*[-*•]\s+/.test(lines[i]))items.push('<li>'+inlineMd(lines[i++].replace(/^\s*[-*•]\s+/,''))+'</li>');
        out.push('<ul class="md-list">'+items.join('')+'</ul>');
        continue;
      }
      if(/^\s*\d+[.)]\s+/.test(line)){
        const items=[];
        while(i<lines.length&&/^\s*\d+[.)]\s+/.test(lines[i]))items.push('<li>'+inlineMd(lines[i++].replace(/^\s*\d+[.)]\s+/,''))+'</li>');
        out.push('<ol class="md-list">'+items.join('')+'</ol>');
        continue;
      }
      const para=[];
      while(i<lines.length&&lines[i].trim()&&!/^\s*(?:```|#{1,4}\s+|>\s?|[-*•]\s+|\d+[.)]\s+)/.test(lines[i])&&
        !(lines[i].includes('|')&&i+1<lines.length&&isTableSep(lines[i+1])))para.push(inlineMd(lines[i++].trim()));
      out.push('<p>'+para.join('<br>')+'</p>');
    }
    return '<div class="md">'+out.join('')+'</div>';
  };
  const clock=t=>new Date(t).toLocaleTimeString('zh-CN',{hour12:false});
  const agents=run?.agents||{};
  const m=run?.metrics||card.metrics||{};
  const label=key=>esc(agents[key]?.role||key);
  const badge=(txt,mode='')=>'<strong class="mark '+mode+'">'+esc(txt)+'</strong>';
  const group=(title,html)=>'<section class="sheet"><h2>'+title+'</h2>'+html+'</section>';
  const row=(title,info,tail='')=>'<div class="entry"><div><b>'+title+'</b><p>'+info+'</p></div>'+tail+'</div>';
  const state=({running:'协作中',paused:'已暂停',done:card.branch?'已合并':'已完成',failed:'失败',stop:'已取消'})[card.status]||'待命';
  const phase=({plan:'规划',observe:'观察',work:'执行',test:'测试',review:'审查',done:'完成'})[card.phase];
  const events=run?.events||[];
  const stats=[['会话',m.sessions],['消息',m.messages],['成员互发',m.peerMessages],['提交',card.commits]];
  let html='<div class="report"><div class="spread"><b>'+esc(card.lead)+' · '+state+'</b><small>'+
    esc(phase)+' · '+(events.length?clock(events.at(-1).t):'')+'</small></div>'+
    '<div class="totals">'+stats.map(([k,v])=>'<div><b>'+esc(v??0)+'</b>'+k+'</div>').join('')+'</div>';
  const pending=run?.pendingJobs??nodes.filter(n=>n.waiting).map(n=>n.id);
  html+='<p>消息待回执 '+esc(m.pending??0)+(run?.kind==='code'?' · 待提交任务 '+pending.length+
    (pending.length?'（'+esc(pending.join('、'))+'）':''):'')+'</p>';
  if(run?.rejections?.length){
    html+=group('交付拒收记录',run.rejections.map(r=>{
      const details=[r.code==='DELIVERY_UNKNOWN'?'具体原因未记录':r.code,r.file,
        r.length!=null?'长度 '+r.length+'/'+r.limit:'',
        r.actualCount!=null?'文件数 '+r.actualCount+'/'+r.allowedCount:''].filter(Boolean).join(' · ');
      return row(esc(r.member)+(r.attempt?' · 第 '+esc(r.attempt)+' 次':''),esc(details),
        badge(r.retrying?'已请求修复':'本次拒收',r.retrying?'wait':'failed'));
    }).join(''));
  }
  if(run?.reassignments?.length)html+=group('成员交接',run.reassignments.map(r=>
    row(esc(r.id)+' · '+esc(r.from)+' → '+esc(r.to),clock(r.t)+(r.head?' · '+esc(r.head.slice(0,8)):'')+
      (r.decisions?.length?'<br>'+r.decisions.map(d=>esc(({keep:'保留',edit:'修改',rewrite:'重写'})[d.action])+
        ' '+esc(d.count)+' 个文件'+(d.child?'（'+esc(d.child)+'）':'')).join(' → '):''),
      r.live?badge('运行中移交'+(r.units?' · '+r.completed+'/'+r.units+' 步':'')):'')).join(''));
  if(run?.adaptive){
    const changes=run.revisions||[];
    const plan=edges=>(edges||[]).map(n=>esc(n.id)+' ← '+esc(n.dependsOn.join(' + ')||'主控')).join('　');
    const revisions=changes.map((r,i)=>{
      const diff=[['新增',r.added],['移除',r.removed],['调整',r.changed]]
        .filter(([,members])=>members.length).map(([title,members])=>title+' '+esc(members.join('、'))).join(' · ');
      return row('第 '+(i+1)+' 次调整 · '+clock(r.t),diff+
        (r.previousEdges?.length?'<br>之前　'+plan(r.previousEdges):'')+
        '<br>当前　'+plan(r.edges),badge(r.afterCommits+' 次提交后'));
    }).join('');
    html+=group('动态分工 · 已评估 '+esc(run.assessments||0)+' 次',revisions||'<p>当前沿用初始分工。</p>');
  }
  if(run?.traffic){
    const {participants,directions,pairs,reciprocal,hubs,returns}=run.traffic;
    html+=group('通信概览',
      row('定向消息','含主控，排除公告和自发自收',badge(participants+' 人'))+
      row('通信双方',esc(pairs)+' 对 · 其中 '+esc(reciprocal)+' 对双向互发',badge(directions+' 条有向连接'))+
      row('消息往来',esc(hubs)+' 人发给过多名接收者 · 相邻消息反向 '+esc(returns)+' 次'));
  }
  if(documentMode){
    const lead='<div class="vertex"><strong>主控 · '+esc(card.lead)+'</strong><p>'+esc(agents['/root']?.duty)+'</p></div>';
    const members=Object.entries(agents).filter(([k])=>k!=='/root').map(([k,a])=>'<div class="vertex"><strong>'+label(a.parent)+' → '+label(k)+' · '+esc(a.name)+
      '</strong><p>'+esc(a.duty)+'</p></div>').join('');
    html+=group('协作图','<div class="tree">'+lead+(members?'<div class="stem"></div><div class="children">'+members+'</div>':'')+'</div>');
  }
  if(card.outcome&&(card.outcome.goal||card.outcome.members?.length||card.outcome.result)){
    const o=card.outcome;
    const isRedacted=o.redacted!==false;
    const statusLabel=s=>({done:'已完成',running:'进行中',failed:'失败',stop:'已中止',ready:'未开始'})[s]||'已完成';
    const statusMode=s=>s==='failed'?'failed':s==='done'?'':'wait';
    const toggle=!documentMode&&card.canReveal!==false?
      '<span class="redact-toggle"><span class="redact-label">'+(isRedacted?'脱敏显示':'未脱敏')+'</span>'+
      '<button type="button" class="redact-switch" role="switch" aria-checked="'+(isRedacted?'true':'false')+
      '" aria-label="脱敏显示" data-action="toggle-redact"><span class="redact-thumb"></span></button></span>':'';
    let body='';
    if(o.goal)body+=row('总目标',inlineMd(o.goal));
    if(o.members?.length){
      const lines=o.members.map(m=>'<div class="outcome-member"><span><b>'+esc(m.role)+'</b> · '+inlineMd(m.summary)+'</span>'+
        badge(statusLabel(m.status),statusMode(m.status))+'</div>').join('');
      body+='<div class="entry outcome-block"><div><b>成员完成摘要</b><div class="outcome-members">'+lines+'</div></div></div>';
    }
    const art=o.artifacts;
    const artText=art?.kind==='files'&&art.items?.length?esc(art.items.join(' · '))+'（共 '+art.items.length+' 个文件）':
      art?.kind==='deliverables'&&art.items?.length?esc(art.items.join(' · '))+'（共 '+art.items.length+' 项交付物）':
      '无仓库文件改动（只读讨论）';
    body+=row('改动文件 / 交付物',artText);
    if(o.result){
      const plainPreview=o.result.replace(/[#*`>_~|]/g,'').replace(/\s+/g,' ').trim();
      const resHtml=o.result.length>260?
        '<details class="outcome-more"><summary>'+esc(plainPreview.slice(0,180))+'… <span class="outcome-expand">展开完整结论</span></summary>'+renderMd(o.result)+'</details>':
        renderMd(o.result);
      body+='<div class="entry outcome-block"><div><b>最终结论</b>'+resHtml+'</div></div>';
    }
    html+='<section class="sheet outcome-sheet"><h2 class="outcome-head"><span>本批成果摘要</span>'+toggle+'</h2>'+body+'</section>';
  }
  if((run?.mode||card.discussion)&&run?.kind!=='code'&&!nodes.length&&!card.branch){
    html+=group('会话成员',Object.entries(agents).map(([key,a])=>row(label(key),esc(a.name),a.parent?'上级 · '+label(a.parent):'')).join(''));
  }else{
  html+=group('任务依赖与提交',nodes.map(n=>{
    const commits=(n.commits||[]).map(esc).join(' → ');
    const desc=esc(n.provider)+(n.language?' · '+esc(n.language):'')+' · '+esc(n.count)+' 个文件'+(commits?' · '+commits:'');
    const last=events.findLast(e=>e.rejection?.member===n.id||(e.kind==='reassign'&&e.to==='/root/'+n.id)||
      (e.who==='/root/'+n.id&&['start','resume','done','failed','stop'].includes(e.kind)));
    const rejected=last?.rejection&&!last.rejection.retrying;
    const waiting=card.status==='running'?(commits?'返工中':'待交付'):
      card.status==='paused'?'暂停':card.status==='stop'?'已取消':'未确认';
    return row(esc(n.after.join(' + ')||'主控')+' → '+esc(n.id),desc,
      rejected?badge('交付被拒','failed'):last?.kind==='failed'?badge('失败','failed'):
      n.waiting?badge(waiting,'wait'):badge('已交付'));
  }).join('')||'<p>等待主控分配任务</p>');
  const scope=card.acceptance??run?.acceptance;
  if(scope){
    const artifact=scope.artifacts==='verified'?'产物样本通过':scope.artifacts==='failed'?'样本核验失败':'尚未核验';
    const verdict=scope.passed===true?'通过':scope.passed===false?'未通过':'待验收';
    const details=scope.contract?
      row('独立验收',esc(scope.families)+' 类任务',badge(verdict,scope.passed===true?'':'wait'))+
      row('指定样本','只覆盖本次指定的样本',badge(artifact,scope.artifacts==='verified'?'':scope.artifacts==='failed'?'failed':'wait')):
      row('测试范围','仅运行计划内测试','');
    html+=group('验收范围',details+
      row('专用分支','仅记录本批集成结果',badge(scope.merged?'已合入':'未合入',scope.merged?'':'wait')));
  }
  html+=group('集成与验收', (card.branch?'<p>分支 · '+esc(card.branch)+'</p>':'')+
    (checks.map((c,i)=>{
      const suites=(c.suites||[]).map(s=>esc(s.kind)+(s.passed?' ✓':' ×'))
        .concat(typeof c.contractPassed==='boolean'?['独立验收'+(c.contractPassed?' ✓':' ×')]:[]).join(' · ');
      const failures=(c.suites||[]).flatMap(s=>s.failures||[]).map(f=>
        '<br>'+esc(['#'+f.id,f.code,f.location].filter(Boolean).join(' · '))).join('');
      const verdict=c.approved===undefined?'待审':c.approved?'审查通过':'退回'+(c.issues?' · '+esc(c.issues)+' 项':'');
      return row('第 '+(i+1)+' 次 · '+esc(c.sha),(c.passed?'测试通过':'测试失败')+(suites?' · '+suites:'')+failures,
        badge(verdict,c.approved?'':'wait'));
    }).join('')||'<p>暂无集成记录</p>'));
  }
  if(documentMode){
    const messages=events.filter(e=>e.kind==='message');
    html+=group('消息 · '+messages.length,messages.map(e=>row(label(e.who)+' → '+(e.board?'公告板':label(e.to)),
      esc(e.text),'<small>'+clock(e.t)+'</small>')).join('')||'<p>暂无消息</p>');
    html+=group('工作流 · '+events.length+' 个事件','<div class="trail">'+events.map(e=>
      row(label(e.who),esc(e.text),'<small>'+clock(e.t)+'</small>')).join('')+'</div>');
  }
  return html+'<p class="hint">'+(documentMode?'只读快照，重新打开文件可查看更新。':'交付明细显示所选批次的最新状态。')+
    '如需了解任务详情，请在当前对话中询问主控。</p></div>';
}
