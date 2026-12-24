/// <reference types="node" />
import { readFile } from "node:fs/promises";
import { readFontsWith } from "./fonts";

/** Lets the tests, which have no server, read our fonts from disk. */
export const readFontsFromDisk = () =>
  readFontsWith(async (address) => {
    const bytes = await readFile(
      address.replace(/^\/@fs/, "").replace(/^\/node_modules/, "node_modules"),
    );
    return new Uint8Array(bytes).buffer;
  });
