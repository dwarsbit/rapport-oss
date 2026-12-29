import { formatNumber, t, type Translator } from "@scholarkit/i18n";
import { isRunning, type TaskInfo, type TaskKind, type TaskProblem } from "./tasks";

type Words = Pick<Translator, "t" | "formatNumber">;
const ACTIVE: Words = { t, formatNumber };

/** What a kind of task says while it runs, once it is ready, and when it failed. */
interface Texts {
  running: (name: string) => string;
  ready: string;
  failed: string;
  /** Review: something to check before it is used. Open: it is all there. */
  review?: true;
}

const texts = ({ t }: Pick<Words, "t">): Record<TaskKind, Texts> => ({
  "draft-talk": {
    running: (name) =>
      name ? t("Drafting a talk from “{name}”", { name }) : t("Drafting a talk"),
    ready: t("Your talk is ready"),
    failed: t("Couldn't draft the talk"),
  },
  "draft-poster": {
    running: (name) =>
      name ? t("Drafting a poster from “{name}”", { name }) : t("Drafting a poster"),
    ready: t("Your poster is ready"),
    failed: t("Couldn't draft the poster"),
  },
  citations: {
    running: (name) =>
      name
        ? t("Checking the citations in “{name}”", { name })
        : t("Checking citations"),
    ready: t("Your citation check is ready"),
    failed: t("Couldn't finish the citation check"),
    review: true,
  },
  fill: {
    running: (name) =>
      name ? t("Filling in “{name}”", { name }) : t("Filling in a column"),
    ready: t("Your suggestions are ready"),
    failed: t("Couldn't fill in the column"),
    review: true,
  },
  "quick-check": {
    running: (name) =>
      name
        ? t("Writing a quick check on “{name}”", { name })
        : t("Writing a quick check"),
    ready: t("Your quick check is ready"),
    failed: t("Couldn't write the quick check"),
  },
  practice: {
    running: (name) =>
      name
        ? t("Writing a practice quiz on “{name}”", { name })
        : t("Writing a practice quiz"),
    ready: t("Your practice quiz is ready"),
    failed: t("Couldn't write the practice quiz"),
  },
  exam: {
    running: (name) =>
      name
        ? t("Writing an exam rehearsal for “{name}”", { name })
        : t("Writing an exam rehearsal"),
    ready: t("Your exam rehearsal is ready"),
    failed: t("Couldn't write the exam rehearsal"),
  },
  questions: {
    running: (name) =>
      name
        ? t("Writing questions for “{quiz}”", { quiz: name })
        : t("Writing questions for your quiz"),
    ready: t("Your questions are ready"),
    failed: t("Couldn't write the questions"),
    review: true,
  },
  cards: {
    running: (name) =>
      name ? t("Writing cards on “{topic}”", { topic: name }) : t("Writing cards"),
    ready: t("Your cards are ready"),
    failed: t("Couldn't write the cards"),
    review: true,
  },
  syllabus: {
    running: (name) =>
      name ? t("Reading “{name}”", { name }) : t("Reading your course guide"),
    ready: t("Your course guide is ready"),
    failed: t("Couldn't read the course guide"),
    review: true,
  },
  plan: {
    running: (name) =>
      name
        ? t("Planning the steps to “{name}”", { name })
        : t("Planning the steps to a deadline"),
    ready: t("Your steps are ready"),
    failed: t("Couldn't plan the steps"),
    review: true,
  },
  transcription: {
    running: (name) =>
      name ? t("Transcribing “{name}”", { name }) : t("Transcribing a recording"),
    ready: t("Your transcript is ready"),
    failed: t("Couldn't transcribe the recording"),
    review: true,
  },
});

/** Why a task failed, in the language of the app: the server answers in English. */
export function taskProblem(
  { problem }: { problem: TaskProblem | null },
  { t }: Pick<Words, "t"> = ACTIVE,
): string {
  switch (problem?.code) {
    case "assistant_used_up":
      return t(
        "You've used this month's AI credits. You get new ones on the 1st, or buy extra credits.",
      );
    case "plus_needed":
      return t("This comes with Plus and Pro.");
    case "model_unavailable":
      return t("The model didn't answer. Try again.");
    case "rate_limited":
      return t("Too many questions at once. Try again in a minute.");
    case "too_many_tasks":
      return t(
        "You have too many results waiting. Open or dismiss some of them first.",
      );
    case "nothing_to_read":
      return t(
        "There is no text to work from in what you picked. Pick something else and try again.",
      );
    case "unreadable_answer":
      return t("The model's answer couldn't be read. Try again.");
    case "stopped":
      return t("It stopped on our side. Try again.");
    case "transcription_failed":
      return t("Send the recording again in Rapport.");
    default:
      return problem?.message ?? "";
  }
}

export interface TaskText {
  title: string;
  detail: string;
  /** What the button of a result says. */
  action: string;
}

/** What the tray says of a task. */
export function taskText(task: TaskInfo, words: Words): TaskText {
  const { t, formatNumber } = words;
  const { running, ready, failed, review } = texts(words)[task.kind];
  const action = review ? t("Review") : t("Open");
  const many = task.total > 1;
  const progress = t("{done} of {total} done", {
    done: formatNumber(task.done),
    total: formatNumber(task.total),
  });
  if (task.state === "queued" && task.done === 0)
    return {
      title: running(task.name),
      detail: t("Starts when another is done"),
      action,
    };
  if (isRunning(task))
    return {
      title: running(task.name),
      detail: many ? progress : t("This takes a minute or two"),
      action,
    };
  if (task.state === "failed")
    return { title: failed, detail: taskProblem(task, words), action };
  return {
    title: ready,
    detail:
      task.state === "stopped"
        ? [
            task.name,
            t("stopped at {done} of {total}", {
              done: formatNumber(task.done),
              total: formatNumber(task.total),
            }),
          ]
            .filter(Boolean)
            .join(" · ")
        : task.name,
    action,
  };
}
