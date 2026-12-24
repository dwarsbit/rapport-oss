import type { Box, Picture, PictureShape, Point } from "./model";

/** Between a picture's own pixels and the sheet. */

/** The part that shows, in the picture's own pixels. */
export const cropOf = ({ crop, width, height }: Picture): Box =>
  crop ?? { x: 0, y: 0, width, height };

/** Where all of the picture lies on the sheet, with the part outside its shape. */
export function wholeBox({ picture, x, y, width, height }: PictureShape): Box {
  const crop = cropOf(picture);
  const [sx, sy] = [width / crop.width, height / crop.height];
  return {
    x: x - crop.x * sx,
    y: y - crop.y * sy,
    width: picture.width * sx,
    height: picture.height * sy,
  };
}

/** A place in the picture's pixels, on the sheet. */
export function onSheet(shape: PictureShape, at: Point): Point {
  const crop = cropOf(shape.picture);
  return {
    x: shape.x + ((at.x - crop.x) * shape.width) / crop.width,
    y: shape.y + ((at.y - crop.y) * shape.height) / crop.height,
  };
}
/** A place on the sheet, in the picture's pixels. */
export function inPicture(shape: PictureShape, at: Point): Point {
  const crop = cropOf(shape.picture);
  return {
    x: crop.x + ((at.x - shape.x) * crop.width) / shape.width,
    y: crop.y + ((at.y - shape.y) * crop.height) / shape.height,
  };
}
