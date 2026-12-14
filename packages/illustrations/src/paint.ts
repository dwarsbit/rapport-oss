import type { Kind } from "./drawings";

export interface Colors {
  /** The ink line. */
  line: string;
  /** What objects are filled with: the background they sit on. */
  paper: string;
  /** Small flat details. */
  grey: string;
  /** The Kit shape behind the object. */
  tint: string;
}

export interface Paint {
  fill: string;
  stroke?: string;
}

/** The fill and stroke of a shape of a given kind. */
export function paint(kind: Kind, c: Colors): Paint {
  switch (kind) {
    case "tint":
      return { fill: c.tint };
    case "grey":
      return { fill: c.grey };
    case "ink":
      return { fill: c.line };
    case "solid":
      return { fill: c.paper, stroke: c.line };
    case "open":
      return { fill: "none", stroke: c.line };
    case "greyLine":
      return { fill: "none", stroke: c.grey };
    case "paperLine":
      return { fill: "none", stroke: c.paper };
  }
}
