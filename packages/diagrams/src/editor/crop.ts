import { cropOf, onSheet, wholeBox } from "../crop";
import { visibleLabels } from "../labels";
import type { Box, Mask, Picture, PictureShape, Point } from "../model";
import { pixelBox, shownPixels, type Pixels } from "../pixels";
import { shapeMarks } from "../scene";
import type { Corner } from "./gestures";

/** What the editor does to a picture. Each gives a new one, with all of it where it was. */

/** The shortest side of a crop, on the sheet. */
const LEAST = 16;
const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(low, high), Math.max(low, value));

/** Shows this part of a picture. */
export function withCrop(shape: PictureShape, part: Box): PictureShape {
  const { picture } = shape;
  const corner = onSheet(shape, part);
  const far = onSheet(shape, { x: part.x + part.width, y: part.y + part.height });
  const about = (a: number, b: number) => Math.abs(a - b) < 0.01;
  const all = about(part.width, picture.width) && about(part.height, picture.height);
  return {
    ...shape,
    ...corner,
    width: far.x - corner.x,
    height: far.y - corner.y,
    picture: { ...picture, crop: all ? null : part },
  };
}

/** Shows what is under a frame on the sheet. */
const under = (shape: PictureShape, frame: Box): PictureShape => {
  const whole = wholeBox(shape);
  const { width, height } = shape.picture;
  const [sx, sy] = [width / whole.width, height / whole.height];
  return withCrop(shape, {
    x: (frame.x - whole.x) * sx,
    y: (frame.y - whole.y) * sy,
    width: frame.width * sx,
    height: frame.height * sy,
  });
};

/** Drags a side or a corner of the frame. The picture stays where it is. */
export function dragFrame(
  shape: PictureShape,
  [dx, dy]: Corner,
  by: Point,
  keepRatio = false,
): PictureShape {
  const whole = wholeBox(shape);
  const { x, y, width, height } = shape;
  const [right, bottom] = [x + width, y + height];
  // How far the frame can reach to that side, and how far a side in the middle can grow.
  const most = {
    width: dx < 0 ? right - whole.x : dx > 0 ? whole.x + whole.width - x : width,
    height: dy < 0 ? bottom - whole.y : dy > 0 ? whole.y + whole.height - y : height,
  };
  let next = {
    width: clamp(width + by.x * dx, LEAST, most.width),
    height: clamp(height + by.y * dy, LEAST, most.height),
  };
  const ratio = shape.picture.mask === "circle" ? 1 : keepRatio ? width / height : null;
  if (ratio) {
    // A side pulls the other one along, to its right or below.
    if (!dx) most.width = whole.x + whole.width - x;
    if (!dy) most.height = whole.y + whole.height - y;
    const wide =
      dx && dy
        ? Math.max(next.width, next.height * ratio)
        : dx
          ? next.width
          : next.height * ratio;
    const fits = Math.min(wide, most.width, most.height * ratio);
    next = { width: fits, height: fits / ratio };
  }
  return under(shape, {
    x: dx < 0 ? right - next.width : x,
    y: dy < 0 ? bottom - next.height : y,
    ...next,
  });
}

/** Moves the picture under its frame, which stays where it is. */
export function dragUnder(shape: PictureShape, by: Point): PictureShape {
  const { picture, width } = shape;
  const crop = cropOf(picture);
  const scale = crop.width / width;
  return {
    ...shape,
    picture: {
      ...picture,
      crop: picture.crop && {
        ...crop,
        x: clamp(crop.x - by.x * scale, 0, picture.width - crop.width),
        y: clamp(crop.y - by.y * scale, 0, picture.height - crop.height),
      },
    },
  };
}

/** The largest square in the middle of a part. */
const squareIn = ({ x, y, width, height }: Box): Box => {
  const side = Math.min(width, height);
  return {
    x: x + (width - side) / 2,
    y: y + (height - side) / 2,
    width: side,
    height: side,
  };
};

/** Cuts a picture to a shape. A circle takes the square in the middle. */
export function withMask(shape: PictureShape, mask: Mask): PictureShape {
  const next = { ...shape, picture: { ...shape.picture, mask } };
  return mask === "circle" ? withCrop(next, squareIn(cropOf(shape.picture))) : next;
}

/** Shows all of a picture again, or as much of it as a circle takes. */
export function uncropped(shape: PictureShape): PictureShape {
  const { width, height, mask } = shape.picture;
  const all = { x: 0, y: 0, width, height };
  return withCrop(shape, mask === "circle" ? squareIn(all) : all);
}

/** Another picture in the place of this one. The crop stays when the two have the same ratio. */
export function replacedBy(
  shape: PictureShape,
  { src, width, height }: Pick<Pixels, "src" | "width" | "height">,
): PictureShape {
  const { picture } = shape;
  const by = { x: width / picture.width, y: height / picture.height };
  const same = Math.abs(by.x / by.y - 1) < 0.01;
  const scaled = ({ crop }: Picture): Box | null =>
    crop && {
      x: crop.x * by.x,
      y: crop.y * by.y,
      width: crop.width * by.x,
      height: crop.height * by.y,
    };
  // A label keeps its words and its place, also when that is another one in the new picture.
  const labels = picture.labels.map((label) => ({
    ...label,
    x: label.x * by.x,
    y: label.y * by.y,
  }));
  const crop = same ? scaled(picture) : null;
  const next = {
    ...shape,
    picture: { ...picture, src, width, height, crop, labels },
  };
  if (same) return next;
  const full = { ...next, height: (shape.width * height) / width };
  return picture.mask === "circle"
    ? {
        ...uncropped(full),
        x: shape.x,
        y: shape.y,
        width: shape.width,
        height: shape.width,
      }
    : full;
}

/** Whether a part of the picture is in the file that doesn't show. */
export const hidesPart = ({ picture }: PictureShape): boolean =>
  picture.crop !== null || picture.mask !== "rectangle";

/** The picture without the pixels that don't show, and without the labels on them. */
export async function withoutHidden(shape: PictureShape): Promise<PictureShape> {
  const [mark] = shapeMarks(shape);
  if (mark?.is !== "picture") return shape;
  const { picture } = shape;
  const { src, width, height } = await shownPixels(mark);
  const part = pixelBox(picture);
  const crop = cropOf(picture);
  const own = { ...crop, x: crop.x - part.x, y: crop.y - part.y };
  const all =
    own.x === 0 && own.y === 0 && own.width === width && own.height === height;
  const labels = visibleLabels(shape).map((index) => {
    const label = picture.labels[index]!;
    return { ...label, x: label.x - part.x, y: label.y - part.y };
  });
  return {
    ...shape,
    picture: { ...picture, src, width, height, crop: all ? null : own, labels },
  };
}
