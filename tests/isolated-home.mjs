import {after} from 'node:test';
import {rm} from 'node:fs/promises';
import {mkdtempSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Load before the host and bridge so tests never use the user's worktree store.
const previous=process.env.HIVANTO_HOME;
const home=realpathSync.native(mkdtempSync(join(tmpdir(),'hivanto-home-')));
process.env.HIVANTO_HOME=home;
after(async()=>{
  // Let pending Watch startup IPC settle and release Windows SQLite handles.
  await rm(home,{recursive:true,force:true,maxRetries:7});
  if(previous===undefined)delete process.env.HIVANTO_HOME;
  else process.env.HIVANTO_HOME=previous;
});
