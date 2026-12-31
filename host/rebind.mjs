// Invoked in a fresh process after the fast-forward, with no MCP stdio attached.
import {loadSettings,configure} from './settings.mjs';
import {holdInstallation} from './update.mjs';

const unlock=holdInstallation();
try{
  const previous=loadSettings();
  if(previous.clients?.length){
    if(!Array.isArray(previous.allowDirs)||!previous.scope?.length)throw Error('请先完成 Hivantoji 注册');
    await configure(previous,[],true);
  }
}finally{unlock();}
