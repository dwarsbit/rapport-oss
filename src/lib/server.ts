import { invoke } from "@tauri-apps/api/core";
import type {
  MobileMinVersionResponse,
  MobilePushRequest,
} from "@scholarkit/contracts";
import {
  AccountServer,
  browserTransport,
  ServerError,
  type Answer,
  type ServerProject,
  type Transport,
} from "@scholarkit/editor/lib/account";
import { toBase64 } from "@scholarkit/editor/lib/project-doc";
import { t } from "@scholarkit/i18n";

/** A recording as the API tells it (apps/api/src/rapport.ts). */
export interface Recording {
  id: string;
  name: string;
  binder: { id: string; name: string } | null;
  language: string | null;
  speakers: string[];
  recorded: string | null;
  seconds: number;
  minutes: number;
  /** done: to check; checked: Mark as checked moved it on in the binder. */
  status: "uploading" | "transcribing" | "done" | "checked" | "failed";
  /** The interview's item in the binder, once written. */
  item: string | null;
  /** Whether the recording stays in the binder, next to the interview. */
  kept: boolean;
  /**
   * Whether Remove from list can delete the interview in its binder too. Older servers leave it
   * out.
   */
  interviewDeletable?: boolean;
  createdAt: string;
  finishedAt: string | null;
}

/** A recording waits for Rapport's check until it is marked as checked. */
export const toCheck = (recording: Recording) => recording.status === "done";

export interface RecordingList {
  recordings: Recording[];
  /**
   * This month's minutes; a limit of 0 is Free, which has no transcription. The limit is what
   * the AI credits left still have room for, so it counts bought credits too.
   */
  minutes: { used: number; limit: number };
  /** The AI credits, shared with the other apps; null on Free. Older servers leave it out. */
  credits?: { perMonth: number; monthLeft: number; extra: number } | null;
  /** The binder new recordings go to; null until the first one makes Transcriptions. */
  defaultBinder: string | null;
  /** Whether this server transcribes at all. */
  on: boolean;
}

/** GET /api/rapport/binders/:id/last: what New recording fills in for that binder. */
export interface LastRecording {
  language: string | null;
  terms: string[];
  /** The first speaker of the last recording, the interviewer. */
  interviewer: string | null;
}

export interface NewRecording {
  name: string;
  binder?: string | null;
  newBinder?: string | null;
  language?: string | null;
  speakers?: string[];
  terms?: string[];
  recorded?: string | null;
  seconds: number;
  size: number;
  /** Keeps the recording in the binder, next to the interview, to listen to there. */
  keep?: boolean;
  /** Moments marked while recording on the phone; they become highlights of the transcript. */
  marks?: Array<{ seconds: number; label?: string }>;
}

/**
 * The phone app's way to the server: through its Rust side, which adds the account's token
 * (`server_request` in packages/tauri-shared/src/account.rs). The page never sees the token.
 */
export const phoneTransport: Transport = async (method, path, body) => {
  try {
    return await invoke<Answer>("server_request", {
      method,
      path,
      json: body && "json" in body ? JSON.stringify(body.json) : null,
      bytes: body && "bytes" in body ? toBase64(body.bytes) : null,
    });
  } catch (error) {
    throw new ServerError(
      0,
      "offline",
      typeof error === "string" ? error : String(error),
    );
  }
};

/** Rapport's part of the Scholarkit API, with the account's binders. */
export class RapportServer extends AccountServer {
  constructor(send: Transport = browserTransport) {
    super(send, "binder");
  }

  /** The oldest phone app version the server still works with: GET /api/mobile/min-version. */
  async mobileMinVersion(): Promise<string> {
    const answer = await this.call<MobileMinVersionResponse>(
      "GET",
      "/api/mobile/min-version?app=rapport",
    );
    return answer.min;
  }

  recordings(): Promise<RecordingList> {
    return this.call("GET", "/api/rapport/recordings");
  }

  recording(id: string): Promise<Recording> {
    return this.call("GET", `/api/rapport/recordings/${encodeURIComponent(id)}`);
  }

  create(recording: NewRecording): Promise<Recording> {
    return this.call("POST", "/api/rapport/recordings", { json: recording });
  }

  change(
    id: string,
    changes: { speakers?: Array<{ from: string; to: string }>; checked?: true },
  ): Promise<Recording> {
    return this.call("PATCH", `/api/rapport/recordings/${encodeURIComponent(id)}`, {
      json: changes,
    });
  }

  /**
   * Removes a recording: a failed one for good, a finished one from the list only, and with
   * `interview`, its interview in the binder too.
   */
  async remove(id: string, { interview = false } = {}): Promise<void> {
    await this.call(
      "DELETE",
      `/api/rapport/recordings/${encodeURIComponent(id)}${interview ? "?interview=delete" : ""}`,
    );
  }

  /** What the last recording sent to a binder had: its language, terms and interviewer. */
  lastIn(binder: string): Promise<LastRecording> {
    return this.call("GET", `/api/rapport/binders/${encodeURIComponent(binder)}/last`);
  }

  async setDefaultBinder(binder: string | null): Promise<void> {
    await this.call("PUT", "/api/rapport/settings", { json: { binder } });
  }

  /** Hands the server this phone's push token: POST /api/mobile/push. */
  registerPush(request: MobilePushRequest): Promise<void> {
    return this.call("POST", "/api/mobile/push", { json: request });
  }

  /** Forgets this phone's push token. */
  forgetPush(token: string): Promise<void> {
    return this.call("DELETE", "/api/mobile/push", { json: { token } });
  }

  /** The account's binders that recordings can go to. */
  async binders(): Promise<ServerProject[]> {
    return (await this.projects()).filter((binder) => binder.writable);
  }
}

/**
 * Sends a recording's audio, telling how far it got (0 to 1). A request of its own, since fetch
 * can't tell how much of a body has gone.
 */
export function uploadAudio(
  id: string,
  file: Blob,
  onProgress: (part: number) => void,
  signal?: AbortSignal,
): Promise<Recording> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", `/api/rapport/recordings/${encodeURIComponent(id)}/audio`);
    request.withCredentials = true;
    request.setRequestHeader("content-type", file.type || "audio/mpeg");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      let body: { message?: string; error?: string } | Recording | null = null;
      try {
        body = JSON.parse(request.responseText) as typeof body;
      } catch {
        // Not the API's JSON.
      }
      if (request.status >= 200 && request.status < 300)
        resolve(body as unknown as Recording);
      else {
        const error = body as { message?: string; error?: string } | null;
        reject(
          new ServerError(
            request.status,
            error?.error ?? "error",
            error?.message ??
              t("The server answered {status}.", { status: request.status }),
          ),
        );
      }
    };
    request.onerror = () =>
      reject(
        new ServerError(
          0,
          "offline",
          t("The server can't be reached. Check your connection."),
        ),
      );
    request.onabort = () => reject(new DOMException("Stopped", "AbortError"));
    signal?.addEventListener("abort", () => request.abort());
    request.send(file);
  });
}

export const server = new RapportServer();
