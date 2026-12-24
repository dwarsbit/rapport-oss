import sans from "@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf?url";
import sansItalic from "@expo-google-fonts/dm-sans/400Regular_Italic/DMSans_400Regular_Italic.ttf?url";
import sansBold from "@expo-google-fonts/dm-sans/600SemiBold/DMSans_600SemiBold.ttf?url";
import sansBoldItalic from "@expo-google-fonts/dm-sans/600SemiBold_Italic/DMSans_600SemiBold_Italic.ttf?url";
import serif from "@expo-google-fonts/stix-two-text/400Regular/STIXTwoText_400Regular.ttf?url";
import serifItalic from "@expo-google-fonts/stix-two-text/400Regular_Italic/STIXTwoText_400Regular_Italic.ttf?url";
import serifBold from "@expo-google-fonts/stix-two-text/600SemiBold/STIXTwoText_600SemiBold.ttf?url";
import serifBoldItalic from "@expo-google-fonts/stix-two-text/600SemiBold_Italic/STIXTwoText_600SemiBold_Italic.ttf?url";
import mono from "@expo-google-fonts/jetbrains-mono/400Regular/JetBrainsMono_400Regular.ttf?url";
import monoItalic from "@expo-google-fonts/jetbrains-mono/400Regular_Italic/JetBrainsMono_400Regular_Italic.ttf?url";
import monoBold from "@expo-google-fonts/jetbrains-mono/600SemiBold/JetBrainsMono_600SemiBold.ttf?url";
import monoBoldItalic from "@expo-google-fonts/jetbrains-mono/600SemiBold_Italic/JetBrainsMono_600SemiBold_Italic.ttf?url";
import more from "@expo-google-fonts/arimo/400Regular/Arimo_400Regular.ttf?url";
import moreItalic from "@expo-google-fonts/arimo/400Regular_Italic/Arimo_400Regular_Italic.ttf?url";
import moreBold from "@expo-google-fonts/arimo/600SemiBold/Arimo_600SemiBold.ttf?url";
import moreBoldItalic from "@expo-google-fonts/arimo/600SemiBold_Italic/Arimo_600SemiBold_Italic.ttf?url";
import signs from "@expo-google-fonts/noto-sans-math/400Regular/NotoSansMath_400Regular.ttf?url";
import type { Mark } from "./scene";
import { FAMILIES, type Face, type Style } from "./text";
import { readFont, type Font } from "./ttf";

const FILES: Record<Face, Partial<Record<Style, string>> & { regular: string }> = {
  sans: {
    regular: sans,
    bold: sansBold,
    italic: sansItalic,
    boldItalic: sansBoldItalic,
  },
  serif: {
    regular: serif,
    bold: serifBold,
    italic: serifItalic,
    boldItalic: serifBoldItalic,
  },
  mono: {
    regular: mono,
    bold: monoBold,
    italic: monoItalic,
    boldItalic: monoBoldItalic,
  },
  more: {
    regular: more,
    bold: moreBold,
    italic: moreItalic,
    boldItalic: moreBoldItalic,
  },
  signs: { regular: signs },
};

/** The font's own name, without the ones to fall back on. */
export const familyOf = (face: Face): string =>
  FAMILIES[face].split(",")[0]!.replaceAll("'", "");
export const isBold = (style: Style) => style === "bold" || style === "boldItalic";
export const isItalic = (style: Style) => style === "italic" || style === "boldItalic";

/** The style a face has for this one: the sign font has only one. */
export const styleIn = (face: Face, style: Style): Style =>
  FILES[face][style] ? style : "regular";

/** Where the bytes of a font come from. Node, in the tests, reads them from disk. */
export type Fetch = (address: string) => Promise<ArrayBuffer>;
const download: Fetch = async (address) => {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`The font answered ${response.status}`);
  return response.arrayBuffer();
};
let source = download;
export const readFontsWith = (own: Fetch) => {
  source = own;
};

const loaded = new Map<string, Promise<Font>>();
export function loadFont(face: Face, style: Style): Promise<Font> {
  const address = FILES[face][style] ?? FILES[face].regular;
  let font = loaded.get(address);
  if (!font) {
    font = source(address).then((bytes) => readFont(new Uint8Array(bytes)));
    // Offline for a moment isn't offline for good.
    font.catch(() => loaded.delete(address));
    loaded.set(address, font);
  }
  return font;
}

/** The characters each font writes in some marks. */
export interface Used {
  face: Face;
  style: Style;
  codes: Set<number>;
}
export function fontsIn(marks: readonly Mark[]): Used[] {
  const used = new Map<string, Used>();
  for (const mark of marks) {
    if (mark.is !== "text") continue;
    for (const { text, face, style: wanted } of mark.line.pieces) {
      if (!face) continue;
      const style = styleIn(face, wanted);
      const key = `${face} ${style}`;
      const one = used.get(key) ?? { face, style, codes: new Set<number>() };
      used.set(key, one);
      for (const char of text) one.codes.add(char.codePointAt(0)!);
    }
  }
  return [...used.values()];
}

/** CSS for a face, for the page and for a canvas. */
export const cssFont = (face: Face | null, style: Style, size: number): string =>
  `${isItalic(style) ? "italic " : ""}${isBold(style) ? 600 : 400} ${size}px ${face ? FAMILIES[face] : "sans-serif"}`;

let shown = false;
/** Lets the page write with our fonts. The browser fetches each one when it is first used. */
export function showFonts() {
  if (shown || typeof FontFace === "undefined" || !document.fonts) return;
  shown = true;
  for (const [face, styles] of Object.entries(FILES) as [Face, typeof FILES.sans][])
    for (const [style, address] of Object.entries(styles) as [Style, string][])
      document.fonts.add(
        new FontFace(familyOf(face), `url("${address}")`, {
          weight: isBold(style) ? "600" : "400",
          style: isItalic(style) ? "italic" : "normal",
          display: "block",
        }),
      );
}
