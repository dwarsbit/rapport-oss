import { pagesIn } from "./file";
import { readPage, type Page } from "./page";

export type { Difference, Page } from "./page";
export { withPictures } from "./pictures";

export interface DrawioFile {
  pages: Page[];
  /** How many pages couldn't be read. */
  damaged: number;
}

/**
 * Reads a file of draw.io: a .drawio file, or an SVG or PNG picture with its diagram inside. Null
 * when it isn't one. It needs a browser, for XML and HTML.
 */
export function readDrawio(bytes: Uint8Array): DrawioFile | null {
  const pages = pagesIn(bytes);
  if (!pages) return null;
  const read = pages.flatMap(({ name, model }) =>
    model ? [readPage(name, model)] : [],
  );
  return { pages: read, damaged: pages.length - read.length };
}
