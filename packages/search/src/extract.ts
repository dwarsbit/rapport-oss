// The text a Scholarkit app recognized in a picture, kept next to it in a Markdown file of its
// own: `Whiteboard.jpg` gets `Whiteboard.jpg.scholarkit-text.md`. Every app knows these files by
// their name and hides them: they belong to the picture, as its text, not to the user's pages.
//
//   ---
//   kind: scholarkit-text
//   of: "Whiteboard.jpg"
//   sha256: 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08
//   read-by: tesseract nld+eng
//   date: 2026-12-09
//   ---
//
//   Reading log: week 1–8
//   paper vs laptop
//
// `sha256` is the checksum of the picture's bytes when its text was read: when the picture
// changes, the app reads it again. `read-by` names the reader, and the languages it read in when
// it was told them. The body is the text, line by line as it stands in the picture.
//
// A scanned PDF read on the server has one too (`Scan.pdf.scholarkit-text.md`): its body is the
// text of each page after a line `<!-- page N -->`, from 1.

/** What every extract's name ends with. */
export const EXTRACT_SUFFIX = ".scholarkit-text.md";

/** The `kind` in an extract's front matter. */
export const EXTRACT_KIND = "scholarkit-text";

/** Whether a file is the text of a picture, by its name. */
export const isExtractPath = (path: string) =>
  path.toLowerCase().endsWith(EXTRACT_SUFFIX);

/** The extract of a file: next to it, with the suffix after its whole name. */
export const extractPathOf = (path: string) => path + EXTRACT_SUFFIX;

/** The file an extract belongs to. */
export const fileOfExtract = (path: string) =>
  isExtractPath(path) ? path.slice(0, -EXTRACT_SUFFIX.length) : path;

/** Pictures whose text the apps read: the kinds browsers and the systems' readers open. */
export const PICTURE_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".bmp",
  ".heic",
  ".heif",
  ".tif",
  ".tiff",
] as const;

/** Whether a file is a picture, by its extension. */
export function isPicturePath(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot > 0 && (PICTURE_EXTENSIONS as readonly string[]).includes(name.slice(dot));
}

export interface Extract {
  /** The picture's name, as it stands next to the extract. */
  of: string;
  /** The checksum of the picture's bytes when its text was read, as lowercase hex. */
  sha256: string;
  /** The reader and, when it was given them, the languages: "tesseract nld+eng", "apple-vision". */
  readBy: string;
  /** When the text was read, as YYYY-MM-DD. */
  date: string;
  /** The text, line by line; empty when the picture has none. All pages' text for a PDF. */
  text: string;
  /** A PDF's text by page, from page 1; absent for a picture. */
  pages?: string[];
}

/** The line before each page's text in a PDF's extract. */
const PAGE_MARK = /^<!-- page (\d+) -->[ \t]*$/gm;

/** A value in the front matter: quoted when it could be read as something else. */
const value = (text: string) =>
  /^[\w.+-][\w .+-]*$/.test(text) && text.trim() === text ? text : JSON.stringify(text);

/** An extract's Markdown. */
export function writeExtract(extract: Extract): string {
  const lines = [
    "---",
    `kind: ${EXTRACT_KIND}`,
    `of: ${JSON.stringify(extract.of)}`,
    `sha256: ${extract.sha256}`,
    `read-by: ${value(extract.readBy)}`,
    `date: ${extract.date}`,
    "---",
    "",
  ];
  const tidy = (text: string) => text.replace(/\r\n?/g, "\n").trim();
  if (extract.pages) {
    const body = extract.pages
      .map((page, at) =>
        [`<!-- page ${at + 1} -->`, tidy(page)].filter(Boolean).join("\n\n"),
      )
      .join("\n\n");
    return lines.join("\n") + (body ? `\n${body}\n` : "");
  }
  const text = tidy(extract.text);
  return lines.join("\n") + (text ? `\n${text}\n` : "");
}

/** Reads an extract's Markdown; null when it isn't one. */
export function readExtract(source: string): Extract | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(source);
  if (!match) return null;
  const properties = new Map<string, string>();
  for (const line of match[1]!.split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at <= 0) continue;
    const raw = line.slice(at + 1).trim();
    let parsed = raw;
    if (raw.startsWith('"')) {
      try {
        parsed = String(JSON.parse(raw));
      } catch {
        parsed = raw.slice(1, -1);
      }
    } else if (raw.startsWith("'") && raw.endsWith("'")) {
      parsed = raw.slice(1, -1).replace(/''/g, "'");
    }
    properties.set(line.slice(0, at).trim().toLowerCase(), parsed);
  }
  if (properties.get("kind") !== EXTRACT_KIND) return null;
  const body = match[2]!;
  const extract: Extract = {
    of: properties.get("of") ?? "",
    sha256: (properties.get("sha256") ?? "").toLowerCase(),
    readBy: properties.get("read-by") ?? "",
    date: properties.get("date") ?? "",
    text: body.trim(),
  };
  const marks = [...body.matchAll(PAGE_MARK)];
  if (!marks.length) return extract;
  const pages: string[] = [];
  marks.forEach((mark, at) => {
    const n = Number(mark[1]);
    const end = marks[at + 1]?.index ?? body.length;
    while (pages.length < n - 1) pages.push("");
    pages[n - 1] = body.slice(mark.index + mark[0].length, end).trim();
  });
  return {
    ...extract,
    text: pages.filter(Boolean).join("\n\n"),
    pages,
  };
}

/** A page with fewer characters than this has no text of its own: a scanned page. */
const MIN_PAGE_CHARACTERS = 20;

/**
 * A PDF's text by page, with the pages that have no text of their own
 * taken from its extract: the text the server read in a scan.
 */
export function withExtractPages(
  own: string[] | undefined,
  read: string[] | undefined,
): string[] | undefined {
  if (!read) return own;
  const count = Math.max(own?.length ?? 0, read.length);
  return Array.from({ length: count }, (_, at) => {
    const page = own?.[at] ?? "";
    return page.replace(/\s+/g, "").length >= MIN_PAGE_CHARACTERS
      ? page
      : read[at] || page;
  });
}
