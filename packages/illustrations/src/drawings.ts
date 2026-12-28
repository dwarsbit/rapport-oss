// The Scholarkit illustrations: "Line and tint". Each drawing is one everyday object in ink, filled
// with paper so it covers what is behind it, with one shape of the Kit icon behind it as its only
// color. Every drawing is 240 × 180. See README.md for the rules a new drawing follows.

/** How a shape is painted. */
export type Kind =
  /** The color: one Kit shape, flat, behind the object. */
  | "tint"
  /** An outline filled with paper, so it covers what is behind it. */
  | "solid"
  /** A line with no fill. */
  | "open"
  /** A flat grey detail, such as sand or a picture on a page. */
  | "grey"
  /** A flat ink detail, such as a keyhole. */
  | "ink"
  /** A grey line. */
  | "greyLine"
  /** A paper line, drawn over an ink line to hollow it out. */
  | "paperLine";

interface Painted {
  k: Kind;
  /** Line weight; 3 when left out. */
  sw?: number;
  dash?: string;
  tf?: string;
}

export type Shape =
  | (Painted & { el: "path"; d: string })
  | (Painted & {
      el: "rect";
      x: number;
      y: number;
      width: number;
      height: number;
      rx?: number;
    })
  | (Painted & { el: "circle"; cx: number; cy: number; r: number })
  | { el: "g"; tf?: string; c: Shape[] };

export const WIDTH = 240;
export const HEIGHT = 180;

export const DRAWINGS = {
  // Welcome, getting started
  lamp: [
    {
      el: "path",
      d: "M58 57A37 37 0 0 1 132 57V78.6Q132 86 124.6 86H65.4Q58 86 58 78.6Z",
      k: "tint",
    },
    { el: "path", d: "M30 158H210", k: "open" },
    { el: "rect", x: 38, y: 148, width: 58, height: 10, rx: 3, k: "solid" },
    { el: "path", d: "M67 148L50 100L104 60", k: "open" },
    { el: "circle", cx: 50, cy: 100, r: 5, k: "solid" },
    {
      el: "path",
      d: "M86 66A34 34 0 0 1 154 66Z",
      k: "solid",
      tf: "rotate(28 120 58)",
    },
    { el: "path", d: "M138 98l10 10M152 86l14 5M126 108l3 14", k: "open", sw: 2.5 },
    {
      el: "g",
      tf: "rotate(-4 170 140)",
      c: [
        { el: "rect", x: 146, y: 126, width: 52, height: 32, rx: 3, k: "solid" },
        { el: "path", d: "M155 136h30M155 147h22", k: "open", sw: 2.25 },
      ],
    },
  ],
  // No projects, no notes
  pages: [
    {
      el: "rect",
      x: 62,
      y: 18,
      width: 96,
      height: 96,
      rx: 9.6,
      k: "tint",
      tf: "rotate(-6 110 66)",
    },
    {
      el: "g",
      tf: "rotate(6 130 96)",
      c: [{ el: "rect", x: 84, y: 36, width: 88, height: 114, rx: 4, k: "solid" }],
    },
    {
      el: "g",
      tf: "rotate(-5 118 92)",
      c: [
        { el: "rect", x: 72, y: 32, width: 88, height: 118, rx: 4, k: "solid" },
        {
          el: "path",
          d: "M88 62h52M88 73h58M88 84h40M88 95h56M88 106h30",
          k: "open",
          sw: 2.25,
        },
        {
          el: "path",
          d: "M140 22V52Q140 60 132 60Q124 60 124 52V30",
          k: "open",
          sw: 2.5,
        },
      ],
    },
  ],
  // Waiting, nothing new today
  mug: [
    { el: "circle", cx: 116, cy: 72, r: 46, k: "tint" },
    { el: "path", d: "M52 158H188", k: "open" },
    { el: "path", d: "M86 84H148V138Q148 158 128 158H106Q86 158 86 138Z", k: "solid" },
    { el: "path", d: "M148 98Q172 98 172 118Q172 138 148 138", k: "open" },
    {
      el: "path",
      d: "M104 70Q96 58 104 46Q112 34 104 22M128 70Q120 58 128 46",
      k: "open",
      sw: 2.5,
    },
  ],
  // Teams: everyone's badge in the shared folder
  badges: [
    { el: "circle", cx: 156, cy: 58, r: 44, k: "tint" },
    {
      el: "g",
      tf: "rotate(-14 80 70)",
      c: [
        { el: "rect", x: 60, y: 34, width: 42, height: 76, rx: 5, k: "solid" },
        { el: "circle", cx: 81, cy: 52, r: 7, k: "open", sw: 2.25 },
        { el: "path", d: "M70 68h22", k: "open", sw: 2.25 },
      ],
    },
    {
      el: "g",
      tf: "rotate(13 160 70)",
      c: [
        { el: "rect", x: 140, y: 34, width: 42, height: 80, rx: 5, k: "solid" },
        { el: "circle", cx: 161, cy: 52, r: 7, k: "open", sw: 2.25 },
        { el: "path", d: "M150 68h22", k: "open", sw: 2.25 },
      ],
    },
    { el: "rect", x: 99, y: 20, width: 44, height: 90, rx: 5, k: "solid" },
    { el: "circle", cx: 121, cy: 40, r: 8, k: "open", sw: 2.25 },
    { el: "path", d: "M109 58h24M109 68h16", k: "open", sw: 2.25 },
    { el: "path", d: "M42 80H92L104 94H200V160H42Z", k: "solid" },
  ],
  // Emails, invites
  envelope: [
    {
      el: "path",
      d: "M84 58A46 46 0 0 1 176 58V98.8Q176 108 166.8 108H93.2Q84 108 84 98.8Z",
      k: "tint",
    },
    { el: "path", d: "M58 70V156H182V70L120 112Z", k: "solid" },
    { el: "rect", x: 82, y: 34, width: 76, height: 74, rx: 3, k: "solid" },
    { el: "path", d: "M96 52h48M96 63h38M96 74h44", k: "open", sw: 2.25 },
    { el: "path", d: "M58 70L120 116L182 70V156H58Z", k: "solid" },
    { el: "path", d: "M58 156L104 104M182 156L136 104", k: "open" },
  ],
  // Empty Binder, no sources
  folder: [
    { el: "circle", cx: 150, cy: 60, r: 42, k: "tint" },
    { el: "path", d: "M44 76H96L108 90H196V158H44Z", k: "solid" },
    {
      el: "g",
      tf: "rotate(12 146 60)",
      c: [
        { el: "rect", x: 122, y: 22, width: 50, height: 64, rx: 3, k: "solid" },
        { el: "path", d: "M132 40h30M132 51h24M132 62h30", k: "open", sw: 2.25 },
      ],
    },
    { el: "path", d: "M84 50q8 -10 20 -12", k: "open", sw: 2.5, dash: "0.1 8" },
  ],
  // No search results
  magnifier: [
    { el: "circle", cx: 104, cy: 60, r: 38, k: "tint" },
    { el: "path", d: "M136 112L178 154", k: "open", sw: 14 },
    { el: "path", d: "M136 112L178 154", k: "paperLine", sw: 8 },
    { el: "circle", cx: 112, cy: 84, r: 40, k: "solid" },
    { el: "path", d: "M90 70A26 26 0 0 1 108 58", k: "open", sw: 2.5 },
  ],
  // Shared, sent, published
  plane: [
    {
      el: "path",
      d: "M124.2 18H189.8Q198 18 198 26.2V100A82 82 0 0 1 116 18Z",
      k: "tint",
    },
    {
      el: "path",
      d: "M42 140q30 -6 46 -30q14 -20 36 -26",
      k: "open",
      sw: 2.5,
      dash: "0.1 9",
    },
    { el: "path", d: "M118 84L204 44L170 128L148 104Z", k: "solid" },
    { el: "path", d: "M204 44L148 104L144 128L160 112", k: "solid" },
  ],
  // All done, nothing to do
  plant: [
    {
      el: "path",
      d: "M70 52A40 40 0 0 1 150 52V108Q150 116 142 116H78Q70 116 70 108Z",
      k: "tint",
    },
    { el: "path", d: "M56 158H184", k: "open" },
    { el: "path", d: "M120 116V60", k: "open" },
    { el: "path", d: "M120 92Q92 92 86 64Q114 64 120 92Z", k: "solid" },
    { el: "path", d: "M120 78Q148 76 156 48Q126 48 120 78Z", k: "solid" },
    { el: "path", d: "M120 62Q108 44 120 26Q132 44 120 62Z", k: "solid" },
    { el: "path", d: "M92 112H148L140 158H100Z", k: "solid" },
  ],
  // No deadlines (Waypoint)
  calendar: [
    { el: "rect", x: 58, y: 18, width: 92, height: 92, rx: 9.2, k: "tint" },
    { el: "rect", x: 72, y: 38, width: 104, height: 116, rx: 6, k: "solid" },
    { el: "path", d: "M72 66H176", k: "open" },
    { el: "path", d: "M96 30V48M152 30V48", k: "open" },
    { el: "rect", x: 86, y: 78, width: 18, height: 14, rx: 3, k: "grey" },
    { el: "rect", x: 86, y: 102, width: 18, height: 14, rx: 3, k: "grey" },
    { el: "rect", x: 86, y: 126, width: 18, height: 14, rx: 3, k: "grey" },
    { el: "rect", x: 114, y: 78, width: 18, height: 14, rx: 3, k: "grey" },
    { el: "rect", x: 114, y: 102, width: 18, height: 14, rx: 3, k: "grey" },
    { el: "rect", x: 114, y: 126, width: 18, height: 14, rx: 3, k: "grey" },
    { el: "rect", x: 142, y: 78, width: 18, height: 14, rx: 3, k: "grey" },
    { el: "rect", x: 142, y: 102, width: 18, height: 14, rx: 3, k: "ink" },
    { el: "rect", x: 142, y: 126, width: 18, height: 14, rx: 3, k: "grey" },
  ],
  // Nothing on the timeline (Binder)
  timeline: [
    { el: "rect", x: 58, y: 14, width: 78, height: 78, rx: 7.8, k: "tint" },
    { el: "path", d: "M20 104H220", k: "open" },
    {
      el: "path",
      d: "M36 98v12M60 98v12M108 98v12M132 98v12M180 98v12M204 98v12",
      k: "open",
      sw: 2.25,
    },
    { el: "path", d: "M84 104V80M156 104V126", k: "open" },
    { el: "rect", x: 48, y: 30, width: 72, height: 50, rx: 4, k: "solid" },
    { el: "path", d: "M58 43h20", k: "open", sw: 4 },
    { el: "path", d: "M58 56h50M58 67h36", k: "open", sw: 2.25 },
    { el: "rect", x: 122, y: 126, width: 68, height: 40, rx: 4, k: "solid" },
    { el: "path", d: "M132 139h18", k: "open", sw: 4 },
    { el: "path", d: "M132 152h46", k: "open", sw: 2.25 },
    { el: "circle", cx: 84, cy: 104, r: 8, k: "ink" },
    { el: "circle", cx: 156, cy: 104, r: 8, k: "ink" },
  ],
  // No flashcards (Primer)
  cards: [
    { el: "path", d: "M72 22H136Q144 22 144 30V102A80 80 0 0 1 64 22Z", k: "tint" },
    {
      el: "g",
      tf: "rotate(-14 110 110)",
      c: [{ el: "rect", x: 62, y: 70, width: 96, height: 66, rx: 5, k: "solid" }],
    },
    {
      el: "g",
      tf: "rotate(-2 120 110)",
      c: [{ el: "rect", x: 72, y: 72, width: 96, height: 66, rx: 5, k: "solid" }],
    },
    {
      el: "g",
      tf: "rotate(10 130 108)",
      c: [
        { el: "rect", x: 84, y: 70, width: 96, height: 66, rx: 5, k: "solid" },
        { el: "path", d: "M98 92h52M98 103h38", k: "open", sw: 2.25 },
        { el: "path", d: "M98 116h20", k: "open", sw: 2.25 },
      ],
    },
  ],
  // No recordings (Rapport)
  microphone: [
    { el: "circle", cx: 148, cy: 56, r: 38, k: "tint" },
    { el: "path", d: "M78 158H162", k: "open" },
    { el: "rect", x: 102, y: 28, width: 36, height: 72, rx: 18, k: "solid" },
    { el: "path", d: "M108 52h10M108 64h10M108 76h10", k: "open", sw: 2.25 },
    { el: "path", d: "M88 76Q88 116 120 116Q152 116 152 76", k: "open" },
    { el: "path", d: "M120 116V158M100 158H140", k: "open" },
  ],
  // No posters or sites (Cursive)
  easel: [
    {
      el: "rect",
      x: 56,
      y: 14,
      width: 88,
      height: 88,
      rx: 8.8,
      k: "tint",
      tf: "rotate(4 100 58)",
    },
    { el: "path", d: "M92 132L74 166M148 132L166 166M120 132V166", k: "open" },
    { el: "rect", x: 70, y: 30, width: 100, height: 102, rx: 4, k: "solid" },
    { el: "rect", x: 84, y: 46, width: 34, height: 26, rx: 3, k: "grey" },
    { el: "path", d: "M126 50h30M126 61h22", k: "open", sw: 2.25 },
    { el: "path", d: "M84 86h72M84 97h60M84 108h68M84 119h40", k: "open", sw: 2.25 },
  ],
  // Two-step, security
  padlock: [
    {
      el: "path",
      d: "M68 52A38 38 0 0 1 144 52V98.4Q144 106 136.4 106H75.6Q68 106 68 98.4Z",
      k: "tint",
    },
    { el: "path", d: "M96 82V62A24 24 0 0 1 144 62V82", k: "open" },
    { el: "rect", x: 82, y: 80, width: 76, height: 72, rx: 10, k: "solid" },
    { el: "circle", cx: 120, cy: 110, r: 7, k: "ink" },
    { el: "path", d: "M120 112V130", k: "open", sw: 5 },
  ],
  // Offline, something went wrong
  plug: [
    {
      el: "path",
      d: "M129.4 26H188.6Q196 26 196 33.4V100A74 74 0 0 1 122 26Z",
      k: "tint",
      tf: "rotate(90 159 63)",
    },
    { el: "path", d: "M24 138Q60 138 73 108", k: "open" },
    {
      el: "rect",
      x: 70,
      y: 80,
      width: 42,
      height: 34,
      rx: 6,
      k: "solid",
      tf: "rotate(-30 91 97)",
    },
    { el: "path", d: "M113.2 93.4L123.6 87.4M105.2 79.6L115.6 73.6", k: "open" },
    { el: "rect", x: 150, y: 56, width: 52, height: 70, rx: 10, k: "solid" },
    { el: "path", d: "M168 82v10M184 82v10", k: "open", sw: 4.5 },
    { el: "path", d: "M132 60l-6 -8M140 50l-2 -10M146 64l8 -6", k: "open", sw: 2.5 },
  ],
  // Limit reached, wait a moment
  hourglass: [
    { el: "circle", cx: 107, cy: 73, r: 43, k: "tint" },
    { el: "path", d: "M92 26H148M92 154H148", k: "open" },
    {
      el: "path",
      d: "M98 26Q98 70 120 90Q98 110 98 154H142Q142 110 120 90Q142 70 142 26Z",
      k: "solid",
    },
    { el: "path", d: "M108 148Q108 128 120 120Q132 128 132 148Z", k: "grey" },
    { el: "path", d: "M110 52H130Q128 66 120 74Q112 66 110 52Z", k: "grey" },
    { el: "path", d: "M120 90V114", k: "greyLine" },
  ],
  // Page not found
  signpost: [
    {
      el: "path",
      d: "M98 48A38 38 0 0 1 174 48V102.4Q174 110 166.4 110H105.6Q98 110 98 102.4Z",
      k: "tint",
    },
    { el: "path", d: "M70 158H170", k: "open" },
    { el: "path", d: "M120 40V158", k: "open" },
    { el: "path", d: "M78 46H156L170 60L156 74H78Z", k: "solid" },
    { el: "path", d: "M162 86H84L70 100L84 114H162Z", k: "solid" },
    { el: "path", d: "M90 60h44", k: "open", sw: 2.25 },
    { el: "path", d: "M98 100h44", k: "open", sw: 2.25 },
  ],
  // Website scenes
  window: [
    { el: "path", d: "M126 22H190Q198 22 198 30V102A80 80 0 0 1 118 22Z", k: "tint" },
    { el: "rect", x: 64, y: 24, width: 112, height: 122, rx: 5, k: "open" },
    { el: "path", d: "M120 24V146M64 85H176", k: "open" },
    { el: "path", d: "M54 156H186", k: "open" },
  ],
  // Sync, desktop and browser
  cloud: [
    { el: "circle", cx: 99, cy: 65, r: 39, k: "tint" },
    {
      el: "path",
      d: "M70 120Q46 120 46 98Q46 76 70 76Q74 50 102 46Q128 44 138 66Q148 56 162 60Q182 66 180 88Q198 92 196 108Q194 122 176 120Z",
      k: "solid",
    },
    { el: "path", d: "M104 104l12 -12l12 12M116 92v30", k: "open" },
    { el: "path", d: "M144 116l12 12l12 -12M156 128v-30", k: "open" },
  ],
  // The desktop apps
  laptop: [
    { el: "circle", cx: 164, cy: 62, r: 44, k: "tint" },
    { el: "rect", x: 52, y: 40, width: 136, height: 92, rx: 8, k: "solid" },
    { el: "path", d: "M34 146H206L198 132H42Z", k: "solid" },
    { el: "path", d: "M86 42V130M64 58h10M64 70h10M64 82h10", k: "open", sw: 2.25 },
    { el: "path", d: "M102 62h52M102 78h68M102 92h60M102 106h38", k: "open", sw: 2.25 },
  ],
  // The phone apps
  phone: [
    {
      el: "path",
      d: "M128 28H180Q188 28 188 36V100H182A62 62 0 0 1 120 38V36Q120 28 128 28Z",
      k: "tint",
    },
    { el: "rect", x: 82, y: 24, width: 76, height: 136, rx: 13, k: "solid" },
    { el: "path", d: "M110 36h20M108 150h24", k: "open" },
    { el: "path", d: "M96 62h48M96 76h40M96 90h48M96 104h28", k: "open", sw: 2.25 },
  ],
} satisfies Record<string, Shape[]>;

export type IllustrationName = keyof typeof DRAWINGS;

export const ILLUSTRATION_NAMES = Object.keys(DRAWINGS) as IllustrationName[];
