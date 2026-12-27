import {
  AssistantError,
  Conversation,
  type ContextChipData,
  type Entry,
  type SendTurn,
} from "@scholarkit/assistant";
import { t } from "@scholarkit/i18n";
import { useSyncExternalStore } from "react";
import { SheetNames } from "../draft";
import type { Drawing } from "../model";
import { systemPrompt, userMessage } from "./prompt";
import { describeStart, diagramKit, type Asked, type DrawnCard } from "./tools";

/** The assistant of the app around the editor. */
export interface DiagramAssistant {
  /** The model that answers now; null when none can. */
  send: () => SendTurn | null;
  /** Why no question can be asked now, and what to do about that. */
  blocked?: { words: string; action?: { label: string; onClick: () => void } } | null;
  /** The model's name, for an app in which people choose one. */
  model?: string;
  /** The account's plan, so a used-up month on Plus can offer Pro. */
  plan?: string | null;
  /** After each answer: some of the month's credits were used. */
  onAnswered?: () => void;
}

/** The sheet the assistant works on. */
export interface ChatSheet {
  drawing: () => Drawing;
  selected: () => ReadonlySet<string>;
  apply: (next: Drawing, again: Drawing | null) => void;
}

export interface ChatState {
  /** Whether the bar shows. Null until someone chose: then it shows on an empty sheet. */
  open: boolean | null;
  /** The answer shows above the bar. */
  sheet: boolean;
  /** Whether the next question is about what is selected; the chip's ×. */
  about: boolean;
  /** Counts each time the cursor has to go to the bar. */
  focus: number;
}

/** The conversation about one open diagram, and what shows of it. */
export class DiagramChat {
  state: ChatState = { open: null, sheet: false, about: true, focus: 0 };
  readonly conversation: Conversation<DrawnCard>;
  private readonly names = new SheetNames();
  /** All the user wrote: what the diagram is held against. */
  private said: string[] = [];
  private asked: Asked = { turn: 0, said: "", card: null };
  private assistant: DiagramAssistant | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly sheet: ChatSheet) {
    const send: SendTurn = (messages, tools, onText, signal) => {
      const model = this.assistant?.send();
      return model
        ? model(messages, tools, onText, signal)
        : Promise.reject(
            new AssistantError("provider", t("The assistant can’t answer now.")),
          );
    };
    const host = {
      drawing: sheet.drawing,
      apply: sheet.apply,
      update: (card: DrawnCard, next: DrawnCard) =>
        this.conversation.update(card, next),
    };
    this.conversation = new Conversation<DrawnCard>({
      send,
      kit: diagramKit(host, this.names, () => this.asked),
      system: systemPrompt,
      describeStart,
    });
  }

  /** Takes the app's assistant as it is now. */
  use(assistant: DiagramAssistant) {
    this.assistant = assistant;
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    const stop = this.conversation.subscribe(listener);
    return () => {
      this.listeners.delete(listener);
      stop();
    };
  };
  readonly get = () => this.state;
  readonly entries = (): Entry<DrawnCard>[] => this.conversation.entries;
  set(next: Partial<ChatState>) {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((listener) => listener());
  }

  get working(): boolean {
    return this.conversation.working;
  }

  /** What goes with the next question. */
  chips(): ContextChipData[] {
    return this.state.about && this.sheet.selected().size
      ? [{ id: "selection", label: t("Selection"), icon: "text-select" }]
      : [];
  }

  /** Asks. `text` is something to draw that goes along with a question, such as a selection. */
  async ask(question: string, text = ""): Promise<void> {
    const asks = question.trim();
    if (!asks || this.working) return;
    const chips = text
      ? [{ id: "text", label: text.trim().slice(0, 80), icon: "text-quote" }]
      : this.chips();
    const about = chips.length && !text ? this.sheet.selected() : new Set<string>();
    this.said.push(text || asks);
    this.asked = {
      turn: this.asked.turn + 1,
      said: this.said.join("\n\n"),
      card: null,
    };
    this.set({ open: true, sheet: true, about: true });
    const outcome = await this.conversation.ask({
      text: asks,
      forModel: userMessage(
        text ? `${asks}\n\n[The text]\n${text.trim()}` : asks,
        this.sheet.drawing(),
        this.names,
        about,
      ),
      chips,
    });
    if (outcome !== "failed") this.assistant?.onAnswered?.();
  }

  /** Draws a text that was chosen in the app around the editor. */
  draw(text: string) {
    void this.ask(t("Draw a diagram of this text"), text);
  }

  show() {
    this.set({
      open: true,
      sheet: this.conversation.entries.length > 0,
      focus: this.state.focus + 1,
    });
  }
  hide() {
    this.set({ open: false, sheet: false });
  }
  /** Starts over with a new conversation; what is drawn stays. */
  clear() {
    this.conversation.reset();
    this.names.clear();
    this.said = [];
    this.set({ sheet: false, focus: this.state.focus + 1 });
  }
  stop() {
    this.conversation.stop();
  }
}

export function useDiagramChat(chat: DiagramChat) {
  const state = useSyncExternalStore(chat.subscribe, chat.get, chat.get);
  const entries = useSyncExternalStore(chat.subscribe, chat.entries, chat.entries);
  return { state, entries, working: chat.working };
}
