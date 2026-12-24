import { memo, type ReactNode } from "react";
import { FAMILIES } from "../text";
import { isBold, isItalic } from "../fonts";
import { pathData } from "../geometry";
import type { Item, Shape } from "../model";
import { marksOf, type Mark } from "../scene";

/** One mark on the screen, drawn as picture.ts writes it in a file. */
function MarkView({ mark }: { mark: Mark }): ReactNode {
  if (mark.is === "path") {
    const { path, fill, line, width, dash } = mark;
    return (
      <path
        d={pathData(path)}
        fill={fill ?? "none"}
        stroke={line ?? undefined}
        strokeWidth={line ? width : undefined}
        strokeLinejoin="round"
        strokeDasharray={dash.length ? dash.join(" ") : undefined}
        strokeLinecap={dash[0] === 0 ? "round" : undefined}
      />
    );
  }
  const { line, at, align, size, ink } = mark;
  const x =
    at.x + (align === "left" ? 0 : align === "right" ? line.width : line.width / 2);
  return (
    <text
      x={x}
      y={at.y}
      fontSize={size}
      fill={ink}
      textAnchor={align === "left" ? "start" : align === "right" ? "end" : "middle"}
    >
      {line.pieces.map(({ text, face, style }, i) => (
        <tspan
          key={i}
          fontFamily={face ? FAMILIES[face] : "sans-serif"}
          fontWeight={isBold(style) ? 600 : 400}
          fontStyle={isItalic(style) ? "italic" : "normal"}
        >
          {text}
        </tspan>
      ))}
    </text>
  );
}

export const Marks = ({ marks }: { marks: readonly Mark[] }) =>
  marks.map((mark, i) => <MarkView key={i} mark={mark} />);

/** An item on the sheet. It is only drawn again when it, or a shape it holds on to, changes. */
export const ItemView = memo(function ItemView({
  item,
  from,
  to,
  dark,
  typing,
}: {
  item: Item;
  from: Shape | undefined;
  to: Shape | undefined;
  dark: boolean;
  /** Its text is in the field over the sheet. */
  typing: boolean;
}) {
  const shapes = new Map(
    [from, to].flatMap((shape) => (shape ? [[shape.id, shape]] : [])),
  );
  const marks = marksOf(item, shapes, dark);
  return <Marks marks={typing ? marks.filter(({ is }) => is !== "text") : marks} />;
});
