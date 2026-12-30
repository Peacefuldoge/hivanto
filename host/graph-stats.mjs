export function graphDepth(nodes) {
  const tasks = new Map();
  let ready = [];
  for (const { id, dependsOn } of nodes) {
    const task = { remaining: dependsOn.length, dependents: [] };
    tasks.set(id, task);
    if (task.remaining === 0) ready.push(task);
  }

  for (const { id, dependsOn } of nodes) {
    for (const parent of dependsOn) {
      tasks.get(parent).dependents.push(tasks.get(id));
    }
  }

  // Each round unlocks tasks whose longest upstream chain just finished.
  let depth = 0;
  while (ready.length) {
    const next = [];
    for (const task of ready) {
      for (const child of task.dependents) {
        child.remaining -= 1;
        if (child.remaining === 0) next.push(child);
      }
    }
    ready = next;
    depth += 1;
  }
  return depth;
}

export function countRoots(nodes) {
  let count = 0;
  for (const { dependsOn } of nodes) {
    if (dependsOn.length === 0) count++;
  }
  return count;
}

/**
 * Count tasks directly depended on by at least two distinct tasks.
 *
 * @param {Array<{id: string, dependsOn: string[]}>} nodes
 * @returns {number}
 */
export function countFanOut(nodes) {
  const dependentsByUpstream = new Map();

  for (const node of nodes) {
    const upstreamIds = new Set(node.dependsOn);
    for (const upstreamId of upstreamIds) {
      let dependents = dependentsByUpstream.get(upstreamId);
      if (!dependents) {
        dependents = new Set();
        dependentsByUpstream.set(upstreamId, dependents);
      }
      dependents.add(node.id);
    }
  }

  let fanOutCount = 0;
  for (const dependents of dependentsByUpstream.values()) {
    if (dependents.size >= 2) {
      fanOutCount += 1;
    }
  }

  return fanOutCount;
}

/**
 * Counts the number of leaf nodes in a valid acyclic task graph.
 *
 * A leaf node is a node whose `id` is not directly depended on by any other
 * node in `nodes` (i.e. its `id` does not appear in any node's `dependsOn` list).
 *
 * @param {Array<{ id: string, dependsOn?: string[] }>} nodes
 * @returns {number}
 */
export function countLeaves(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return 0;
  }

  const dependedOn = new Set();
  for (const node of nodes) {
    if (Array.isArray(node.dependsOn)) {
      for (const upstreamId of node.dependsOn) {
        if (upstreamId !== node.id) {
          dependedOn.add(upstreamId);
        }
      }
    }
  }

  let leaves = 0;
  for (const node of nodes) {
    if (!dependedOn.has(node.id)) {
      leaves += 1;
    }
  }

  return leaves;
}

/**
 * Counts DAG nodes that have at least two distinct direct prerequisites.
 *
 * @param {Array<{id: string, dependsOn?: string[]}>} nodes
 * @returns {number}
 */
export function countJoins(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return 0;
  }

  let joins = 0;
  for (const node of nodes) {
    const prerequisites = new Set(node?.dependsOn ?? []);
    if (prerequisites.size >= 2) {
      joins += 1;
    }
  }

  return joins;
}

export function countDependencies(nodes) {
  return nodes.reduce((total, node) => total + node.dependsOn.length, 0);
}

// Old archives may have no dependencies or an incomplete graph. Never let a
// broken historical plan block the rest of the dashboard.
export function taskMaps(run) {
  if (!run.graph?.length) return [];
  const plans = [...(run.revisions || []).map(r => r.previousEdges), run.graph];
  return plans.flatMap(plan => {
    if (!Array.isArray(plan) || !plan.length || plan.length > 8) return [];
    const ids = new Set(plan.map(n => n?.id));
    if (ids.size !== plan.length || [...ids].some(id => !/^M[1-8]$/.test(id))) return [];
    const nodes = plan.map(({id, dependsOn}) => ({id, dependsOn: dependsOn ?? []}));
    if (nodes.some(n => !Array.isArray(n.dependsOn) || n.dependsOn.some(p => !ids.has(p)))) return [];
    const pending = new Set(ids);
    const layers = [];
    while (pending.size) {
      const level = nodes.filter(n => pending.has(n.id) && !n.dependsOn.some(p => pending.has(p)));
      if (!level.length) return [];
      layers.push(level);
      for (const {id} of level) pending.delete(id);
    }
    return [{layers, depth:graphDepth(nodes), roots:countRoots(nodes), leaves:countLeaves(nodes),
      edges:countDependencies(nodes), forks:countFanOut(nodes), joins:countJoins(nodes)}];
  });
}
