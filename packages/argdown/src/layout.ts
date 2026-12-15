import {
  roleAt,
  type ArgumentMap,
  type Claim,
  type Relation,
  type Role,
} from "./map.js";

/** A claim's box on the map. */
export interface Box {
  path: number[];
  role: Role;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** An arrow from a claim up to the claim it speaks to. */
export interface Edge {
  from: number[];
  to: number[];
  relation: Relation;
  unstated: boolean;
}

export interface Layout {
  boxes: Box[];
  edges: Edge[];
  width: number;
  height: number;
}

/**
 * Places the boxes: the conclusion on top, each claim centred over the
 * claims under it, one row per level. `size` gives a box's width and
 * height, measured or guessed.
 */
export function layoutMap(
  map: ArgumentMap,
  size: (claim: Claim, path: number[], role: Role) => { width: number; height: number },
  gap: { x: number; y: number } = { x: 24, y: 56 },
): Layout {
  if (!map.root) return { boxes: [], edges: [], width: 0, height: 0 };
  interface Node {
    claim: Claim;
    path: number[];
    role: Role;
    width: number;
    height: number;
    span: number;
    children: Node[];
  }
  const build = (claim: Claim, path: number[]): Node => {
    const role = roleAt(map, path);
    const box = size(claim, path, role);
    const children = claim.children.map((child, i) => build(child, [...path, i]));
    const under =
      children.reduce((sum, child) => sum + child.span, 0) +
      gap.x * Math.max(0, children.length - 1);
    return { claim, path, role, ...box, span: Math.max(box.width, under), children };
  };
  const root = build(map.root, []);

  // Each level as tall as its tallest box.
  const rows: number[] = [];
  const measure = (node: Node, depth: number) => {
    rows[depth] = Math.max(rows[depth] ?? 0, node.height);
    node.children.forEach((child) => measure(child, depth + 1));
  };
  measure(root, 0);
  const tops = rows.map((_, depth) =>
    rows.slice(0, depth).reduce((sum, height) => sum + height + gap.y, 0),
  );

  const boxes: Box[] = [];
  const edges: Edge[] = [];
  const place = (node: Node, left: number, depth: number) => {
    boxes.push({
      path: node.path,
      role: node.role,
      x: left + (node.span - node.width) / 2,
      y: tops[depth],
      width: node.width,
      height: node.height,
    });
    const under =
      node.children.reduce((sum, child) => sum + child.span, 0) +
      gap.x * Math.max(0, node.children.length - 1);
    let x = left + (node.span - under) / 2;
    for (const child of node.children) {
      edges.push({
        from: child.path,
        to: node.path,
        relation: child.claim.relation,
        unstated: child.claim.unstated,
      });
      place(child, x, depth + 1);
      x += child.span + gap.x;
    }
  };
  place(root, 0, 0);
  const height = tops[tops.length - 1] + rows[rows.length - 1];
  return { boxes, edges, width: root.span, height };
}
