// Makes the phone app icons from assets/phone-icon.json: Android's launcher icons (an adaptive
// icon, the page and sound wave in front of plain slate blue) and the iPhone's AppIcon set. Run it after
// changing the phone icon, and after `tauri ios init`: `pnpm icons:phone`.
//
// The desktop icons in src-tauri/icons are left alone: they keep the tile's margin and rounding,
// which a phone adds itself. App Store Connect refuses an iPhone icon with an alpha channel, also a
// fully opaque one, so the iOS files are written again as RGB.

import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import process from "node:process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, inflateSync } from "node:zlib";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const res = join(app, "src-tauri/gen/android/app/src/main/res");
const iosSet = join(app, "src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset");

const out = mkdtempSync(join(tmpdir(), "rapport-icons-"));
try {
  const made = spawnSync(
    "pnpm",
    ["exec", "tauri", "icon", "assets/phone-icon.json", "-o", out],
    {
      cwd: app,
      stdio: "inherit",
    },
  );
  if (made.status !== 0) process.exit(made.status ?? 1);

  cpSync(join(out, "android"), res, { recursive: true });
  console.log(`Android icons written to ${res}`);

  if (existsSync(iosSet)) {
    for (const name of readdirSync(join(out, "ios"))) {
      if (!name.endsWith(".png")) continue;
      writeFileSync(
        join(iosSet, name),
        withoutAlpha(readFileSync(join(out, "ios", name))),
      );
    }
    console.log(`iPhone icons written to ${iosSet}`);
  } else {
    console.log(
      "No iOS project yet (src-tauri/gen/apple): run `pnpm tauri ios init` first for the iPhone icons.",
    );
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}

/** An 8-bit RGBA PNG as an RGB PNG, the alpha dropped. Any other PNG comes back as it is. */
export function withoutAlpha(png) {
  const chunks = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    chunks.push({
      type: png.toString("latin1", at + 4, at + 8),
      data: png.subarray(at + 8, at + 8 + length),
    });
    at += 12 + length;
  }
  const header = chunks.find((chunk) => chunk.type === "IHDR").data;
  const [width, height] = [header.readUInt32BE(0), header.readUInt32BE(4)];
  const [depth, color, interlace] = [header[8], header[9], header[12]];
  if (depth !== 8 || color !== 6 || interlace !== 0) return png;

  const packed = inflateSync(
    Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data)),
  );
  const stride = width * 4;
  const rgba = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = packed[y * (stride + 1)];
    const line = packed.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? rgba[y * stride + x - 4] : 0;
      const up = y > 0 ? rgba[(y - 1) * stride + x] : 0;
      const corner = x >= 4 && y > 0 ? rgba[(y - 1) * stride + x - 4] : 0;
      const guess =
        filter === 1
          ? left
          : filter === 2
            ? up
            : filter === 3
              ? (left + up) >> 1
              : filter === 4
                ? paeth(left, up, corner)
                : 0;
      rgba[y * stride + x] = (line[x] + guess) & 0xff;
    }
  }

  const rgb = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      rgba.copy(
        rgb,
        y * (width * 3 + 1) + 1 + x * 3,
        y * stride + x * 4,
        y * stride + x * 4 + 3,
      );

  const newHeader = Buffer.from(header);
  newHeader[9] = 2;
  return Buffer.concat([
    png.subarray(0, 8),
    chunk("IHDR", newHeader),
    chunk("IDAT", deflateSync(rgb, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
