const SECRET_RE = /https?:\/\/\S+|(?:[A-Za-z]:[\\/]|(?:^|[\s(])\/)[^\s"'`<>)]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:bearer|password|passwd|secret|token|api[_-]?key|密钥|密码)\s*[:=]?\s*\S+|[\w-]{28,}/gi;

export function redactOutcomeText(value, scrub = String, max = 600) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return '';
  const scrubbed = scrub(raw, Math.max(max * 2, 1200));
  return String(scrubbed)
    .replace(SECRET_RE, m => (m.startsWith(' ') || m.startsWith('(') ? m[0] + '…' : '…'))
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, max);
}

function firstLine(value, max = 140) {
  const clean = String(value || '').replace(/\r/g, '').trim();
  if (!clean) return '';
  const first = clean.split('\n').find(line => line.trim())?.trim() || '';
  const sentence = first.match(/^.+?[。！？.!?](?:\s|$)/)?.[0]?.trim() || first;
  return sentence.length > max ? sentence.slice(0, max - 1) + '…' : sentence;
}

function memberStatus(run, key) {
  const last = (run.events || []).findLast(e =>
    e.who === key && ['start', 'resume', 'done', 'failed', 'stop'].includes(e.kind)
  );
  if (last && ['done', 'failed', 'stop'].includes(last.kind)) return last.kind;
  if (run.status === 'done') return 'done';
  if (run.status === 'failed') return 'failed';
  if (run.status === 'stop') return 'stop';
  return last ? 'running' : 'ready';
}

export function buildOutcome(state, {raw = false, scrub = String} = {}) {
  if (!state?.run) return null;
  const {run, kind} = state;
  const fmt = (text, max) => {
    const s = typeof text === 'string' ? text.trim() : '';
    if (!s) return '';
    return raw ? s.slice(0, max) : redactOutcomeText(s, scrub, max);
  };
  const goal = fmt(state.goal || '', 280);
  const result = fmt(run.result || '', 1200);
  const members = [];

  if (kind === 'code' && Array.isArray(run.graph) && run.graph.length) {
    for (const job of run.graph) {
      const key = '/root/' + job.id;
      const role = run.agents?.[key]?.role || job.id;
      const status = memberStatus(run, key);
      const commits = (state.commits || []).filter(c => c.id === job.id).length;
      const base = firstLine(fmt(job.task || '', 200), 120);
      const suffix = commits ? `（${commits} 次提交）` : status === 'done' ? '（已完成）' : '';
      members.push({
        id: job.id,
        role,
        status,
        summary: base ? base + suffix : (commits ? `完成 ${commits} 次提交` : '已参与任务协作')
      });
    }
  } else {
    const entries = Object.entries(run.agents || {});
    const workers = entries.filter(([k]) => k !== '/root');
    const targets = workers.length ? workers : entries;
    for (const [key, agent] of targets) {
      const id = key === '/root' ? 'lead' : key.split('/').pop();
      const role = agent?.role || id;
      const status = memberStatus(run, key);
      const source = id === 'lead'
        ? (run.result || state.goal || '')
        : (state.reports?.[id] || state.jobs?.[id] || '');
      const summary = firstLine(fmt(source, 240), 140) ||
        (agent?.native
          ? (status === 'done' ? '原生子智能体已完成协作' : '原生子智能体协作中')
          : (status === 'done' ? '已完成本轮协作' : '协作处理中'));
      members.push({id, role, status, summary});
    }
  }

  let artifacts;
  if (kind === 'code' && Array.isArray(run.graph)) {
    const files = [...new Set(run.graph.flatMap(j => Array.isArray(j.files) ? j.files : []).filter(f => typeof f === 'string' && f.trim()))];
    artifacts = {
      kind: 'files',
      items: files.slice(0, 24).map(f => raw ? f : redactOutcomeText(f, scrub, 160))
    };
  } else if (Array.isArray(state.deliverables) && state.deliverables.length) {
    artifacts = {
      kind: 'deliverables',
      items: state.deliverables.slice(0, 24).map(f => raw ? String(f) : redactOutcomeText(String(f), scrub, 160))
    };
  } else {
    artifacts = {kind: 'readonly', items: []};
  }

  return {
    id: run.id,
    redacted: !raw,
    goal,
    members,
    artifacts,
    result
  };
}
