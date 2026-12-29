/* The assistant fills in a property for the entries a table shows, as suggestions to accept or reject. */
import { Check, Sparkles, X } from "lucide-react";
import {
  dismissTask,
  holdTask,
  isRunning,
  refreshTasks,
  samePlace,
  stopTask,
  taskProblem,
  taskResult,
  tryTaskAgain,
  useTaskList,
  type TaskAnswer,
} from "@scholarkit/account-menu";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatNumber, t, tn } from "@scholarkit/i18n";
import {
  cellOf,
  cellText,
  fieldName,
  isFillable,
  type CellValue,
  type Entry,
  type Field,
  type FillData,
  type FillHost,
  valueFromAnswer,
} from "../lib/database";
import { Select } from "./Select";

/** A fill in progress or done: the property, how far it got and what it proposes. */
export interface FillState {
  field: Field;
  /** Proposed values, by entry path. */
  proposed: Map<string, CellValue>;
  done: number;
  total: number;
  running: boolean;
  /** Entries the page didn't answer for. */
  unknown: number;
  problem: string | null;
}

const isBlank = (value: CellValue) =>
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0) ||
  value === false;

// Suggestions someone rejected, by task: they stay away when the app opens again.
const REJECTED = "scholarkit.fill-rejected";

function readRejected(): Record<string, string[]> {
  try {
    return JSON.parse(localStorage.getItem(REJECTED) ?? "{}") as Record<
      string,
      string[]
    >;
  } catch {
    return {};
  }
}

function keepRejected(task: string, entries: string[] | null) {
  const { [task]: _old, ...others } = readRejected();
  try {
    localStorage.setItem(
      REJECTED,
      JSON.stringify(entries ? { ...others, [task]: entries } : others),
    );
  } catch {
    // Storage is full or off: they are back when the app opens again.
  }
}

/**
 * The fill of a database: one task in the background, whose answers are suggestions until they are
 * accepted or rejected. It goes on when the database or the app closes.
 */
export function useFill(
  host: FillHost | undefined,
  path: string,
  fields: Field[],
  entries: Entry[],
) {
  const tasks = useTaskList();
  const mine = host
    ? tasks.filter(
        (task) =>
          task.kind === "fill" &&
          task.app === host.app &&
          task.place.path === path &&
          samePlace(task.place, host.place),
      )
    : [];
  const task = mine.at(-1);
  const id = task?.id;
  /** One that is on its way to the server, or that couldn't start. */
  const [early, setEarly] = useState<{
    field: Field;
    total: number;
    problem: string | null;
  } | null>(null);
  const [result, setResult] = useState<{
    id: string;
    data: FillData;
    answers: (TaskAnswer | null)[];
  } | null>(null);
  const [rejected, setRejected] = useState<{ id: string; entries: string[] } | null>(
    null,
  );

  // The table shows it itself: no card says that it is ready.
  useEffect(() => (id ? holdTask(id) : undefined), [id]);
  const done = task?.done;
  const phase = task?.state;
  useEffect(() => {
    if (!id) return;
    let gone = false;
    taskResult(id).then(
      ({ data, answers }) => {
        if (!gone) setResult({ id, data: data as unknown as FillData, answers });
      },
      () => {
        // Offline: read again with the next answer, or when the database opens again.
      },
    );
    return () => {
      gone = true;
    };
  }, [id, done, phase]);

  const read = result && result.id === id ? result : null;
  const away = rejected && rejected.id === id ? rejected.entries : null;
  /** What the answers say for the entries, and which of it still waits for the person. */
  const found = useMemo(() => {
    if (!read) return null;
    const { data, answers } = read;
    const declined = away ?? readRejected()[read.id] ?? [];
    const field = fields.find(({ key }) => key === data.field.key) ?? data.field;
    const now = new Map(entries.map((entry) => [entry.path, entry]));
    const proposed = new Map<string, CellValue>();
    let unknown = 0;
    let known = 0;
    data.entries.forEach((entryPath, at) => {
      const answer = answers[at];
      if (!answer) return;
      const value =
        "reply" in answer ? valueFromAnswer(field, answer.reply.content) : null;
      if (isBlank(value)) return void unknown++;
      known++;
      const entry = now.get(entryPath);
      if (!entry || declined.includes(entryPath)) return;
      const has = cellOf(entry, field.key, field.kind);
      if (cellText(has) !== cellText(value)) proposed.set(entryPath, value);
    });
    return { field, proposed, unknown, known };
  }, [read, fields, entries, away]);

  const running = task !== undefined && isRunning(task);
  const clear = () => {
    setEarly(null);
    for (const one of mine) {
      keepRejected(one.id, null);
      void dismissTask(one.id);
    }
  };
  // Every suggestion is accepted or rejected: the fill is over.
  const over =
    task !== undefined &&
    task.state !== "failed" &&
    !running &&
    // Every answer is read, not only those that were in a moment ago.
    read !== null &&
    read.answers.filter(Boolean).length >= task.done &&
    found !== null &&
    found.known > 0 &&
    found.proposed.size === 0;
  const finish = useRef(clear);
  useEffect(() => {
    finish.current = clear;
  });
  useEffect(() => {
    if (over) finish.current();
  }, [over]);

  const state: FillState | null =
    task && found && !over
      ? {
          field: found.field,
          proposed: found.proposed,
          done: task.done,
          total: task.total,
          running,
          unknown: found.unknown,
          problem: task.state === "failed" ? taskProblem(task) : null,
        }
      : early
        ? {
            field: early.field,
            proposed: new Map(),
            done: 0,
            total: early.total,
            running: early.problem === null,
            unknown: 0,
            problem: early.problem,
          }
        : null;

  const start = async (
    shown: Entry[],
    field: Field,
    ask: string,
    onlyEmpty: boolean,
  ) => {
    if (!host) return;
    const todo = shown.filter(
      (entry) => !onlyEmpty || isBlank(cellOf(entry, field.key, field.kind)),
    );
    if (!todo.length) return;
    clear();
    setEarly({ field, total: todo.length, problem: null });
    try {
      await host.start(path, field, ask, todo);
      setEarly(null);
    } catch (error) {
      setEarly({
        field,
        total: todo.length,
        problem: error instanceof Error ? error.message : String(error),
      });
    }
  };

  /** Drops one suggestion; an accepted one has its value in the cell. */
  const settle = (entry: string) => {
    if (!id) return;
    const next = [...(away ?? (id ? readRejected()[id] : null) ?? []), entry];
    keepRejected(id, next);
    setRejected({ id, entries: next });
  };

  return {
    state,
    start,
    stop: () => {
      if (id) void stopTask(id).catch(() => {});
    },
    /** Goes on with one that stopped halfway; undefined for one that never started. */
    tryAgain: id
      ? () => void tryTaskAgain(id).catch(() => void refreshTasks())
      : undefined,
    settle,
    clear,
  };
}

/** A proposed value as it reads in a cell. */
export const proposedText = (value: CellValue) =>
  typeof value === "boolean"
    ? value
      ? t("Yes")
      : t("No")
    : typeof value === "number"
      ? formatNumber(value)
      : cellText(value);

/** What to fill in: the property, what the assistant should look for, and which entries. */
export function FillMenu({
  fields,
  entries,
  onStart,
}: {
  fields: Field[];
  entries: Entry[];
  onStart: (field: Field, ask: string, onlyEmpty: boolean) => void;
}) {
  const fillable = fields.filter((field) => isFillable(field.kind));
  const [key, setKey] = useState(
    () =>
      fillable.find((field) =>
        entries.some((entry) => isBlank(cellOf(entry, field.key, field.kind))),
      )?.key ??
      fillable[0]?.key ??
      "",
  );
  const [ask, setAsk] = useState("");
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const field = fillable.find((other) => other.key === key);
  const count = field
    ? entries.filter(
        (entry) => !onlyEmpty || isBlank(cellOf(entry, field.key, field.kind)),
      ).length
    : 0;
  if (!fillable.length)
    return (
      <p className="w-64 p-1 text-muted-foreground">
        {t("Add a text, number or select property for the assistant to fill in.")}
      </p>
    );
  return (
    <form
      className="flex w-72 flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (field && count) onStart(field, ask.trim(), onlyEmpty);
      }}
    >
      <Select
        value={key}
        aria-label={t("Property to fill in")}
        options={fillable.map((other) => ({
          value: other.key,
          label: fieldName(other),
        }))}
        onChange={setKey}
      />
      <textarea
        value={ask}
        rows={3}
        aria-label={t("What to fill in")}
        placeholder={t("What to fill in, such as the number of participants")}
        onChange={(event) => setAsk(event.target.value)}
        className="db-field resize-none py-1.5"
        style={{ height: "auto", minHeight: 64 }}
      />
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className="prop-check"
          checked={onlyEmpty}
          onChange={(event) => setOnlyEmpty(event.target.checked)}
        />
        {t("Only empty cells")}
      </label>
      <p className="text-2xs text-muted-foreground">
        {t(
          "The assistant reads each entry's page and proposes a value. Nothing changes until you accept it.",
        )}
      </p>
      <button type="submit" className="db-new ml-0 justify-center" disabled={!count}>
        <Sparkles className="size-3.5" aria-hidden />
        {count
          ? tn(count, "Fill {count} entry", "Fill {count} entries", {
              count: formatNumber(count),
            })
          : t("Every cell is filled in")}
      </button>
    </form>
  );
}

/** Under the bar while a fill runs or has suggestions left: how far it got, and what to do with them. */
export function FillBar({
  state,
  onStop,
  onTryAgain,
  onAcceptAll,
  onRejectAll,
}: {
  state: FillState;
  onStop: () => void;
  onTryAgain?: () => void;
  onAcceptAll: () => void;
  onRejectAll: () => void;
}) {
  const name = fieldName(state.field);
  const left = state.proposed.size;
  return (
    <div className="db-fill-bar" role="status">
      <Sparkles className="size-3.5 flex-none text-tint-foreground" aria-hidden />
      <span className="min-w-0 truncate">
        {state.problem
          ? state.problem
          : state.running
            ? t("Filling in {name}: {done} of {total}…", {
                name,
                done: formatNumber(state.done),
                total: formatNumber(state.total),
              })
            : left
              ? tn(
                  left,
                  "{count} suggestion for {name}",
                  "{count} suggestions for {name}",
                  {
                    count: formatNumber(left),
                    name,
                  },
                )
              : t("No suggestions for {name}", { name })}
        {!state.running && !state.problem && state.unknown > 0 && (
          <span className="text-muted-foreground">
            {" · "}
            {tn(state.unknown, "{count} page doesn't say", "{count} pages don't say", {
              count: formatNumber(state.unknown),
            })}
          </span>
        )}
      </span>
      <span className="flex-1" />
      {state.running && (
        <button type="button" className="db-tool" onClick={onStop}>
          {t("Stop")}
        </button>
      )}
      {state.problem && onTryAgain && (
        <button type="button" className="db-tool" onClick={onTryAgain}>
          {t("Try again")}
        </button>
      )}
      {left > 0 && (
        <>
          <button type="button" className="db-tool" onClick={onRejectAll}>
            {t("Reject all")}
          </button>
          <button
            type="button"
            className="db-tool db-tool-strong"
            onClick={onAcceptAll}
          >
            {t("Accept all")}
          </button>
        </>
      )}
      {!state.running && left === 0 && (
        <button type="button" className="db-tool" onClick={onRejectAll}>
          {t("Close")}
        </button>
      )}
    </div>
  );
}

/** A proposed value in its cell, with Accept and Reject. */
export function Proposed({
  value,
  onAccept,
  onReject,
}: {
  value: CellValue;
  onAccept: () => void;
  onReject: () => void;
}) {
  const text = proposedText(value);
  return (
    <span className="db-proposed">
      <span className="min-w-0 flex-1 truncate" title={text}>
        {text}
      </span>
      <button
        type="button"
        className="db-proposed-yes"
        aria-label={t("Accept {value}", { value: text })}
        title={t("Accept")}
        onClick={onAccept}
      >
        <Check className="size-3" aria-hidden />
      </button>
      <button
        type="button"
        className="db-proposed-no"
        aria-label={t("Reject {value}", { value: text })}
        title={t("Reject")}
        onClick={onReject}
      >
        <X className="size-3" aria-hidden />
      </button>
    </span>
  );
}
