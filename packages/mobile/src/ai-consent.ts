import { useSyncExternalStore } from "react";

/**
 * The person's yes before anything goes to Mistral, whose models answer questions, read course
 * guides and transcribe recordings. The App Store asks for it (guideline 5.1.2): a phone app
 * names who gets the data and what they get, and sends nothing until the person allows it.
 *
 * It is asked once per sign-in and kept on the phone. Settings turns it off again. Requests to a
 * model go through `withAiConsent`, so none can be sent around the question.
 */

const KEY = "scholarkit.ai-allowed";

const listeners = new Set<() => void>();
/** The question on screen, and who waits for its answer. */
let question: { answer: Promise<boolean>; resolve: (allowed: boolean) => void } | null =
  null;

const changed = () => {
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Whether the person allowed sending to Mistral. */
export function aiAllowed(): boolean {
  try {
    return localStorage.getItem(KEY) === "yes";
  } catch {
    return false;
  }
}

/** Allows sending to Mistral, or stops it. */
export function setAiAllowed(allowed: boolean): void {
  try {
    if (allowed) localStorage.setItem(KEY, "yes");
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is off: asked again next time.
  }
  changed();
}

/**
 * Whether something may go to Mistral: at once if the person allowed it before, or else after
 * `AiConsentSheet` asked. Requests made while it is open wait for the same answer.
 */
export function askAiConsent(): Promise<boolean> {
  if (aiAllowed()) return Promise.resolve(true);
  if (!question) {
    let resolve!: (allowed: boolean) => void;
    const answer = new Promise<boolean>((done) => (resolve = done));
    question = { answer, resolve };
    changed();
  }
  return question.answer;
}

/** The sheet's answer, for everything that waits for it. */
export function answerAiConsent(allowed: boolean): void {
  const asked = question;
  question = null;
  if (allowed) setAiAllowed(true);
  else changed();
  asked?.resolve(allowed);
}

/** A request to a model that is only made with the person's yes; without it, `refused` is thrown. */
export function withAiConsent<Args extends unknown[], Result>(
  send: (...args: Args) => Promise<Result>,
  refused: () => Error,
): (...args: Args) => Promise<Result> {
  return async (...args) => {
    if (!(await askAiConsent())) throw refused();
    return send(...args);
  };
}

/** Whether sending to Mistral is allowed, as it changes. */
export const useAiAllowed = () => useSyncExternalStore(subscribe, aiAllowed);

/** Whether the question is on screen. */
export const useAiQuestion = () =>
  useSyncExternalStore(subscribe, () => question !== null);
