import { formatDate, formatRelative, t } from "@scholarkit/i18n";

/** "5 min ago", "yesterday", "Monday", "3 Dec": when, as the end of "Edited …". */
export function whenLabel(at: number, now = Date.now()): string {
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return t("just now");
  if (minutes < 60) return formatRelative(-minutes, "minute", { style: "short" });
  const then = new Date(at);
  const today = new Date(now);
  const days = Math.round(
    (new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() -
      new Date(then.getFullYear(), then.getMonth(), then.getDate()).getTime()) /
      86_400_000,
  );
  if (days === 0)
    return formatRelative(-Math.round(minutes / 60), "hour", { style: "short" });
  if (days === 1) return t("yesterday");
  if (days < 7) return formatDate(then, { weekday: "long" });
  return formatDate(then, {
    day: "numeric",
    month: "short",
    ...(then.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}
