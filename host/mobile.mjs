import {createServer} from 'node:http';
import {networkInterfaces} from 'node:os';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isIPv4} from 'node:net';
import {describe} from './progress.mjs';

const page=readFileSync(new URL('./phone.html',import.meta.url));
const script=readFileSync(new URL('./phone.js',import.meta.url));
const privateIP=ip=>isIPv4(ip)&&/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(ip);
const ipv4=ip=>ip.split('.').reduce((n,p)=>n<<8|Number(p),0);
export function lan(){
  return Object.entries(networkInterfaces()).flatMap(([name,list])=>list
    .filter(x=>!x.internal&&privateIP(x.address)&&isIPv4(x.netmask)&&ipv4(x.netmask))
    .map(({address,netmask})=>({name,address,netmask})));
}
export function sameNetwork({address,netmask},ip){
  return privateIP(ip)&&!((ipv4(ip)^ipv4(address))&ipv4(netmask));
}

const states=['running','paused','done','failed','stop','idle'];
const clean=s=>String(s).replace(/https?:\/\/\S+|(?:[A-Za-z]:[\\/]|\/)[^\s]+|[\w.+-]+@[\w.-]+|(?:bearer|password|secret|token|api[_-]?key|密钥|密码)\s*[:=]?\s*\S+|[\w-]{28,}/gi,'…').slice(0,320);
export function phoneView(state,includeText=false,scrub=String){
  const {run,kind}=state;
  const status=states.includes(run.status)?run.status:'idle';
  const roster=new Map(Object.entries(run.agents).map(([key,a],i)=>[key,{
    id:key==='/root'?'Lead':/^[MH]\d+$/.test(key.split('/').at(-1))?key.split('/').at(-1):'A'+(i+1),
    name:['codex','deepseek','antigravity','local'].includes(a.name)?a.name:'Agent',status:'idle'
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
  return {status,phase,agents,messages:messages.slice(-60),total:messages.length,
    tested:checks?checks.test?.passed===true:null,approved:typeof checks?.review?.approved==='boolean'?checks.review.approved:null};
}

export function sharing(read,scrub,{interfaces=lan,allowed=sameNetwork,now=Date.now}={}){
  let active,opening=false;
  function stop(){
    const old=active;
    active=undefined;
    if(old){clearTimeout(old.timer);old.server.close();old.server.closeAllConnections();}
  }
  const expired=share=>share.expires!==null&&now()>=share.expires;
  function info(){
    if(active&&expired(active))stop();
    return {interfaces:interfaces().map(({name,address})=>({name,address})),active:active&&{
      id:active.id,expires:active.expires,paired:!!active.session,qr:active.session?undefined:active.qr,address:active.address}};
  }
  async function start({id,address,minutes,includeText}){
    const iface=interfaces().find(x=>x.address===address);
    if(opening||active||!iface||![15,30,60,120,'unlimited'].includes(minutes)||!read(id))throw Error('请选择有效的批次和局域网地址，或先断开当前共享');
    opening=true;
    const key=()=>randomBytes(32).toString('base64url');
    const share={id,address,expires:minutes==='unlimited'?null:now()+minutes*60000,ticket:key()};
    let host,cache,stamp;
    const server=share.server=createServer({maxHeaderSize:4096},(req,res)=>{
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
      function reply(status,body='',type='application/json'){
        res.writeHead(status,{'Content-Type':type+'; charset=utf-8'});res.end(body);
      }
      if(active!==share||expired(share)||req.method!=='GET'||req.headers.host!==host||
        !allowed(iface,req.socket.remoteAddress)||req.headers.origin&&req.headers.origin!=='http://'+host)return reply(403);
      if(req.url==='/')return reply(200,page,'text/html');
      if(req.url==='/phone.js')return reply(200,script,'text/javascript');
      const auth=req.headers.authorization;
      if(req.url==='/pair'&&share.ticket&&auth==='Bearer '+share.ticket){
        delete share.ticket;delete share.qr;
        share.session=key();
        return reply(200,JSON.stringify({session:share.session}));
      }
      if(req.url!=='/snapshot'||!share.session||auth!=='Bearer '+share.session)return reply(403);
      try{
        if(!cache||now()-stamp>=750){
          const state=read(id);
          if(!state)return reply(410);
          cache=JSON.stringify({...phoneView(state,includeText===true,scrub),expires:share.expires});
          stamp=now();
        }
        reply(200,cache);
      }catch{reply(503);}
    });
    server.maxConnections=12;
    server.headersTimeout=5000;
    server.setTimeout(6000,s=>s.destroy());
    active=share;
    try{
      const {default:qrcode}=await import('qrcode-generator');
      if(active!==share)throw Error('共享已关闭');
      await new Promise((ok,fail)=>server.once('error',fail).listen(0,address,ok));
      if(active!==share){server.close();throw Error('共享已关闭');}
      host=address+':'+server.address().port;
      const qr=qrcode(0,'M');
      qr.addData('http://'+host+'/#'+share.ticket);
      qr.make();
      share.qr=qr.createDataURL(6);
      if(share.expires!==null)share.timer=setTimeout(()=>{if(active===share)stop();},Math.max(0,share.expires-now())).unref();
      return info();
    }catch(e){if(active===share)stop();throw e;}
    finally{opening=false;}
  }
  return {info,start,stop,get enabled(){return !!active;}};
}
