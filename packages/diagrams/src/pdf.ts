import { strToU8, zlibSync } from "fflate";
import { fontsIn, isBold, isItalic, loadFont, styleIn } from "./fonts";
import { readyFor } from "./formula";
import type { Path } from "./geometry";
import type { Drawing } from "./model";
import { bytesOf, imageOf, readJpeg, shownPixels } from "./pixels";
import { toCanvas } from "./png";
import { sceneOf, type Mark } from "./scene";
import type { Face, Style } from "./text";
import { subset, type Font } from "./ttf";

/** CSS pixels to points: a diagram is as large in a paper as on screen. */
const POINT = 0.75;

const trim = (value: number) => String(Math.round(value * 1000) / 1000);
const hex4 = (value: number) => value.toString(16).padStart(4, "0");
const colorOf = (hex: string) =>
  [1, 3, 5].map((at) => trim(parseInt(hex.slice(at, at + 2), 16) / 255)).join(" ");

const drawn = (path: Path) =>
  path
    .map(([name, ...numbers]) =>
      name === "Z"
        ? "h"
        : `${(numbers as number[]).map(trim).join(" ")} ${{ M: "m", L: "l", C: "c" }[name]}`,
    )
    .join(" ");

interface Embedded {
  /** What the page calls it. */
  name: string;
  font: Font;
  bytes: Uint8Array;
  glyphs: ReadonlyMap<number, number>;
}

/** Whether our fonts can write everything in some marks. */
const canWrite = (marks: readonly Mark[]): boolean =>
  marks.every(
    (mark) => mark.is !== "text" || mark.line.pieces.every(({ face }) => face !== null),
  );

/**
 * A diagram as a PDF of its own size, with lines and text that stay sharp in a paper and fonts
 * that go with it. Text our fonts can't write, such as Chinese, is only on this computer: then the
 * page holds a picture.
 */
export async function toPdf(drawing: Drawing): Promise<Uint8Array> {
  await readyFor(drawing);
  const { box, marks } = sceneOf(drawing);
  const [width, height] = [trim(box.width * POINT), trim(box.height * POINT)];
  if (!canWrite(marks)) return photo(await toCanvas(drawing), width, height);
  const fonts = new Map<string, Embedded>();
  const keyOf = (face: Face, style: Style) => `${face} ${styleIn(face, style)}`;
  await Promise.all(
    fontsIn(marks).map(async ({ face, style, codes }, i) => {
      const font = await loadFont(face, style);
      fonts.set(keyOf(face, style), {
        name: `F${i + 1}`,
        font,
        ...subset(font, codes),
      });
    }),
  );

  // PDF counts from the bottom left, up. This turns the page to count as we do.
  const out = [
    `${POINT} 0 0 ${-POINT} ${trim(-box.x * POINT)} ${trim((box.y + box.height) * POINT)} cm`,
    "1 j",
  ];
  const pictures: Body[][] = [];
  for (const mark of marks) {
    if (mark.is === "picture") {
      const shown = await shownPixels(mark);
      const { x, y, width, height } = shown.box;
      const name = `P${pictures.push(await pixelsBody(shown))}`;
      const cut = mark.picture.mask === "rectangle" ? "" : `${drawn(mark.edge)} W n `;
      out.push(
        `q ${cut}${trim(width)} 0 0 ${trim(-height)} ${trim(x)} ${trim(y + height)} cm /${name} Do Q`,
      );
    } else if (mark.is === "path") {
      const { path, fill, line, width, dash } = mark;
      if (!fill && !line) continue;
      if (fill) out.push(`${colorOf(fill)} rg`);
      if (line)
        out.push(
          `${colorOf(line)} RG ${trim(width)} w ${dash[0] === 0 ? 1 : 0} J [${dash.map(trim).join(" ")}] 0 d`,
        );
      out.push(`${drawn(path)} ${fill ? (line ? "B" : "f") : "S"}`);
    } else {
      out.push(`BT ${colorOf(mark.ink)} rg`);
      let { x, y } = mark.at;
      // The way its line goes, and its letters' own way up.
      const [ux, uy] = mark.turn ? [0, mark.turn === 90 ? 1 : -1] : [1, 0];
      for (const { text, face, style, width } of mark.line.pieces) {
        const { name, glyphs } = fonts.get(keyOf(face!, style))!;
        const shown = [...text].map((char) =>
          hex4(glyphs.get(char.codePointAt(0)!) ?? 0),
        );
        out.push(
          `/${name} ${trim(mark.size)} Tf ${ux} ${uy} ${uy} ${-ux || 0} ${trim(x)} ${trim(y)} Tm <${shown.join("")}> Tj`,
        );
        x += ux * width;
        y += uy * width;
      }
      out.push("ET");
    }
  }

  const objects: Body[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "",
    stream(strToU8(out.join("\n"))),
  ];
  const add = (body: Body) => `${objects.push(body)} 0 R`;
  const names: string[] = [];
  for (const [key, { name, font, bytes, glyphs }] of fonts) {
    const { unitsPerEm } = font;
    const unit = (value: number) => Math.round((value / unitsPerEm) * 1000);
    const style = key.split(" ")[1] as Style;
    const own = postScriptName(font, name);
    const file = add(stream(bytes, ` /Length1 ${bytes.length}`));
    const all = [...glyphs].sort((a, b) => a[1] - b[1]);
    const descriptor = add(
      `<< /Type /FontDescriptor /FontName /${own} /Flags ${4 + (isItalic(style) ? 64 : 0)} /FontBBox [${font.box.map(unit).join(" ")}] /ItalicAngle ${trim(font.italicAngle)} /Ascent ${unit(font.ascent)} /Descent ${unit(font.descent)} /CapHeight ${unit(font.capHeight)} /StemV ${isBold(style) ? 120 : 80} /FontFile2 ${file} >>`,
    );
    const widths = all.map(
      ([code, glyph]) => `${glyph} [${unit(font.advance(font.glyphs.get(code)!))}]`,
    );
    const inner = add(
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${own} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} /DW 0 /W [${widths.join(" ")}] /CIDToGIDMap /Identity >>`,
    );
    const letters = add(stream(strToU8(toUnicode(all))));
    names.push(
      `/${name} ${add(
        `<< /Type /Font /Subtype /Type0 /BaseFont /${own} /Encoding /Identity-H /DescendantFonts [${inner}] /ToUnicode ${letters} >>`,
      )}`,
    );
  }
  const photos = pictures.map(([body, mask], i) => {
    if (mask && typeof body !== "string")
      body![0] = body![0].replace("<<", `<< /SMask ${add(mask)}`);
    return `/P${i + 1} ${add(body!)}`;
  });
  objects[2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents 4 0 R /Resources << /Font << ${names.join(" ")} >> /XObject << ${photos.join(" ")} >> >> >>`;
  return file(objects);
}

type Body = string | [string, Uint8Array];
const stream = (bytes: Uint8Array, more = ""): Body => {
  const small = zlibSync(bytes);
  return [`<< /Length ${small.length} /Filter /FlateDecode${more} >>`, small];
};

const imageFields = (width: number, height: number, colors: string) =>
  ` /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /${colors} /BitsPerComponent 8`;

/** The colors of pixels, and how much each one hides; null when they hide all that is behind. */
function split(canvas: HTMLCanvasElement) {
  const { data } = canvas
    .getContext("2d")!
    .getImageData(0, 0, canvas.width, canvas.height);
  const colors = new Uint8Array((data.length / 4) * 3);
  const hides = new Uint8Array(data.length / 4);
  let solid = true;
  for (let from = 0, to = 0; from < data.length; from += 4, to += 3) {
    colors[to] = data[from]!;
    colors[to + 1] = data[from + 1]!;
    colors[to + 2] = data[from + 2]!;
    hides[from / 4] = data[from + 3]!;
    solid &&= data[from + 3] === 255;
  }
  return { colors, hides: solid ? null : hides };
}

/** A picture for a page, and what shows through it. A JPEG goes in as it is. */
async function pixelsBody({
  src,
  width,
  height,
}: {
  src: string;
  width: number;
  height: number;
}): Promise<Body[]> {
  const bytes = bytesOf(src);
  const jpeg = readJpeg(bytes);
  if (jpeg && (jpeg.parts === 1 || jpeg.parts === 3)) {
    const colors = jpeg.parts === 1 ? "DeviceGray" : "DeviceRGB";
    const fields = imageFields(jpeg.width, jpeg.height, colors);
    return [
      [
        `<< /Length ${bytes.length} /Filter /DCTDecode${fields} >>`,
        new Uint8Array(bytes),
      ],
    ];
  }
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width, height });
  canvas.getContext("2d")!.drawImage(await imageOf(src), 0, 0, width, height);
  const { colors, hides } = split(canvas);
  return [
    stream(colors, imageFields(width, height, "DeviceRGB")),
    ...(hides ? [stream(hides, imageFields(width, height, "DeviceGray"))] : []),
  ];
}

/** A page with nothing but a picture. */
function photo(canvas: HTMLCanvasElement, width: string, height: string): Uint8Array {
  const { colors } = split(canvas);
  return file([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents 4 0 R /Resources << /XObject << /P 5 0 R >> >> >>`,
    stream(strToU8(`${width} 0 0 ${height} 0 0 cm /P Do`)),
    stream(colors, imageFields(canvas.width, canvas.height, "DeviceRGB")),
  ]);
}

/** The font's own name with six letters before it, which says that it is a part of the font. */
function postScriptName(font: Font, name: string): string {
  const table = font.table("name");
  let own = name;
  if (table) {
    const strings = table.getUint16(4);
    for (let i = 0; i < table.getUint16(2); i++) {
      const at = 6 + i * 12;
      if (table.getUint16(at) !== 3 || table.getUint16(at + 6) !== 6) continue;
      const [length, start] = [table.getUint16(at + 8), table.getUint16(at + 10)];
      own = Array.from({ length: length / 2 }, (_, c) =>
        String.fromCharCode(table.getUint16(strings + start + c * 2)),
      ).join("");
    }
  }
  const letter = String.fromCharCode(64 + Number(name.slice(1)));
  return `FIGUR${letter}+${own.replace(/[^\w-]/g, "")}`;
}

/** Lets a reader search and copy the text: which character each glyph stands for. */
function toUnicode(glyphs: (readonly [number, number])[]): string {
  const rows = glyphs.map(([code, glyph]) => {
    const units = [...String.fromCodePoint(code)]
      .flatMap((char) =>
        Array.from({ length: char.length }, (_, i) => char.charCodeAt(i)),
      )
      .map(hex4);
    return `<${hex4(glyph)}> <${units.join("")}>`;
  });
  const blocks = [];
  for (let at = 0; at < rows.length; at += 100) {
    const some = rows.slice(at, at + 100);
    blocks.push(`${some.length} beginbfchar\n${some.join("\n")}\nendbfchar`);
  }
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <ffff>
endcodespacerange
${blocks.join("\n")}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
}

/** Puts a PDF's objects together, with the table that says where each one starts. */
function file(objects: Body[]): Uint8Array {
  const parts: Uint8Array[] = [];
  let length = 0;
  const write = (bytes: Uint8Array) => {
    parts.push(bytes);
    length += bytes.length;
  };
  // The second line has bytes past 127, so programs know that the file isn't text.
  write(new Uint8Array([...strToU8("%PDF-1.7\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 10]));
  const starts = objects.map((object, i) => {
    const start = length;
    if (typeof object === "string")
      write(strToU8(`${i + 1} 0 obj\n${object}\nendobj\n`));
    else {
      write(strToU8(`${i + 1} 0 obj\n${object[0]}\nstream\n`));
      write(object[1]);
      write(strToU8("\nendstream\nendobj\n"));
    }
    return start;
  });
  const table = length;
  write(
    strToU8(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts
        .map((start) => `${String(start).padStart(10, "0")} 00000 n \n`)
        .join(
          "",
        )}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`,
    ),
  );
  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
