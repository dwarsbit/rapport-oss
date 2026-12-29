import { autoUpdate, computePosition, flip, offset, shift } from "@floating-ui/dom";
import { formatDate, t } from "@scholarkit/i18n";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";

/** A day as files keep it: "2026-12-09". */
type Day = string;

const pad = (value: number) => String(value).padStart(2, "0");
const toDay = (date: Date): Day =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const fromDay = (day: Day): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return toDay(date) === day ? date : null;
};
const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const shiftMonth = (date: Date, months: number) => {
  const last = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate();
  return new Date(
    date.getFullYear(),
    date.getMonth() + months,
    Math.min(date.getDate(), last),
  );
};

/** The six weeks a month's page shows, from the Monday on or before the 1st. */
export function monthPage(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}

export interface DateFieldProps {
  /** The day, as "2026-12-09", or "" for none. */
  value: Day;
  onChange: (value: Day) => void;
  /** The first and the last day that can be picked. */
  min?: Day;
  max?: Day;
  /** Shown when there is no day. */
  placeholder?: string;
  /** With it, the calendar offers to take the day away. */
  clearable?: boolean;
  /** Without it there is no calendar icon, for where one beside the field's name says enough. */
  icon?: boolean;
  /** Opens the month as soon as the field shows. */
  autoOpen?: boolean;
  id?: string;
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
}

/**
 * A field to pick a day, in the UI kit's style rather than the system's:
 * it shows the day in the interface language ("Dec 9, 2026") and opens a
 * month to pick from. Arrows move by a day or a week, Page Up and Page
 * Down by a month, Enter picks and Escape closes.
 */
export function DateField({
  value,
  onChange,
  min,
  max,
  placeholder,
  clearable = false,
  icon = true,
  autoOpen = false,
  id,
  className,
  disabled,
  "aria-label": ariaLabel,
}: DateFieldProps) {
  const [open, setOpen] = useState(false);
  // Inside a modal dialog the month goes into the dialog, or the dialog's
  // top layer would cover it.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [focus, setFocus] = useState<Date>(() => fromDay(value) ?? new Date());
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const chosen = fromDay(value);
  const today = toDay(new Date());
  const allowed = (day: Day) => !(min && day < min) && !(max && day > max);

  const show = () => {
    if (disabled) return;
    const start = fromDay(value) ?? new Date();
    setFocus(
      min && toDay(start) < min
        ? (fromDay(min) ?? start)
        : max && toDay(start) > max
          ? (fromDay(max) ?? start)
          : start,
    );
    setHost(trigger.current?.closest("dialog") ?? document.body);
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };
  const pick = (date: Date) => {
    const day = toDay(date);
    if (!allowed(day)) return;
    close();
    if (day !== value) onChange(day);
  };

  const opened = useRef(false);
  useEffect(() => {
    if (!autoOpen || opened.current) return;
    opened.current = true;
    show();
  });

  useLayoutEffect(() => {
    const anchor = trigger.current;
    const floating = panel.current;
    if (!open || !anchor || !floating) return;
    return autoUpdate(anchor, floating, () => {
      void computePosition(anchor, floating, {
        strategy: "fixed",
        placement: "bottom-start",
        middleware: [offset(4), flip({ padding: 8 }), shift({ padding: 8 })],
      }).then(({ x, y }) => {
        floating.style.left = `${x}px`;
        floating.style.top = `${y}px`;
        floating.style.opacity = "1";
      });
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || trigger.current?.contains(target)) return;
      setOpen(false);
    };
    const blur = () => setOpen(false);
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("blur", blur);
    };
  }, [open]);

  const onPanelKeyDown = (event: React.KeyboardEvent) => {
    const moves: Record<string, () => Date> = {
      ArrowLeft: () => addDays(focus, -1),
      ArrowRight: () => addDays(focus, 1),
      ArrowUp: () => addDays(focus, -7),
      ArrowDown: () => addDays(focus, 7),
      PageUp: () => shiftMonth(focus, -1),
      PageDown: () => shiftMonth(focus, 1),
      Home: () => addDays(focus, -((focus.getDay() + 6) % 7)),
      End: () => addDays(focus, 6 - ((focus.getDay() + 6) % 7)),
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      setFocus(move());
    } else if (event.key === "Enter" || event.key === " ") {
      // A button in the month takes its own Enter.
      if ((event.target as HTMLElement).closest("[data-own-keys]")) return;
      event.preventDefault();
      pick(focus);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") {
      event.preventDefault();
      close();
    }
  };

  const page = monthPage(focus.getFullYear(), focus.getMonth());
  const NAV =
    "grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground";

  return (
    <>
      <button
        ref={trigger}
        type="button"
        id={id}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        className={cn(
          "inline-flex items-center gap-1.5 text-left whitespace-nowrap disabled:opacity-50",
          className,
        )}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            show();
          }
        }}
      >
        <span
          className={cn("min-w-0 flex-1 truncate", !chosen && "text-muted-foreground")}
        >
          {chosen
            ? formatDate(chosen, { month: "short", day: "numeric", year: "numeric" })
            : (placeholder ?? t("No date"))}
        </span>
        {icon && (
          <Calendar className="size-3.5 flex-none text-muted-foreground" aria-hidden />
        )}
      </button>
      {open &&
        host &&
        createPortal(
          <div
            ref={panel}
            id={panelId}
            role="dialog"
            data-month
            aria-label={ariaLabel ?? t("Pick a day")}
            tabIndex={-1}
            className="popover fixed top-0 left-0 z-[70] w-[236px] p-2 text-[13px] outline-none"
            style={{ opacity: 0 }}
            onKeyDown={onPanelKeyDown}
          >
            <div className="flex items-center gap-1 px-1 pb-1.5">
              <span className="flex-1 font-medium" aria-live="polite">
                {formatDate(focus, { month: "long", year: "numeric" })}
              </span>
              <button
                type="button"
                data-own-keys
                tabIndex={-1}
                className={NAV}
                aria-label={t("Previous month")}
                title={t("Previous month")}
                onClick={() => setFocus(shiftMonth(focus, -1))}
              >
                <ChevronLeft className="size-3.5" aria-hidden />
              </button>
              <button
                type="button"
                data-own-keys
                tabIndex={-1}
                className={NAV}
                aria-label={t("Next month")}
                title={t("Next month")}
                onClick={() => setFocus(shiftMonth(focus, 1))}
              >
                <ChevronRight className="size-3.5" aria-hidden />
              </button>
            </div>
            <div className="grid grid-cols-7 text-center" role="grid">
              {page.slice(0, 7).map((date) => (
                <span
                  key={date.getDay()}
                  className="pb-1 text-2xs text-muted-foreground"
                  aria-hidden
                >
                  {formatDate(date, { weekday: "narrow" })}
                </span>
              ))}
              {page.map((date) => {
                const day = toDay(date);
                const off = !allowed(day);
                return (
                  <button
                    key={day}
                    type="button"
                    data-own-keys
                    tabIndex={-1}
                    disabled={off}
                    aria-label={formatDate(date, { dateStyle: "full" })}
                    aria-pressed={day === value}
                    aria-current={day === today ? "date" : undefined}
                    onClick={() => pick(date)}
                    className={cn(
                      "grid h-7 place-items-center rounded-md tabular-nums enabled:hover:bg-muted disabled:opacity-35",
                      date.getMonth() !== focus.getMonth() && "text-muted-foreground",
                      day === today &&
                        day !== value &&
                        "font-semibold text-tint-foreground",
                      day === toDay(focus) && "ring-1 ring-ring",
                      day === value &&
                        "bg-primary-fill font-medium text-primary-foreground enabled:hover:bg-primary-fill",
                    )}
                  >
                    {date.getDate()}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex items-center gap-1 border-t pt-1.5">
              <button
                type="button"
                data-own-keys
                tabIndex={-1}
                disabled={!allowed(today)}
                className="h-6 rounded-md px-2 text-xs font-medium text-tint-foreground enabled:hover:bg-tint-soft disabled:opacity-40"
                onClick={() => pick(new Date())}
              >
                {t("Today")}
              </button>
              <span className="flex-1" />
              {clearable && value && (
                <button
                  type="button"
                  data-own-keys
                  tabIndex={-1}
                  className="h-6 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => {
                    close();
                    onChange("");
                  }}
                >
                  {t("No date")}
                </button>
              )}
            </div>
          </div>,
          host,
        )}
    </>
  );
}
