/**
 * Places the boxes of a chart in layers, one after the other along its arrows, with as few
 * crossings as we find. It knows nothing of shapes: `along` is the way the arrows go, `across` is
 * the way side by side.
 */

export interface Node {
  id: string;
  /** How far it reaches to both sides of the line its arrows are on. */
  before: number;
  after: number;
  /** Its size along the arrows. */
  length: number;
  /** Where it is now, across: what is beside each other stays in that order where it can. */
  now: number;
  /** Where it is now, along. */
  nowAlong: number;
}
export interface Edge {
  id: string;
  from: string;
  to: string;
  /** The room its label needs. */
  label?: { across: number; along: number } | undefined;
  /** It turns off to something beside the line, which the line doesn't bend for. */
  aside?: boolean;
}

/** One that has to be in an earlier layer than another, without an arrow between them. */
export interface Before {
  first: string;
  then: string;
}

export interface Layered {
  /** The middle of each node across, and where it starts along. */
  places: Map<string, { across: number; along: number }>;
  /** For each arrow that goes with the others: where it turns, by turns along and across. */
  turns: Map<string, number[]>;
  /** The arrows that go back to an earlier layer. */
  back: Set<string>;
}

const BESIDE = 40;
const BESIDE_LINE = 24;
/** Between two layers. */
const BETWEEN = 56;
/** Between two lines that run side by side. */
const LANE = 14;

interface Spot {
  id: string;
  before: number;
  after: number;
  length: number;
  layer: number;
  /** Where a long line passes this layer. */
  bend: boolean;
  now: number;
}

export function layered(
  nodes: readonly Node[],
  edges: readonly Edge[],
  befores: readonly Before[] = [],
): Layered {
  const back = goingBack(nodes, edges);
  const forward = edges.filter(({ id, from, to }) => from !== to && !back.has(id));
  const all = [...forward];
  for (const { first, then } of befores)
    if (!leads(all, then, first)) all.push({ id: "", from: first, to: then });
  const layerOf = layersOf(nodes, all);

  const spots = new Map<string, Spot>();
  for (const { id, before, after, length, now } of nodes)
    spots.set(id, {
      id,
      before,
      after,
      length,
      now,
      layer: layerOf.get(id)!,
      bend: false,
    });
  // A label beside a line needs room next to what the line goes to.
  for (const { to, label } of forward)
    if (label) {
      const spot = spots.get(to)!;
      spot.before = Math.max(spot.before, label.across / 2);
      spot.after = Math.max(spot.after, label.across / 2);
    }

  for (const { to, aside } of forward)
    if (aside) {
      const spot = spots.get(to)!;
      spot.before += 20;
      spot.after += 20;
    }

  /** The spots each arrow passes, its ends included. */
  const chains = new Map<string, string[]>();
  for (const { id, from, to } of forward) {
    const [a, b] = [spots.get(from)!, spots.get(to)!];
    const chain = [from];
    for (let layer = a.layer + 1; layer < b.layer; layer++) {
      const t = (layer - a.layer) / (b.layer - a.layer);
      const bend = `${id}/${layer}`;
      spots.set(bend, {
        id: bend,
        before: 0,
        after: 0,
        length: 0,
        layer,
        bend: true,
        now: a.now + (b.now - a.now) * t,
      });
      chain.push(bend);
    }
    chains.set(id, [...chain, to]);
  }
  const graph = graphOf(spots, [...chains.values()]);
  const layers = ordered(spots, graph);
  const across =
    isTree(nodes, forward) && !befores.length
      ? treePlaces(layers, graph)
      : alignedPlaces(
          layers,
          graphOf(
            spots,
            forward.filter(({ aside }) => !aside).map(({ id }) => chains.get(id)!),
          ),
        );

  /* Lines between two layers that would lie on each other each get a lane of their own. */
  const lanes = layers.map(() => [] as Hop[]);
  for (const [id, chain] of chains) {
    const several = (graph.next.get(chain[0]!) ?? []).length > 1;
    for (let i = 1; i < chain.length; i++) {
      const [a, b] = [across.get(chain[i - 1]!)!, across.get(chain[i]!)!];
      if (Math.abs(a - b) < 0.5) continue;
      // Lines from one shape share their way out of it.
      const key =
        i === 1 && several
          ? `from ${chain[0]!}`
          : i === chain.length - 1
            ? `to ${chain[i]!}`
            : `${id} ${i}`;
      lanes[spots.get(chain[i - 1]!)!.layer]!.push({ key, id, i, from: a, to: b });
    }
  }
  const lengths = layers.map((layer) =>
    Math.max(0, ...layer.map((id) => spots.get(id)!.length)),
  );
  const labels = layers.map(() => 0);
  for (const { to, label } of forward)
    if (label) {
      const b = spots.get(to)!;
      // It goes in the last part, unless there is nothing but one.
      const at = b.layer - 1;
      labels[at] = Math.max(labels[at]!, label.along);
    }
  const starts: number[] = [];
  const laneAt: Map<string, number>[] = [];
  let at = 0;
  layers.forEach((_, i) => {
    starts.push(at);
    const { places, count } = lanesOf(lanes[i]!);
    const spread = Math.max(0, count - 1) * LANE;
    const before = BETWEEN / 2;
    const after = Math.max(BETWEEN / 2, labels[i]! ? labels[i]! + 22 : 0);
    const end = at + lengths[i]!;
    laneAt.push(
      new Map([...places].map(([key, lane]) => [key, end + before + lane * LANE])),
    );
    at = end + before + spread + after;
  });

  const turns = new Map<string, number[]>();
  for (const [id, chain] of chains) {
    const own: number[] = [];
    for (let i = 1; i < chain.length; i++) {
      const layer = spots.get(chain[i - 1]!)!.layer;
      const hop = lanes[layer]!.find((one) => one.id === id && one.i === i);
      if (!hop) continue;
      if (own.length) own.push(hop.from);
      own.push(laneAt[layer]!.get(hop.key)!);
    }
    turns.set(id, own);
  }
  const places = new Map(
    nodes.map(({ id, length }) => {
      const { layer } = spots.get(id)!;
      return [
        id,
        {
          across: across.get(id)!,
          along: starts[layer]! + (lengths[layer]! - length) / 2,
        },
      ];
    }),
  );
  return { places, turns, back };
}

/* ---------- Layers ---------- */

/** The arrows that close a circle: without them, everything goes one way. */
function goingBack(nodes: readonly Node[], edges: readonly Edge[]): Set<string> {
  const out = new Map(nodes.map(({ id }) => [id, [] as Edge[]]));
  const into = new Map(nodes.map(({ id }) => [id, 0]));
  for (const edge of edges) {
    if (edge.from === edge.to) continue;
    out.get(edge.from)!.push(edge);
    into.set(edge.to, into.get(edge.to)! + 1);
  }
  const back = new Set<string>();
  const state = new Map<string, "open" | "done">();
  const visit = (id: string) => {
    state.set(id, "open");
    for (const { id: edge, to } of out.get(id)!) {
      if (state.get(to) === "open") back.add(edge);
      else if (!state.has(to)) visit(to);
    }
    state.set(id, "done");
  };
  // From where it starts: what nothing goes to, else what comes first on the sheet.
  const first = [...nodes].sort(
    (a, b) =>
      Number(into.get(a.id)! > 0) - Number(into.get(b.id)! > 0) ||
      a.nowAlong - b.nowAlong ||
      a.now - b.now,
  );
  for (const { id } of first) if (!state.has(id)) visit(id);
  return back;
}

/** Whether the arrows lead from one node to another. */
function leads(edges: readonly Edge[], from: string, to: string): boolean {
  const seen = new Set([from]);
  for (const id of seen)
    for (const edge of edges) if (edge.from === id) seen.add(edge.to);
  return seen.has(to);
}

/** The layer of each node: after everything that goes to it, with the arrows as short as they can. */
function layersOf(nodes: readonly Node[], edges: readonly Edge[]): Map<string, number> {
  const [into, out] = [new Map<string, Edge[]>(), new Map<string, Edge[]>()];
  for (const { id } of nodes) {
    into.set(id, []);
    out.set(id, []);
  }
  for (const edge of edges) {
    into.get(edge.to)!.push(edge);
    out.get(edge.from)!.push(edge);
  }
  const layer = new Map<string, number>();
  const deep = (id: string): number => {
    const known = layer.get(id);
    if (known !== undefined) return known;
    const own = Math.max(0, ...into.get(id)!.map(({ from }) => deep(from) + 1));
    layer.set(id, own);
    return own;
  };
  nodes.forEach(({ id }) => deep(id));
  // Shapes that hang together by short arrows move along a long one, when that shortens more
  // arrows than it stretches.
  const starts = nodes.filter(({ id }) => !into.get(id)!.length);
  /** What starts level with something else on the sheet stays level with it. */
  const isLevel = (set: ReadonlySet<string>) =>
    starts.some(
      (one) =>
        set.has(one.id) &&
        starts.some(
          (other) =>
            !set.has(other.id) &&
            layer.get(other.id) === layer.get(one.id) &&
            Math.abs(one.nowAlong - other.nowAlong) < (one.length + other.length) / 2,
        ),
    );
  const slack = ({ from, to }: Edge) => layer.get(to)! - layer.get(from)! - 1;
  for (let round = 0; round < 4 * nodes.length; round++) {
    const better = edges.some((edge) => {
      if (!slack(edge)) return false;
      const set = new Set([edge.from]);
      const queue = [edge.from];
      for (let id = queue.pop(); id !== undefined; id = queue.pop())
        for (const one of [...into.get(id)!, ...out.get(id)!]) {
          if (slack(one)) continue;
          for (const end of [one.from, one.to])
            if (!set.has(end)) {
              set.add(end);
              queue.push(end);
            }
        }
      if (set.has(edge.to) || isLevel(set)) return false;
      const leaving = edges.filter(({ from, to }) => set.has(from) && !set.has(to));
      const coming = edges.filter(({ from, to }) => !set.has(from) && set.has(to));
      if (leaving.length <= coming.length) return false;
      const by = Math.min(...leaving.map(slack));
      set.forEach((id) => layer.set(id, layer.get(id)! + by));
      return true;
    });
    if (!better) break;
  }
  const used = [...new Set(layer.values())].sort((a, b) => a - b);
  return new Map([...layer].map(([id, own]) => [id, used.indexOf(own)]));
}

/* ---------- Order ---------- */

interface Graph {
  spots: ReadonlyMap<string, Spot>;
  next: Map<string, string[]>;
  before: Map<string, string[]>;
}
function graphOf(spots: ReadonlyMap<string, Spot>, chains: string[][]): Graph {
  const [next, before] = [new Map<string, string[]>(), new Map<string, string[]>()];
  for (const id of spots.keys()) {
    next.set(id, []);
    before.set(id, []);
  }
  for (const chain of chains)
    for (let i = 1; i < chain.length; i++) {
      const [a, b] = [chain[i - 1]!, chain[i]!];
      if (next.get(a)!.includes(b)) continue;
      next.get(a)!.push(b);
      before.get(b)!.push(a);
    }
  return { spots, next, before };
}

const placesIn = (layer: readonly string[]) => new Map(layer.map((id, i) => [id, i]));

function crossings(layers: readonly string[][], { next }: Graph): number {
  let count = 0;
  for (let i = 0; i + 1 < layers.length; i++) {
    const below = placesIn(layers[i + 1]!);
    const ends = layers[i]!.map((id) => next.get(id)!.map((to) => below.get(to)!));
    for (let a = 0; a < ends.length; a++)
      for (let b = a + 1; b < ends.length; b++)
        for (const one of ends[a]!) for (const two of ends[b]!) if (one > two) count++;
  }
  return count;
}

/** How often lines to `one` cross those to `two`, when the first come from before the others. */
function crossed(
  one: readonly string[],
  two: readonly string[],
  places: ReadonlyMap<string, number>,
): number {
  let count = 0;
  for (const a of one)
    for (const b of two) if (places.get(a)! > places.get(b)!) count++;
  return count;
}

/** The layers from what is there now, with fewer crossings. */
function ordered(spots: ReadonlyMap<string, Spot>, graph: Graph): string[][] {
  const count = Math.max(0, ...[...spots.values()].map(({ layer }) => layer + 1));
  let layers = Array.from({ length: count }, () => [] as string[]);
  for (const { id, layer } of spots.values()) layers[layer]!.push(id);
  const nowOf = (id: string) => spots.get(id)!.now;
  layers.forEach((layer) => layer.sort((a, b) => nowOf(a) - nowOf(b)));
  let best = layers.map((layer) => [...layer]);
  let least = crossings(best, graph);
  for (let round = 0; round < 24 && least; round++) {
    const down = round % 2 === 0;
    const from = down ? graph.before : graph.next;
    layers = layers.map((layer) => [...layer]);
    const steps = layers.map((_, i) => (down ? i : layers.length - 1 - i)).slice(1);
    for (const i of steps) {
      const beside = placesIn(layers[down ? i - 1 : i + 1]!);
      const own = placesIn(layers[i]!);
      const weight = (id: string) => {
        const all = from.get(id)!.map((one) => beside.get(one)!);
        return all.length ? all.reduce((sum, one) => sum + one, 0) / all.length : null;
      };
      const weights = new Map(layers[i]!.map((id) => [id, weight(id)]));
      layers[i]!.sort((a, b) => {
        const [one, two] = [weights.get(a)!, weights.get(b)!];
        return one === null || two === null || one === two
          ? own.get(a)! - own.get(b)!
          : one - two;
      });
    }
    // Two neighbors that cross less the other way around change places.
    layers.forEach((layer, i) => {
      const [above, below] = [
        placesIn(layers[i - 1] ?? []),
        placesIn(layers[i + 1] ?? []),
      ];
      /** How often the lines of two neighbors cross, with `one` before `two`. */
      const cost = (one: string, two: string) =>
        crossed(graph.before.get(one)!, graph.before.get(two)!, above) +
        crossed(graph.next.get(one)!, graph.next.get(two)!, below);
      for (let j = 0; j + 1 < layer.length; j++) {
        const [one, two] = [layer[j]!, layer[j + 1]!];
        if (cost(two, one) < cost(one, two)) [layer[j], layer[j + 1]] = [two, one];
      }
    });
    const now = crossings(layers, graph);
    if (now < least) {
      least = now;
      best = layers.map((layer) => [...layer]);
    }
  }
  return best;
}

/* ---------- Places across ---------- */

const gap = (a: Spot, b: Spot) =>
  a.after + b.before + (a.bend || b.bend ? BESIDE_LINE : BESIDE);

const isTree = (nodes: readonly Node[], edges: readonly Edge[]): boolean => {
  const into = new Map<string, number>();
  for (const { to } of edges) into.set(to, (into.get(to) ?? 0) + 1);
  return (
    edges.length === nodes.length - 1 &&
    [...into.values()].every((count) => count === 1)
  );
};

/** A tree: each parent above the middle of its children, and branches as close as they fit. */
function treePlaces(layers: string[][], { spots, next, before }: Graph) {
  const order = layers.map(placesIn);
  const offsets = new Map<string, number>();
  /** The outline of a branch: how far it reaches in each layer, seen from its top. */
  type Reach = Map<number, readonly [Spot, number, Spot, number]>;
  const place = (id: string): Reach => {
    const spot = spots.get(id)!;
    const children = [...next.get(id)!].sort(
      (a, b) =>
        order[spots.get(a)!.layer]!.get(a)! - order[spots.get(b)!.layer]!.get(b)!,
    );
    const all: Reach = new Map();
    const at: number[] = [];
    children.forEach((child, i) => {
      const own = place(child);
      let x = i ? -Infinity : 0;
      for (const [layer, [first, left]] of own) {
        const there = all.get(layer);
        if (i && there) x = Math.max(x, there[3] + gap(there[2], first) - left);
      }
      at.push(x);
      for (const [layer, [first, left, last, right]] of own) {
        const there = all.get(layer);
        all.set(
          layer,
          there
            ? [there[0], there[1], last, right + x]
            : [first, left + x, last, right + x],
        );
      }
    });
    const middle = children.length ? (at[0]! + at.at(-1)!) / 2 : 0;
    children.forEach((child, i) => offsets.set(child, at[i]! - middle));
    const reach: Reach = new Map(
      [...all].map(([layer, [a, left, b, right]]) => [
        layer,
        [a, left - middle, b, right - middle],
      ]),
    );
    return reach.set(spot.layer, [spot, 0, spot, 0]);
  };
  const root = [...spots.keys()].find((id) => !before.get(id)!.length)!;
  place(root);
  const across = new Map([[root, 0]]);
  const go = (id: string) =>
    next.get(id)!.forEach((child) => {
      across.set(child, across.get(id)! + offsets.get(child)!);
      go(child);
    });
  go(root);
  return across;
}

/**
 * Brandes and Köpf, "Fast and simple horizontal coordinate assignment" (2001): lines up what
 * belongs together in four ways, and takes the middle of them.
 */
function alignedPlaces(layers: string[][], graph: Graph): Map<string, number> {
  const all: Map<string, number>[] = [];
  const conflicts = conflictsOf(layers, graph);
  for (const down of [true, false])
    for (const right of [false, true]) {
      const turned = (down ? layers : [...layers].reverse()).map((layer) =>
        right ? [...layer].reverse() : layer,
      );
      const above = down ? graph.before : graph.next;
      const places = compact(turned, above, graph.spots, conflicts, right);
      all.push(
        right ? new Map([...places].map(([id, x]) => [id, -x] as const)) : places,
      );
    }
  const ends = all.map((places) => {
    const of = [...places].map(([id, x]) => {
      const { before, after } = graph.spots.get(id)!;
      return [x - before, x + after] as const;
    });
    return [
      Math.min(...of.map(([a]) => a)),
      Math.max(...of.map(([, b]) => b)),
    ] as const;
  });
  const narrow = ends.reduce((a, b) => (b[1] - b[0] < a[1] - a[0] ? b : a));
  // The ways that go from the left line up at the left, the others at the right.
  const shift = ends.map(([a, b], i) => (i % 2 ? narrow[1] - b : narrow[0] - a));
  return new Map(
    [...graph.spots.keys()].map((id) => {
      const four = all.map((places, i) => places.get(id)! + shift[i]!);
      four.sort((a, b) => a - b);
      return [id, (four[1]! + four[2]!) / 2];
    }),
  );
}

/** Lines that would cross the straight part of a long one: they give way. */
function conflictsOf(layers: string[][], { spots, before }: Graph): Set<string> {
  const conflicts = new Set<string>();
  for (let i = 1; i < layers.length; i++) {
    const above = placesIn(layers[i - 1]!);
    const lines = layers[i]!.flatMap((id, at) =>
      before.get(id)!.map((from) => ({
        id,
        from,
        a: above.get(from)!,
        b: at,
        long: spots.get(id)!.bend && spots.get(from)!.bend,
      })),
    );
    for (const one of lines)
      for (const two of lines)
        if (one.long && !two.long && (one.a - two.a) * (one.b - two.b) < 0)
          conflicts.add(`${two.from} ${two.id}`);
  }
  return conflicts;
}

function compact(
  layers: string[][],
  above: Map<string, string[]>,
  spots: ReadonlyMap<string, Spot>,
  conflicts: ReadonlySet<string>,
  right: boolean,
): Map<string, number> {
  const [root, align] = [new Map<string, string>(), new Map<string, string>()];
  layers.flat().forEach((id) => {
    root.set(id, id);
    align.set(id, id);
  });
  for (let i = 1; i < layers.length; i++) {
    const places = placesIn(layers[i - 1]!);
    let last = -1;
    for (const id of layers[i]!) {
      const all = above.get(id)!.filter((one) => places.has(one));
      all.sort((a, b) => places.get(a)! - places.get(b)!);
      if (!all.length) continue;
      const half = (all.length - 1) / 2;
      for (const m of new Set([Math.floor(half), Math.ceil(half)])) {
        const one = all[m]!;
        if (align.get(id) !== id) continue;
        if (conflicts.has(`${one} ${id}`) || conflicts.has(`${id} ${one}`)) continue;
        if (places.get(one)! <= last) continue;
        align.set(one, id);
        root.set(id, root.get(one)!);
        align.set(id, root.get(one)!);
        last = places.get(one)!;
      }
    }
  }
  // Blocks of what is lined up, each as far to the left as what is beside it allows.
  const beside: { a: string; b: string; by: number }[] = [];
  const room = (a: Spot, b: Spot) => (right ? gap(b, a) : gap(a, b));
  for (const layer of layers)
    for (let j = 1; j < layer.length; j++)
      beside.push({
        a: root.get(layer[j - 1]!)!,
        b: root.get(layer[j]!)!,
        by: room(spots.get(layer[j - 1]!)!, spots.get(layer[j]!)!),
      });
  const x = new Map<string, number>();
  const blocks = [...new Set(root.values())];
  const leftOf = (id: string): number => {
    const known = x.get(id);
    if (known !== undefined) return known;
    const own = Math.max(
      0,
      ...beside.filter(({ b }) => b === id).map(({ a, by }) => leftOf(a) + by),
    );
    x.set(id, own);
    return own;
  };
  blocks.forEach(leftOf);
  // What has room at its right goes there, to what it is beside.
  const done = new Set<string>();
  const pull = (id: string) => {
    if (done.has(id)) return;
    done.add(id);
    const after = beside.filter(({ a }) => a === id);
    after.forEach(({ b }) => pull(b));
    if (after.length)
      x.set(
        id,
        Math.max(x.get(id)!, Math.min(...after.map(({ b, by }) => x.get(b)! - by))),
      );
  };
  blocks.forEach(pull);
  return new Map([...root].map(([id, block]) => [id, x.get(block)!]));
}

/* ---------- Lanes ---------- */

interface Hop {
  key: string;
  id: string;
  i: number;
  from: number;
  to: number;
}

/** Which lane each line gets, so none lie on each other and few cross. */
function lanesOf(hops: readonly Hop[]): { places: Map<string, number>; count: number } {
  const all = new Map<
    string,
    { from: number[]; to: number[]; low: number; high: number }
  >();
  for (const { key, from, to } of hops) {
    const one = all.get(key) ?? { from: [], to: [], low: Infinity, high: -Infinity };
    one.from.push(from);
    one.to.push(to);
    one.low = Math.min(one.low, from, to);
    one.high = Math.max(one.high, from, to);
    all.set(key, one);
  }
  const keys = [...all.keys()];
  const inside = (places: number[], { low, high }: { low: number; high: number }) =>
    new Set(places.filter((x) => x > low + 0.5 && x < high - 0.5)).size;
  /** The crossings when one is before the other. */
  const cost = (one: string, two: string) =>
    inside(all.get(two)!.from, all.get(one)!) + inside(all.get(one)!.to, all.get(two)!);
  const after = new Map(keys.map((key) => [key, [] as string[]]));
  for (let i = 0; i < keys.length; i++)
    for (let j = i + 1; j < keys.length; j++) {
      const [one, two] = [keys[i]!, keys[j]!];
      const [a, b] = [all.get(one)!, all.get(two)!];
      if (a.low > b.high + LANE || b.low > a.high + LANE) continue;
      if (cost(one, two) <= cost(two, one)) after.get(one)!.push(two);
      else after.get(two)!.push(one);
    }
  const places = new Map<string, number>();
  const open = new Set<string>();
  const into = new Map(keys.map((key) => [key, [] as string[]]));
  for (const [key, all] of after) all.forEach((one) => into.get(one)!.push(key));
  const place = (key: string): number => {
    const known = places.get(key);
    if (known !== undefined) return known;
    open.add(key);
    const own = Math.max(
      0,
      ...into
        .get(key)!
        .filter((one) => !open.has(one))
        .map((one) => place(one) + 1),
    );
    open.delete(key);
    places.set(key, own);
    return own;
  };
  keys.forEach(place);
  return { places, count: Math.max(0, ...[...places.values()].map((one) => one + 1)) };
}
