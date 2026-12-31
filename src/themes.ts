import Graph from 'graphology';
import louvain from 'graphology-communities-louvain';
import type { Link } from './connect';
import type { Thought } from './db';

export interface Theme {
  id: string; // the id of its oldest thought
  name: string;
  thoughts: Thought[];
}

// Common words that say nothing about a topic.
const SKIP = new Set(
  `a about after again all also an and any are as at away back be because been before being best better but by can could day days did do
  does done each even every few first for from get gets go goes going good had has have her here him his how i if in instead into is it
  its just keep know last late less like little long look made make makes many may me mean might more most much must my need never new
  next no not nothing now of off often on once one only or other our out over own people put read really same say see she should skip so
  some something start still such take than that the their them then there these they thing things think this those through throwing time
  to too try trying two under until up us use used using very want was way we well went were what when where which while who whole why
  will with without work would write year years yes yet you your`.split(/\s+/),
);

// "plants" and "planted" should count as the same word as "plant".
function root(word: string): string {
  for (const end of ['ing', 'ies', 'ed', 'es', 's']) {
    if (word.endsWith(end) && !word.endsWith('ss') && word.length - end.length >= 3) {
      return word.slice(0, -end.length).replace(/[ey]$/, '');
    }
  }
  return word.length > 3 ? word.replace(/[ey]$/, '') : word;
}

// The meaningful words in a text: root form -> the word as written.
function topicWords(text: string): Map<string, string> {
  const words = new Map<string, string>();
  for (const [word] of text.toLowerCase().matchAll(/\p{L}{3,}/gu)) {
    if (!SKIP.has(word) && !words.has(root(word))) words.set(root(word), word);
  }
  return words;
}

// Name a group after words that are common inside it and rare elsewhere.
function nameFor(group: Thought[], everyone: Thought[]): string {
  const count = (list: Thought[], key: string) => list.filter((t) => topicWords(t.text).has(key)).length;
  const candidates = new Map(group.flatMap((t) => [...topicWords(t.text)]));
  const ranked = [...candidates]
    .map(([key, word]) => {
      const inside = count(group, key);
      return { word, inside, score: (inside * inside) / count(everyone, key) };
    })
    .sort((x, y) => y.score - x.score || y.word.length - x.word.length);
  // Prefer words that several thoughts share.
  const shared = ranked.filter((r) => r.inside > 1);
  const name = (shared.length ? shared : ranked).slice(0, 2).map((r) => r.word).join(' and ');
  return name ? name[0].toUpperCase() + name.slice(1) : 'Untitled';
}

// Find groups of thoughts that link to each other more than to the rest.
export function findThemes(thoughts: Thought[], links: Link[]): Theme[] {
  if (!links.length) return [];
  const graph = new Graph({ type: 'undirected' });
  thoughts.forEach((t) => graph.addNode(t.id));
  links.forEach((l) => graph.addEdge(l.a, l.b, { weight: l.score }));

  // The method uses random numbers. A fixed seed gives the same groups every time.
  let seed = 7;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const groupOf = louvain(graph, { rng });

  const groups = new Map<number, Thought[]>();
  for (const t of thoughts) {
    const n = groupOf[t.id];
    groups.set(n, [...(groups.get(n) ?? []), t]);
  }
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => ({
      id: group.reduce((x, y) => (y.createdAt < x.createdAt ? y : x)).id,
      name: nameFor(group, thoughts),
      thoughts: group,
    }))
    .sort((x, y) => y.thoughts.length - x.thoughts.length);
}