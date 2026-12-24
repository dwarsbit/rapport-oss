import {
  BringToFront,
  Circle,
  RectangleHorizontal,
  SendToBack,
  Shapes,
  Squircle,
} from "lucide-react";
import type { ReactNode } from "react";
import type { DrawnKind, Head, LineStyle, Mask, Route, Rules } from "../model";

/** Our own icons for what Lucide has no icon for, on its 24 by 24 sheet and in its lines. */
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

const SHAPES: Record<DrawnKind, ReactNode> = {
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
  trapezoid: <path d="M7.5 6h9L21 18H3Z" />,
  cube: <path d="M4 8.5 8 5h12.5v10.5l-4 3.5H4ZM4 8.5h12.5V19M16.5 8.5l4-3.5" />,
  cloud: (
    <path d="M7 18.5a4 4 0 0 1-1.5-7.7A4 4 0 0 1 9.7 7a4.5 4.5 0 0 1 8 1.2 3.6 3.6 0 0 1 1.8 5.3 3.2 3.2 0 0 1-2.7 5Z" />
  ),
  callout: (
    <path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7.5L7.5 20v-4.5H5A1.5 1.5 0 0 1 3.5 14V6A1.5 1.5 0 0 1 5 4.5Z" />
  ),
  chevron: <path d="M3.5 6H16l4.5 6-4.5 6H3.5L8 12Z" />,
  blockArrow: <path d="M3.5 9H13V5l7.5 7-7.5 7v-4H3.5Z" />,
  subprocess: <path d="M3 6h18v12H3ZM6.5 6v12M17.5 6v12" />,
  manualInput: <path d="M3.5 10 20.5 5.5v13h-17Z" />,
  note: <path d="M4 5h11.5L20 9.5V19H4ZM15.5 5v4.5H20" />,
  package: <path d="M3 5h7.5v3.5H21V19H3ZM3 8.5h7.5" />,
  component: <path d="M6 5h15v14H6ZM3 8h6v3H3ZM3 13h6v3H3Z" />,
  actor: (
    <>
      <circle cx="12" cy="6" r="2.6" />
      <path d="M12 8.6v6M7.5 11h9M8.5 20l3.5-5.4L15.5 20" />
    </>
  ),
  lifeline: (
    <>
      <path d="M6 4h12v6H6Z" />
      <path d="M12 10v11" strokeDasharray="2.5 2.5" />
    </>
  ),
  start: <circle cx="12" cy="12" r="6" fill="currentColor" />,
  end: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <circle cx="12" cy="12" r="3.8" fill="currentColor" />
    </>
  ),
  bar: <path d="M3.5 11h17v2h-17Z" fill="currentColor" />,
  table: <path d="M3.5 5h17v14h-17ZM3.5 9.7h17M3.5 14.3h17M12 9.7V19" />,
  lanes: <path d="M3 4.5h18v15H3ZM7 4.5v15M3 9.5h18M3 14.5h18" />,
  class: <path d="M4 4h16v16H4ZM4 9h16M4 14.5h16M7.5 6.5h5" />,
  entity: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="2" />
      <path d="M3.5 9h17M9 9v11M6.5 6.5h5" />
    </>
  ),
};
export const ShapeIcon = ({ kind }: { kind: DrawnKind }) => <Icon>{SHAPES[kind]}</Icon>;

const MASK_ICONS = {
  rectangle: RectangleHorizontal,
  rounded: Squircle,
  circle: Circle,
};
export const MaskIcon = ({ mask }: { mask: Mask }) => {
  const Icon = MASK_ICONS[mask];
  return <Icon aria-hidden />;
};

export const MoreShapesIcon = () => <Shapes aria-hidden />;

const LINES: Record<Rules, ReactNode> = {
  all: <path d="M4 5h16v14H4ZM4 9.7h16M4 14.3h16M9.5 5v14M14.5 5v14" />,
  rows: <path d="M4 5h16v14H4ZM4 9.7h16M4 14.3h16" />,
  head: <path d="M4 5h16M4 9.7h16M4 19h16" />,
};
export const RulesIcon = ({ lines }: { lines: Rules }) => <Icon>{LINES[lines]}</Icon>;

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
  triangle: <path d="M4 12h9M13 7l7.5 5-7.5 5Z" />,
  diamond: (
    <>
      <path d="M4 12h5" />
      <path d="m9 12 6-4 6 4-6 4Z" fill="currentColor" />
    </>
  ),
  diamondOpen: <path d="M4 12h5l6-4 6 4-6 4-6-4" />,
  one: <path d="M4 12h17M14 7v10M18 7v10" />,
  zeroOne: (
    <>
      <path d="M4 12h5m6 0h6m-3-5v10" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  oneMany: <path d="M4 12h17m-7 0 7-5m-7 5 7 5M11 7v10" />,
  zeroMany: (
    <>
      <path d="M4 12h3m6 0h8m-7 0 7-5m-7 5 7 5" />
      <circle cx="10" cy="12" r="3" />
    </>
  ),
};
/** A line's end. The start of a line is the same, the other way around. */
export const HeadIcon = ({ head, start }: { head: Head; start?: boolean }) => (
  <Icon>
    <g transform={start ? "matrix(-1 0 0 1 24 0)" : undefined}>{HEADS[head]}</g>
  </Icon>
);

/** A whole line between two things: both its ends, and whether it is dashed. */
export const RelationIcon = ({
  start,
  end,
  dashed,
}: {
  start: Head;
  end: Head;
  dashed: boolean;
}) => {
  // The part of the line that belongs to an end is dashed too, as far as it is bare.
  const half = (head: Head) =>
    dashed && head === "open" ? (
      <path d="M4 12h3m4 0h3m4 0h2m-5-5 5 5-5 5" />
    ) : dashed && head === "none" ? (
      <path d="M4 12h3m4 0h3m4 0h2" />
    ) : (
      HEADS[head]
    );
  return (
    <svg
      viewBox="0 0 56 24"
      className="sk-figure-relation"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={dashed ? "M22 12h3m4 0h3" : "M20 12h16"} />
      <g transform="matrix(-1 0 0 1 24 0)">{half(start)}</g>
      <g transform="translate(32 0)">{half(end)}</g>
    </svg>
  );
};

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
export const OrderIcon = ({ to }: { to: "front" | "back" }) =>
  to === "front" ? <BringToFront aria-hidden /> : <SendToBack aria-hidden />;
