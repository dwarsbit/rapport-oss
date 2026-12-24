import { t } from "@scholarkit/i18n";
import { RotateCcw } from "lucide-react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { wholeBox } from "../crop";
import { pathData } from "../geometry";
import { MASKS, type PictureShape } from "../model";
import { outlineOfShape } from "../shapes";
import type { Commands } from "./commands";
import type { Corner, Drag, Gestures } from "./gestures";
import { MaskIcon } from "./icons";
import { maskName } from "./names";
import { Choice } from "./Panel";
import { boxToWindow, onSheetAt } from "./Sheet";
import type { Viewport } from "./viewport";

/** How long the thick lines are that someone drags, and how far around them counts. */
const [LONG, REACH] = [20, 22];

/** The frame around the part of a picture that is kept. */
export function CropFrame({
  shape,
  view,
  gestures,
  drag,
}: {
  shape: PictureShape;
  view: Viewport["view"];
  gestures: Gestures;
  drag: (event: ReactPointerEvent, started: Drag) => void;
}) {
  const frame = boxToWindow(shape, view);
  const { x, y, width, height } = frame;
  const start = (corner: Corner | null) => (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    // The page would select text, and take the keyboard away from the sheet.
    event.preventDefault();
    drag(event, gestures.crop(shape, corner, onSheetAt(event, view)));
  };
  // On a small frame they are shorter, so the ones at the sides don't touch the corners.
  const long = Math.min(LONG, width / 4, height / 4);
  const at = (part: number, from: number, length: number) =>
    from + ((part + 1) * length) / 2;
  const thirds = [1 / 3, 2 / 3];
  return (
    <>
      <rect
        className="sk-figure-under"
        {...boxToWindow(wholeBox(shape), view)}
        onPointerDown={start(null)}
        onDoubleClick={(event) => event.stopPropagation()}
      />
      <g className="sk-figure-thirds">
        {thirds.map((part) => (
          <path
            key={part}
            d={`M${x + part * width} ${y}v${height}M${x} ${y + part * height}h${width}`}
          />
        ))}
        {shape.picture.mask !== "rectangle" && (
          <path
            data-strong
            d={pathData(outlineOfShape(shape).edge)}
            transform={`translate(${view.x} ${view.y}) scale(${view.k})`}
          />
        )}
        <rect data-strong {...frame} />
      </g>
      {CORNERS.map(([dx, dy]) => {
        const [cx, cy] = [at(dx, x, width), at(dy, y, height)];
        const d =
          dx && dy
            ? `M${cx - dx * long} ${cy}H${cx}V${cy - dy * long}`
            : dx
              ? `M${cx} ${cy - long / 2}v${long}`
              : `M${cx - long / 2} ${cy}h${long}`;
        return (
          <g
            key={`${dx} ${dy}`}
            className="sk-figure-crop"
            data-way={
              !dy ? "level" : !dx ? "up" : dx === dy ? "down-slant" : "up-slant"
            }
            onPointerDown={start([dx, dy])}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <path data-reach strokeWidth={REACH} d={d} />
            <path data-edge d={d} />
            <path d={d} />
          </g>
        );
      })}
    </>
  );
}

const CORNERS: readonly Corner[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/** About how large the bar is, to keep it on the sheet. */
const BAR = { width: 372, height: 44 };

/** What someone can do while they crop, below the picture. */
export function CropBar({
  shape,
  viewport: { view, size },
  commands,
  onDone,
}: {
  shape: PictureShape;
  viewport: Viewport;
  commands: Commands;
  /** `keeps` is false to have the old crop back. */
  onDone: (keeps: boolean) => void;
}) {
  const whole = boxToWindow(wholeBox(shape), view);
  const clamp = (value: number, high: number) => Math.max(8, Math.min(value, high));
  const width = Math.min(BAR.width, size.width - 16);
  return (
    <div
      className="sk-figure-float sk-figure-cropping"
      role="toolbar"
      aria-label={t("Crop")}
      style={{
        left: clamp(whole.x + (whole.width - width) / 2, size.width - width - 8),
        top: clamp(whole.y + whole.height + 14, size.height - BAR.height - 14),
        width,
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onDone(false);
      }}
    >
      <Choice
        label={t("Shape")}
        options={MASKS}
        value={shape.picture.mask}
        name={maskName}
        icon={(mask) => <MaskIcon mask={mask} />}
        onPick={commands.mask}
      />
      <button type="button" className="sk-figure-quiet" onClick={commands.cropNothing}>
        <RotateCcw aria-hidden />
        {t("Whole picture")}
      </button>
      <button type="button" className="sk-diagram-button" onClick={() => onDone(false)}>
        {t("Cancel")}
      </button>
      <button
        type="button"
        className="sk-diagram-button sk-diagram-primary"
        onClick={() => onDone(true)}
      >
        {t("Done")}
      </button>
    </div>
  );
}
