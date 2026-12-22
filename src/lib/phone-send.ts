import { Channel, invoke } from "@tauri-apps/api/core";
import { ServerError } from "@scholarkit/editor/lib/account";
import { t } from "@scholarkit/i18n";
import { durationOf } from "./media";
import type { PhoneRecording, RecordedPart } from "./recorder";
import type { Recording } from "./server";

/**
 * The phone's side of sending (src-tauri/src/upload.rs): the audio streams from its file to the
 * server without passing through the page, and files from Files wait on the phone as recordings
 * do until they are sent.
 */

interface Answer {
  status: number;
  body: string;
}

/** The server's answer as a recording, or its refusal as a ServerError. */
function answerOf(answer: Answer): Recording {
  let body: { error?: string; message?: string } | null;
  try {
    body = JSON.parse(answer.body) as { error?: string; message?: string } | null;
  } catch {
    // Not the API's JSON.
    body = null;
  }
  if (answer.status >= 200 && answer.status < 300) return body as unknown as Recording;
  throw new ServerError(
    answer.status,
    body?.error ?? "error",
    body?.message ?? t("The server answered {status}.", { status: answer.status }),
  );
}

/** Sends one part's audio to the server's recording `id`, telling how far it got (0 to 1). */
export async function uploadPart(
  id: string,
  part: RecordedPart,
  onProgress: (part: number) => void,
): Promise<Recording> {
  const progress = new Channel<{ sent: number; total: number }>();
  progress.onmessage = ({ sent, total }) => onProgress(total ? sent / total : 0);
  let answer: Answer;
  try {
    answer = await invoke<Answer>("upload_audio", {
      id,
      path: part.path,
      contentType: part.type,
      progress,
    });
  } catch (error) {
    throw new ServerError(
      0,
      "offline",
      typeof error === "string" ? error : String(error),
    );
  }
  return answerOf(answer);
}

/** Whether the phone is online, and whether it is on mobile data. */
export const network = () =>
  invoke<{ online: boolean; metered: boolean }>("plugin:recorder|network");

/** A file from Files as the app keeps it (upload.rs). */
interface ImportedFile {
  id: string;
  name: string;
  added: number;
  seconds: number;
  type: string;
  path: string;
  size: number;
}

const asRecording = (file: ImportedFile): PhoneRecording => ({
  id: file.id,
  name: file.name,
  started: file.added,
  state: "stopped",
  seconds: file.seconds,
  parts: [{ path: file.path, type: file.type, seconds: file.seconds, size: file.size }],
  marks: [],
});

/** The pieces a file is copied in. */
const CHUNK = 4 * 1024 * 1024;

/** A file's name without its extension: "P09 interview.m4a" is "P09 interview". */
const bareName = (name: string) => name.replace(/\.[^.]+$/, "").trim();

/**
 * Copies a file from Files onto the phone, telling how far it got (0 to 1), so it waits there as a
 * recording does. Null when it isn't audio or video the phone can read.
 */
export async function importFile(
  file: File,
  onProgress: (part: number) => void,
): Promise<PhoneRecording | null> {
  const seconds = await durationOf(file);
  if (!seconds) return null;
  const id = crypto.randomUUID();
  const name = encodeURIComponent(file.name);
  try {
    for (let at = 0; at < file.size || at === 0; at += CHUNK) {
      const bytes = new Uint8Array(await file.slice(at, at + CHUNK).arrayBuffer());
      await invoke("import_chunk", bytes, {
        headers: {
          "x-import-id": id,
          "x-import-name": name,
          "x-import-first": at === 0 ? "1" : "0",
        },
      });
      onProgress(Math.min(1, (at + bytes.length) / (file.size || 1)));
      if (!file.size) break;
    }
    const kept = await invoke<Omit<ImportedFile, "path" | "size">>("import_finish", {
      id,
      file: file.name,
      name: bareName(file.name) || t("Recording"),
      seconds,
      contentType: file.type || "audio/mpeg",
    });
    const listed = (await listImports()).find((entry) => entry.id === kept.id);
    return listed ?? null;
  } catch (error) {
    await removeImport(id).catch(() => {});
    throw error instanceof Error ? error : new Error(String(error));
  }
}

/** The files from Files waiting on this phone, oldest first. */
export const listImports = async () =>
  (await invoke<ImportedFile[]>("imports_list")).map(asRecording);

export const removeImport = (id: string) => invoke<void>("import_remove", { id });
