import {after} from 'node:test';
import {rm} from 'node:fs/promises';
import {mkdtempSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Load before the host and bridge so tests never use the user's worktree store.
const previous=process.env.HIVANTOJI_HOME;
const home=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-home-')));
process.env.HIVANTOJI_HOME=home;
after(async()=>{
  // Let pending Watch startup IPC settle and release Windows SQLite handles.
  await rm(home,{recursive:true,force:true,maxRetries:7});
  if(previous===undefined)delete process.env.HIVANTOJI_HOME;
  else process.env.HIVANTOJI_HOME=previous;
});
