/**
 * Reads a TrueType font, and makes a small one with only the letters a diagram uses. The small
 * font goes into the diagram's file and its PDF, so its text looks the same on every computer.
 */
export interface Font {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  capHeight: number;
  italicAngle: number;
  box: readonly [number, number, number, number];
  /** The glyph of each character it has, by code point. */
  glyphs: ReadonlyMap<number, number>;
  /** How far a glyph moves the next one, in the font's units. */
  advance: (glyph: number) => number;
  table: (tag: string) => DataView | null;
}

const tagAt = (view: DataView, at: number) =>
  String.fromCharCode(
    view.getUint8(at),
    view.getUint8(at + 1),
    view.getUint8(at + 2),
    view.getUint8(at + 3),
  );

export function readFont(bytes: Uint8Array): Font {
  const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tables = new Map<string, DataView>();
  for (let i = 0; i < file.getUint16(4); i++) {
    const at = 12 + i * 16;
    tables.set(
      tagAt(file, at),
      new DataView(
        bytes.buffer,
        bytes.byteOffset + file.getUint32(at + 8),
        file.getUint32(at + 12),
      ),
    );
  }
  const need = (tag: string) => {
    const table = tables.get(tag);
    if (!table) throw new Error(`The font has no ${tag} table.`);
    return table;
  };
  const [head, hhea, hmtx] = [need("head"), need("hhea"), need("hmtx")];
  const metrics = hhea.getUint16(34);
  const os2 = need("OS/2");
  return {
    unitsPerEm: head.getUint16(18),
    ascent: hhea.getInt16(4),
    descent: hhea.getInt16(6),
    capHeight: os2.getUint16(0) >= 2 ? os2.getInt16(88) : hhea.getInt16(4),
    italicAngle: need("post").getInt32(4) / 65536,
    box: [
      head.getInt16(36),
      head.getInt16(38),
      head.getInt16(40),
      head.getInt16(42),
    ] as const,
    glyphs: readCmap(need("cmap")),
    advance: (glyph) => hmtx.getUint16(Math.min(glyph, metrics - 1) * 4),
    table: (tag) => tables.get(tag) ?? null,
  };
}

/** Characters to glyphs: format 12 where there is one, else format 4. */
function readCmap(cmap: DataView): Map<number, number> {
  const found = new Map<number, number>();
  const offsets: Record<number, number> = {};
  for (let i = 0; i < cmap.getUint16(2); i++) {
    const at = cmap.getUint32(4 + i * 8 + 4);
    offsets[cmap.getUint16(at)] = at;
  }
  const wide = offsets[12];
  if (wide !== undefined) {
    for (let i = 0; i < cmap.getUint32(wide + 12); i++) {
      const at = wide + 16 + i * 12;
      const [first, last, glyph] = [0, 4, 8].map((o) => cmap.getUint32(at + o));
      for (let code = first!; code <= last!; code++)
        found.set(code, glyph! + code - first!);
    }
    return found;
  }
  const narrow = offsets[4];
  if (narrow === undefined) throw new Error("The font has no list of characters.");
  const count = cmap.getUint16(narrow + 6) / 2;
  const ends = narrow + 14;
  const starts = ends + count * 2 + 2;
  for (let i = 0; i < count; i++) {
    const [first, last] = [
      cmap.getUint16(starts + i * 2),
      cmap.getUint16(ends + i * 2),
    ];
    const delta = cmap.getUint16(starts + (count + i) * 2);
    const rangeAt = starts + (count * 2 + i) * 2;
    const range = cmap.getUint16(rangeAt);
    for (let code = first; code <= last && code < 0xffff; code++) {
      const glyph = range ? cmap.getUint16(rangeAt + range + (code - first) * 2) : code;
      if (range && !glyph) continue;
      const mapped = (glyph + delta) & 0xffff;
      if (mapped) found.set(code, mapped);
    }
  }
  return found;
}

/** A composite glyph's flags: https://learn.microsoft.com/typography/opentype/spec/glyf */
const WORDS = 0x0001;
const SCALE = 0x0008;
const MORE = 0x0020;
const TWO_SCALES = 0x0040;
const MATRIX = 0x0080;
const INSTRUCTIONS = 0x0100;

/** Where the parts of a composite glyph name their glyphs, and where its last part ends. */
function partsOf(glyph: DataView): { at: number[]; end: number } {
  const at: number[] = [];
  let next = 10;
  for (;;) {
    const flags = glyph.getUint16(next);
    at.push(next);
    next += 4 + (flags & WORDS ? 4 : 2);
    if (flags & SCALE) next += 2;
    else if (flags & TWO_SCALES) next += 4;
    else if (flags & MATRIX) next += 8;
    if (!(flags & MORE)) return { at, end: next };
  }
}

/** A glyph without its hints: those need programs from tables the small font leaves out. */
function withoutHints(glyph: DataView): Uint8Array {
  const bytes = new Uint8Array(glyph.buffer, glyph.byteOffset, glyph.byteLength);
  if (!glyph.byteLength) return bytes;
  const contours = glyph.getInt16(0);
  if (contours >= 0) {
    const at = 10 + contours * 2;
    const length = glyph.getUint16(at);
    const kept = new Uint8Array(bytes.length - length);
    kept.set(bytes.subarray(0, at));
    kept.set(bytes.subarray(at + 2 + length), at + 2);
    return kept;
  }
  const { at, end } = partsOf(glyph);
  const kept = bytes.slice(0, end);
  const view = new DataView(kept.buffer);
  for (const part of at) view.setUint16(part, view.getUint16(part) & ~INSTRUCTIONS);
  return kept;
}

export interface Subset {
  bytes: Uint8Array;
  /** The glyph each character has in the small font. */
  glyphs: ReadonlyMap<number, number>;
}

/** A font with only these characters, and the glyphs they are made of. */
export function subset(font: Font, codes: Iterable<number>): Subset {
  const need = (tag: string) => {
    const table = font.table(tag);
    if (!table) throw new Error(`The font has no ${tag} table.`);
    return table;
  };
  const [head, loca, glyf] = [need("head"), need("loca"), need("glyf")];
  const long = head.getInt16(50) === 1;
  const place = (glyph: number) =>
    long ? loca.getUint32(glyph * 4) : loca.getUint16(glyph * 2) * 2;
  const outline = (glyph: number) =>
    new DataView(
      glyf.buffer,
      glyf.byteOffset + place(glyph),
      place(glyph + 1) - place(glyph),
    );

  // Glyph 0 is the box for a missing character, which every font has.
  const order = [0];
  const numbers = new Map([[0, 0]]);
  const numberOf = (glyph: number) => {
    let number = numbers.get(glyph);
    if (number === undefined) {
      number = order.push(glyph) - 1;
      numbers.set(glyph, number);
    }
    return number;
  };
  const sorted = [...new Set(codes)]
    .filter((code) => font.glyphs.has(code))
    .sort((a, b) => a - b);
  const glyphs = new Map(
    sorted.map((code) => [code, numberOf(font.glyphs.get(code)!)]),
  );

  const outlines: Uint8Array[] = [];
  // Grows while it runs: a composite adds the glyphs it is made of.
  for (let i = 0; i < order.length; i++) {
    const kept = withoutHints(outline(order[i]!));
    const view = new DataView(kept.buffer, kept.byteOffset, kept.byteLength);
    if (kept.length && view.getInt16(0) < 0)
      for (const at of partsOf(view).at)
        view.setUint16(at + 2, numberOf(view.getUint16(at + 2)));
    outlines.push(kept);
  }

  const offsets = [0];
  for (const kept of outlines) offsets.push(offsets.at(-1)! + ((kept.length + 3) & ~3));
  const newGlyf = new Uint8Array(offsets.at(-1)!);
  outlines.forEach((kept, i) => newGlyf.set(kept, offsets[i]));

  const copy = (table: DataView) =>
    new Uint8Array(table.buffer, table.byteOffset, table.byteLength).slice();
  const edited = (table: DataView, edit: (view: DataView) => void) => {
    const bytes = copy(table);
    edit(new DataView(bytes.buffer));
    return bytes;
  };
  const hmtx = numbersOf(
    2,
    order.flatMap((glyph) => {
      const bearing = outline(glyph);
      return [font.advance(glyph), bearing.byteLength ? bearing.getUint16(2) : 0];
    }),
  );
  const post = new Uint8Array(32);
  const postView = new DataView(post.buffer);
  postView.setUint32(0, 0x00030000);
  postView.setInt32(4, Math.round(font.italicAngle * 65536));

  const bytes = fontFile({
    "OS/2": copy(need("OS/2")),
    cmap: cmapOf(glyphs),
    glyf: newGlyf,
    head: edited(head, (view) => view.setInt16(50, 1)),
    hhea: edited(need("hhea"), (view) => view.setUint16(34, order.length)),
    hmtx,
    loca: numbersOf(4, offsets),
    maxp: edited(need("maxp"), (view) => view.setUint16(4, order.length)),
    name: nameOf(need("name")),
    post,
  });
  return { bytes, glyphs };
}

/** Numbers of 2 or 4 bytes, as fonts write them. */
function numbersOf(size: 2 | 4, numbers: number[]): Uint8Array {
  const bytes = new Uint8Array(numbers.length * size);
  const view = new DataView(bytes.buffer);
  numbers.forEach((number, i) =>
    size === 2 ? view.setUint16(i * 2, number & 0xffff) : view.setUint32(i * 4, number),
  );
  return bytes;
}

/** The names that say what font it is and whose: copyright, family, style, full name, license. */
function nameOf(name: DataView): Uint8Array {
  const wanted = new Set([0, 1, 2, 3, 4, 5, 6, 13, 14]);
  const strings = name.getUint16(4);
  const records: { head: number[]; bytes: Uint8Array }[] = [];
  for (let i = 0; i < name.getUint16(2); i++) {
    const at = 6 + i * 12;
    const field = (n: number) => name.getUint16(at + n * 2);
    if (field(0) !== 3 || field(2) !== 0x409 || !wanted.has(field(3))) continue;
    records.push({
      head: [field(0), field(1), field(2), field(3)],
      bytes: new Uint8Array(
        name.buffer,
        name.byteOffset + strings + field(5),
        field(4),
      ),
    });
  }
  const start = 6 + records.length * 12;
  let length = 0;
  const header = [0, records.length, start];
  for (const { head, bytes } of records) {
    header.push(...head, bytes.length, length);
    length += bytes.length;
  }
  const out = new Uint8Array(start + length);
  out.set(numbersOf(2, header));
  let at = start;
  for (const { bytes } of records) {
    out.set(bytes, at);
    at += bytes.length;
  }
  return out;
}

/** A character list of format 4, and format 12 when a character is past U+FFFF. */
function cmapOf(glyphs: ReadonlyMap<number, number>): Uint8Array {
  const all = [...glyphs];
  const narrow = all.filter(([code]) => code < 0xffff);
  const count = narrow.length + 1;
  const power = 2 ** Math.floor(Math.log2(count));
  const length = 16 + count * 8;
  const four = numbersOf(2, [
    ...[4, length, 0, count * 2],
    ...[power * 2, Math.log2(power), (count - power) * 2],
    ...narrow.map(([code]) => code),
    0xffff,
    0,
    ...narrow.map(([code]) => code),
    0xffff,
    ...narrow.map(([code, glyph]) => glyph - code),
    1,
    ...Array.from({ length: count }, () => 0),
  ]);
  const wide = all.length > narrow.length;
  const twelve = wide
    ? numbersOf(4, [
        0x000c0000,
        16 + all.length * 12,
        0,
        all.length,
        ...all.flatMap(([code, glyph]) => [code, code, glyph]),
      ])
    : new Uint8Array();
  const start = wide ? 20 : 12;
  const header = new Uint8Array(start);
  const view = new DataView(header.buffer);
  view.setUint16(2, wide ? 2 : 1);
  view.setUint16(4, 3);
  view.setUint16(6, 1);
  view.setUint32(8, start);
  if (wide) {
    view.setUint16(12, 3);
    view.setUint16(14, 10);
    view.setUint32(16, start + four.length);
  }
  const out = new Uint8Array(start + four.length + twelve.length);
  out.set(header);
  out.set(four, start);
  out.set(twelve, start + four.length);
  return out;
}

function sumOf(bytes: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4)
    sum =
      (sum +
        (((bytes[i]! << 24) |
          ((bytes[i + 1] ?? 0) << 16) |
          ((bytes[i + 2] ?? 0) << 8) |
          (bytes[i + 3] ?? 0)) >>>
          0)) >>>
      0;
  return sum;
}

/** Puts tables together as a font file. Their names must be in order. */
function fontFile(tables: Record<string, Uint8Array>): Uint8Array {
  const entries = Object.entries(tables);
  const power = 2 ** Math.floor(Math.log2(entries.length));
  let at = 12 + entries.length * 16;
  const out = new Uint8Array(
    entries.reduce((size, [, bytes]) => size + ((bytes.length + 3) & ~3), at),
  );
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, entries.length);
  view.setUint16(6, power * 16);
  view.setUint16(8, Math.log2(power));
  view.setUint16(10, (entries.length - power) * 16);
  let headAt = 0;
  entries.forEach(([tag, bytes], i) => {
    const record = 12 + i * 16;
    for (let c = 0; c < 4; c++) out[record + c] = tag.charCodeAt(c);
    out.set(bytes, at);
    if (tag === "head") {
      headAt = at;
      view.setUint32(at + 8, 0);
    }
    view.setUint32(record + 4, sumOf(out.subarray(at, at + bytes.length)));
    view.setUint32(record + 8, at);
    view.setUint32(record + 12, bytes.length);
    at += (bytes.length + 3) & ~3;
  });
  view.setUint32(headAt + 8, (0xb1b0afba - sumOf(out)) >>> 0);
  return out;
}
