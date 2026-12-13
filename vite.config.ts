import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import { buildVersion } from "@scholarkit/updates/vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

// Builds with SENTRY_AUTH_TOKEN (plus SENTRY_ORG and SENTRY_PROJECT) send their source maps to
// Sentry, so error reports show our code, and leave no map in what ships.
const sentryToken = process.env.SENTRY_AUTH_TOKEN;
const sourceMaps = sentryToken
  ? [
      sentryVitePlugin({
        authToken: sentryToken,
        release: { name: `rapport@${version}`, inject: true },
        sourcemaps: { filesToDeleteAfterUpload: ["./dist-web/**/*.map"] },
        telemetry: false,
      }),
    ]
  : [];

// Rapport is a browser app only, served at the root of its own host (rapport.scholarkit.app).
// https://vite.dev/config/
export default defineConfig({
  base: "/",
  build: {
    outDir: "dist-web",
    sourcemap: sentryToken ? "hidden" : false,
  },
  // The build names itself, for "A new version is available".
  plugins: [react(), tailwindcss(), ...sourceMaps, buildVersion()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: {
    alias: [
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
    ],
  },
  clearScreen: false,
  server: {
    port: 1460,
    strictPort: true,
    // `pnpm dev` runs against a Scholarkit server on this computer (`pnpm dev` in apps/api).
    proxy: {
      "/api": {
        target: process.env.RAPPORT_SERVER ?? "http://localhost:4000",
        ws: true,
      },
    },
  },
});
