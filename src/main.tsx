import React from "react";
import ReactDOM from "react-dom/client";
import { startLanguage } from "@scholarkit/i18n";
import { catalogs } from "./lib/languages";
import { startMonitoring } from "./lib/monitoring";
import "./index.css";
// Light, Dark or the system's, from Settings, before the first paint.
import "./lib/theme";
import { ContextMenuHost } from "@scholarkit/menu";

// After a deploy, an open page can ask for a code file that only the other version has. Reload
// once to get the version now served, instead of leaving part of the page blank. Not again
// within 10 s, so a file that is really missing can't make the page reload over and over.
window.addEventListener("vite:preloadError", (event) => {
  const key = "reloaded-for-new-version";
  try {
    const last = Number(sessionStorage.getItem(key)) || 0;
    if (Date.now() - last < 10_000) return;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  location.reload();
});

void start();

/** The language comes first: the app's modules translate their text as they load. */
async function start() {
  void startMonitoring();
  await startLanguage({ loaders: catalogs, dev: import.meta.env.DEV });
  const [{ App }, { NewVersionCard }, { watchNewVersion }] = await Promise.all([
    import("./App"),
    import("@scholarkit/updates/web/NewVersionCard"),
    import("@scholarkit/updates/web/new-version"),
  ]);
  // The build says when a newer one is served (development builds have no name).
  const newVersion = import.meta.env.PROD
    ? watchNewVersion(import.meta.env.BASE_URL)
    : null;
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
      <ContextMenuHost />
      {newVersion && <NewVersionCard watcher={newVersion} />}
    </React.StrictMode>,
  );
}
