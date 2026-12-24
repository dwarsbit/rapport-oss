import type { CSSProperties } from "react";

export interface KitLoaderProps {
  /** Width and height in pixels. 28 on a loading screen; the four colors need about 24 to read. */
  size?: number;
  /**
   * What is loading, for screen readers, where no text next to the loader says it.
   * Left out, the loader is decorative and hidden from them.
   */
  label?: string;
  className?: string;
}

/**
 * The Scholarkit loader: the four shapes of the Kit icon, going round its grid. For a
 * loading screen, where the whole app or project is on its way. Small waits next to a
 * line of text or in a button keep the one-color ring. It needs `kit-loader.css`.
 */
export function KitLoader({ size = 28, label, className }: KitLoaderProps) {
  return (
    <span
      className={className ? `sk-kit-loader ${className}` : "sk-kit-loader"}
      style={{ "--sk-kit-size": `${size}px` } as CSSProperties}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {/* Square, circle, quarter circle, arch: the icon's places, row by row. */}
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}
