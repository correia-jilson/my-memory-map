// The map. Each theme is a spider web, and each thought is a dewdrop on it.
import { forceCollide, forceLink, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomTransform } from 'd3-zoom';
import type { Link } from './connect';
import type { Thought } from './db';
import type { Theme } from './themes';
import { weave, webSize, type Weave } from './weave';

// One web, or a single thought that isn't connected yet.
interface Group extends SimulationNodeDatum {
  id: string;
  members: string[];
  size: number;
  x: number;
  y: number;
  web?: Weave;
  paths?: { guys: Path2D; spokes: Path2D; threads: Path2D; sparse: Path2D; rim: Path2D };
}

interface Drop {
  id: string;
  text: string;
  group: Group;
  seat: [number, number]; // its place on the web, measured from the hub
  x: number;
  y: number;
}

interface Strand { a: Drop; b: Drop; score: number }

const PLACES = 'web-places';

export class SpiderMap {
  onPick: (id: string | null) => void = () => {};

  private canvas: HTMLCanvasElement;
  private c: CanvasRenderingContext2D;
  private tip: HTMLDivElement;
  private groups = new Map<string, Group>();
  private drops = new Map<string, Drop>();
  private strands: Strand[] = [];
  private bridges: Strand[] = []; // the strongest link between each pair of webs
  private view: ZoomTransform = zoomIdentity;
  private zoomer = zoom<HTMLCanvasElement, unknown>();
  private hover: Drop | null = null;
  private selected: string | null = null;
  private theme: string | null = null;
  private places: Record<string, [number, number]> = {};
  private watcher: ResizeObserver;
  private frame = 0;
  private lastTime = 0;
  private gliding = false;
  private first = true;

  constructor(canvas: HTMLCanvasElement, tip: HTMLDivElement) {
    this.canvas = canvas;
    this.c = canvas.getContext('2d')!;
    this.tip = tip;
    try {
      this.places = JSON.parse(localStorage.getItem(PLACES) ?? '{}');
    } catch { /* Start with a fresh layout. */ }

    // Scroll to zoom, and drag empty space to move around.
    this.zoomer
      .scaleExtent([0.1, 4])
      .filter((e) => !e.button && (e.type === 'wheel' || !this.dropAt(e)))
      .on('zoom', (e) => {
        this.view = e.transform;
        this.draw();
      });
    select(canvas).call(this.zoomer).on('dblclick.zoom', null);
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas);
    canvas.onpointerdown = (e) => this.press(e);
    canvas.onpointermove = (e) => this.setHover(e.buttons || e.pointerType === 'touch' ? null : this.dropAt(e));
    canvas.onpointerleave = () => this.setHover(null);
  }

  destroy() {
    this.watcher.disconnect();
    cancelAnimationFrame(this.frame);
    select(this.canvas).on('.zoom', null);
    this.canvas.onpointerdown = this.canvas.onpointermove = this.canvas.onpointerleave = null;
  }

  // ---------- 1. Data: decide where everything goes ----------

  setData(thoughts: Thought[], links: Link[], themes: Theme[]) {
    if (!thoughts.length && this.first) return;
    const byAge = (x: Thought, y: Thought) => x.createdAt - y.createdAt;
    const inTheme = new Set(themes.flatMap((t) => t.thoughts.map((x) => x.id)));
    const wanted = [
      // Oldest first, so a thought keeps its seat when new ones join.
      ...themes.map((t) => ({ id: t.id, members: [...t.thoughts].sort(byAge).map((x) => x.id) })),
      ...thoughts.filter((t) => !inTheme.has(t.id)).map((t) => ({ id: t.id, members: [t.id] })),
    ];
    this.arrange(wanted, links);

    const texts = new Map(thoughts.map((t) => [t.id, t.text]));
    const before = this.drops;
    this.drops = new Map();
    for (const group of this.groups.values()) {
      group.members.forEach((id, i) => {
        const seat = group.web?.seat(i) ?? [0, 0];
        const old = before.get(id);
        // New thoughts climb in from the typing bar.
        const [x, y] = old
          ? [old.x, old.y]
          : this.first
            ? [group.x + seat[0], group.y + seat[1]]
            : this.view.invert([this.canvas.clientWidth / 2, this.canvas.clientHeight - 100]);
        this.drops.set(id, { id, text: texts.get(id)!, group, seat, x, y });
      });
    }
    this.hover = this.hover && (this.drops.get(this.hover.id) ?? null);

    this.strands = links.map((l) => ({ a: this.drops.get(l.a)!, b: this.drops.get(l.b)!, score: l.score }));
    const strongest = new Map<string, Strand>();
    for (const s of this.strands) {
      if (s.a.group === s.b.group) continue;
      const pair = [s.a.group.id, s.b.group.id].sort().join('|');
      if (s.score > (strongest.get(pair)?.score ?? 0)) strongest.set(pair, s);
    }
    this.bridges = [...strongest.values()];

    const added = [...this.drops.values()].filter((d) => !before.has(d.id));
    if (this.first) this.fit(false);
    else if (added.some((d) => !this.onScreen(d.group))) this.fit();
    this.first = false;
    this.gliding = true;
    this.lastTime = performance.now();
    this.draw();
  }

  // Spread the webs out so they don't overlap, moving known ones as little as possible.
  private arrange(wanted: { id: string; members: string[] }[], links: Link[]) {
    const groups = wanted.map(({ id, members }, i): Group => {
      const old = this.groups.get(id);
      const place = old ? [old.x, old.y] : this.places[id];
      const far = 90 * Math.sqrt(i);
      const group: Group = {
        id,
        members,
        size: members.length > 1 ? webSize(members.length) : 26,
        x: place?.[0] ?? Math.cos(i * 2.4) * far * 1.5,
        y: place?.[1] ?? Math.sin(i * 2.4) * far,
      };
      if (members.length > 1) {
        const web = old?.web && old.members.length === members.length ? old.web : weave(id, members.length);
        group.web = web;
        group.paths = web === old?.web ? old.paths : {
          guys: new Path2D(web.guys),
          spokes: new Path2D(web.spokes),
          threads: new Path2D(web.threads),
          sparse: new Path2D(web.sparse),
          rim: new Path2D(web.rim),
        };
      }
      return group;
    });

    const groupOf = new Map(groups.flatMap((g) => g.members.map((id) => [id, g] as const)));
    const ties = links
      .map((l) => ({ source: groupOf.get(l.a)!, target: groupOf.get(l.b)! }))
      .filter((t) => t.source !== t.target);
    const home = new Map(groups.map((g) => [g, this.groups.has(g.id) || this.places[g.id] ? [g.x, g.y] : null]));

    forceSimulation(groups)
      .force('room', forceCollide<Group>((g) => (g.web ? g.size * 1.14 : g.size) + 4).iterations(3))
      .force('ties', forceLink<Group, { source: Group; target: Group }>(ties)
        .distance((t) => (t.source.size + t.target.size) * 1.14).strength(0.1))
      .force('x', forceX<Group>((g) => home.get(g)?.[0] ?? 0).strength(0.06))
      .force('y', forceY<Group>((g) => home.get(g)?.[1] ?? 0).strength(0.08))
      .stop()
      .tick(groups.length > 400 ? 50 : 200);

    this.groups = new Map(groups.map((g) => [g.id, g]));
    this.savePlaces();
  }

  private savePlaces() {
    this.places = Object.fromEntries([...this.groups.values()].map((g) => [g.id, [Math.round(g.x), Math.round(g.y)]]));
    try {
      localStorage.setItem(PLACES, JSON.stringify(this.places));
    } catch { /* Only the layout is lost. */ }
  }

  // ---------- 2. Camera ----------

  highlight(selected: string | null, theme: string | null) {
    const newTheme = theme !== this.theme;
    this.selected = selected;
    this.theme = theme;
    const group = theme && this.groups.get(theme);
    const drop = selected && this.drops.get(selected);
    if (newTheme && group) this.fit(true, [group]);
    else if (drop && !this.onScreen(drop.group)) this.fit(true, [drop.group]);
    this.draw();
  }

  fit(animate = true, groups: Iterable<Group> = this.groups.values()) {
    const [w, h] = [this.canvas.clientWidth, this.canvas.clientHeight];
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const g of groups) {
      const r = g.size * 1.15;
      [left, right] = [Math.min(left, g.x - r), Math.max(right, g.x + r)];
      [top, bottom] = [Math.min(top, g.y - r), Math.max(bottom, g.y + r)];
    }
    if (left > right || !w) return;
    // Leave room for the theme list, the open thought's panel and the typing bar.
    const side = w > 800 ? 240 : 0;
    const free = w - side - this.panelWidth();
    const k = Math.min(free / (right - left), (h - 130) / (bottom - top), 1.7);
    this.moveTo(
      zoomIdentity
        .translate(side + free / 2, (h - 110) / 2)
        .scale(k)
        .translate(-(left + right) / 2, -(top + bottom) / 2),
      animate,
    );
  }

  private moveTo(target: ZoomTransform, animate: boolean) {
    const canvas = select(this.canvas);
    const from = this.view;
    const start = performance.now();
    const step = (now: number) => {
      const p = animate ? Math.min(1, Math.max(0, (now - start) / 450)) : 1;
      const ease = 1 - (1 - p) ** 3;
      const mix = (a: number, b: number) => a + (b - a) * ease;
      canvas.call(
        this.zoomer.transform,
        zoomIdentity.translate(mix(from.x, target.x), mix(from.y, target.y)).scale(mix(from.k, target.k)),
      );
      if (p < 1) requestAnimationFrame(step);
    };
    step(start);
  }

  private panelWidth() {
    return this.selected && this.canvas.clientWidth > 800 ? 350 : 0;
  }

  private onScreen(g: Group) {
    const [x, y] = this.view.apply([g.x, g.y]);
    return x > 20 && y > 20 && x < this.canvas.clientWidth - this.panelWidth() - 20 && y < this.canvas.clientHeight - 110;
  }

  // ---------- 3. Mouse and touch ----------

  private toMap(e: { clientX: number; clientY: number }): [number, number] {
    const box = this.canvas.getBoundingClientRect();
    return this.view.invert([e.clientX - box.left, e.clientY - box.top]);
  }

  // The drop nearest the pointer, if it's within 16 pixels.
  private dropAt(e: MouseEvent | TouchEvent): Drop | null {
    const [x, y] = this.toMap('touches' in e ? (e.touches[0] ?? e.changedTouches[0]) : e);
    let found: Drop | null = null;
    let nearest = 16 / this.view.k;
    for (const d of this.drops.values()) {
      const distance = Math.hypot(d.x - x, d.y - y);
      if (distance < nearest) [found, nearest] = [d, distance];
    }
    return found;
  }

  // Click a drop to open it. Drag one to move its whole web.
  private press(e: PointerEvent) {
    if (e.button) return;
    const drop = this.dropAt(e);
    const from = this.toMap(e);
    const origin = drop && [drop.group.x, drop.group.y];
    let moved = false;
    if (drop) this.canvas.setPointerCapture(e.pointerId);

    const move = (m: PointerEvent) => {
      if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 4) moved = true;
      if (!moved || !drop || !origin) return;
      const [x, y] = this.toMap(m);
      drop.group.x = origin[0] + x - from[0];
      drop.group.y = origin[1] + y - from[1];
      this.gliding = true;
      this.draw();
    };
    const stop = (u: PointerEvent) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', stop);
      removeEventListener('pointercancel', stop);
      if (moved && drop) this.savePlaces();
      if (!moved && u.type === 'pointerup') this.onPick(drop?.id ?? null);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
  }

  private setHover(drop: Drop | null) {
    if (drop === this.hover) return;
    this.hover = drop;
    this.canvas.style.cursor = drop ? 'pointer' : '';
    this.draw();
  }

  private placeTip() {
    this.tip.hidden = !this.hover;
    if (!this.hover) return;
    this.tip.textContent = this.hover.text;
    const [x, y] = this.view.apply([this.hover.x, this.hover.y]);
    const { offsetWidth: w, offsetHeight: h } = this.tip;
    const left = Math.min(Math.max(12, x - w / 2), this.canvas.clientWidth - w - 12);
    const top = y - h - 18 > 8 ? y - h - 18 : y + 18;
    this.tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  // ---------- 4. Drawing ----------

  private resize() {
    this.canvas.width = this.canvas.clientWidth * devicePixelRatio;
    this.canvas.height = this.canvas.clientHeight * devicePixelRatio;
    this.paint(performance.now());
  }

  private draw() {
    this.frame ||= requestAnimationFrame((now) => {
      this.frame = 0;
      this.paint(now);
    });
  }

  // Move every drop a little closer to its seat.
  private glide(now: number) {
    const pull = 1 - Math.exp(-Math.min(50, Math.max(0, now - this.lastTime)) / 130);
    this.gliding = false;
    for (const d of this.drops.values()) {
      const [gx, gy] = [d.group.x + d.seat[0] - d.x, d.group.y + d.seat[1] - d.y];
      const near = Math.abs(gx) + Math.abs(gy) < 0.3;
      d.x += near ? gx : gx * pull;
      d.y += near ? gy : gy * pull;
      if (!near) this.gliding = true;
    }
  }

  private paint(now: number) {
    if (this.gliding) this.glide(now);
    this.lastTime = now;
    const { c, view } = this;
    const pixel = 1 / view.k; // one screen pixel, whatever the zoom
    const dpr = devicePixelRatio;
    const world = () => c.setTransform(dpr * view.k, 0, 0, dpr * view.k, dpr * view.x, dpr * view.y);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.lineCap = 'round';
    c.strokeStyle = '#e3e7ec';

    // Hovering or selecting a thought lights its links and dims the rest.
    const focus = this.hover?.id ?? this.selected;
    const mine = focus ? this.strands.filter((s) => s.a.id === focus || s.b.id === focus) : [];
    const litDrops = new Set(mine.flatMap((s) => [s.a.id, s.b.id]));
    const strength = (g: Group) => (focus ? 0.5 : this.theme && this.theme !== g.id ? 0.3 : 1);

    // The webs. When small on screen, only every third thread is drawn.
    const small = view.k < 0.45;
    for (const g of this.groups.values()) {
      if (!g.paths) continue;
      world();
      c.translate(g.x, g.y);
      c.lineWidth = 0.7 * pixel;
      const on = strength(g);
      c.globalAlpha = 0.3 * on;
      c.stroke(g.paths.guys);
      c.globalAlpha = 0.46 * on;
      c.stroke(g.paths.spokes);
      c.globalAlpha = 0.4 * on;
      c.stroke(small ? g.paths.sparse : g.paths.threads);
      c.globalAlpha = 0.5 * on;
      c.stroke(g.paths.rim);
    }
    world();

    // Links between webs, then the bright links of the thought in focus.
    c.lineWidth = pixel;
    c.globalAlpha = focus || this.theme ? 0.16 : 0.42;
    this.bridges.forEach((s) => this.line(s));
    c.strokeStyle = '#fff';
    for (const s of mine) {
      c.globalAlpha = 0.16;
      c.lineWidth = 6 * pixel;
      this.line(s);
      c.globalAlpha = 1;
      c.lineWidth = 1.4 * pixel;
      this.line(s);
    }

    // The dewdrops.
    const grow = Math.min(2.4, Math.max(1, 0.75 / view.k));
    for (const d of this.drops.values()) {
      const main = d.id === focus || d.id === this.selected;
      const bright = main || (focus ? litDrops.has(d.id) : strength(d.group) === 1);
      const r = 4 * grow * (main ? 1.5 : 1);
      c.globalAlpha = bright ? 1 : 0.3;
      c.drawImage(dewdrop, d.x - r * 3, d.y - r * 3, r * 6, r * 6);
      if (d.id === this.selected) {
        c.lineWidth = 1.2 * pixel;
        c.beginPath();
        c.arc(d.x, d.y, r + 6 * pixel, 0, Math.PI * 2);
        c.stroke();
      }
    }

    this.placeTip();
    if (this.gliding) this.draw();
  }

  private line({ a, b }: Strand) {
    this.c.beginPath();
    this.c.moveTo(a.x, a.y);
    this.c.lineTo(b.x, b.y);
    this.c.stroke();
  }
}

// A bright bead with a faint halo. Drawn once, then stamped everywhere.
const dewdrop = (() => {
  const image = document.createElement('canvas');
  image.width = image.height = 96;
  const c = image.getContext('2d')!;
  const halo = c.createRadialGradient(48, 48, 10, 48, 48, 48);
  halo.addColorStop(0, 'rgba(255,255,255,.4)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = halo;
  c.fillRect(0, 0, 96, 96);
  const bead = c.createRadialGradient(43, 42, 1, 48, 48, 16);
  bead.addColorStop(0, '#fff');
  bead.addColorStop(1, '#a4abb5');
  c.fillStyle = bead;
  c.beginPath();
  c.arc(48, 48, 16, 0, Math.PI * 2);
  c.fill();
  return image;
})();
