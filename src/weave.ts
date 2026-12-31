// Spins one spider web: spokes from a hub, crossed by sagging threads, with natural flaws.
// The same seed always gives the same web, so a theme keeps its shape between visits.

export interface Weave {
  size: number;
  /** Places the nth thought: the first at the hub, later ones spiraling out along the spokes. */
  seat: (n: number) => [number, number];
  spokes: string;
  threads: string;
  /** Every third thread, for when the web is small on screen. */
  sparse: string;
  rim: string;
  /** Long strands that hold the web up. */
  guys: string;
  /** Where each spoke ends. */
  ends: [number, number][];
}

export function random(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const webSize = (count: number) => 62 + 46 * Math.sqrt(count);

export function weave(seed: string, count: number): Weave {
  const rng = random(seed);
  const size = webSize(count);
  const total = count <= 4 ? 30 : count <= 18 ? 38 : 46;
  const [tilt, squash] = [rng() * Math.PI, 0.8 + rng() * 0.14];
  const spokes = Array.from({ length: total }, (_, i) => ({
    angle: ((i + (rng() - 0.5) * 0.7) / total) * Math.PI * 2,
    reach: size * (0.82 + rng() * 0.2),
  }));
  // A few spokes run long and drag the edge out with them, so no web is a neat circle.
  for (let k = 0; k < 6; k++) {
    const i = Math.floor(rng() * total);
    const pull = 0.2 + rng() * 0.4;
    [0.35, 0.7, 1, 0.7, 0.35].forEach((f, j) => (spokes[(i + j - 2 + total) % total].reach += size * pull * f * 0.8));
  }

  const at = (angle: number, r: number): [number, number] => {
    const [x, y] = [Math.cos(angle) * r, Math.sin(angle) * r * squash];
    return [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)];
  };
  const p = ([x, y]: [number, number]) => `${x.toFixed(1)} ${y.toFixed(1)}`;

  /** One thread from a spoke to the next, pulled toward the hub in the middle. */
  const span = (i: number, r: number, sag: number, wobble: number): string => {
    const [a, b] = [spokes[i], spokes[(i + 1) % total]];
    const turn = b.angle < a.angle ? b.angle + Math.PI * 2 : b.angle;
    const [ra, rb] = [(r * a.reach) / size, (r * wobble * b.reach) / size];
    return `M${p(at(a.angle, ra))}Q${p(at((a.angle + turn) / 2, ((ra + rb) / 2) * sag))} ${p(at(b.angle, rb))}`;
  };

  let threads = '';
  let sparse = '';
  let n = 0;
  for (let r = 7; r < size * 0.95; r += r < 20 ? 3 : 4 + rng() * 3 + (r / size) * 3) {
    const outer = r / size;
    for (let i = 0; i < total; i++) {
      // Threads break more often toward the edge.
      if (rng() < 0.03 + outer * outer * outer * 0.3) continue;
      const piece = span(i, r, 0.985 - outer * 0.035 - rng() * 0.02, 1 + (rng() - 0.5) * 0.03);
      threads += piece;
      if (n % 3 === 0) sparse += piece;
    }
    n++;
  }

  let guys = '';
  for (let k = 0, i = Math.floor(rng() * total); k < 8; k++, i += Math.floor(total / 8)) {
    const s = spokes[i % total];
    guys += `M${p(at(s.angle, s.reach))}L${p(at(s.angle + (rng() - 0.5) * 0.12, s.reach + 240 + rng() * 900))}`;
  }

  return {
    size,
    spokes: spokes.map((s) => `M0 0L${p(at(s.angle, s.reach))}`).join(''),
    threads,
    sparse,
    rim: spokes.map((_, i) => span(i, size * 0.985, 0.91, 1)).join(''),
    guys,
    ends: spokes.map((s) => at(s.angle, s.reach * 0.985)),
    seat: (index) => {
      if (!index) return [0, 0];
      const want = (index * 2.39996) % (Math.PI * 2);
      const gap = (a: number) => Math.abs(Math.atan2(Math.sin(a - want), Math.cos(a - want)));
      const spoke = spokes.reduce((x, y) => (gap(y.angle) < gap(x.angle) ? y : x));
      return at(spoke.angle, Math.min(46 * Math.sqrt(index), spoke.reach * 0.95));
    },
  };
}
