import {clientEnvironment} from './local-model.mjs';
// Native client launcher. No server or task file must be prepared by hand.
import {spawn} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {mkdtemp,mkdir,writeFile,rm,readFile,rename,lstat} from 'node:fs/promises';
import {tmpdir,homedir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {binding} from './native.mjs';
import {providers,load} from './providers.mjs';
import {kimiHome} from './client-history.mjs';

export function connection(config){
  const {lead,root,scope,max,quiet,allowed}=config;
  const location=allowed?allowed.flatMap(path=>['--allow-dir',path]):['--root',root];
  const entry=config.unified?[fileURLToPath(new URL('../bin/hivantoji.mjs',import.meta.url)),'mcp']:
    [fileURLToPath(new URL('./native.mjs',import.meta.url))];
  // Some clients cache tool schemas by the exact command line across chats.
  const args=[...entry,lead,...(config.unified?['--schema','2.3.0']:[]),...(config.projects?['--projects']:[]),...location,
    '--max-members',String(max),...scope.flatMap(f=>['--scope',f]),...(quiet?['--no-open']:[])];
  return {command:realpathSync(process.execPath),args};
}
export function codexFlags({command,args}){
  const key=args[1]==='mcp'?'hivantoji':'workstation';
  return ['-c','mcp_servers.'+key+'.command='+JSON.stringify(command),
    '-c','mcp_servers.'+key+'.args='+JSON.stringify(args)];
}
export function deepseekPatch(conn){
  const [provider,model]=JSON.parse(process.env.SWARM_DSH_MODEL||'["deepseek-account","deepseek-flash"]');
  return [{id:'agent-default-model',config:{provider,model}},
    {insert:[{id:'mcp-hivantoji',name:'@deepseek-ai/dsh-mcp-client',
      config:{serverName:'hivantoji',transport:'stdio',...conn}}]}];
}
export function desktopPatch(text,conn){
  const start='# BEGIN hivantoji',end='# END hivantoji';
  const a=text.indexOf(start),b=text.indexOf(end);
  if((a===-1)!==(b===-1)||a>b||a!==text.lastIndexOf(start)||b!==text.lastIndexOf(end))
    throw Error('工作台配置标记有冲突');
  if(a>=0){
    const block=text.slice(a+start.length,b).trim();
    if(!/^- \{.*\}$/.test(block)||!block.includes('"mcp-hivantoji"'))throw Error('配置块已被手动修改');
    text=text.slice(0,a)+text.slice(b+end.length);
  }
  if(text.includes('mcp-hivantoji'))throw Error('已有手动配置，请检查同名插件');
  const rows=text.split(/\r?\n/).filter(l=>l.trim()&&!l.trim().startsWith('#'));
  if(rows.length===1&&rows[0].trim()==='[]')text=text.replace(/^\[\][ \t]*\r?$/m,'');
  else if(rows.length&&!rows[0].startsWith('- '))throw Error('仅支持标准的 DeepSeek YAML 列表配置');
  const entry=JSON.stringify(deepseekPatch(conn)[1]);
  return text.trimEnd()+'\n'+start+'\n- '+entry+'\n'+end+'\n';
}
async function registerDesktop(conn,install){
  const profile=join(process.env.DSH_HOME||join(homedir(),'.dsh'),'profiles','desktop');
  const path=join(profile,'cordis.patch.yml');
  if(!(await lstat(path)).isFile())throw Error('请先初始化桌面版配置');
  const original=await readFile(path,'utf8'),updated=desktopPatch(original,conn);
  if(install){
    const plugin=fileURLToPath(new URL('./dsh-workstation',import.meta.url));
    const manifest=JSON.parse(await readFile(join(profile,'package.json'),'utf8'));
    let linked=false;
    try{
      linked=manifest.dsh?.profile?.bundles?.includes('dsh-hivantoji')&&
        realpathSync.native(join(profile,'node_modules','dsh-hivantoji'))===realpathSync.native(plugin);
    }catch(e){if(e.code!=='ENOENT')throw e;}
    if(!linked)await install(plugin);
  }
  if(original===updated)return;
  const temp=path+'.'+randomUUID();
  await writeFile(temp+'.bak',original,{flag:'wx',mode:0o600});
  await writeFile(temp,updated,{flag:'wx',mode:0o600});
  if(await readFile(path,'utf8')!==original)throw Error('配置已变化，未覆盖');
  await rename(temp,path);
  console.log('已更新桌面版工作台绑定，原配置备份在 '+temp+'.bak');
}
function stdioPatch(text,conn,kimi){
  const name=kimi?'Kimi Code':'WorkBuddy';
  let data={};
  if(text&&text.trim()){
    data=JSON.parse(text.replace(/^\uFEFF/,''));
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error(name+' mcp.json 必须为 JSON 对象');
  }
  if('mcpServers' in data&&(!data.mcpServers||typeof data.mcpServers!=='object'||Array.isArray(data.mcpServers)))
    throw Error(name+' mcpServers 必须为 JSON 对象');
  const servers={...data.mcpServers};
  const previous=servers.hivantoji;
  if(kimi&&previous&&(!Array.isArray(previous.args)||previous.args[1]!=='mcp'||previous.args[2]!=='kimi'||
    !/(^|[\\/])hivantoji\.mjs$/.test(previous.args[0])))throw Error('Kimi Code 已有同名自定义服务，未覆盖');
  servers.hivantoji=kimi?{...previous,command:conn.command,args:conn.args,deferred:false}:
    {type:'stdio',command:conn.command,args:conn.args};
  return JSON.stringify({...data,mcpServers:servers},null,2)+'\n';
}
export const workbuddyPatch=(text,conn)=>stdioPatch(text,conn,false);
export const kimiPatch=(text,conn)=>stdioPatch(text,conn,true);
export const openCodePatch=conn=>({mcp:{servers:{hivantoji:{type:'local',command:[conn.command,...conn.args]}}}});
async function registerStdio(conn,kimi){
  const dir=kimi?kimiHome():process.env.WORKBUDDY_HOME||join(homedir(),'.workbuddy');
  const name=kimi?'Kimi Code':'WorkBuddy';
  await mkdir(dir,{recursive:true,mode:0o700});
  const path=join(dir,'mcp.json');
  let original;
  try{
    const info=await lstat(path);
    if(!info.isFile()||info.nlink!==1)throw Error(name+' mcp.json 不是常规文件');
    original=await readFile(path,'utf8');
  }catch(e){if(e.code!=='ENOENT')throw e;}
  const updated=stdioPatch(original,conn,kimi);
  if(original===updated)return;
  if(original===undefined){
    await writeFile(path,updated,{flag:'wx',mode:0o600});
    return;
  }
  const temp=path+'.'+randomUUID();
  if(original)await writeFile(temp+'.bak',original,{flag:'wx',mode:0o600});
  await writeFile(temp,updated,{flag:'wx',mode:0o600});
  if(await readFile(path,'utf8')!==original)throw Error('配置已变化，未覆盖');
  await rename(temp,path);
  console.log('已更新 '+name+' MCP 配置 · '+path+(original?'（备份在 '+temp+'.bak）':''));
}
// Claude Code rewrites this file while it runs. Only its own CLI edits it.
export const claudeConfig=()=>join(process.env.CLAUDE_CONFIG_DIR||homedir(),'.claude.json');
export function claudeEntry(text,conn){
  const data=text?.trim()?JSON.parse(text.replace(/^\uFEFF/,'')):{};
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Claude Code 配置必须为 JSON 对象');
  const previous=data.mcpServers?.hivantoji;
  if(!previous)return {};
  if(!Array.isArray(previous.args)||previous.args[1]!=='mcp'||previous.args[2]!=='claude'||
    !/(^|[\\/])hivantoji\.mjs$/.test(previous.args[0]))throw Error('Claude Code 已有同名自定义服务，未覆盖');
  return {previous,current:previous.command===conn.command&&JSON.stringify(previous.args)===JSON.stringify(conn.args)};
}
async function registerClaude(conn,run){
  const text=await readFile(claudeConfig(),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return '';});
  const {previous,current}=claudeEntry(text,conn);
  if(current)return console.log('Claude Code MCP 配置已是最新。');
  const env=Object.entries(previous?.env||{}).flatMap(([k,v])=>['-e',k+'='+v]);
  const add=({command,args})=>run(['mcp','add','--scope','user','hivantoji',...env,'--',command,...args]);
  if(previous)await run(['mcp','remove','--scope','user','hivantoji']);
  try{await add(conn);}
  catch(e){
    if(previous)await add(previous);
    throw e;
  }
  console.log('请重新打开 Claude Code 会话以加载 Hivantoji MCP 服务。');
}
export async function launch(args){
  const print=args.includes('--config'),register=args.includes('--register');
  const flags=args.filter(a=>!['--config','--register'].includes(a));
  if((register||print)&&!flags.some(a=>/^--(?:root|allow-dir|projects)(=|$)/.test(a)))
    flags.push('--projects');
  const config=binding(flags);
  config.unified=true;
  const {root,lead}=config;
  const conn=connection(config);
  if(print||register)conn.args.push('--registered');
  if(print){
    const output=lead==='deepseek'?deepseekPatch(conn).slice(1):lead==='kimi'?JSON.parse(kimiPatch('',conn)):
      lead==='opencode'?openCodePatch(conn):{mcpServers:{hivantoji:conn}};
    console.log(JSON.stringify(output,null,2));
    return;
  }
  const {gitBase}=await load('workspace');
  if(!config.allowed&&!await gitBase(root,true))throw Error('请在已有提交的 Git 根目录启动');
  if(config.allowed&&!register)throw Error('--allow-dir 用于注册，临时运行请用 --root');
  const client=(await providers()).client(lead);
  if((lead==='workbuddy'||lead==='kimi')&&register){
    if(!client?.available&&!(lead==='workbuddy'&&client?.desktop))throw Error('客户端不可用 · '+lead);
    await registerStdio(conn,lead==='kimi');
    console.log('请重启 '+(lead==='kimi'?'Kimi Code':'WorkBuddy')+' 以加载 Hivantoji MCP 服务。');
    return;
  }
  if(!client?.available)throw Error('客户端不可用 · '+lead);
  const run=(argv,env=process.env)=>new Promise((ok,fail)=>{
    const clientEnv=clientEnvironment(env);
    const child=spawn(client.command,argv,{cwd:root,env:clientEnv,stdio:'inherit',shell:false});
    child.once('error',fail).once('exit',code=>code===0?ok():fail(Error('客户端退出 · '+code)));
  });
  if(lead==='codex')return run(register?['mcp','add','hivantoji','--',conn.command,...conn.args]:codexFlags(conn));
  if(lead==='claude'){
    if(client.kind!=='claude')throw Error('自定义 Claude 智能体不支持注册，请移除同名配置');
    if(register)return registerClaude(conn,argv=>run([...client.args,...argv]));
    return run([...client.args,'--mcp-config',JSON.stringify({mcpServers:{hivantoji:conn}})]);
  }
  if(lead==='kimi'||lead==='opencode'){
    const argv=client.args.at(-1)==='acp'?client.args.slice(0,-1):client.args;
    if(lead==='opencode'){
      if(register)return run([...argv,'mcp','add','--global','hivantoji','--',conn.command,...conn.args]);
      return run(argv,{...process.env,OPENCODE_CONFIG_CONTENT:JSON.stringify(openCodePatch(conn))});
    }
    // Kimi Code 2.x has no invocation-scoped MCP flag. Launch in the selected
    // root with the registered server, never edit the user's profile implicitly.
    const file=join(kimiHome(),'mcp.json');
    const text=await readFile(file,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return '{}';});
    if(!JSON.parse(text.replace(/^\uFEFF/,'')).mcpServers?.hivantoji)
      throw Error('请先运行 hivantoji init --client kimi 注册 Kimi Code');
    return run(argv);
  }
  if(lead==='antigravity'){
    if(!register)return run([]);
    return run(['mcp','add','hivantoji','--',conn.command,...conn.args]);
  }
  if(lead==='workbuddy'){
    const dir=await mkdtemp(join(tmpdir(),'swarm-wb-'));
    try{
      const mcpFile=join(dir,'mcp.json');
      await writeFile(mcpFile,workbuddyPatch('',conn),{mode:0o600});
      await run([...client.args.filter(a=>a!=='--acp'),'--mcp-config',mcpFile]);
    }finally{await rm(dir,{recursive:true,force:true});}
    return;
  }
  const dshEnv=client.electronNode?{...process.env,ELECTRON_RUN_AS_NODE:'1'}:process.env;
  if(register){
    await registerDesktop(conn,config.quiet?null:plugin=>
      run([...client.args.slice(0,-1),'plugin','--profile','desktop','add','link:'+plugin],dshEnv));
    console.log('请完全退出并重新打开 DeepSeek Harness 以加载桌面插件。');
    return;
  }
  const dir=await mkdtemp(join(tmpdir(),'swarm-dsh-'));
  try{
    const path=join(dir,'session.yml');
    await writeFile(path,JSON.stringify(deepseekPatch(conn)),{mode:0o600});
    await run([...client.args.slice(0,-1),'web','--patch',path],dshEnv);
  }finally{await rm(dir,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  await launch(process.argv.slice(2));
