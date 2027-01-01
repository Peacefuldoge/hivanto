import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,realpathSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {manageProject,projectList} from '../host/projects.mjs';
import {changeSpace,ensureSpace} from '../host/spaces.mjs';
import {
  addGroupMember,
  buildAutoMergedProjects,
  confirmSuggestion,
  createGroup,
  deleteGroup,
  detectGroupSuggestions,
  getGroup,
  gitCommonDir,
  listGroups,
  sidebarGroups,
  normalizeGitRemote,
  recordSpaceImport,
  removeGroupMember,
  renameGroup,
  resolveProjectGroups,
  resolveProjectIdentity,
} from '../host/project-groups.mjs';

const noopOpen=async()=>({});

function makeDir(base,name){
  const dir=join(base,name);
  mkdirSync(dir,{recursive:true});
  return realpathSync.native(dir);
}

function git(cwd,...args){
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
  return execFileSync('git',[
    '-c','core.hooksPath=',
    '-c','commit.gpgSign=false',
    '-c','user.name=Fixture',
    '-c','user.email=fixture@example.invalid',
    ...args,
  ],{cwd,env,windowsHide:true,encoding:'utf8',stdio:'pipe'}).trim();
}

function initGitRepo(dir){
  git(dir,'init','-q','-b','main');
  writeFileSync(join(dir,'README.md'),'# fixture\n');
  git(dir,'add','README.md');
  git(dir,'commit','-qm','initial');
  return dir;
}

test('Tier 1: deterministic auto-merge by realpath, git-common-dir worktrees, and bound free space',async t=>{
  const base=makeDir(process.env.HIVANTOJI_HOME,'tier1-case');
  const mainRepo=initGitRepo(makeDir(base,'repo-main'));
  const wtDir=join(base,'repo-wt');
  git(mainRepo,'worktree','add','-q','-b','feat-wt',wtDir);
  const wtRoot=realpathSync.native(wtDir);
  const otherFolder=makeDir(base,'standalone-docs');

  await manageProject(['open',mainRepo],noopOpen);
  await manageProject(['open',wtRoot],noopOpen);
  await manageProject(['open',otherFolder],noopOpen);

  const boundSpace=ensureSpace(null,'Bound Notes');
  changeSpace(boundSpace.id,'bind',wtRoot);
  const unboundSpace=ensureSpace(null,'Unbound Scratch');

  t.after(async()=>{
    await manageProject(['remove',mainRepo],noopOpen);
    await manageProject(['remove',wtRoot],noopOpen);
    await manageProject(['remove',otherFolder],noopOpen);
  });

  // Same physical directory across different casing on Windows resolves to same identity.
  const idA=resolveProjectIdentity(mainRepo);
  const idB=resolveProjectIdentity(process.platform==='win32'?mainRepo.toUpperCase():mainRepo);
  assert.equal(idA.pathKey,idB.pathKey);
  assert.equal(idA.projectId,idB.projectId);

  // Both worktrees share the same git common dir.
  assert.ok(gitCommonDir(mainRepo));
  assert.equal(gitCommonDir(mainRepo),gitCommonDir(wtRoot));

  const clusters=buildAutoMergedProjects();
  const repoCluster=clusters.find(c=>c.roots.includes(mainRepo));
  assert.ok(repoCluster,'mainRepo should be in a Tier 1 cluster');
  assert.equal(repoCluster.tier,1);
  assert.equal(repoCluster.primaryRoot,mainRepo);
  assert.ok(repoCluster.roots.includes(wtRoot),'worktree should auto-merge with main repo');
  assert.ok(repoCluster.mergeReasons.includes('git-common-dir'));
  assert.ok(repoCluster.mergeReasons.includes('bound-space'));
  assert.deepEqual(repoCluster.boundSpaces.map(s=>s.id),[boundSpace.id]);

  // Standalone folder stays separate, and unbound space is NOT auto-merged.
  const otherCluster=clusters.find(c=>c.roots.includes(otherFolder));
  assert.ok(otherCluster);
  assert.equal(otherCluster.roots.length,1);
  assert.equal(otherCluster.boundSpaces.length,0);
  assert.ok(!clusters.some(c=>c.boundSpaces.some(s=>s.id===unboundSpace.id)));
});

test('Tier 2: weak-signal suggestions (git remote, space import, .code-workspace, sibling prefix) require explicit confirmation',async t=>{
  const base=makeDir(process.env.HIVANTOJI_HOME,'tier2-case');

  // 1) Two separate clones with same Git remote URL (SSH vs HTTPS with credentials)
  const cloneA=initGitRepo(makeDir(base,'clone-alpha'));
  const cloneB=initGitRepo(makeDir(base,'clone-beta'));
  git(cloneA,'remote','add','origin','git@github.com:Hivanto/Core.git');
  git(cloneB,'remote','add','origin','https://user:secret@github.com/hivanto/core');
  assert.equal(
    normalizeGitRemote('git@github.com:Hivanto/Core.git'),
    normalizeGitRemote('https://user:secret@github.com/hivanto/core'),
  );

  // 2) Sibling prefix + .code-workspace
  const siblingParent=makeDir(base,'suite');
  const appWeb=makeDir(siblingParent,'acme-web');
  const appApi=makeDir(siblingParent,'acme-api');
  writeFileSync(join(siblingParent,'acme-stack.code-workspace'),`{
    // JSONC comment and trailing comma
    "folders": [
      { "path": "acme-web" },
      { "path": "acme-api" },
    ],
  }`);

  // 3) Space import history across two unrelated folders
  const impParent=makeDir(base,'imports');
  const projX=makeDir(impParent,'zeta');
  const projY=makeDir(impParent,'omega');

  for(const root of [cloneA,cloneB,appWeb,appApi,projX,projY]){
    await manageProject(['open',root],noopOpen);
  }
  const importSpace=ensureSpace(null,'Shared Research');
  recordSpaceImport(importSpace.id,projX);
  recordSpaceImport(importSpace.id,projY);

  t.after(async()=>{
    for(const g of listGroups())deleteGroup(g.id);
    for(const root of [cloneA,cloneB,appWeb,appApi,projX,projY]){
      await manageProject(['remove',root],noopOpen);
    }
  });

  const resolved=resolveProjectGroups();
  // Suggestions MUST NOT auto-create Tier 3 groups.
  assert.equal(resolved.tier3.length,0);
  assert.equal(listGroups().length,0);

  const suggestions=resolved.tier2;
  assert.ok(suggestions.every(s=>s.tier===2&&s.confirmed===false&&s.requiresConfirmation===true));

  const remoteSug=suggestions.find(s=>s.signals.some(sig=>sig.type==='git-remote'));
  assert.ok(remoteSug,'expected git-remote suggestion');
  assert.deepEqual(remoteSug.members.map(m=>m.key).sort(),[cloneA,cloneB].sort());

  const spaceSug=suggestions.find(s=>s.signals.some(sig=>sig.type==='space-import'));
  assert.ok(spaceSug,'expected space-import suggestion');
  assert.ok(spaceSug.members.some(m=>m.type==='space'&&m.key===importSpace.id));
  assert.ok(spaceSug.members.some(m=>m.type==='project'&&m.key===projX));
  assert.ok(spaceSug.members.some(m=>m.type==='project'&&m.key===projY));

  const stackSug=suggestions.find(s=>
    s.members.some(m=>m.key===appWeb)&&s.members.some(m=>m.key===appApi));
  assert.ok(stackSug,'expected code-workspace / sibling-prefix suggestion');
  const signalTypes=stackSug.signals.map(sig=>sig.type);
  assert.ok(signalTypes.includes('code-workspace'));
  assert.ok(signalTypes.includes('sibling-prefix'));

  // Explicit user confirmation converts suggestion into a Tier 3 manual group.
  const created=confirmSuggestion(remoteSug,'Core Clones');
  assert.equal(created.name,'Core Clones');
  assert.equal(created.tier,3);
  assert.equal(created.members.length,2);

  // Once confirmed, it no longer appears as a pending Tier 2 suggestion.
  const afterConfirm=detectGroupSuggestions();
  assert.ok(!afterConfirm.some(s=>s.signals.some(sig=>sig.type==='git-remote')));
});

test('Tier 3: manual group CRUD and security non-expansion of write grants',async t=>{
  const base=makeDir(process.env.HIVANTOJI_HOME,'tier3-case');
  const authA=makeDir(base,'auth-a');
  const authB=makeDir(base,'auth-b');
  const unauth=makeDir(base,'unauth-secret');

  await manageProject(['open',authA],noopOpen);
  await manageProject(['open',authB],noopOpen);
  const space=ensureSpace(null,'Group Scratch');

  t.after(async()=>{
    for(const g of listGroups())deleteGroup(g.id);
    await manageProject(['remove',authA],noopOpen);
    await manageProject(['remove',authB],noopOpen);
  });

  const grantsBefore=projectList();

  // Security: cannot add unauthorized directory or private space folder as a project member.
  assert.throws(()=>createGroup('Bad Group',[{type:'project',key:unauth}]),/授权/);
  assert.throws(()=>createGroup('Bad Space Path',[{type:'project',key:space.root}]),/授权/);
  assert.deepEqual(projectList(),grantsBefore,'failed group creation must not alter write grants');

  // Create
  const group=createGroup('Platform',[{type:'project',key:authA},{type:'space',key:space.id}]);
  assert.equal(group.name,'Platform');
  for(const groups of [sidebarGroups(authA),sidebarGroups(null,space.id)]){
    assert.deepEqual(groups.map(g=>({...g})),[{id:group.id,name:group.name}]);
  }
  assert.deepEqual(sidebarGroups(authB),[]);
  assert.equal(group.members.length,2);
  assert.deepEqual(projectList(),grantsBefore,'creating group must not expand write grants');

  // Rename
  const renamed=renameGroup(group.id,'Platform Core');
  assert.equal(renamed.name,'Platform Core');
  assert.throws(()=>renameGroup(group.id,''),/项目组名称/);

  // Add member (authorized succeeds, unauthorized rejected)
  assert.throws(()=>addGroupMember(group.id,{type:'project',key:unauth}),/授权/);
  const added=addGroupMember(group.id,{type:'project',key:authB});
  assert.equal(added.members.length,3);
  assert.deepEqual(projectList(),grantsBefore,'adding group member must not expand write grants');

  // Revoking a project's grant immediately removes it from hydrated group views without re-granting.
  await manageProject(['remove',authB],noopOpen);
  assert.ok(!projectList().includes(authB));
  const afterRevoke=getGroup(group.id);
  assert.ok(!afterRevoke.members.some(m=>m.key===authB),'revoked project must not appear in group');
  assert.ok(!projectList().includes(authB),'reading group must never re-grant revoked project');

  // Remove member
  const removed=removeGroupMember(group.id,{type:'space',key:space.id});
  assert.equal(removed.members.length,1);
  assert.equal(removed.members[0].key,authA);

  // Delete
  assert.deepEqual(deleteGroup(group.id),{deleted:true});
  assert.equal(getGroup(group.id),null);
  assert.deepEqual(deleteGroup(group.id),{deleted:false});
});
