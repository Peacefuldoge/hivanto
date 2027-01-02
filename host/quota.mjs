import {mkdtemp,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';

export const quotaClients=Object.freeze(['codex','antigravity','deepseek','workbuddy','claude','kimi','opencode']);
const supported=new Set(quotaClients);
const unavailable='额度暂不可用，请检查客户端登录状态';
const name=s=>typeof s==='string'&&/^[\p{L}\d ._()+-]{1,64}$/u.test(s)?s:'';
const reset=ms=>Number.isFinite(ms)&&ms>0&&ms<8640000000000000?ms:null;
const interval=minutes=>minutes===10080?'每周':minutes%60===0?minutes/60+' 小时':minutes+' 分钟';
const formatCount=n=>Number(n.toFixed(2)).toLocaleString('en-US');

// Project only the quota values. Never forward account objects, raw diagnostics or CLI output.
export function normalizeQuota(id,data,plan){
  if(id==='deepseek'){
    if(data?.status!=='ready')throw Error(unavailable);
    const byCurrency=new Map();
    for(const [field,wallets] of [['normal',data.value],['bonus',data.bonusWallets||[]]]){
      for(const {currency,balance} of wallets){
        if(!['CNY','USD'].includes(currency)||!['number','string'].includes(typeof balance)||
          !String(balance).trim()||!Number.isFinite(Number(balance)))continue;
        const row=byCurrency.get(currency)||{currency,normal:0,bonus:0,total:0};
        row[field]+=Number(balance);
        row.total=row.normal+row.bonus;
        byCurrency.set(currency,row);
      }
    }
    if(!byCurrency.size)throw Error(unavailable);
    return {balances:[...byCurrency.values()].sort((a,b)=>a.currency.localeCompare(b.currency))};
  }
  const windows=[];
  if(id==='kimi'||id==='opencode'){
    if(id==='opencode'&&data?.stats){
      const {sessions,prompts,tokens}=data.stats;
      const values=[sessions,prompts,tokens?.input,tokens?.output];
      if(!values.every(n=>Number.isSafeInteger(n)&&n>=0))throw Error(unavailable);
      return {stats:{sessions,prompts,input:tokens.input,output:tokens.output}};
    }
    const kimi=id==='kimi';
    const meters=kimi?data?.usages:data?.usage;
    const kinds=kimi?['limit5h','limit7d','monthTotal','monthCode']:['rolling','weekly','monthly'];
    for(const [index,key] of kinds.entries()){
      const meter=meters?.[key];
      const value=kimi?meter?.usedRatio:meter?.percent;
      if(typeof value!=='number'&&!(typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value)))continue;
      const used=Number(value);
      if(!Number.isFinite(used)||used<0||used>(kimi?1:100))continue;
      const time=kimi?meter.resetAt:meter.resetsAt;
      windows.push({group:id,label:['5 小时','每周','每月','每月代码'][index],
        remaining:Math.round((100-used*(kimi?100:1))*100)/100,
        resetsAt:typeof time==='string'?reset(Date.parse(time)):null});
    }
    if(kimi){
      const extra=data?.extraUsage;
      if(Number.isSafeInteger(extra?.balanceCents)&&extra.balanceCents>=0&&['CNY','USD'].includes(extra.currency)){
        windows.push({group:id,label:'加量包',detail:extra.currency+' '+(extra.balanceCents/100).toFixed(2)});
      }
      if(!windows.length&&meters&&typeof meters==='object'&&!Array.isArray(meters)&&!Object.keys(meters).length)
        return {noLimits:true};
    }else plan='Go';
  }else if(id==='codex'){
    // The legacy rateLimits entry is also present in rateLimitsByLimitId.
    const groups=new Map(Object.entries(data.rateLimitsByLimitId||{}));
    const primary=data.rateLimits;
    if(primary)groups.set(primary.limitId||'codex',primary);
    for(const [key,limits] of groups){
      for(const item of [limits?.primary,limits?.secondary]){
        if(!Number.isFinite(item?.usedPercent)||!(item.windowDurationMins>0)||
          !Number.isInteger(item.windowDurationMins))continue;
        windows.push({group:name(limits.limitName)||name(key)||'Codex',label:interval(item.windowDurationMins),
          remaining:Math.max(0,Math.min(100,100-item.usedPercent)),resetsAt:reset(item.resetsAt*1000)});
      }
    }
  }else if(id==='antigravity'&&data.status==='SUCCESS'){
    for(const group of data.command.data.groups){
      for(const b of group.buckets){
        if(!Number.isFinite(b.remaining_fraction)||b.remaining_fraction<0||b.remaining_fraction>1)continue;
        const label=b.window==='weekly'?'每周':/five.hour|5.hour/i.test(b.window+' '+b.name)?'5 小时':name(b.name);
        windows.push({group:name(group.name)||'Antigravity',label:label||'额度',
          remaining:b.remaining_fraction*100,resetsAt:reset(Date.parse(b.reset_time))});
      }
    }
  }else if(id==='workbuddy'&&data&&typeof data==='object'){
    const planLabel=name(data.plan||data.subscriptionPackageName||plan);
    if(data.unlimited===true){
      windows.push({group:'WorkBuddy',label:'积分',remaining:100,resetsAt:null,detail:'企业不限量'});
      return {windows,...(planLabel&&{plan:planLabel})};
    }
    let total=0,left=0,valid=false;
    if(Array.isArray(data.packages)){
      for(const p of data.packages){
        const t=Number(p?.CycleTotalCapacity??p?.cycleTotal),r=Number(p?.CycleRemainCapacity??p?.cycleRemain);
        if(!Number.isFinite(t)||t<0||!Number.isFinite(r)||r<0)continue;
        total+=t;left+=r;valid=true;
      }
    }else if(data.total!=null&&data.left!=null){
      const t=Number(data.total),r=Number(data.left);
      if(Number.isFinite(t)&&t>=0&&Number.isFinite(r)&&r>=0){total=t;left=r;valid=true;}
    }
    if(valid&&total>0){
      windows.push({group:'WorkBuddy',label:'积分',remaining:Math.max(0,Math.min(100,left/total*100)),
        resetsAt:null,detail:`${formatCount(left)} / ${formatCount(total)} Credits`});
      return {windows,...(planLabel&&{plan:planLabel})};
    }
  }else if(id==='claude'&&data&&typeof data==='object'){
    const planLabel=name(data.plan||plan);
    for(const [key,label] of [['five_hour','5 小时'],['seven_day','每周'],['seven_day_sonnet','每周 Sonnet'],['seven_day_opus','每周 Opus']]){
      const meter=data[key];
      const used=Number(meter?.utilization);
      if(!Number.isFinite(used)||used<0||used>100)continue;
      windows.push({group:'claude',label,
        remaining:Math.max(0,Math.min(100,Math.round((100-used)*100)/100)),
        resetsAt:typeof meter?.resets_at==='string'?reset(Date.parse(meter.resets_at)):null});
    }
    const extra=data.extra_usage;
    if(extra?.is_enabled&&Number.isFinite(extra.used_credits)&&Number.isFinite(extra.monthly_limit)&&extra.monthly_limit>0){
      const cur=['USD','CNY','EUR'].includes(extra.currency)?extra.currency:'USD';
      const left=Math.max(0,extra.monthly_limit-extra.used_credits);
      windows.push({group:'claude',label:'加量包',
        remaining:Math.max(0,Math.min(100,Math.round(left/extra.monthly_limit*10000)/100)),
        resetsAt:null,detail:`${cur} ${(left/100).toFixed(2)} / ${(extra.monthly_limit/100).toFixed(2)}`});
    }
    if(planLabel)plan=planLabel;
  }
  if(!windows.length)throw Error(unavailable);
  return {windows,...(name(plan)&&{plan})};
}

// Run in the installed Harness process, using its own profile and account service.
// No credential files or grant tokens cross the client boundary.
async function wallet(){
  const {join}=require('node:path');
  const {pathToFileURL}=require('node:url');
  const {createRequire}=require('node:module');
  const base=process.argv[1];
  const cli=createRequire(join(base,'package.json'));
  const {runProfile}=await import(pathToFileURL(join(base,'lib/profile-boot.js')));
  const {loadLayeredEnv}=await import(pathToFileURL(cli.resolve('@deepseek-ai/dsh-app-boot')));
  const {ctx,shutdown}=await runProfile({profile:'acp',args:[],patchFiles:[],environment:loadLayeredEnv('dsh')});
  try{
    const result=await ctx.get('deepseekAccount').getBalance({version:cli('./package.json').version,
      locale:'zh-CN',timezoneOffsetSeconds:-new Date().getTimezoneOffset()*60});
    const project=rows=>rows?.map(({currency,balance})=>({currency,balance}));
    console.log(JSON.stringify({wallet:{status:result?.status,value:project(result?.value),
      bonusWallets:project(result?.bonusWallets)}}));
  }finally{await shutdown.shutdown(0);}
}

function walletArgs(p){
  const entry=p.args[p.electronNode?1:0];
  if(!entry||(!p.electronNode&&p.command!==process.execPath))throw Error(unavailable);
  const base=p.electronNode?join(entry,'../../../dsh'):join(entry,'../..');
  return [...(p.electronNode?['--expose-internals']:[]),'-e','('+wallet.toString()+')().catch(()=>process.exit(1))',base];
}

// Run in an isolated child process using the installed CodeBuddy/WorkBuddy sign-in.
// No credential files or tokens cross into the Hivantoji host process.
async function workbuddyQuota(){
  const {readFileSync,existsSync}=require('node:fs');
  const {homedir}=require('node:os');
  const {join}=require('node:path');
  const base=process.platform==='darwin'?join(homedir(),'Library/Application Support/CodeBuddyExtension'):
    process.platform==='win32'?join(process.env.LOCALAPPDATA||join(homedir(),'AppData/Local'),'CodeBuddyExtension'):
      join(homedir(),'.local/share/CodeBuddyExtension');
  const file=join(base,'Data/Public/auth/Tencent-Cloud.coding-copilot.info');
  if(!existsSync(file))process.exit(1);
  const raw=readFileSync(file,'utf8').trim();
  const text=raw.startsWith('enc_')&&raw.endsWith('_key')?Buffer.from(raw.slice(4,-4),'base64').toString('utf8'):raw;
  const session=JSON.parse(text);
  const token=session?.auth?.accessToken;
  if(typeof token!=='string'||!token.trim())process.exit(1);
  const rawDomain=typeof session.auth?.domain==='string'?session.auth.domain.trim().toLowerCase():'';
  const domain=/^[a-z0-9.-]+$/.test(rawDomain)&&/(?:^|\.)(?:codebuddy\.(?:cn|ai)|workbuddy\.cn|tencent\.com)$/.test(rawDomain)?
    rawDomain:'www.codebuddy.cn';
  const headers={'Content-Type':'application/json',Accept:'application/json',Authorization:`Bearer ${token}`};
  if(typeof session.account?.uid==='string'&&session.account.uid)headers['X-User-Id']=session.account.uid;
  const enterpriseId=typeof session.account?.enterpriseId==='string'?session.account.enterpriseId:'';
  if(enterpriseId){headers['X-Enterprise-Id']=enterpriseId;headers['X-Tenant-Id']=enterpriseId;}
  if(rawDomain)headers['X-Domain']=rawDomain;
  const path=enterpriseId?'/billing/meter/get-enterprise-user-usage':'/billing/meter/get-user-resource-summary';
  const res=await fetch(`https://${domain}${path}`,{method:'POST',headers,body:'{}',signal:AbortSignal.timeout(15000)});
  if(!res.ok)process.exit(1);
  const json=await res.json();
  if(enterpriseId){
    if(json?.code!==0||!json.data)process.exit(1);
    const limit=Number(json.data.limit_num),used=Number(json.data.used_num??0);
    if(limit===-1)return console.log(JSON.stringify({workbuddy:{plan:'Enterprise',unlimited:true}}));
    console.log(JSON.stringify({workbuddy:{plan:'Enterprise',total:limit,left:Math.max(0,limit-used)}}));
    return;
  }
  const d=json?.data;
  if(!d||!Array.isArray(d.Packages))process.exit(1);
  console.log(JSON.stringify({workbuddy:{
    plan:typeof d.SubscriptionPackageName==='string'?d.SubscriptionPackageName:'',
    packages:d.Packages.map(p=>({CycleTotalCapacity:p?.CycleTotalCapacity,CycleRemainCapacity:p?.CycleRemainCapacity}))
  }}));
}

function workbuddyArgs(){
  return ['-e','('+workbuddyQuota.toString()+')().catch(()=>process.exit(1))'];
}

// Kimi's temporary loopback service owns its sign-in and token refresh.
// Its one-time ready token is scoped to this process and never returned to the UI.
async function kimiUsage(ready){
  if(!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(ready?.origin)||typeof ready.token!=='string'||!ready.token)throw Error(unavailable);
  const options={redirect:'error',headers:{Authorization:'Bearer '+ready.token}};
  try{
    const response=await fetch(ready.origin+'/api/v1/oauth/usage',{...options,signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error(unavailable);
    const {data}=await response.json();
    if(data?.kind!=='ok')throw Error(unavailable);
    return normalizeQuota('kimi',data.quota);
  }finally{
    await fetch(ready.origin+'/api/v1/shutdown?if_idle=true',{...options,method:'POST',signal:AbortSignal.timeout(800)}).catch(()=>{});
  }
}

// Only Go credentials are used for the official Go usage endpoint. The child
// never returns credentials, provider records or diagnostic messages.
async function goUsage(){
  const {readFileSync}=require('node:fs');
  const {homedir}=require('node:os');
  const {join}=require('node:path');
  const env=process.env;
  let key=env.OPENCODE_GO_API_KEY||env.OPENCODE_API_KEY;
  if(!key){
    const file=join(env.XDG_DATA_HOME||join(homedir(),'.local','share'),'opencode','auth.json');
    const go=JSON.parse(readFileSync(file,'utf8'))['opencode-go'];
    if(go?.type==='api')key=go.key;
  }
  if(typeof key!=='string'||!key.trim())return;
  const response=await fetch('https://opencode.ai/inference/go/v1/usage',{
    redirect:'error',signal:AbortSignal.timeout(7000),
    headers:{Authorization:'Bearer '+key,Accept:'application/json'}});
  if(!response.ok)return;
  const data=await response.json(),usage={};
  for(const field of ['rolling','weekly','monthly']){
    const row=data?.usage?.[field];
    if(!Number.isFinite(row?.percent))continue;
    const time=Date.parse(row.resetsAt);
    usage[field]={percent:row.percent,resetsAt:Number.isFinite(time)?new Date(time).toISOString():null};
  }
  console.log(JSON.stringify({usage}));
}

// Run in an isolated child process using Claude Code's OAuth credentials.
// No credential files or tokens cross into the Hivantoji host process.
async function claudeQuota(){
  const {readFileSync,existsSync}=require('node:fs');
  const {execFileSync}=require('node:child_process');
  const {homedir}=require('node:os');
  const {join}=require('node:path');
  let raw='';
  const file=join(process.env.CLAUDE_CONFIG_DIR||join(homedir(),'.claude'),'.credentials.json');
  if(existsSync(file))raw=readFileSync(file,'utf8');
  else if(process.platform==='darwin'){
    try{raw=execFileSync('security',['find-generic-password','-s','Claude Code-credentials','-w'],{encoding:'utf8',timeout:4000,stdio:['ignore','pipe','ignore']});}
    catch{process.exit(1);}
  }
  if(!raw.trim())process.exit(1);
  const oauth=JSON.parse(raw)?.claudeAiOauth;
  const token=oauth?.accessToken;
  if(typeof token!=='string'||!token.trim())process.exit(1);
  const res=await fetch('https://api.anthropic.com/api/oauth/usage',{
    redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Bearer '+token,'anthropic-beta':'oauth-2025-04-20',Accept:'application/json'}
  });
  if(!res.ok)process.exit(1);
  const data=await res.json();
  const project=m=>m&&typeof m==='object'?{utilization:m.utilization,resets_at:m.resets_at}:undefined;
  const sub=typeof oauth.subscriptionType==='string'?oauth.subscriptionType.trim():'';
  const plan=sub?sub[0].toUpperCase()+sub.slice(1):'';
  const extra=data?.extra_usage;
  console.log(JSON.stringify({claude:{
    plan,
    five_hour:project(data?.five_hour),
    seven_day:project(data?.seven_day),
    seven_day_sonnet:project(data?.seven_day_sonnet),
    seven_day_opus:project(data?.seven_day_opus),
    ...(extra&&typeof extra==='object'&&{extra_usage:{
      is_enabled:Boolean(extra.is_enabled),used_credits:extra.used_credits,monthly_limit:extra.monthly_limit,currency:extra.currency
    }})
  }}));
}

function readStream(child,id,stats=false){
  return new Promise((resolve,reject)=>{
    const {stdout,stdin}=child.proc;
    const send=data=>stdin.write(JSON.stringify(data)+'\n');
    let output='',size=0,plan;
    const lines=createInterface({input:stdout,crlfDelay:Infinity});
    lines.on('line',line=>{
      size+=line.length;
      if(size>1024*1024)return reject(Error(unavailable));
      if(['antigravity','opencode'].includes(id)){output+=line+'\n';return;}
      let msg;
      try{msg=JSON.parse(line);}catch{return;}
      try{
        if(id==='kimi'){
          if(msg?.origin){
            lines.close();
            resolve(kimiUsage(msg));
          }
        }else if(id==='deepseek'){
          if(msg.wallet)resolve(normalizeQuota(id,msg.wallet));
        }else if(id==='workbuddy'){
          if(msg.workbuddy)resolve(normalizeQuota(id,msg.workbuddy));
        }else if(id==='claude'){
          if(msg.claude)resolve(normalizeQuota(id,msg.claude));
        }else if(msg.method&&msg.id!=null){
          send({id:msg.id,error:{code:-32601,message:'Unsupported'}});
        }else if(msg.id===1){
          if(msg.error)throw Error(unavailable);
          send({method:'initialized'});
          send({id:2,method:'account/read',params:{refreshToken:false}});
        }else if(msg.id===2){
          plan=msg.result?.account?.planType;
          send({id:3,method:'account/rateLimits/read',params:{}});
        }else if(msg.id===3)resolve(normalizeQuota(id,msg.result,plan));
      }catch(e){reject(e);}
    });
    if(id==='codex')send({id:1,method:'initialize',params:{clientInfo:{name:'swarm_bridge',version:'1.0.0'}}});
    child.closed.then(({code})=>{
      try{
        if(['antigravity','opencode'].includes(id)&&code===0){
          const data=JSON.parse(output);
          resolve(normalizeQuota(id,stats?{stats:data}:data));
        }
        else reject(Error(unavailable));
      }catch(e){reject(e);}
    });
  });
}

async function query(client,id,launch){
  if(!(client?.available||(id==='workbuddy'&&client?.desktop))||typeof launch!=='function')throw Error(unavailable);
  if(id==='claude')return probe(process.execPath,['-e','('+claudeQuota.toString()+')().catch(()=>process.exit(1))'],id,launch,{});
  if(id==='kimi'||id==='opencode'){
    const args=client.args||[];
    if(args.at(-1)!=='acp')throw Error(unavailable);
    const prefix=args.slice(0,-1);
    if(id==='kimi')return probe(client.command,[...prefix,'web','--json','--port','0','--no-open'],id,launch,{});
    try{
      return await probe(process.execPath,['-e','('+goUsage.toString()+')().catch(()=>process.exit(1))'],id,launch,{});
    }catch{
      return probe(client.command,[...prefix,'stats','--days','7','--json','--standalone'],id,launch,{},true);
    }
  }
  const command=id==='workbuddy'&&(!client.command||/\.(?:exe|cmd|bat)$/i.test(client.command)&&client.command!==process.execPath)?
    process.execPath:client.command;
  const args=id==='antigravity'?['usage','--json']:id==='codex'?
    [...client.args,'app-server','--stdio']:id==='workbuddy'?workbuddyArgs():walletArgs(client);
  return probe(command,args,id,launch,{standaloneCodex:id==='codex',electronNode:client.electronNode});
}

async function probe(command,args,id,launch,options,stats=false){
  const cwd=await mkdtemp(join(tmpdir(),'swarm-quota-'));
  let child,timer;
  try{
    // The shared Bridge launcher drains diagnostics and handles early stdin closes.
    child=launch(command,args,cwd,options);
    return await Promise.race([readStream(child,id,stats),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error(unavailable)),stats?6000:20000);
    })]);
  }finally{
    clearTimeout(timer);
    await child?.dispose();
    await rmdir(cwd).catch(()=>{});
  }
}

// Keep account data in memory only. A failed refresh preserves the last successful timestamp.
export function createQuotaReader(runtime,{fetchQuota=query,now=Date.now}={}){
  const cache=new Map(),pending=new Map();
  function read(id,force){
    if(pending.has(id))return pending.get(id);
    const prior=cache.get(id);
    if(!force&&prior?.expiry>now())return prior.value;
    const request=(async()=>{
      let value;
      try{
        const data=await fetchQuota(runtime.client(id),id,runtime.launch);
        value={...data,updatedAt:now()};
      }catch{
        value=prior?.value.updatedAt!=null?{...prior.value,stale:true,error:unavailable}:{error:unavailable};
      }
      cache.set(id,{value,expiry:now()+(value.error?15000:60000)});
      return value;
    })().finally(()=>pending.delete(id));
    pending.set(id,request);
    return request;
  }
  return async(ids,force=false)=>Object.fromEntries(await Promise.all(
    [...new Set(ids)].filter(id=>supported.has(id)).map(async id=>[id,await read(id,force)])));
}
