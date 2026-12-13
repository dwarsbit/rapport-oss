// Error reports to Sentry, through the Scholarkit API's tunnel (see packages/monitoring). Off
// without VITE_SENTRY_DSN, so a build from a fork sends nothing.

const dsn = import.meta.env.VITE_SENTRY_DSN;

/** Starts error reporting when this build has a DSN. */
export async function startMonitoring(): Promise<void> {
  if (!dsn) return;
  const m = await import("@scholarkit/monitoring/browser");
  m.startBrowserMonitoring({
    dsn,
    tunnel: import.meta.env.VITE_SENTRY_TUNNEL || "/api/monitoring",
    app: "rapport",
    platform: "web",
    release: `rapport@${__APP_VERSION__}`,
    environment: import.meta.env.VITE_SENTRY_ENVIRONMENT || "production",
  });
}
