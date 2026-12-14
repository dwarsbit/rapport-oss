import type { CSSProperties, ReactNode } from "react";
import { DRAWINGS, HEIGHT, WIDTH, type IllustrationName, type Shape } from "./drawings";
import { paint, type Colors } from "./paint";

export interface IllustrationProps {
  name: IllustrationName;
  /** Width in pixels; the height follows (4:3). 160 for empty states. */
  width?: number;
  /** The color of the Kit shape. The app's primary color when left out. */
  tint?: string;
  /** The line. The foreground color when left out. */
  line?: string;
  /** What objects are filled with. The background color when left out. */
  paper?: string;
  className?: string;
}

// The colors resolve through custom properties, so a drawing follows the app's light and dark
// theme without knowing about it: --foreground, --background and --primary are every app's tokens.
const COLORS: Colors = {
  line: "var(--sk-ill-line)",
  paper: "var(--sk-ill-paper)",
  grey: "var(--sk-ill-grey)",
  tint: "var(--sk-ill-tint)",
};

function render(shapes: Shape[]): ReactNode[] {
  return shapes.map((s, i) => {
    if (s.el === "g")
      return (
        <g key={i} transform={s.tf}>
          {render(s.c)}
        </g>
      );
    const { fill, stroke } = paint(s.k, COLORS);
    const common = {
      fill,
      stroke,
      strokeWidth: stroke ? (s.sw ?? 3) : undefined,
      strokeLinecap: stroke ? ("round" as const) : undefined,
      strokeLinejoin: stroke ? ("round" as const) : undefined,
      strokeDasharray: s.dash,
      transform: s.tf,
    };
    if (s.el === "path") return <path key={i} d={s.d} {...common} />;
    if (s.el === "rect")
      return (
        <rect
          key={i}
          x={s.x}
          y={s.y}
          width={s.width}
          height={s.height}
          rx={s.rx}
          {...common}
        />
      );
    return <circle key={i} cx={s.cx} cy={s.cy} r={s.r} {...common} />;
  });
}

/** One of the Scholarkit illustrations. Decorative: hidden from screen readers. */
export function Illustration({
  name,
  width = 160,
  tint,
  line,
  paper,
  className,
}: IllustrationProps) {
  const style = {
    "--sk-ill-line": line ?? "var(--foreground, #090b0c)",
    "--sk-ill-paper": paper ?? "var(--background, #ffffff)",
    "--sk-ill-grey": "color-mix(in oklab, var(--sk-ill-line) 14%, var(--sk-ill-paper))",
    "--sk-ill-tint": tint ?? "var(--primary, #b5841c)",
  } as CSSProperties;
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={width}
      height={(width * HEIGHT) / WIDTH}
      aria-hidden="true"
      focusable="false"
      className={className}
      style={style}
      data-illustration={name}
    >
      {render(DRAWINGS[name])}
    </svg>
  );
}
