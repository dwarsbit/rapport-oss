import { isDesktop } from "@scholarkit/editor/lib/platform";

/** Is this the phone app (Tauri on iOS or Android), not the desktop app or the browser? */
export const isPhone =
  isDesktop &&
  typeof navigator !== "undefined" &&
  /Android|iPhone|iPad|iPod/.test(navigator.userAgent);
