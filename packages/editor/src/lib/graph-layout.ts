import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";
import { degrees, type Graph } from "./graph";

/** Where a dot sits, and how big it is. */
export interface Placed {
  x: number;
  y: number;
  r: number;
}

export interface LayoutOptions {
  width: number;
  height: number;
  /** A dot kept in the middle, such as the page a map is of. */
  center?: string;
  /** The length lines pull towards. */
  distance?: number;
  /**
   * Where the dots were before, such as before a page changed: they
   * start there and move only a little, so the map keeps its shape.
   */
  start?: ReadonlyMap<string, { x: number; y: number }>;
}

interface Node extends SimulationNodeDatum {
  id: string;
  r: number;
}

/** A dot's radius: more lines, a bigger dot. */
export const dotRadius = (lines: number) => Math.min(16, 4.5 + Math.sqrt(lines) * 2.4);

/** A fixed pseudo-random sequence, so a map looks the same each time it opens. */
function seeded(seed = 7): () => number {
  let state = seed >>> 0;
  return () => (state = (state * 1664525 + 1013904223) >>> 0) / 4294967296;
}

/**
 * Places the dots of a graph in a box: lines pull their dots together,
 * dots push each other apart, and every dot stays inside the box.
 */
export function layoutGraph(graph: Graph, options: LayoutOptions): Map<string, Placed> {
  const { width, height } = options;
  const count = degrees(graph);
  const nodes: Node[] = graph.dots.map((dot) => {
    const was = options.start?.get(dot.id);
    return {
      id: dot.id,
      r: dotRadius(count.get(dot.id) ?? 0),
      ...(was ? { x: was.x, y: was.y } : {}),
    };
  });
  const kept = nodes.filter((node) => node.x !== undefined).length;
  const center = nodes.find((node) => node.id === options.center);
  if (center) {
    center.fx = width / 2;
    center.fy = height / 2;
  }
  const links: SimulationLinkDatum<Node>[] = graph.lines.map((line) => ({
    source: line.from,
    target: line.to,
  }));
  const spread = Math.min(width, height);
  const simulation = forceSimulation(nodes)
    .randomSource(seeded())
    .force(
      "link",
      forceLink<Node, SimulationLinkDatum<Node>>(links)
        .id((node) => node.id)
        .distance(options.distance ?? Math.max(70, spread / 3)),
    )
    .force("charge", forceManyBody<Node>().strength(-Math.max(160, spread)))
    .force("x", forceX<Node>(width / 2).strength(0.06))
    .force("y", forceY<Node>(height / 2).strength(0.06))
    .force(
      "collide",
      forceCollide<Node>((node) => node.r + 10),
    )
    .stop();
  // Most dots where they were: a gentle nudge. A big map: fewer, bigger steps.
  if (nodes.length > 0 && kept >= nodes.length / 2) simulation.alpha(0.25);
  const big = nodes.length > 1500;
  if (nodes.length > 400) {
    simulation.alphaDecay(big ? 0.09 : 0.04);
    simulation.force<ReturnType<typeof forceManyBody<Node>>>("charge")?.theta(1.2);
  }
  // A big map keeps dots apart only in its last steps: that's when it shows.
  const collide = simulation.force("collide");
  if (big) simulation.force("collide", null);
  const ticks = Math.ceil(
    Math.log(simulation.alphaMin() / simulation.alpha()) /
      Math.log(1 - simulation.alphaDecay()),
  );
  const pad = 36;
  for (let i = 0; i < ticks; i++) {
    if (big && i === Math.max(0, ticks - 15))
      simulation.force("collide", collide ?? null);
    simulation.tick();
    for (const node of nodes) {
      node.x = Math.max(pad, Math.min(width - pad, node.x ?? 0));
      node.y = Math.max(pad, Math.min(height - pad, node.y ?? 0));
    }
  }
  return new Map(
    nodes.map((node) => [node.id, { x: node.x ?? 0, y: node.y ?? 0, r: node.r }]),
  );
}

/** Where a dot's name is drawn, or null when it doesn't fit. */
export interface PlacedLabel {
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
}

/**
 * Puts each name next to its dot, below, above, right or left, where it
 * overlaps no other dot or name. The names of `keep` dots always show;
 * the others are left out when nothing fits, and show on hover.
 */
export function placeLabels(
  labels: { id: string; text: string; size: number }[],
  placed: Map<string, Placed>,
  box: { width: number; height: number },
  keep: Set<string> = new Set(),
): Map<string, PlacedLabel> {
  type Box = [number, number, number, number];
  const taken: Box[] = [...placed.values()].map(({ x, y, r }) => [
    x - r - 2,
    y - r - 2,
    x + r + 2,
    y + r + 2,
  ]);
  const hits = (b: Box) =>
    taken.some((c) => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1]);
  const inside = (b: Box) =>
    b[0] > 2 && b[1] > 2 && b[2] < box.width - 2 && b[3] < box.height - 2;
  const out = new Map<string, PlacedLabel>();
  const order = [...labels].sort(
    (a, b) =>
      Number(keep.has(b.id)) - Number(keep.has(a.id)) ||
      (placed.get(b.id)?.r ?? 0) - (placed.get(a.id)?.r ?? 0),
  );
  for (const label of order) {
    const dot = placed.get(label.id);
    if (!dot) continue;
    const { x, y, r } = dot;
    const w = label.text.length * label.size * 0.55 + 4;
    const h = label.size + 3;
    const spots: [PlacedLabel, Box][] = [
      [
        { x, y: y + r + label.size + 1, anchor: "middle" },
        [x - w / 2, y + r + 2, x + w / 2, y + r + 2 + h],
      ],
      [
        { x, y: y - r - 5, anchor: "middle" },
        [x - w / 2, y - r - 4 - h, x + w / 2, y - r - 4],
      ],
      [
        { x: x + r + 5, y: y + label.size / 2 - 1, anchor: "start" },
        [x + r + 3, y - h / 2, x + r + 5 + w, y + h / 2],
      ],
      [
        { x: x - r - 5, y: y + label.size / 2 - 1, anchor: "end" },
        [x - r - 5 - w, y - h / 2, x - r - 3, y + h / 2],
      ],
    ];
    const spot =
      spots.find(([, b]) => inside(b) && !hits(b)) ??
      (keep.has(label.id) ? spots[0] : null);
    if (!spot) continue;
    taken.push(spot[1]);
    out.set(label.id, spot[0]);
  }
  return out;
}
