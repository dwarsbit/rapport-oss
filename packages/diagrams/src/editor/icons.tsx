import type { ReactNode } from "react";
import type { Head, LineStyle, Route, ShapeKind } from "../model";

/** Our own icons, on lucide's 24 by 24 sheet and in its lines. */
const Icon = ({ children }: { children: ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {children}
  </svg>
);

const SHAPES: Record<ShapeKind, ReactNode> = {
  rectangle: <rect x="3.5" y="6" width="17" height="12" />,
  rounded: <rect x="3.5" y="6" width="17" height="12" rx="3" />,
  pill: <rect x="3" y="7" width="18" height="10" rx="5" />,
  ellipse: <ellipse cx="12" cy="12" rx="9" ry="6.5" />,
  diamond: <path d="M12 5 20.5 12 12 19 3.5 12Z" />,
  triangle: <path d="M12 5 20 18.5H4Z" />,
  parallelogram: <path d="M7.5 6H21l-4.5 12H3Z" />,
  hexagon: <path d="M7.5 6h9l4 6-4 6h-9l-4-6Z" />,
  cylinder: (
    <path d="M5 7c0-1.7 3.1-3 7-3s7 1.3 7 3v10c0 1.7-3.1 3-7 3s-7-1.3-7-3ZM5 7c0 1.7 3.1 3 7 3s7-1.3 7-3" />
  ),
  document: <path d="M4 5h16v12.5c-3 -1.8-5.5-1.5-8 0s-5 1.8-8 0Z" />,
  brace: <path d="M15.5 4c-3 0-3 1.5-3 4s0 4-3 4c3 0 3 1.5 3 4s0 4 3 4" />,
  frame: <rect x="3.5" y="5" width="17" height="14" rx="1.5" strokeDasharray="3 2.7" />,
  text: <path d="M5.5 7.5V5h13v2.5M12 5v14M9 19h6" />,
};
export const ShapeIcon = ({ kind }: { kind: ShapeKind }) => <Icon>{SHAPES[kind]}</Icon>;

export const MoreShapesIcon = () => (
  <Icon>
    <rect x="3.5" y="10" width="10.5" height="10.5" rx="1.5" />
    <path d="M10.3 7A5 5 0 1 1 17 13.7" />
  </Icon>
);

const ROUTES: Record<Route, ReactNode> = {
  straight: <path d="M5 19 19 5" />,
  corners: <path d="M4 5h6.5A1.5 1.5 0 0 1 12 6.5V18h7m-3-3 3 3-3 3" />,
  curved: <path d="M5 19C5 11 10 8 19 8m-4-4 4 4-4 4" />,
};
export const RouteIcon = ({ route }: { route: Route }) => <Icon>{ROUTES[route]}</Icon>;

const HEADS: Record<Head, ReactNode> = {
  none: <path d="M4 12h16" />,
  open: <path d="M4 12h16m-5-5 5 5-5 5" />,
  filled: (
    <>
      <path d="M4 12h10" />
      <path d="M13.5 7.5 20.5 12l-7 4.5Z" fill="currentColor" />
    </>
  ),
  dot: (
    <>
      <path d="M4 12h10" />
      <circle cx="17.5" cy="12" r="2.8" fill="currentColor" />
    </>
  ),
};
/** A line's end. The start of a line is the same, the other way around. */
export const HeadIcon = ({ head, start }: { head: Head; start?: boolean }) => (
  <Icon>
    <g transform={start ? "matrix(-1 0 0 1 24 0)" : undefined}>{HEADS[head]}</g>
  </Icon>
);

export const WidthIcon = ({ width }: { width: number }) => (
  <Icon>
    <path d="M4.5 12h15" strokeWidth={width * 1.3} />
  </Icon>
);

const DASHES: Record<LineStyle, string | undefined> = {
  solid: undefined,
  dashed: "3.8 3.6",
  dotted: "0.1 3.7",
};
export const DashIcon = ({ style }: { style: LineStyle }) => (
  <Icon>
    <path d="M4.5 12h15" strokeDasharray={DASHES[style]} strokeWidth={2} />
  </Icon>
);

/** A shape in front of or behind another. */
export const OrderIcon = ({ to }: { to: "front" | "back" }) => (
  <Icon>
    <rect
      x="4"
      y="4"
      width="11"
      height="11"
      rx="1.5"
      fill={to === "front" ? "currentColor" : "none"}
    />
    <path
      d={
        to === "front"
          ? "M18.5 10H19a1.5 1.5 0 0 1 1.5 1.5V19a1.5 1.5 0 0 1-1.5 1.5h-7.5A1.5 1.5 0 0 1 10 19v-.5"
          : "M15 9.5h4A1.5 1.5 0 0 1 20.5 11v8a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 9.5 19v-4Z"
      }
      fill={to === "back" ? "currentColor" : "none"}
    />
  </Icon>
);
