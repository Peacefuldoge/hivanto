import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as sleep} from 'node:timers/promises';
import {postDecision} from '../host/guard.mjs';

// The execution guard can append a decision hint after the JSON payload.
export function codeRequest(prompt) {
  return JSON.parse(prompt.split('\n').findLast(line => line.startsWith('{')));
}

// Exercise the same confirmation boundary as the panel, including the
// scheduler's asynchronous consumption of the decision from its inbox.
export async function approveFixturePlan(api, file, id) {
  const waiting = await api.status({waitSeconds:15});
  assert.equal(waiting.id, id);
  assert.equal(waiting.status, 'running', waiting.result);
  assert.equal(waiting.execution.pending, 1);
  const db = new DatabaseSync(file, {readOnly:true});
  let state;
  try {
    state = JSON.parse(db.prepare('SELECT data FROM tasks WHERE id=?').get(id).data);
  } finally {
    db.close();
  }
  const {run} = state;
  const request = run.guard.pending[0];
  assert.equal(run.guard.decisions, true);
  assert.equal(request.member, 'lead');
  assert.deepEqual(request.plan.map(item => item.id), Object.keys(state.jobs));
  assert.equal(state.commits.length, 0);
  postDecision(file,run,{epoch:run.guard.epoch,request:request.id,action:'continue'});
  const deadline = Date.now()+10000;
  while ((await api.status()).execution.pending) {
    assert.ok(Date.now()<deadline, 'fixture scheduler did not consume plan approval');
    await sleep(40);
  }
}
