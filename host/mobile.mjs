import {createServer} from 'node:https';
import {X509Certificate} from 'node:crypto';

function credentials(address,settings){
  try{
    const cert=readFileSync(settings.cert),key=readFileSync(settings.key);
    const host=settings.host||address,leaf=new X509Certificate(cert);
    if(!/^[a-z\d.-]+$/i.test(host)||!(isIPv4(host)?leaf.checkIP(host):leaf.checkHost(host,{subject:'never'}))||
      Date.parse(leaf.validFrom)>Date.now()||Date.parse(leaf.validTo)<=Date.now())throw Error();
    return {host,cert,key};
  }catch{throw Error('请配置匹配且受手机信任的 HTTPS 证书和私钥 · HIVANTOJI_PHONE_CERT / KEY / HOST');}
}
const tail=ip=>isIPv4(ip)&&ipv4(ip)>>>22===401;
const configured=()=>({cert:process.env.HIVANTOJI_PHONE_CERT,key:process.env.HIVANTOJI_PHONE_KEY,host:process.env.HIVANTOJI_PHONE_HOST});

import {networkInterfaces} from 'node:os';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isIPv4} from 'node:net';
import {describe,safeFailure} from './progress.mjs';
import {generateEphemeralTls} from './ephemeral-tls.mjs';

const page=readFileSync(new URL('./phone.html',import.meta.url));
const script=Buffer.concat(['phone.js','decisions.js'].map(name=>readFileSync(new URL(name,import.meta.url))));
const privateIP=ip=>isIPv4(ip)&&/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(ip);
const ipv4=ip=>ip.split('.').reduce((n,p)=>n<<8|Number(p),0);
export function lan(){
  return Object.entries(networkInterfaces()).flatMap(([name,list])=>list
    .filter(x=>!x.internal&&(privateIP(x.address)||tail(x.address)&&/tailscale/i.test(name))&&isIPv4(x.netmask)&&ipv4(x.netmask))
    .map(({address,netmask})=>({name,address,netmask})));
}
export function sameNetwork({address,netmask},ip){
  if(tail(address))return tail(ip);
  return privateIP(ip)&&!((ipv4(ip)^ipv4(address))&ipv4(netmask));
}

const states=['running','paused','done','failed','stop','idle','archive'];
const idleState=()=>({run:{status:'idle',agents:{},events:[]},phase:''});
const clean=s=>String(s).replace(/https?:\/\/\S+|(?:[A-Za-z]:[\\/]|\/)[^\s]+|[\w.+-]+@[\w.-]+|(?:bearer|password|secret|token|api[_-]?key|密钥|密码)\s*[:=]?\s*\S+|[\w-]{28,}/gi,'…').slice(0,320);
export function phoneView(state,includeText=false,scrub=String){
  const {run,kind}=state;
  const status=states.includes(run.status)?run.status:'idle';
  const roster=new Map(Object.entries(run.agents).map(([key,a],i)=>[key,{
    id:key==='/root'?'Lead':/^[MH]\d+$/.test(key.split('/').at(-1))?key.split('/').at(-1):'A'+(i+1),
    name:['codex','deepseek','antigravity','workbuddy','claude','kimi','opencode','local'].includes(a.name)?a.name:'Agent',status:'idle'
  }]));
  const messages=[];
  for(const e of run.events){
    const agent=roster.get(e.who);
    if(!agent)continue;
    if(states.includes(e.kind))agent.status=e.kind;
    if(['start','resume','progress','reassign'].includes(e.kind))agent.status='running';
    if(e.kind!=='message'&&e.kind!=='broadcast')continue;
    // Never forward native chat, task instructions or code. Only explicitly
    // opted-in, addressed workspace discussion messages have a visible body.
    const visible=includeText&&!kind&&e.kind==='message'&&e.source==='visible'&&e.messageId&&typeof e.text==='string';
    messages.push({from:agent.id,to:roster.get(e.to)?.id||'Team',t:Number(e.t)||0,
      visible:!!visible,text:visible?clean(scrub(e.text,320)):describe(e,kind==='code')});
  }
  const agents=[...roster.values()];
  for(const a of agents)if(status!=='running'&&['idle','running'].includes(a.status))a.status=status;
  const checks=(state.checks||[]).at(-1);
  const phase=['plan','work','test','review','decision','summary','done'].includes(state.phase)?state.phase:'';
  const lastFailed=status==='failed'?run.events.findLast(e=>e.kind==='failed'):null;
  const failure=status==='failed'?(lastFailed?.rejection&&/^M[1-8]$/.test(lastFailed.rejection.member)&&typeof lastFailed.rejection.code==='string'
    ?lastFailed.rejection.member+' 交付拒收 · '+lastFailed.rejection.code
    :safeFailure(lastFailed?.text)||safeFailure(run.result)||''):'';
  return {status,phase,...(failure?{failure}:{}),agents,messages:messages.slice(-60),total:messages.length,
    tested:checks?checks.test?.passed===true:null,approved:typeof checks?.review?.approved==='boolean'?checks.review.approved:null};
}

export function sharing(read,scrub,{interfaces=lan,allowed=sameNetwork,now=Date.now,tls,ephemeral,decide}={}){
  const allowEphemeral=ephemeral??(tls===undefined);
  const currentTls=()=>tls!==undefined?tls:configured();
  let active,opening=false;
  function stop(){
    const old=active;
    active=undefined;
    if(old){clearTimeout(old.pairTimer);clearTimeout(old.timer);old.server.close();old.server.closeAllConnections();}
  }
  const expired=share=>share.expires!==null&&now()>=share.expires;
  function info(){
    if(active&&(expired(active)||active.ticket&&now()>=active.pairBy))stop();
    const cfg=currentTls();
    const hasCert=!!(cfg.cert&&cfg.key);
    return {configured:hasCert||allowEphemeral,ephemeral:!hasCert&&allowEphemeral,interfaces:interfaces().map(({name,address})=>({name,address})),active:active&&{
      id:active.id||'',standby:!active.id,control:active.control,ephemeral:!!active.ephemeral,expires:active.expires,paired:!!active.session,qr:active.session?undefined:active.qr,address:active.address}};
  }
  async function start({id='',address,minutes,includeText,control=false}){
    const iface=interfaces().find(x=>x.address===address);
    const targetId=typeof id==='string'?id:'';
    const state=targetId?read(targetId):(read(undefined)||idleState());
    if(opening||active||!iface||![15,30,60,120,'unlimited'].includes(minutes)||!state)throw Error('请选择有效的批次和局域网地址，或先断开当前共享');
    const epoch=state?.run.guard?.epoch;
    if(typeof control!=='boolean'||control&&(!decide||!epoch||state.run.status!=='running'||![30,60,'unlimited'].includes(minutes)))throw Error('审批仅限运行中的受管批次，选择 30 分钟、60 分钟或无限制');
    const cfg=currentTls();
    const makeEphemeral=()=>generateEphemeralTls(address,minutes==='unlimited'?7*86400000:minutes*60000+300000,now());
    let credentialsForHost;
    if(cfg.cert&&cfg.key){
      try{credentialsForHost=credentials(address,cfg);}
      catch(e){
        if(!allowEphemeral)throw e;
        credentialsForHost=makeEphemeral();
      }
    }else{
      credentialsForHost=allowEphemeral?makeEphemeral():credentials(address,cfg);
    }
    opening=true;
    const key=()=>randomBytes(32).toString('base64url');
    const share={id:targetId,address,control,ephemeral:!!credentialsForHost.ephemeral,pairBy:now()+120000,expires:minutes==='unlimited'?null:now()+minutes*60000,ticket:key()};
    let host,cache,stamp;
    let server;
    try{server=share.server=createServer({...credentialsForHost,minVersion:'TLSv1.2',maxHeaderSize:4096},async(req,res)=>{
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
      function reply(status,body='',type='application/json'){
        res.writeHead(status,{'Content-Type':type+'; charset=utf-8'});res.end(body);
      }
      if(active!==share||expired(share)||(req.method!=='GET'&&!(control&&req.method==='POST'&&req.url==='/decision'))||req.headers.host!==host||
        !allowed(iface,req.socket.remoteAddress)||req.headers.origin&&req.headers.origin!=='https://'+host)return reply(403);
      if(req.url==='/')return reply(200,page,'text/html');
      if(req.url==='/phone.js')return reply(200,script,'text/javascript');
      const auth=req.headers.authorization;
      if(req.url==='/pair'&&now()<share.pairBy&&share.ticket&&auth==='Bearer '+share.ticket){
        clearTimeout(share.pairTimer);
        delete share.ticket;delete share.qr;
        share.session=key();
        return reply(200,JSON.stringify({session:share.session}));
      }
      if(!share.session||auth!=='Bearer '+share.session)return reply(403);
      if(req.method==='POST'){
        if(req.headers.origin!=='https://'+host||req.headers['content-type']!=='application/json')return reply(403);
        try{
          let body='';
          req.setEncoding('utf8');
          for await(const chunk of req){body+=chunk;if(body.length>4096)return reply(413);}
          const data=JSON.parse(body);
          if(active!==share||expired(share)||data.epoch!==epoch||read(targetId)?.run.guard?.epoch!==epoch)return reply(403);
          decide(targetId,data);
          cache=null;
          return reply(202,'{}');
        }catch{return reply(409);}
      }
      if(req.url!=='/snapshot')return reply(403);
      try{
        if(!cache||now()-stamp>=750){
          const state=targetId?read(targetId):(read(undefined)||idleState());
          if(!state)return reply(410);
          const g=state.run.guard;
          if(control&&g?.epoch!==epoch)return reply(410);
          const redact=x=>clean(scrub(x,320));
          const budget=g&&{used:g.used,limits:g.limits,partial:g.partial,reason:g.reason,waiting:g.pending.length};
          const decisions=control&&state.run.status==='running'?{epoch,pause:g.held?null:g.pause,
            pending:g.pending.map(q=>({...q,question:q.question.split('\n').map(redact).join('\n'),options:q.options?.map(redact),
              ...(Array.isArray(q.plan)?{plan:q.plan.map(m=>({...m,task:redact(m.task||'')}))}:{})}))}:undefined;
          cache=JSON.stringify({...phoneView(state,includeText===true,scrub),expires:share.expires,budget,decisions});
          stamp=now();
        }
        reply(200,cache);
      }catch{reply(503);}
    });
    }catch{opening=false;throw Error('HTTPS 证书或密钥不可用');}
    server.maxConnections=12;
    server.headersTimeout=5000;
    server.setTimeout(6000,s=>s.destroy());
    active=share;
    try{
      const {default:qrcode}=await import('qrcode-generator');
      if(active!==share)throw Error('共享已关闭');
      await new Promise((ok,fail)=>server.once('error',fail).listen(0,address,ok));
      if(active!==share){server.close();throw Error('共享已关闭');}
      host=credentialsForHost.host+':'+server.address().port;
      const qr=qrcode(0,'M');
      qr.addData('https://'+host+'/#'+share.ticket);
      qr.make();
      share.qr=qr.createDataURL(6);
      share.pairTimer=setTimeout(()=>{if(active===share&&share.ticket)stop();},120000).unref();
      if(share.expires!==null)share.timer=setTimeout(()=>{if(active===share)stop();},Math.max(0,share.expires-now())).unref();
      return info();
    }catch(e){if(active===share)stop();throw e;}
    finally{opening=false;}
  }
  return {info,start,stop,get enabled(){return !!active;}};
}
