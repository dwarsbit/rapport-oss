import { Inflate, Unzlib } from "fflate";

/**
 * The pages in a file of draw.io, as XML. Written from the public description of the format. The
 * file may come from anyone, so nothing in it is run or loaded, and how much it unpacks to has a
 * limit.
 */

/** Far more than any diagram, and too little to fill the memory with. */
const MOST_BYTES = 50_000_000;

export interface PageXml {
  name: string;
  /** Null when the page can't be read. */
  model: Element | null;
}

function parsed(text: string): Element | null {
  // No diagram names its own entities: only a file that is made to fill the memory does.
  if (/<!ENTITY/i.test(text)) return null;
  const xml = new DOMParser().parseFromString(text, "text/xml");
  const root = xml.documentElement as Element | null;
  return root && !xml.getElementsByTagName("parsererror").length ? root : null;
}

/** Unpacks bytes to text. Null when they are damaged, or too much for what is `left`. */
function inflated(
  bytes: Uint8Array,
  Way: typeof Inflate | typeof Unzlib,
  left: { bytes: number },
): string | null {
  let text = "";
  const decoder = new TextDecoder();
  const stream = new Way((chunk) => {
    left.bytes -= chunk.length;
    if (left.bytes < 0) throw new RangeError("Too large");
    text += decoder.decode(chunk, { stream: true });
  });
  try {
    // In pieces, so the limit is checked on the way.
    for (let at = 0; at < bytes.length; at += 65_536)
      stream.push(bytes.subarray(at, at + 65_536), at + 65_536 >= bytes.length);
  } catch {
    return null;
  }
  return text;
}

/** Text that is written as an address has it: `%3Cmxfile%3E`. */
function unescaped(text: string | null): string {
  try {
    return decodeURIComponent(text ?? "");
  } catch {
    return "";
  }
}

/** A page is plain XML, or packed: deflated, written as an address and in base64. */
function modelOf(page: Element, left: { bytes: number }): Element | null {
  const plain = page.getElementsByTagName("mxGraphModel")[0];
  if (plain) return plain;
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(page.textContent.trim()), (char) =>
      char.charCodeAt(0),
    );
  } catch {
    return null;
  }
  const model = parsed(unescaped(inflated(bytes, Inflate, left)));
  return model?.nodeName === "mxGraphModel" ? model : null;
}

/** The pages in a .drawio file or an SVG with one inside. Null for any other file. */
function pagesInText(source: string): PageXml[] | null {
  let root = parsed(source);
  if (root?.nodeName === "svg") {
    const inside = root.getAttribute("content") ?? "";
    root = parsed(inside.startsWith("%3C") ? unescaped(inside) : inside);
  }
  if (root?.nodeName === "mxGraphModel") return [{ name: "", model: root }];
  if (root?.nodeName !== "mxfile") return null;
  const left = { bytes: MOST_BYTES };
  return [...root.children]
    .filter(({ nodeName }) => nodeName === "diagram")
    .map((page) => ({
      name: page.getAttribute("name")?.trim() ?? "",
      model: modelOf(page, left),
    }));
}

const PNG = [137, 80, 78, 71, 13, 10, 26, 10];
export const isPng = (bytes: Uint8Array): boolean =>
  PNG.every((byte, i) => bytes[i] === byte);

const latin = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");

/** The file inside a PNG: a piece of text next to the picture. */
function textInPng(bytes: Uint8Array): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Each part has its length, its kind, what it holds and a checksum.
  for (let at = PNG.length; at + 12 <= bytes.length;) {
    const length = view.getUint32(at);
    const kind = latin(bytes.subarray(at + 4, at + 8));
    const held = bytes.subarray(at + 8, at + 8 + length);
    at += length + 12;
    if (kind !== "tEXt" && kind !== "zTXt") continue;
    const end = Math.max(0, held.indexOf(0));
    // Its name, which is short.
    if (!/^mx(?:file|GraphModel)$/.test(latin(held.subarray(0, Math.min(end, 80)))))
      continue;
    const text =
      kind === "tEXt"
        ? new TextDecoder().decode(held.subarray(end + 1))
        : inflated(held.subarray(end + 2), Unzlib, { bytes: MOST_BYTES });
    return text?.startsWith("%3C") ? unescaped(text) : text;
  }
  return null;
}

/**
 * The pages in a .drawio file, or in an SVG or PNG picture that was saved with its diagram inside.
 * Null when it holds none.
 */
export function pagesIn(bytes: Uint8Array): PageXml[] | null {
  const text = isPng(bytes) ? textInPng(bytes) : new TextDecoder().decode(bytes);
  return text === null ? null : pagesInText(text);
}
