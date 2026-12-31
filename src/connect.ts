import type { Thought } from './db';

export interface Link {
  a: string; // id of one thought
  b: string; // id of the other
  score: number; // how alike they are: 1 means identical
}

const LINKS_PER_THOUGHT = 4;

// Multiply matching numbers and add them up. Similar meanings give a higher total.
function similarity(x: Float32Array, y: Float32Array): number {
  let total = 0;
  for (let i = 0; i < x.length; i++) total += x[i] * y[i];
  return total;
}

// Link every thought to its closest matches that score at least `min`.
export function findLinks(thoughts: Thought[], min: number): Link[] {
  const links = new Map<string, Link>();
  for (const t of thoughts) {
    const matches: Link[] = [];
    for (const other of thoughts) {
      if (other.id === t.id || !t.vec || !other.vec || t.model !== other.model) continue;
      const score = similarity(t.vec, other.vec);
      if (score >= min) matches.push({ a: t.id, b: other.id, score });
    }
    matches.sort((x, y) => y.score - x.score);
    for (const link of matches.slice(0, LINKS_PER_THOUGHT)) {
      // Sorting the ids gives A–B and B–A the same key, so each pair is kept once.
      links.set([link.a, link.b].sort().join('|'), link);
    }
  }
  return [...links.values()].sort((x, y) => y.score - x.score);
}