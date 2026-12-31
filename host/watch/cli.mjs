import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {realpathSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {desktopHistory,readTask} from '../desktop-history.mjs';
import {control,list,webhook} from './service.mjs';
import {setup,channelId,enqueue,drain,delivery} from './notify.mjs';

export async function command([action,...args]){
  const {values:v}=parseArgs({args,options:{root:{type:'string'},run:{type:'string'},webhook:{type:'boolean'},alerts:{type:'string'}}});
  const root=realpathSync.native(v.root||process.cwd());
  const output=data=>console.log(JSON.stringify(data,null,2));
  if(action==='test'&&v.webhook){
    const db=new DatabaseSync(':memory:');
    try{
      const config=webhook();
      setup(db);
      enqueue(db,{runId:'test',id:randomUUID(),at:Date.now(),code:'test',channel:channelId(config)});
      await drain(db,config);
      if(delivery(db,'test')!=='accepted')throw Error('测试通知未被接收');
      return output({delivery:'accepted'});
    }finally{db.close();}
  }
  if(v.webhook&&action!=='start')throw Error('--webhook 只用于 start 或 test');
  if(action==='dot-install'){
    const {installDotSkill}=await import('../settings.mjs');
    installDotSkill();
    return output({installed:'hivantoji-watch-dot'});
  }
  if(!v.run&&action==='status')return output(list(root));
  if(!v.run)throw Error('请提供 --run UUID，使用 watch status 查看已订阅的批次');
  let file;
  if(action==='start'||action==='dot-enable'){
    const dir=fileURLToPath(new URL('../../.swarm-local/',import.meta.url));
    const local=resolve(process.env.SWARM_DB||join(dir,'tasks.sqlite'));
    file=readTask(local,root,v.run)?local:desktopHistory(dir,root).source(v.run);
    if(!file)throw Error('找不到本项目的运行记录');
  }
  output(await control(root,file,v.run,action,{notify:v.webhook,alerts:v.alerts}));
}
