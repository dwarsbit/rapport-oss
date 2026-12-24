import type { Color, ColorName } from "./model";

/** The colors of our apps for a light and a dark sheet: [fill, line]. */
export const PALETTE: Record<
  ColorName,
  { light: readonly [string, string]; dark: readonly [string, string] }
> = {
  white: { light: ["#ffffff", "#17131a"], dark: ["#1d1920", "#e9e6ea"] },
  gray: { light: ["#f1f0f2", "#6b6570"], dark: ["#2b272e", "#a9a3ae"] },
  petrol: { light: ["#e2f0f1", "#0f5b62"], dark: ["#12353a", "#7cc3ca"] },
  ochre: { light: ["#faf0da", "#a47414"], dark: ["#3b2e12", "#e3b95c"] },
  rust: { light: ["#f8e8df", "#9a4a1c"], dark: ["#3f2417", "#e69e74"] },
  plum: { light: ["#f0e7f1", "#623e64"], dark: ["#352638", "#c9a0cc"] },
  moss: { light: ["#ebf2e1", "#4e6b2a"], dark: ["#273319", "#9dbe6e"] },
  slate: { light: ["#e5ebf6", "#34508a"], dark: ["#1e2940", "#94aee3"] },
  raspberry: { light: ["#f8e8eb", "#b64466"], dark: ["#3f1f29", "#ed98ab"] },
};

const INK = { light: "#17131a", dark: "#f4f2f5" };

export interface Paint {
  fill: string | null;
  line: string;
  /** The color of text on the fill. */
  ink: string;
}

/** How bright a color looks, from 0 to 1. */
export function brightness(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  return 0.299 * r! + 0.587 * g! + 0.114 * b!;
}

export function paintOf(color: Color, dark = false): Paint {
  const scheme = dark ? "dark" : "light";
  if (typeof color === "string") {
    const [fill, line] = PALETTE[color][scheme];
    return { fill, line, ink: INK[scheme] };
  }
  const { fill, line } = color;
  return {
    fill,
    line,
    // Someone's own color stays the same in the dark, so its text does too.
    ink: fill ? (brightness(fill) < 0.55 ? "#ffffff" : INK.light) : INK[scheme],
  };
}
