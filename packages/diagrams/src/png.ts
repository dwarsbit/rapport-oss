import { cssFont, showFonts } from "./fonts";
import { readyFor } from "./formula";
import { pathData } from "./geometry";
import type { Drawing } from "./model";
import { imageOf } from "./pixels";
import { sceneOf } from "./scene";

/** Three times its size, so it is sharp on a slide. */
const SCALE = 3;
/** The longest side and the most pixels every browser draws. */
const LONGEST = 8192;
const MOST = 32_000_000;

/** How much larger than the diagram its PNG is: less for one that would not fit. */
export const pngScale = (width: number, height: number, scale = SCALE): number =>
  Math.min(
    scale,
    LONGEST / Math.max(width, height),
    Math.sqrt(MOST / (width * height)),
  );

/** The diagram on white, in pixels. */
export async function toCanvas(drawing: Drawing): Promise<HTMLCanvasElement> {
  await readyFor(drawing);
  const { box, marks } = sceneOf(drawing);
  showFonts();
  await Promise.all(
    marks.flatMap((mark) =>
      mark.is === "text"
        ? mark.line.pieces.map(({ face, style, text }) =>
            document.fonts.load(cssFont(face, style, mark.size), text),
          )
        : [],
    ),
  );
  const scale = pngScale(box.width, box.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(box.width * scale);
  canvas.height = Math.ceil(box.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser has no canvas.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.scale(scale, scale);
  context.translate(-box.x, -box.y);
  context.lineJoin = "round";
  context.fontKerning = "none";
  const images = new Map(
    await Promise.all(
      marks.flatMap((mark) =>
        mark.is === "picture"
          ? [imageOf(mark.picture.src).then((image) => [mark, image] as const)]
          : [],
      ),
    ),
  );
  for (const mark of marks) {
    if (mark.is === "picture") {
      const { x, y, width, height } = mark.whole;
      context.save();
      context.imageSmoothingQuality = "high";
      context.clip(new Path2D(pathData(mark.edge)));
      context.drawImage(images.get(mark)!, x, y, width, height);
      context.restore();
    } else if (mark.is === "path") {
      const path = new Path2D(pathData(mark.path));
      if (mark.fill) {
        context.fillStyle = mark.fill;
        context.fill(path);
      }
      if (mark.line) {
        context.strokeStyle = mark.line;
        context.lineWidth = mark.width;
        context.lineCap = mark.dash[0] === 0 ? "round" : "butt";
        context.setLineDash([...mark.dash]);
        context.stroke(path);
      }
    } else {
      const { at, ink, size, turn = 0 } = mark;
      context.save();
      context.translate(at.x, at.y);
      context.rotate((turn * Math.PI) / 180);
      context.fillStyle = ink;
      let x = 0;
      for (const { text, face, style, width } of mark.line.pieces) {
        context.font = cssFont(face, style, size);
        context.fillText(text, x, 0);
        x += width;
      }
      context.restore();
    }
  }
  return canvas;
}

/** The diagram as a PNG on white. */
export async function toPng(drawing: Drawing): Promise<Blob> {
  const canvas = await toCanvas(drawing);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) =>
      blob ? resolve(blob) : reject(new Error("The picture couldn’t be made.")),
    ),
  );
}
