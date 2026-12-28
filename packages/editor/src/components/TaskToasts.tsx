import { t } from "@scholarkit/i18n";
import { Check, FileText, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { messageOf, PRIMARY_BUTTON, BUTTON, QUIET_BUTTON } from "./Dialog";
import { cn } from "../lib/cn";

interface TaskAction {
  label: string;
  onSelect: () => void;
}

/** How a task ended: what its toast says, and what it offers. */
export interface TaskEnd {
  title: string;
  detail?: string;
  action?: TaskAction;
}

/** Long work that goes on while the person does something else. */
export interface Task<T> {
  /** What it does now, such as "Reading “guide.pdf”". */
  title: string;
  detail?: string;
  run: () => Promise<T>;
  /** What the toast says once it is done; it stays until the person acts on it. */
  done: (value: T) => TaskEnd;
  /**
   * What the toast says when it failed. Without an action it offers Try again. Null shows nothing,
   * as when something else tells the person.
   */
  failed: (error: unknown) => TaskEnd | null;
}

interface TaskToast extends TaskEnd {
  id: number;
  state: "running" | "done" | "failed";
}

/** The tasks that run, for `TaskToasts` to show, and `start` to add one. */
export function useTasks() {
  const [toasts, setToasts] = useState<TaskToast[]>([]);
  const last = useRef(0);
  // The tasks still wanted: one that was stopped ends without a word.
  const wanted = useRef(new Set<number>());
  useEffect(() => {
    const now = wanted.current;
    return () => now.clear();
  }, []);

  const dismiss = useCallback((id: number) => {
    wanted.current.delete(id);
    setToasts((current) => current.filter((one) => one.id !== id));
  }, []);

  const start = useCallback(
    <T,>(task: Task<T>) => {
      const id = ++last.current;
      const show = (toast: Omit<TaskToast, "id">) =>
        setToasts((current) =>
          current.some((one) => one.id === id)
            ? current.map((one) => (one.id === id ? { id, ...toast } : one))
            : [...current, { id, ...toast }],
        );
      const go = () => {
        wanted.current.add(id);
        show({ state: "running", title: task.title, detail: task.detail });
        task.run().then(
          (value) => {
            if (wanted.current.has(id)) show({ state: "done", ...task.done(value) });
          },
          (error: unknown) => {
            if (!wanted.current.has(id)) return;
            const end = task.failed(error);
            if (!end) return dismiss(id);
            show({
              state: "failed",
              ...end,
              action: end.action ?? { label: t("Try again"), onSelect: go },
            });
          },
        );
      };
      go();
    },
    [dismiss],
  );

  return useMemo(() => ({ toasts, start, dismiss }), [toasts, start, dismiss]);
}

export type Tasks = ReturnType<typeof useTasks>;

/** Why a task failed, in the words the server or the connection gives. */
export const taskFailed = (title: string, error: unknown): TaskEnd => ({
  title,
  detail: messageOf(error),
});

const ICONS = { running: FileText, done: Check, failed: TriangleAlert };

/**
 * The tasks at the bottom right of the window: what is being read or written, and what came of it.
 * The cross stops one that runs, and takes away one that ended.
 */
export function TaskToasts({ tasks: { toasts, dismiss } }: { tasks: Tasks }) {
  return (
    <div className="task-toasts" role="status">
      {toasts.map(({ id, state, title, detail, action }) => {
        const Icon = ICONS[state];
        const close = state === "running" ? t("Stop") : t("Close");
        return (
          <div key={id} className="task-toast" data-state={state}>
            <span className="task-toast-icon">
              <Icon className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="pr-6 font-semibold wrap-break-word">{title}</p>
              {detail && (
                <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>
              )}
              {action && (
                <div className="mt-2.5 flex gap-1.5">
                  <button
                    type="button"
                    className={state === "done" ? PRIMARY_BUTTON : BUTTON}
                    onClick={() => {
                      if (state === "done") dismiss(id);
                      action.onSelect();
                    }}
                  >
                    {action.label}
                  </button>
                  <button
                    type="button"
                    className={QUIET_BUTTON}
                    onClick={() => dismiss(id)}
                  >
                    {state === "done" ? t("Not now") : t("Dismiss")}
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              className={cn(
                "absolute top-2 right-2 grid size-6 place-items-center rounded-md",
                "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
              aria-label={close}
              title={close}
              onClick={() => dismiss(id)}
            >
              <X className="size-3.5" aria-hidden />
            </button>
            {state === "running" && <span className="task-toast-bar" aria-hidden />}
          </div>
        );
      })}
    </div>
  );
}
