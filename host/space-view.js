'use strict';
// Only the local control surface can change the binding. Embedded cards remain read-only.
async function loadSpace(previewFile){
  const scope=workspace.scopePath('space');
  const current=()=>scope===workspace.scopePath('space')&&$('spaceDrawer').open;
  const text=s=>window.hivantojiLanguage.text(s);
  const message=$('spaceMessage'),list=$('spaceFiles'),preview=$('spacePreview');
  const policy=$('spacePolicy'),target=$('spaceTarget'),name=$('spaceName');
  const call=data=>api('space',data);
  async function render(){
    if(!current())return;
    const data=await call();
    if(!current())return;
    name.value=data.name;
    name.disabled=$('spaceRename').disabled=!data.capabilities.rename;
    $('bindingOptions').hidden=!data.capabilities.bind;
    $('copyOutputs').hidden=!data.projects.length;
    workspace.setProjectName(data.name);
    policy.replaceChildren(new Option(text('跟随客户端'),'auto'),new Option(text('固定自由空间'),'free'));
    target.replaceChildren(new Option(text('选择已授权项目'),''));
    for(const p of data.projects){
      const title=p.name+' · '+p.id.slice(0,8);
      policy.add(new Option(title,p.id));
      target.add(new Option(title,p.id));
    }
    policy.value=data.policy==='pinned'?data.target:data.policy;
    target.value=data.target||(data.kind==='free'?'':data.id);
    list.replaceChildren();
    if(!data.files.length)list.textContent=text('暂无文件');
    preview.hidden=true;
    preview.textContent='';
    for(const {file,bytes} of data.files){
      const li=document.createElement('li'),btn=document.createElement('button');
      if(data.projects.length&&file.startsWith('outputs/')){
        const box=document.createElement('input');
        box.type='checkbox';box.value=file;box.setAttribute('aria-label',file);li.append(box);
      }
      const segments=file.split('/');
      const caption=document.createElement('small');
      btn.textContent=segments.pop();
      caption.textContent=segments.map(p=>/^[\da-f-]{36}$/.test(p)?p.slice(0,8):p).join(' / ');
      btn.append(caption);
      btn.title=file;
      btn.onclick=async()=>{
        try{
          const result=await call({action:'preview',file});
          if(!current())return;
          preview.textContent=result.text;
          preview.hidden=false;
        }catch(e){message.textContent=e.message;}
      };
      const size=document.createElement('small');
      size.textContent=bytes+' B';
      li.append(btn,size);
      if(file.startsWith('members/')){
        const publish=document.createElement('button');
        publish.className='publish';publish.textContent=text('发布');
        publish.onclick=async()=>{
          if(!confirm(text('将此候选文件发布为成果？')))return;
          try{await call({action:'publish',file});await render();message.textContent=text('已保存');}
          catch(e){message.textContent=e.message;}
        };
        li.append(publish);
      }
      list.append(li);
    }
    $('spaceRuns').replaceChildren(...data.history.map(r=>{
      const li=document.createElement('li');
      li.textContent=[new Date(r.started).toLocaleString(),r.origin,r.mode,r.run.slice(0,8)].join(' · ');
      return li;
    }));
  }
  function handle(id,request){
    const button=$(id);
    button.onclick=async()=>{
      button.disabled=true;
      try{
        const data=request?.();
        if(data===false)return;
        const result=data?await call(data):null;
        await render();
        message.textContent=result?text('已保存')+(result.count?' · '+result.count:''):'';
      }catch(e){message.textContent=e.message;}
      finally{button.disabled=false;}
    };
  }
  const upload=$('spaceUpload');
  $('spaceInput').onclick=()=>upload.click();
  upload.onchange=async()=>{
    const file=upload.files[0];
    if(!file)return;
    upload.value='';
    try{
      if(file.size>8*1024*1024)throw Error(text('文件超过 8 MiB'));
      const res=await fetch(workspace.scopePath('space-input?name='+encodeURIComponent(file.name)),{
        method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
      if(!res.ok)throw Error((await res.json()).error||text('上传失败'));
      await render();message.textContent=text('已保存');
    }catch(e){message.textContent=e.message;}
  };
  handle('spaceReload');
  handle('spaceRename',()=>({action:'rename',name:name.value}));
  handle('spaceBind',()=>['auto','free'].includes(policy.value)?{action:policy.value}:{action:'bind',target:policy.value});
  handle('spaceImport',()=>confirm(text('确认导入所选成果？'))&&{
    action:'import',target:target.value,files:[...list.querySelectorAll('input:checked')].map(e=>e.value)
  });
  message.textContent='';
  await render();
  if(previewFile&&current()){
    const target=[...list.querySelectorAll('button[title]')].find(b=>b.title===previewFile);
    if(target)target.click();
    else message.textContent=text('找不到指定文件');
  }
}
