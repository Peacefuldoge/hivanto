import { createInterface } from 'node:readline';
let n = 0;
const threadId = 'current';
const send = msg => console.log(JSON.stringify(msg));
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method } = JSON.parse(line);
  if (method === 'initialize') send({ id, result: {} });
  if (method === 'thread/start') send({ id, result: { thread: { id: threadId } } });
  if (method !== 'turn/start') continue;
  const turn = { id: String(++n), status: 'completed' };
  const notify = (method, params) => send({ method, params: { threadId, turnId: turn.id, ...params } });
  send({ id, result: { turn } });
  notify('turn/started', { turn });
  const tokenUsage = {
    total: { inputTokens: 100*n, outputTokens: 10*n, cachedInputTokens: 85*n, reasoningOutputTokens: 5*n,
      totalTokens: 110*n },
    last: { totalTokens: 110 }, modelContextWindow: 512
  };
  for (let i = 0; i < 2; i++) notify('thread/tokenUsage/updated', { tokenUsage });
  notify('thread/tokenUsage/updated', { threadId: 'foreign', tokenUsage: { total: { totalTokens: 5000 } } });
  notify('item/completed', { item: { type: 'agentMessage', text: 'OK' } });
  notify('turn/completed', { turn });
}
