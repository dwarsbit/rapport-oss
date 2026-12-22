// Makes the start function of every Tauri plugin's iPhone half public, before a release build.
//
//   node packages/mobile/scripts/ios-plugins.mjs
//
// From Xcode 27 on, a release build drops the functions that nothing in Swift calls and that aren't
// public, also when they carry a C name for Rust: "Undefined symbols: _init_plugin_iap".
// tauri-plugin-iap declares its function that way (0.9.1 up to 0.10.0-rc.11). Runs in the phone
// workflow (phone.yml), in the app's folder, and changes cargo's unpacked copies of the plugins.
// Remove it once no plugin needs it: then it prints nothing.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const START = /(@_cdecl\("init_plugin_\w+"\)\s+)func /g;

/** @type {{ packages: { name: string, version: string, manifest_path: string }[] }} */
const metadata = JSON.parse(
  execFileSync(
    "cargo",
    [
      "metadata",
      "--format-version=1",
      "--locked",
      "--manifest-path=src-tauri/Cargo.toml",
    ],
    {
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["ignore", "pipe", "inherit"],
    },
  ),
);

for (const { name, version, manifest_path } of metadata.packages) {
  const sources = join(dirname(manifest_path), "ios", "Sources");
  if (!existsSync(sources)) continue;
  for (const file of readdirSync(sources, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".swift")) continue;
    const path = join(sources, file);
    const swift = readFileSync(path, "utf8");
    const fixed = swift.replace(START, "$1public func ");
    if (fixed === swift) continue;
    writeFileSync(path, fixed);
    console.log(`${name} ${version}: made its start function public`);
  }
}
