#!/usr/bin/env node
import {fileURLToPath} from 'node:url';
import {readFileSync,realpathSync} from 'node:fs';
import {parseArgs} from 'node:util';

const [command='help',...args]=process.argv.slice(2);
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;
const help=`Hivantoji ${version}
  setup [--root DIR] [--repair] [--dry-run]   Discover clients, install dependencies and register
  space location [DIR | reset]         Default parent for new free workspaces
  space new [NAME] | create [NAME] | list | show ID | open ID
  space outputs ID                      List workspace deliveries
  space bind ID DIR | auto ID | free ID | rename ID NAME | archive ID | restore ID
  space import ID DIR FILE... --confirm
  space promote ID NEW_DIR [FILE...] [--all] [--git [--commit]] --confirm
  space export ID NEW_DIR FILE... --confirm
  project new | open DIR | import DIR   Open and authorize a workspace
  project list | remove DIR             Recent projects and access
  project init-git DIR --confirm        Initialize an authorized folder without staging files
  init [--client codex|deepseek|antigravity|workbuddy|claude|kimi|opencode] [--allow-dir DIR] [--scope DIR]
       [--max-members 1..8] [--no-open | --open] [--dry-run]
  config                      Show shared desktop settings
  watch start|status|incidents|mute|unmute|stop|test [--root DIR] [--run UUID] [--webhook]
  watch alerts --run UUID --alerts all|important|completion
  init --add-client CLIENT   Register an additional client and refresh managed wake skills
  watch dot-install           Install the local read-only Dot skill
  watch dot-enable|dot-disable --run UUID [--root DIR]
  watch dot-read --feed ID    Read only an explicitly shared summary
  doctor                      Check dependencies and provider discovery
  check-update [--json]       Check the latest stable GitHub release
  update [--json]             Fast-forward a clean official main installation
  update --auto on|off        Check on desktop launch and install when idle
  start [--root DIR] [--lead CLIENT]   Project Workspace in the foreground
  start --open [--root DIR] [--run UUID [--view delivery]]   Open or reuse a background Project Workspace
  hub [--open] [--app] [--project ID]  Unified Workspace Hub (alias: workspace-hub)
  hub status|stop                      Inspect or stop the background Unified Workspace Hub
  workspace status|stop [--root DIR]   Inspect or stop this project's idle background workspace
  worktrees [--root DIR] [--format json|tsv]   Inspect Git worktrees
  worktrees managed [--root DIR]               List managed worktrees, including removed ones
  worktrees clean [--root DIR] [--id ID] [--dry-run]  Remove clean inactive worktrees, keep branches
  worktrees restore ID [--root DIR]            Recreate a removed worktree from its branch
  chat CLIENT [--root DIR]    Launch a client session
  mcp CLIENT [--root DIR]     Combined swarm_* and bridge_* MCP server
  Desktop modes               solo, native, homogeneous, federated (per conversation)
  code --apply PLAN DIR       Run a code project, or --resume ID
  bridge COMMAND ...          Original Bridge CLI (doctor, serve, demo, run, mcp)
  preview CLIENT --root DIR   Inspect an existing native run`;

async function worktrees(){
  const action=args[0];
  if(!['managed','clean','restore'].includes(action))
    return (await import('../host/inventory.mjs')).listWorktrees(args);
  const options={root:{type:'string'}};
  if(action==='clean')Object.assign(options,{id:{type:'string'},'dry-run':{type:'boolean'}});
  const {values,positionals}=parseArgs({args:args.slice(1),options,allowPositionals:action==='restore'});
  const id=action==='restore'?positionals[0]:values.id;
  if((action==='restore'&&positionals.length!==1)||(id!==undefined&&!/^[a-f0-9]{12}$/.test(id)))
    throw Error('工作树编号应为 12 位小写十六进制字符');
  const root=realpathSync.native(values.root??process.cwd());
  const {managedWorktrees,cleanWorktrees,restoreWorktree}=await import('../bridge/src/workspace.js');
  let result;
  if(action==='managed')result=await managedWorktrees(root);
  else if(action==='clean')result=await cleanWorktrees(root,{id,dryRun:values['dry-run']===true});
  else result=await restoreWorktree(root,id);
  console.log(JSON.stringify(result,null,2));
}

async function main(){
  if(['help','--help','-h'].includes(command))return console.log(help);
  if(['-v','--version'].includes(command))return console.log(version);
  if(command==='watch'&&args[0]==='dot-read'){
    if(args.length!==3||args[1]!=='--feed')throw Error('watch dot-read --feed ID');
    const {readLocal}=await import('../host/watch/dot.mjs');
    console.log(JSON.stringify(readLocal(args[2])));
    return;
  }
  if(command==='update'||command==='check-update')
    return (await import('../host/update.mjs')).updateCommand(command,args);
  if(['space','project','start','chat','init','mcp','bridge','code','preview'].includes(command)&&
    !(command==='init'&&args.includes('--dry-run'))){
    const {autoUpdate,holdInstallation}=await import('../host/update.mjs');
    if(!import.meta.url.includes('?updated')&&['start','chat','init'].includes(command)){
      const result=await autoUpdate();
      if(result?.updated){
        console.error('Hivantoji · 已自动升级到 '+result.current+'，请在工作台查看注册状态。');
        return import('./hivantoji.mjs?updated');
      }
    }
    if(command==='mcp'&&args.includes('--registered'))
      (await import('../host/desktop-lease.mjs')).beginStartup();
    else process.once('exit',holdInstallation());
  }
  const {loadSettings,configure,doctor}=await import('../host/settings.mjs');
  // An inherited v0.x Workstation override must not select a second Bridge
  // installation with an incompatible MCP surface.
  process.env.SWARM_BRIDGE_HOME=fileURLToPath(new URL('../bridge',import.meta.url));
  const config=loadSettings();
  if(command==='space')return console.log(JSON.stringify(await (await import('../host/spaces.mjs')).manageSpace(args)));
  if(command==='project')return console.log(JSON.stringify(await (await import('../host/projects.mjs')).manageProject(args)));
  if(command==='setup')return (await import('../host/setup.mjs')).setup(config,args,version);
  if(command==='init')return configure(config,args);
  if(command==='doctor')return doctor(config,version);
  if(command==='config')return console.log(JSON.stringify(config,null,2));
  if(command==='workspace'||(command==='start'&&args.includes('--open')))
    return (await import('../host/workspace-launch.mjs')).workspaceCommand(args);
  if(command==='hub'||command==='workspace-hub')
    return (await import('../host/workspace-launch.mjs')).hubCommand(args);
  if(command==='watch')return (await import('../host/watch/cli.mjs')).command(args);
  if(command==='worktrees')return worktrees();
  if(command==='chat')return (await import('../host/chat.mjs')).launch(args);
  const commands=new Map([
    ['mcp','../host/native.mjs'],['code','../host/code.mjs'],['start','../host/server.mjs'],
    ['preview','../host/preview.mjs'],['bridge','../bridge/bin/bridge.js']
  ]);
  if(!commands.has(command))throw Error(help);
  if(command==='mcp')args.push('--unified');
  if(command==='bridge'&&process.env.SWARM_BRIDGE_CONFIG&&!args.some(a=>/^--config(=|$)/.test(a)))
    args.push('--config',process.env.SWARM_BRIDGE_CONFIG);
  // Preserve the original CLI's argv and stdio (including signal handling).
  const entry=new URL(commands.get(command),import.meta.url);
  process.argv=[process.execPath,fileURLToPath(entry),...args];
  await import(entry.href);
}
main().catch(error=>{
  console.error('Hivantoji · '+error.message);
  process.exitCode=1;
});
