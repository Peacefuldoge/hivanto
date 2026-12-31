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
export function workbuddyPatch(text,conn){
  let data={};
  if(text&&text.trim()){
    data=JSON.parse(text.replace(/^\uFEFF/,''));
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('WorkBuddy mcp.json 必须为 JSON 对象');
  }
  const servers=data.mcpServers&&typeof data.mcpServers==='object'&&!Array.isArray(data.mcpServers)?{...data.mcpServers}:{};
  servers.hivantoji={type:'stdio',command:conn.command,args:conn.args};
  return JSON.stringify({...data,mcpServers:servers},null,2)+'\n';
}
async function registerWorkBuddy(conn){
  const dir=process.env.WORKBUDDY_HOME||join(homedir(),'.workbuddy');
  await mkdir(dir,{recursive:true,mode:0o700});
  const path=join(dir,'mcp.json');
  let original='';
  try{
    if(!(await lstat(path)).isFile())throw Error('WorkBuddy mcp.json 不是常规文件');
    original=await readFile(path,'utf8');
  }catch(e){if(e.code!=='ENOENT')throw e;}
  const updated=workbuddyPatch(original,conn);
  if(original===updated)return;
  const temp=path+'.'+randomUUID();
  if(original)await writeFile(temp+'.bak',original,{flag:'wx',mode:0o600});
  await writeFile(temp,updated,{flag:'wx',mode:0o600});
  await rename(temp,path);
  console.log('已更新 WorkBuddy MCP 配置：'+path+(original?'（备份在 '+temp+'.bak）':''));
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
    console.log(JSON.stringify(lead==='deepseek'?deepseekPatch(conn).slice(1):{mcpServers:{hivantoji:conn}},null,2));
    return;
  }
  const {gitBase}=await load('workspace');
  if(!config.allowed&&!await gitBase(root,true))throw Error('请在已有提交的 Git 根目录启动');
  if(config.allowed&&!register)throw Error('--allow-dir 用于注册，临时运行请用 --root');
  const client=(await providers()).client(lead);
  if(lead==='workbuddy'&&register){
    if(!client?.available&&!client?.desktop)throw Error('客户端不可用 · '+lead);
    await registerWorkBuddy(conn);
    console.log('请重启 WorkBuddy 以加载 Hivantoji MCP 服务。');
    return;
  }
  if(!client?.available)throw Error('客户端不可用 · '+lead);
  const run=(argv,env=process.env)=>new Promise((ok,fail)=>{
    const child=spawn(client.command,argv,{cwd:root,env,stdio:'inherit',shell:false});
    child.once('error',fail).once('exit',code=>code===0?ok():fail(Error('客户端退出 · '+code)));
  });
  if(lead==='codex')return run(register?['mcp','add','hivantoji','--',conn.command,...conn.args]:codexFlags(conn));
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
