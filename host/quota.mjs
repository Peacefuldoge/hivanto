import {mkdtemp,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';

const supported=new Set(['codex','antigravity','deepseek']);
const unavailable='额度暂不可用，请检查客户端登录状态';
const name=s=>typeof s==='string'&&/^[\p{L}\d ._()+-]{1,64}$/u.test(s)?s:'';
const reset=ms=>Number.isFinite(ms)&&ms>0&&ms<8640000000000000?ms:null;
const interval=minutes=>minutes===10080?'每周':minutes%60===0?minutes/60+' 小时':minutes+' 分钟';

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
  if(id==='codex'){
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

function readStream(child,id){
  return new Promise((resolve,reject)=>{
    const {stdout,stdin}=child.proc;
    const send=data=>stdin.write(JSON.stringify(data)+'\n');
    let output='',size=0,plan;
    const lines=createInterface({input:stdout,crlfDelay:Infinity});
    lines.on('line',line=>{
      size+=line.length;
      if(size>1024*1024)return reject(Error(unavailable));
      if(id==='antigravity'){output+=line+'\n';return;}
      let msg;
      try{msg=JSON.parse(line);}catch{return;}
      try{
        if(id==='deepseek'){
          if(msg.wallet)resolve(normalizeQuota(id,msg.wallet));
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
        if(id==='antigravity'&&code===0)resolve(normalizeQuota(id,JSON.parse(output)));
        else reject(Error(unavailable));
      }catch(e){reject(e);}
    });
  });
}

async function query(client,id,launch){
  if(!client?.available||typeof launch!=='function')throw Error(unavailable);
  const args=id==='antigravity'?['usage','--json']:id==='codex'?
    [...client.args,'app-server','--stdio']:walletArgs(client);
  const cwd=await mkdtemp(join(tmpdir(),'swarm-quota-'));
  let child,timer;
  try{
    // The shared Bridge launcher drains diagnostics and handles early stdin closes.
    child=launch(client.command,args,cwd,{standaloneCodex:id==='codex',electronNode:client.electronNode});
    return await Promise.race([readStream(child,id),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error(unavailable)),20000);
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
