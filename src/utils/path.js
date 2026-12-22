// Shortest relationship path between two people in the family graph (BFS).

/**
 * Finds the shortest path from `fromId` to `toId` across parent, child, and spouse edges.
 * Returns an array of `{ person, via }` steps where `via` is the edge label leading INTO `person`
 * (`null` for the starting person), or `null` if disconnected/missing.
 */
export function findRelationshipPath(data, fromId, toId) {
  if (!fromId || !toId) return null;
  const byId = new Map(data.map((d) => [d.id, d]));
  if (!byId.has(fromId) || !byId.has(toId)) return null;
  if (fromId === toId) return [{ person: byId.get(fromId), via: null }];

  const adj = new Map();
  const addEdge = (a, b, via) => {
    if (!byId.has(a) || !byId.has(b) || a === b) return;
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push({ id: b, via });
  };

  for (const p of data) {
    if (p.fatherId) {
      addEdge(p.id, p.fatherId, "father");
      addEdge(p.fatherId, p.id, "child");
    }
    if (p.motherId) {
      addEdge(p.id, p.motherId, "mother");
      addEdge(p.motherId, p.id, "child");
    }
    if (p.spouseOf) {
      addEdge(p.id, p.spouseOf, "spouse");
      addEdge(p.spouseOf, p.id, "spouse");
    }
  }

  const visited = new Set([fromId]);
  const parent = new Map(); // id -> { prevId, via }
  const queue = [fromId];

  while (queue.length > 0) {
    const cur = queue.shift();
    for (const { id: next, via } of adj.get(cur) || []) {
      if (visited.has(next)) continue;
      visited.add(next);
      parent.set(next, { prevId: cur, via });
      if (next === toId) {
        const path = [];
        let nodeId = toId;
        while (nodeId !== fromId) {
          const step = parent.get(nodeId);
          path.push({ person: byId.get(nodeId), via: step.via });
          nodeId = step.prevId;
        }
        path.push({ person: byId.get(fromId), via: null });
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

/** Computes the maximum paternal generation depth across the dataset (root = 1). */
export function getTreeStats(data) {
  const byId = new Map(data.map((d) => [d.id, d]));
  const memo = new Map();
  const depthOf = (id, seen = new Set()) => {
    if (memo.has(id)) return memo.get(id);
    if (seen.has(id)) return 1;
    seen.add(id);
    const p = byId.get(id);
    const d = p?.fatherId && byId.has(p.fatherId) ? 1 + depthOf(p.fatherId, seen) : 1;
    memo.set(id, d);
    return d;
  };
  let maxDepth = 0;
  for (const p of data) maxDepth = Math.max(maxDepth, depthOf(p.id));
  return { count: data.length, generations: maxDepth };
}
