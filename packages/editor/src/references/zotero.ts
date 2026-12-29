import { invoke } from "@tauri-apps/api/core";
import {
  emptyReference,
  suggestKey,
  type Reference,
  type ReferenceType,
} from "./reference";
import { withNumbering } from "./passages";
import { t } from "@scholarkit/i18n";
import { isDesktop } from "../lib/platform";

/**
 * Zotero, as Polemic connects to it (dwarsbit/polemic, src/lib/zotero.ts):
 * the Zotero app on this computer (its local API at 127.0.0.1:23119,
 * no key) or a library at zotero.org (the Web API, with a user ID and
 * an API key). Nothing is synced: a search asks Zotero, and what is
 * picked is copied into the page.
 */

export interface ZoteroCreator {
  creatorType: string;
  name?: string;
  firstName?: string;
  lastName?: string;
}

/** An item's data as both Zotero APIs return it. */
export interface ZoteroItem {
  key: string;
  version: number;
  itemType: string;
  title?: string;
  creators?: ZoteroCreator[];
  date?: string;
  publicationTitle?: string;
  bookTitle?: string;
  proceedingsTitle?: string;
  conferenceName?: string;
  websiteTitle?: string;
  blogTitle?: string;
  forumTitle?: string;
  repository?: string;
  publisher?: string;
  university?: string;
  institution?: string;
  place?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  DOI?: string;
  url?: string;
  thesisType?: string;
  reportNumber?: string;
  extra?: string;
  ISBN?: string;
  /** The language as typed in Zotero: "de", "German" or "ger". */
  language?: string;
  tags?: Array<{ tag: string }>;
  /** When it was added to Zotero, as `2026-12-29T08:24:00Z`. */
  dateAdded?: string;
}

/** A group library the user is a member of, searched when it is on. */
export interface ZoteroGroup {
  id: string;
  name: string;
  enabled: boolean;
}

/**
 * What a Zotero cloud source's `apiKey` reads in the desktop app when a
 * key is kept. The key itself stays in the system's credential store, so
 * a script in the webview can't send it anywhere; requests with it go
 * through the desktop app (see `webAnswer`). Saving it back keeps the key.
 */
export const KEPT_KEY = "\u2022".repeat(8);

/** A place to search: the Zotero app or a library at zotero.org, with the groups picked in Settings. */
export type ZoteroSource =
  | { id: string; kind: "app"; enabled: boolean; groups?: ZoteroGroup[] }
  | {
      id: string;
      kind: "cloud";
      enabled: boolean;
      label: string;
      userId: string;
      apiKey: string;
      groups?: ZoteroGroup[];
    };

/** One library of a source: the user's own or a group's. */
export interface ZoteroLibrary {
  source: ZoteroSource;
  /** Where the API has it: `users/123`, `users/0` in the app, `groups/456`. */
  path: string;
  /** The library a reference copied from it keeps: `local`, `users/123` or `groups/456`. */
  id: string;
  /** The group's name; empty for the user's own library. */
  group: string;
}

/** The library a source's own items are in, as a reference keeps it. */
export const libraryOf = (source: ZoteroSource): string =>
  source.kind === "app" ? "local" : `users/${source.userId}`;

/** The libraries a source searches: the user's own, then the groups that are on. */
export function librariesOf(source: ZoteroSource): ZoteroLibrary[] {
  const own: ZoteroLibrary = {
    source,
    path:
      source.kind === "app" ? "users/0" : `users/${encodeURIComponent(source.userId)}`,
    id: libraryOf(source),
    group: "",
  };
  const groups = (source.groups ?? [])
    .filter((group) => group.enabled && /^\d+$/.test(group.id))
    .map((group) => ({
      source,
      path: `groups/${group.id}`,
      id: `groups/${group.id}`,
      group: group.name,
    }));
  return [own, ...groups];
}

const TYPES: Record<string, ReferenceType> = {
  journalArticle: "article",
  magazineArticle: "article",
  newspaperArticle: "article",
  preprint: "article",
  book: "book",
  bookSection: "chapter",
  encyclopediaArticle: "chapter",
  dictionaryEntry: "chapter",
  conferencePaper: "conference",
  thesis: "thesis",
  report: "report",
  webpage: "webpage",
  blogPost: "webpage",
  forumPost: "webpage",
};

/** Items that aren't works to cite. */
const SKIPPED = new Set(["attachment", "note", "annotation"]);

const creatorName = (creator: ZoteroCreator): string => {
  if (creator.name?.trim()) return creator.name.trim();
  const family = (creator.lastName ?? "").trim();
  const given = (creator.firstName ?? "").trim();
  return family && given ? `${family}, ${given}` : family || given;
};

/** The first four-digit year in a Zotero date: "June 2017" is 2017. */
export const zoteroYear = (date: string | undefined): string =>
  /\b(\d{4})\b/.exec(date ?? "")?.[1] ?? "";

const clean = (value: string | undefined) => (value ?? "").trim();

/** Who translated an item, as "Family, Given". A reference has no place for them. */
export const zoteroTranslators = (item: ZoteroItem): string[] =>
  (item.creators ?? [])
    .filter((creator) => creator.creatorType === "translator")
    .map(creatorName)
    .filter(Boolean);

/**
 * A Zotero item as a reference. The key is new (surname and year, not
 * one of `taken`); a reference that had the item already keeps its own.
 */
export function zoteroReference(
  item: ZoteroItem,
  library: string,
  taken: Iterable<string>,
  key?: string,
): Reference {
  const ref = emptyReference("");
  ref.type = TYPES[item.itemType] ?? "other";
  const creators = item.creators ?? [];
  const of = (type: string) =>
    creators
      .filter((creator) => creator.creatorType === type)
      .map(creatorName)
      .filter(Boolean);
  ref.author = of("author");
  if (!ref.author.length)
    ref.author = [...of("presenter"), ...of("director"), ...of("artist")];
  ref.editor = of("editor");
  ref.title = clean(item.title);
  ref.year = zoteroYear(item.date);
  ref.container = clean(
    item.publicationTitle ||
      item.bookTitle ||
      item.proceedingsTitle ||
      item.conferenceName ||
      item.websiteTitle ||
      item.blogTitle ||
      item.forumTitle ||
      item.repository,
  );
  ref.publisher = clean(item.publisher || item.university || item.institution);
  ref.place = clean(item.place);
  ref.volume = clean(item.volume);
  ref.issue = clean(item.issue);
  ref.pages = clean(item.pages);
  ref.doi = clean(item.DOI);
  ref.url = clean(item.url);
  ref.genre = clean(item.thesisType || item.reportNumber);
  ref.zotero = { library, item: item.key, version: item.version };
  ref.key = key ?? suggestKey(ref, taken);
  return withNumbering(ref);
}

// ---------- The two APIs ----------

const WEB = "https://api.zotero.org";

function toItems(payload: unknown): ZoteroItem[] {
  if (!Array.isArray(payload)) return [];
  return payload
    .map((entry) => (entry as { data?: ZoteroItem } | null)?.data)
    .filter(
      (data): data is ZoteroItem =>
        typeof data === "object" &&
        data !== null &&
        typeof data.key === "string" &&
        !SKIPPED.has(data.itemType),
    );
}

/** One GET of the local API. The app drops requests from a web page, so the desktop app asks it. */
async function localGet(path: string, query: URLSearchParams): Promise<unknown> {
  const body = await invoke<string>("zotero_local_fetch", {
    path,
    query: query.toString(),
  });
  return JSON.parse(body) as unknown;
}

/** What zotero.org answered, however it was asked. */
interface WebAnswer {
  status: number;
  body: string;
}

/**
 * One GET of zotero.org. In the desktop app a kept key (KEPT_KEY) is
 * added by the app, which asks zotero.org itself; a key typed in, or one
 * kept in the browser, is sent from here.
 */
async function webAnswer(
  source: { id: string; apiKey: string },
  path: string,
  query: URLSearchParams,
): Promise<WebAnswer | null> {
  if (isDesktop && source.apiKey === KEPT_KEY) {
    return invoke<WebAnswer>("zotero_cloud_fetch", {
      id: source.id,
      path,
      query: query.toString(),
    }).catch(() => null);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const search = query.toString();
  const response = await fetch(`${WEB}/${path}${search ? `?${search}` : ""}`, {
    signal: controller.signal,
    headers: {
      Accept: "application/json",
      "Zotero-API-Key": source.apiKey,
      "Zotero-API-Version": "3",
    },
  })
    .catch(() => null)
    .finally(() => clearTimeout(timer));
  if (!response) return null;
  return { status: response.status, body: await response.text() };
}

async function webGet(
  source: Extract<ZoteroSource, { kind: "cloud" }>,
  path: string,
  query: URLSearchParams,
): Promise<unknown> {
  const answer = await webAnswer(source, path, query);
  if (!answer) throw new Error(t("zotero.org didn't answer. Check your connection."));
  if (answer.status === 403)
    throw new Error(t("Zotero turned the key down. Check it in Settings."));
  if (answer.status < 200 || answer.status >= 300)
    throw new Error(
      t("Zotero answered {status}. Try again later.", { status: answer.status }),
    );
  return JSON.parse(answer.body) as unknown;
}

/** One GET of a library's items: `path` is what follows the library, like `items/top`. */
function get(
  library: ZoteroLibrary,
  path: string,
  query: URLSearchParams,
): Promise<unknown> {
  const { source } = library;
  return source.kind === "app"
    ? localGet(`${library.path}/${path}`, query)
    : webGet(source, `${library.path}/${path}`, query);
}

/** Items whose title, creators or year match what was typed. */
export async function searchZotero(
  library: ZoteroLibrary,
  text: string,
  limit = 12,
): Promise<ZoteroItem[]> {
  const query = new URLSearchParams({
    format: "json",
    limit: String(limit),
    q: text.trim(),
  });
  if (!text.trim()) query.delete("q");
  query.set("sort", "dateModified");
  return toItems(await get(library, "items/top", query));
}

/** The items with these keys, as Zotero has them now. Missing keys are deleted items. */
export async function fetchZoteroItems(
  library: ZoteroLibrary,
  keys: string[],
): Promise<ZoteroItem[]> {
  const items: ZoteroItem[] = [];
  for (let at = 0; at < keys.length; at += 50) {
    const query = new URLSearchParams({
      format: "json",
      itemKey: keys.slice(at, at + 50).join(","),
      includeTrashed: "0",
    });
    items.push(...toItems(await get(library, "items", query)));
  }
  return items;
}

/** A collection in a library, with its parent collection's key. */
export interface ZoteroCollection {
  key: string;
  name: string;
  /** The key of the collection it sits in, or null at the top. */
  parent: string | null;
}

/** Reads every page of a list: Zotero gives at most 100 entries at a time. */
async function getAll(
  library: ZoteroLibrary,
  path: string,
  query: URLSearchParams,
): Promise<unknown[]> {
  const all: unknown[] = [];
  for (let start = 0; ; start += 100) {
    const page = new URLSearchParams(query);
    page.set("limit", "100");
    page.set("start", String(start));
    const payload = await get(library, path, page);
    if (!Array.isArray(payload)) break;
    all.push(...payload);
    if (payload.length < 100) break;
  }
  return all;
}

/** Every collection of a library, sorted by name. */
export async function listZoteroCollections(
  library: ZoteroLibrary,
): Promise<ZoteroCollection[]> {
  const payload = await getAll(
    library,
    "collections",
    new URLSearchParams({ format: "json" }),
  );
  return payload
    .map((entry) => {
      const data = (
        entry as {
          data?: { key?: string; name?: string; parentCollection?: string | false };
        } | null
      )?.data;
      if (!data || typeof data.key !== "string") return null;
      return {
        key: data.key,
        name: data.name ?? "",
        parent:
          typeof data.parentCollection === "string" ? data.parentCollection : null,
      };
    })
    .filter((collection): collection is ZoteroCollection => collection !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Every work in a library, 100 at a time. */
export const zoteroLibraryItems = async (
  library: ZoteroLibrary,
): Promise<ZoteroItem[]> =>
  toItems(await getAll(library, "items/top", new URLSearchParams({ format: "json" })));

/** The works in a collection, without its subcollections. */
export async function zoteroCollectionItems(
  library: ZoteroLibrary,
  collection: string,
): Promise<ZoteroItem[]> {
  if (!/^[A-Z0-9]+$/i.test(collection)) return [];
  return toItems(
    await getAll(
      library,
      `collections/${collection}/items/top`,
      new URLSearchParams({ format: "json" }),
    ),
  );
}

/** The group libraries the source's user is a member of. */
export async function listZoteroGroups(
  source: ZoteroSource,
): Promise<Array<{ id: string; name: string }>> {
  const query = new URLSearchParams({ format: "json", limit: "100" });
  const payload =
    source.kind === "app"
      ? await localGet("users/0/groups", query)
      : await webGet(
          source,
          `users/${encodeURIComponent(source.userId)}/groups`,
          query,
        );
  if (!Array.isArray(payload)) return [];
  return payload
    .map((entry) => {
      const group = entry as {
        id?: number;
        data?: { id?: number; name?: string };
      } | null;
      const id = group?.id ?? group?.data?.id;
      return id === undefined
        ? null
        : { id: String(id), name: group?.data?.name ?? "" };
    })
    .filter((group): group is { id: string; name: string } => group !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Whether the Zotero app answers on this computer. */
export async function zoteroAppAnswers(): Promise<boolean> {
  try {
    await localGet("users/0/items", new URLSearchParams({ limit: "1" }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks an API key: Zotero says whose it is, which fills in the user
 * ID. A kept key (KEPT_KEY) is the one kept for `sourceId`. Null when
 * the key is wrong or zotero.org can't be reached.
 */
export async function checkZoteroKey(
  apiKey: string,
  sourceId = "",
): Promise<{ userId: string; username: string } | null> {
  try {
    const answer = await webAnswer(
      { id: sourceId, apiKey: apiKey.trim() },
      "keys/current",
      new URLSearchParams(),
    );
    if (!answer || answer.status < 200 || answer.status >= 300) return null;
    const data = JSON.parse(answer.body) as { userID?: number; username?: string };
    if (data.userID === undefined) return null;
    return { userId: String(data.userID), username: data.username ?? "" };
  } catch {
    return null;
  }
}

/** A file attached to a Zotero item: a PDF or an EPUB, kept by Zotero or linked. */
export interface ZoteroAttachment {
  key: string;
  contentType: string;
  /** `imported_file` and `imported_url` are in Zotero's storage; `linked_file` only on the computer. */
  linkMode: string;
  filename: string;
}

/** The files Binder can read, PDFs before EPUBs. */
const READABLE = ["application/pdf", "application/epub+zip"];

/** The most a file from Zotero may hold. */
const FILE_LIMIT = 256 * 1024 * 1024;

/**
 * An item's attached files Binder can read and this library can give:
 * zotero.org gives only files in Zotero's storage, the app any file on
 * this computer. PDFs come first, then files Zotero keeps before linked ones.
 */
export async function zoteroAttachments(
  library: ZoteroLibrary,
  itemKey: string,
): Promise<ZoteroAttachment[]> {
  if (!/^[A-Z0-9]+$/i.test(itemKey)) return [];
  const payload = await get(
    library,
    `items/${itemKey}/children`,
    new URLSearchParams({ format: "json" }),
  );
  if (!Array.isArray(payload)) return [];
  const stored = (mode: string) => mode === "imported_file" || mode === "imported_url";
  return payload
    .map((entry) => (entry as { data?: Record<string, unknown> } | null)?.data)
    .filter((data): data is Record<string, unknown> => !!data)
    .map((data) => ({
      key: String(data.key ?? ""),
      itemType: String(data.itemType ?? ""),
      contentType: String(data.contentType ?? ""),
      linkMode: String(data.linkMode ?? ""),
      filename: String(data.filename ?? ""),
    }))
    .filter(
      (file) =>
        file.itemType === "attachment" &&
        /^[A-Z0-9]+$/i.test(file.key) &&
        READABLE.includes(file.contentType) &&
        (stored(file.linkMode) ||
          (library.source.kind === "app" && file.linkMode === "linked_file")),
    )
    .sort(
      (a, b) =>
        READABLE.indexOf(a.contentType) - READABLE.indexOf(b.contentType) ||
        Number(stored(b.linkMode)) - Number(stored(a.linkMode)),
    )
    .map(({ key, contentType, linkMode, filename }) => ({
      key,
      contentType,
      linkMode,
      filename,
    }));
}

/**
 * The bytes of an attached file. The Zotero app's files are read by the
 * desktop app, from where Zotero says they are; zotero.org's come from
 * Zotero's storage, through the desktop app when the key is kept there.
 * Null when there is no file to get.
 */
export async function zoteroFile(
  library: ZoteroLibrary,
  attachment: ZoteroAttachment,
): Promise<ArrayBuffer | null> {
  const { source } = library;
  if (!/^[A-Z0-9]+$/i.test(attachment.key)) return null;
  if (source.kind === "app") {
    if (!isDesktop) return null;
    return invoke<ArrayBuffer>("zotero_local_file", {
      library: library.path,
      key: attachment.key,
    }).catch(() => null);
  }
  const path = `${library.path}/items/${attachment.key}/file`;
  if (isDesktop && source.apiKey === KEPT_KEY)
    return invoke<ArrayBuffer>("zotero_cloud_file", { id: source.id, path }).catch(
      () => null,
    );
  // The key goes in the address, not a header: zotero.org sends the file
  // from its storage elsewhere, which wouldn't take the header.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch(
      `${WEB}/${path}?${new URLSearchParams({ key: source.apiKey })}`,
      { signal: controller.signal },
    );
    if (!response.ok) return null;
    const bytes = await response.arrayBuffer();
    return bytes.byteLength > 0 && bytes.byteLength <= FILE_LIMIT ? bytes : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The first file of an item Binder can read, with its name, or null when Zotero has none to give. */
export async function zoteroItemFile(
  library: ZoteroLibrary,
  itemKey: string,
): Promise<{ name: string; bytes: ArrayBuffer } | null> {
  for (const attachment of await zoteroAttachments(library, itemKey)) {
    const bytes = await zoteroFile(library, attachment);
    if (bytes) {
      const extension = attachment.contentType === "application/pdf" ? ".pdf" : ".epub";
      const name = attachment.filename.toLowerCase().endsWith(extension)
        ? attachment.filename
        : `${attachment.filename || attachment.key}${extension}`;
      return { name, bytes };
    }
  }
  return null;
}
