'use strict';
(()=>{
  const tr=s=>window.hivantojiLanguage.text(s);
  const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  let shareId,checking=false,networkList;
  async function phone(data){
    if(checking&&data?.action!=='stop')return;
    checking=true;
    $('shareStart').disabled=true;
    try{
      const {active,interfaces,configured,ephemeral}=await api('mobile',data);
      $('shareStop').hidden=!active;
      $('stopSharing').hidden=!active;
      $('phoneForm').hidden=!configured||!!active||!interfaces.length;
      $('shareQR').hidden=!active?.qr;
      if(active?.qr)$('shareQR').src=active.qr;
      else $('shareQR').removeAttribute('src');
      if(active){
        $('phoneNote').textContent=tr(active.paired?'手机已连接':'请用手机相机扫码')+' · '+active.id.slice(0,8)+' · '+active.address+' · '+(active.expires===null?tr('无限制'):new Date(active.expires).toLocaleTimeString())+(active.ephemeral?' · '+tr('临时证书（断开即毁，首次打开请点继续访问）'):'');
      }else{
        const list=JSON.stringify(interfaces);
        if(networkList!==list){
          networkList=list;
          const selected=$('nic').value;
          $('nic').replaceChildren(...interfaces.map(x=>new Option(x.address+' · '+x.name,x.address)));
          if(interfaces.some(x=>x.address===selected))$('nic').value=selected;
        }
        $('phoneNote').textContent=!configured?tr('手机共享已关闭，请配置 HTTPS 证书与私钥（参见 v2.5 指南）'):interfaces.length?tr('当前批次')+' · '+shareId.slice(0,8)+(ephemeral?' · '+tr('将自动生成临时内存 HTTPS 证书（断开即毁）'):''):tr('未发现可用的私有 IPv4 地址');
      }
    }catch(e){$('phoneNote').textContent=e.message;}
    finally{checking=false;$('shareStart').disabled=false;}
  }
  $('ttl').onchange=()=>{$('ttlHint').hidden=$('ttl').value!=='unlimited';};
  $('phoneOpen').addEventListener('click',()=>{
    shareId=currentId;
    $('messageBody').checked=false;
    $('approvePhone').checked=false;
    $('approvePhone').onchange=()=>{const control=$('approvePhone').checked;
      $('shareStart').textContent=tr(control?'开启审批共享':'开启只读共享');
      for(const option of $('ttl').options)option.disabled=control&&!['30','60','unlimited'].includes(option.value);
      if(control&&$('ttl').selectedOptions[0].disabled)$('ttl').value='30';
      $('ttl').onchange();};
    $('approvePhone').onchange();
    $('ttl').value='15';
    $('ttl').onchange();
    $('phoneForm').hidden=$('shareQR').hidden=true;
    void phone();
  });
  $('shareStart').onclick=()=>phone({action:'start',id:shareId,address:$('nic').value,minutes:$('ttl').value==='unlimited'?'unlimited':Number($('ttl').value),control:$('approvePhone').checked,includeText:$('messageBody').checked});
  $('shareStop').onclick=()=>phone({action:'stop'});
  $('stopSharing').onclick=async()=>{
    try{await api('mobile',{action:'stop'});$('stopSharing').hidden=true;}catch(e){fail(e);}
  };
  setInterval(()=>{if($('phoneDrawer').open)void phone();},2000);

  function displayDiff(view,id,send){
    const {head,diff,notes:saved}=view;
    const list=new Map(Object.entries(saved||{}));
    const buttons=new Map();
    async function persistNotes(){
      try{
        await send('notes',{notes:Object.fromEntries(list)});
        $('reviewNote').textContent=tr(list.size?'批注已保存到本机':'已清空批注');
      }catch(e){$('reviewNote').textContent=e.message;}
    }
    function showNotes(){
      $('comments').replaceChildren();
      for(const [line,body] of list){
        const row=node('p','');
        row.append(node('span',line+' · '+body));
        const del=node('button','×');
        del.type='button';
        del.className='commentDel';
        del.setAttribute('aria-label',tr('删除批注')+' '+line);
        del.onclick=async()=>{
          list.delete(line);
          buttons.get(line)?.classList.remove('annotated');
          showNotes();
          await persistNotes();
        };
        row.append(del);
        $('comments').append(row);
      }
      $('reviewCommentActions').hidden=!list.size;
      $('copyComments').hidden=!list.size;
    }
    showNotes();
    $('copyComments').onclick=async()=>{
      try{
        await navigator.clipboard.writeText(tr('请依据批注返工并重新验收')+' · '+head+'\n'+[...list].map(x=>x.join(' · ')).join('\n'));
        $('reviewNote').textContent=tr('已复制');
      }catch(e){$('reviewNote').textContent=e.message;}
    };
    $('clearComments').onclick=async()=>{
      if(!list.size||!confirm(tr('确认清空当前提交的全部批注？')))return;
      list.clear();
      for(const b of buttons.values())b.classList.remove('annotated');
      showNotes();
      await persistNotes();
    };
    $('dispatchRework').onclick=async()=>{
      if(!list.size)return;
      if(!confirm(tr('确认按当前批注直接派发给 Agent 返工？')+' ('+list.size+')'))return;
      $('dispatchRework').disabled=true;
      $('reviewNote').textContent='';
      try{
        const r=await api('review-rework',{id,head,notes:Object.fromEntries(list)});
        $('reviewDrawer').close();
        await viewBatch(r.id);
      }catch(e){$('reviewNote').textContent=e.message;}
      finally{$('dispatchRework').disabled=false;}
    };
    let path='',old=0,next=0,hunk=false,box;
    for(const line of diff.split('\n')){
      if(line.startsWith('diff --git ')){
        hunk=false;
        box=node('details','');box.open=true;
        box.append(node('summary',line.slice(11)));
        $('diff').append(box);
        continue;
      }
      if(!box)continue;
      if(!hunk&&line.startsWith('--- '))path=line.slice(4);
      if(!hunk&&line.startsWith('+++ ')&&line!=='+++ /dev/null')path=line.slice(4);
      const m=/^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
      if(m){old=+m[1];next=+m[2];hunk=true;}
      if(hunk&&line.startsWith(' ')){old++;next++;}
      if(!hunk||!['+','-'].includes(line[0])){box.append(node('div',line));continue;}
      const plus=line[0]==='+',no=plus?next++:old++;
      const key=path+':'+no+' ('+line[0]+')';
      const btn=node('button',no+'  '+line);
      btn.className=plus?'add':'remove';
      if(list.has(key))btn.classList.add('annotated');
      buttons.set(key,btn);
      btn.onclick=async()=>{
        const text=prompt(key,list.get(key)||'');
        if(text===null)return;
        if(text.trim())list.set(key,text.trim());else list.delete(key);
        btn.classList.toggle('annotated',list.has(key));
        showNotes();
        await persistNotes();
      };
      box.append(btn);
    }
  }
  const viewBatch=id=>view(id);
  let round=0,poll;
  $('reviewDrawer').onclose=()=>{round++;clearTimeout(poll);$('diff').replaceChildren();};
  $('reviewOpen').addEventListener('click',async()=>{
    const ticket=++round,id=currentId;
    const actions=$('deliveryActions'),result=$('prStatus'),note=$('reviewNote');
    for(const n of [actions,result,note,$('diff'),$('comments'),$('refs')])n.replaceChildren();
    $('reviewCommentActions').hidden=true;
    $('copyComments').hidden=true;
    const call=(action,extra)=>api('review',{id,action,...extra});
    const button=(where,title,run)=>{
      const b=node('button',tr(title));where.append(b);
      b.onclick=async()=>{
        b.disabled=true;note.textContent='';
        try{await run();}catch(e){note.textContent=e.message;}finally{b.disabled=false;}
      };
    };
    try{
      const view=await call('diff');
      if(ticket!==round)return;
      const {head,repo,target,local}=view;
      const send=(action,extra)=>call(action,{head,repo,...extra});
      $('refs').textContent=target+' · '+view.base.slice(0,8)+' → '+head.slice(0,8)+(repo?' · '+repo:'');
      displayDiff(view,id,send);
      if(local)button(actions,'快进合并到当前分支',async()=>{
        if(!confirm(tr('确认更新本地分支？')+' '+local+' → '+head))return;
        const r=await send('local',{local});
        note.textContent=tr(r.merged?'已合并':'请核对本地分支');
      });
      async function ci(){
        clearTimeout(poll);
        const {pr}=await send('ci');
        if(ticket!==round)return;
        result.replaceChildren();
        if(!pr){
          button(result,'推送并创建 PR',async()=>{
            if(!confirm(tr('确认推送到 GitHub 并创建 PR？')+' '+repo+' · '+target+' · '+head))return;
            await send('create');await ci();
          });
          return;
        }
        const link=node('a','#'+pr.number+' → '+pr.base+' · '+pr.state);
        link.href=pr.url;link.target='_blank';link.rel='noreferrer';result.append(link);
        const ref={number:pr.number,base:pr.base};
        for(const c of pr.checks){
          result.append(node('p',c.name+' · '+c.result));
          if(pr.state==='OPEN'&&['FAILURE','TIMED_OUT','CANCELLED'].includes(c.result)&&c.url?.includes('/actions/runs/')){
            button(result,'重跑失败的 CI',async()=>{
              if(confirm(tr('重跑失败的 CI')+' · '+c.name+'?')){await send('retry',{...ref,url:c.url});await ci();}
            });
          }
        }
        const failures=pr.checks.filter(c=>['FAILURE','CANCELLED','TIMED_OUT','ERROR'].includes(c.result));
        if(failures.length)button(result,'复制 CI 返工要求',async()=>{
          await navigator.clipboard.writeText(tr('请检查失败的 CI 并修复')+' · '+head+'\n'+pr.url+'\n'+
            failures.map(c=>c.name+' · '+c.result).join('\n'));
          note.textContent=tr('已复制');
        });
        if(pr.state!=='OPEN')return;
        if(!pr.checks.length)result.append(node('p',tr('没有 CI 记录')));
        if(pr.checks.every(c=>['SUCCESS','NEUTRAL','SKIPPED'].includes(c.result)))button(result,'合并 PR',async()=>{
          if(!confirm(tr('确认合并 PR？')+' '+repo+' #'+pr.number+' → '+pr.base+' · '+head))return;
          await send('merge',ref);await ci();
        });
        poll=setTimeout(()=>ci().catch(e=>note.textContent=e.message),20000);
      }
      if(repo)button(actions,'查询 GitHub PR / CI',ci);
    }catch(e){note.textContent=e.message;}
  });
})();
