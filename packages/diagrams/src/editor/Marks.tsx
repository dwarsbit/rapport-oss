import { memo, useId, type ReactNode } from "react";
import { FAMILIES } from "../text";
import { isBold, isItalic } from "../fonts";
import { pathData } from "../geometry";
import { wholeBox } from "../crop";
import { sameCell, type Cell } from "../grid";
import { isPicture, type Item, type Shape } from "../model";
import { marksOf, type Mark, type Part } from "../scene";

/** One mark on the screen, drawn as picture.ts writes it in a file. */
function MarkView({ mark }: { mark: Mark }): ReactNode {
  const id = useId();
  if (mark.is === "picture") {
    const { picture, whole, edge } = mark;
    const cut = picture.crop !== null || picture.mask !== "rectangle";
    return (
      <>
        {cut && (
          <clipPath id={id}>
            <path d={pathData(edge)} />
          </clipPath>
        )}
        <image
          {...whole}
          href={picture.src}
          preserveAspectRatio="none"
          clipPath={cut ? `url(#${id})` : undefined}
        />
      </>
    );
  }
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
  const { line, at, align, size, ink, turn } = mark;
  const x =
    at.x + (align === "left" ? 0 : align === "right" ? line.width : line.width / 2);
  return (
    <text
      x={x}
      y={at.y}
      fontSize={size}
      fill={ink}
      transform={turn ? `rotate(${turn} ${at.x} ${at.y})` : undefined}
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
  cell,
  cropping,
}: {
  item: Item;
  from: Shape | undefined;
  to: Shape | undefined;
  dark: boolean;
  /** Which of its texts is in the field over the sheet. */
  typing: Part | null;
  /** Of a shape with rows and columns, only the text of this cell. */
  cell: Cell | null;
  /** All of the picture shows, faint around the part that is kept. */
  cropping: boolean;
}) {
  const shapes = new Map(
    [from, to].flatMap((shape) => (shape ? [[shape.id, shape]] : [])),
  );
  // Around the whole picture, there is no place for its words.
  const shown =
    cropping && isPicture(item)
      ? { ...item, text: [], picture: { ...item.picture, labels: [], letter: "" } }
      : item;
  const marks = marksOf(shown, shapes, dark);
  const kept =
    typing === null
      ? marks
      : marks.filter(
          (mark) =>
            mark.is === "picture" ||
            (mark.is === "text" ? mark.of : mark.written) !== typing ||
            (cell && mark.cell && !sameCell(cell, mark.cell)),
        );
  return (
    <>
      {cropping && isPicture(item) && (
        <image
          {...wholeBox(item)}
          href={item.picture.src}
          preserveAspectRatio="none"
          opacity={0.38}
        />
      )}
      <Marks marks={kept} />
    </>
  );
});
