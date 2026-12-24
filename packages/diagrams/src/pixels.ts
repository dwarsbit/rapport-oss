import { newPicture, type Box, type Drawing, type Mask, type Picture } from "./model";
import type { PictureMark } from "./scene";

/**
 * The pixels of pictures: reading a file someone adds, and cutting out the part that shows for the
 * files we make. All of it needs a browser's canvas.
 */

/** The longest side we keep: 300 dots per inch across a page of A4, or a slide in full. */
const LONGEST = 2400;
/** Tried in turn when a picture has to be smaller to fit. */
const SMALLER = [LONGEST, 1600, 1100];
/** A file above this many bytes isn't read at all: a browser may stop on it. */
const MOST_BYTES = 60_000_000;
/** All pictures of a drawing together, in characters: the projects open files up to 20 MB. */
export const MOST_TEXT = 9_000_000;
/** A JPEG up to this many bytes is kept as it is, so it loses nothing. */
const KEPT_BYTES = 3_000_000;
/** A PNG above this may be a photo, which is much smaller as a JPEG. */
const LARGE_PNG = 1_500_000;
const QUALITY = 0.92;

export type Pixels = Pick<Picture, "src" | "width" | "height"> & {
  /** How large it asks to be shown, in CSS pixels. */
  natural: { width: number; height: number };
};

/** Why a file can't be added. */
export class PictureProblem extends Error {
  constructor(readonly reason: "unreadable" | "large" | "full") {
    super(reason);
  }
}

/** The files the button offers. The pixels decide in the end, not the name. */
export const PICTURE_TYPES = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";
export const isPictureFile = ({ type }: Pick<File, "type">): boolean =>
  type.startsWith("image/");

export function bytesOf(src: string): Uint8Array {
  const text = atob(src.slice(src.indexOf(",") + 1));
  const bytes = new Uint8Array(text.length);
  for (let at = 0; at < text.length; at++) bytes[at] = text.charCodeAt(at);
  return bytes;
}

const addressOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("Not read"));
    reader.readAsDataURL(blob);
  });

export async function imageOf(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser has no canvas.");
  context.imageSmoothingQuality = "high";
  return { canvas, context };
}

/* ---------- JPEG ---------- */

export interface Jpeg {
  width: number;
  height: number;
  /** 1 for gray, 3 for color, 4 for print colors. */
  parts: number;
  /** It shows the same in every program once its notes are gone: no turning, no color profile. */
  plain: boolean;
  /** The bytes without what a camera or a program wrote about it, such as the place. */
  bare: Uint8Array;
}

/** Reads a JPEG's header. Null when it isn't one we can keep. */
export function readJpeg(bytes: Uint8Array): Jpeg | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const two = (at: number) => (bytes[at] ?? 0) * 256 + (bytes[at + 1] ?? 0);
  const word = (at: number, length: number) =>
    String.fromCharCode(...bytes.subarray(at, at + length));
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let size: Pick<Jpeg, "width" | "height" | "parts"> | null = null;
  let plain = true;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const kind = bytes[at + 1]!;
    if (kind === 0xff) {
      at += 1;
      continue;
    }
    // From here on it is the picture itself.
    if (kind === 0xda) break;
    const length = two(at + 2);
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    const isFrame = kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind);
    if (isFrame) {
      // Only the usual two ways of packing, with 8 bits a color, open everywhere.
      if (kind > 0xc2 || bytes[at + 4] !== 8) return null;
      size = { height: two(at + 5), width: two(at + 7), parts: bytes[at + 9]! };
    }
    if (kind === 0xe1 && word(at + 4, 4) === "Exif" && turned(bytes, at + 10, end))
      plain = false;
    if (kind === 0xe2 && word(at + 4, 11) === "ICC_PROFILE") plain = false;
    // Notes of programs (APP1 to APP13, APP15) and comments go. APP0 and APP14 say how to read it.
    const isNote = (kind >= 0xe1 && kind <= 0xed) || kind === 0xef || kind === 0xfe;
    if (!isNote) kept.push(bytes.subarray(at, end));
    at = end;
  }
  if (!size?.width || !size.height) return null;
  kept.push(bytes.subarray(at));
  const bare = new Uint8Array(kept.reduce((sum, { length }) => sum + length, 0));
  let to = 0;
  for (const part of kept) {
    bare.set(part, to);
    to += part.length;
  }
  return { ...size, plain, bare };
}

/** Whether the camera says that the picture has to be turned to look right. */
function turned(bytes: Uint8Array, start: number, end: number): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, end - start);
  try {
    const little = view.getUint16(0) === 0x4949;
    const first = view.getUint32(4, little);
    for (let i = 0; i < view.getUint16(first, little); i++) {
      const at = first + 2 + i * 12;
      if (view.getUint16(at, little) === 0x0112)
        return view.getUint16(at + 8, little) !== 1;
    }
  } catch {
    // Notes that end too early say nothing.
  }
  return false;
}

/* ---------- Adding ---------- */

/** The size an SVG asks for, or the ratio of its view box, where a browser gives none. */
function sizeOfSvg(text: string): { width: number; height: number } | null {
  const box =
    /\sviewBox=["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i.exec(text);
  const [width, height] = [Number(box?.[1]), Number(box?.[2])];
  return width > 0 && height > 0 ? { width, height } : null;
}

async function decoded(file: Blob): Promise<{
  image: CanvasImageSource;
  width: number;
  height: number;
  /** Lines rather than pixels: it can be made larger. */
  drawn: boolean;
  done: () => void;
}> {
  const drawn = file.type === "image/svg+xml";
  const address = URL.createObjectURL(file);
  const done = () => URL.revokeObjectURL(address);
  try {
    // An image element runs no scripts and loads nothing from an SVG.
    const image = await imageOf(address);
    let { naturalWidth: width, naturalHeight: height } = image;
    const own = drawn && !(width && height) ? sizeOfSvg(await file.text()) : null;
    if (own) ({ width, height } = own);
    if (!width || !height) throw new PictureProblem("unreadable");
    return { image, width, height, drawn, done };
  } catch (error) {
    done();
    throw error;
  }
}

/** Whether every pixel hides what is behind it. */
function isSolid(context: CanvasRenderingContext2D, width: number, height: number) {
  const { data } = context.getImageData(0, 0, width, height);
  for (let at = 3; at < data.length; at += 4) if (data[at] !== 255) return false;
  return true;
}

/**
 * A file as a picture for a drawing: without what a camera wrote in it, not larger than print
 * needs, and in at most `room` characters. `shown` is the longest side it gets on the sheet, for one
 * that is larger there than it asks for.
 */
export async function bringIn(
  file: Blob,
  room = MOST_TEXT,
  shown = 0,
): Promise<Pixels> {
  if (file.size > MOST_BYTES) throw new PictureProblem("large");
  const jpeg = readJpeg(new Uint8Array(await file.arrayBuffer().catch(() => none)));
  if (
    jpeg?.plain &&
    (jpeg.parts === 1 || jpeg.parts === 3) &&
    Math.max(jpeg.width, jpeg.height) <= LONGEST &&
    jpeg.bare.length <= Math.min(KEPT_BYTES, room * 0.74)
  ) {
    const { width, height } = jpeg;
    const src = await addressOf(
      new Blob([jpeg.bare as BlobPart], { type: "image/jpeg" }),
    );
    // A damaged one is found out here, not later on the sheet.
    await imageOf(src).catch(() => {
      throw new PictureProblem("unreadable");
    });
    return { src, width, height, natural: { width, height } };
  }
  const { image, drawn, done, ...natural } = await decoded(file).catch(() => {
    throw new PictureProblem("unreadable");
  });
  try {
    let last = 0;
    const side = Math.max(natural.width, natural.height);
    for (const longest of SMALLER) {
      // A drawing has no pixels of its own: three for each one it shows are sharp in print.
      const scale = Math.min(drawn ? 3 * Math.max(1, shown / side) : 1, longest / side);
      if (scale === last) continue;
      last = scale;
      const width = Math.max(1, Math.round(natural.width * scale));
      const height = Math.max(1, Math.round(natural.height * scale));
      const { canvas, context } = canvasOf(width, height);
      context.drawImage(image, 0, 0, width, height);
      const src = packed(canvas, context, jpeg !== null);
      if (src.length <= room) return { src, width, height, natural };
    }
    throw new PictureProblem("full");
  } finally {
    done();
  }
}
const none = new ArrayBuffer(0);

/** A new drawing with a picture on it, for an app that opens a picture. */
export async function drawingWith(file: Blob): Promise<Drawing> {
  const { natural, ...pixels } = await bringIn(file);
  return { items: [newPicture(pixels, newBox(natural))] };
}

/** The longest side of a picture that was just added. */
const NEW_LONGEST = 420;
/** The box of a new picture. A small one keeps its size, unless it is too small to take hold of. */
export function newBox({ width, height }: Pixels["natural"], x = 0, y = 0): Box {
  const longest = Math.max(width, height);
  const scale = Math.max(Math.min(1, NEW_LONGEST / longest), 24 / longest);
  // A whole width, and the height that goes with it: a picture is never stretched.
  const wide = Math.max(1, Math.round(width * scale));
  return { x, y, width: wide, height: Math.round((wide * height * 100) / width) / 100 };
}

function packed(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  photo: boolean,
): string {
  const asJpeg = () => canvas.toDataURL("image/jpeg", QUALITY);
  if (photo) return asJpeg();
  const png = canvas.toDataURL("image/png");
  if (png.length < LARGE_PNG || !isSolid(context, canvas.width, canvas.height))
    return png;
  // Lines and letters stay sharp in a PNG. A photo is many times smaller as a JPEG.
  const small = asJpeg();
  return small.length < png.length / 3 ? small : png;
}

/* ---------- The part that shows ---------- */

/** The box a picture's visible part has in its pixels, in whole ones. */
export function pixelBox({
  crop,
  width,
  height,
}: Pick<Picture, "crop" | "width" | "height">): Box {
  if (!crop) return { x: 0, y: 0, width, height };
  const [x, y] = [Math.floor(crop.x), Math.floor(crop.y)];
  return {
    x,
    y,
    width: Math.max(1, Math.min(width, Math.ceil(crop.x + crop.width)) - x),
    height: Math.max(1, Math.min(height, Math.ceil(crop.y + crop.height)) - y),
  };
}

/** Blanks the corners outside the mask, a pixel past its edge so the edge stays smooth. */
function maskOn(
  context: CanvasRenderingContext2D,
  mask: Mask,
  { width, height }: { width: number; height: number },
  radius: number,
) {
  if (mask === "rectangle") return;
  context.beginPath();
  if (mask === "circle")
    context.ellipse(
      width / 2,
      height / 2,
      width / 2 + 1.5,
      height / 2 + 1.5,
      0,
      0,
      Math.PI * 2,
    );
  else context.roundRect(0, 0, width, height, Math.max(0, radius - 1.5));
  context.clip();
}

/**
 * Only the part of a picture that shows, with its box on the sheet. What was cropped away isn't in
 * it: a file made with these pixels can't give it back.
 */
export async function shownPixels(
  mark: PictureMark,
): Promise<{ src: string; box: Box; width: number; height: number }> {
  const { picture, whole } = mark;
  const { src, width, height, crop, mask } = picture;
  if (!crop && mask === "rectangle") return { src, box: whole, width, height };
  const part = pixelBox(picture);
  const { canvas, context } = canvasOf(part.width, part.height);
  const jpeg = src.startsWith("data:image/jpeg");
  if (jpeg) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, part.width, part.height);
  }
  const [sx, sy] = [whole.width / width, whole.height / height];
  maskOn(context, mask, part, mark.radius / Math.max(sx, sy));
  context.drawImage(await imageOf(src), -part.x, -part.y, width, height);
  return {
    src: canvas.toDataURL(jpeg ? "image/jpeg" : "image/png", QUALITY),
    box: {
      x: whole.x + part.x * sx,
      y: whole.y + part.y * sy,
      width: part.width * sx,
      height: part.height * sy,
    },
    width: part.width,
    height: part.height,
  };
}
