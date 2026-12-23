import qrcode from "qrcode-generator";

/**
 * A QR code's dark modules, as [column, row], with a quiet zone of four
 * around them. Medium error correction, so a scuffed print still reads.
 */
export function qrCells(text: string): {
  size: number;
  cells: Array<[number, number]>;
} {
  const code = qrcode(0, "M");
  code.addData(text, "Byte");
  code.make();
  const count = code.getModuleCount();
  const quiet = 4;
  const cells: Array<[number, number]> = [];
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (code.isDark(row, col)) cells.push([col + quiet, row + quiet]);
    }
  }
  return { size: count + quiet * 2, cells };
}

/** A QR code as one SVG path, one unit for each module. */
export function qrPath(text: string): { size: number; d: string } {
  const { size, cells } = qrCells(text);
  return { size, d: cells.map(([col, row]) => `M${col} ${row}h1v1h-1z`).join("") };
}

/** The QR code as an SVG picture, black on white in dark mode too, so every camera reads it. */
export function QrCode({
  text,
  className,
  label = text,
}: {
  text: string;
  className?: string;
  /** What a screen reader says; the address itself when left out. */
  label?: string;
}) {
  const { size, d } = qrPath(text);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
