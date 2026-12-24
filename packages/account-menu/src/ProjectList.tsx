import { formatDate, msg, t as activeT, type Translator } from "@scholarkit/i18n";
import { openContextMenu, showMenu, type MenuItem } from "@scholarkit/menu";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  groupProjects,
  searchProjects,
  type DateGroup,
  type ListedProject,
} from "./projects";

/** What the list needs of a translator: the apps pass none and get the active one. */
export type ListTranslator = Pick<Translator, "t" | "formatDate">;

const ACTIVE: ListTranslator = { t: activeT, formatDate };

/** What an app calls its projects. */
export type ProjectKind = "project" | "binder" | "plan";

const SEARCH: Record<ProjectKind, string> = {
  project: msg("Search your projects"),
  binder: msg("Search your binders"),
  plan: msg("Search your study plans"),
};
const NO_MATCH: Record<ProjectKind, string> = {
  project: msg("No projects match “{query}”."),
  binder: msg("No binders match “{query}”."),
  plan: msg("No study plans match “{query}”."),
};
const RENAME: Record<ProjectKind, string> = {
  project: msg("Rename project"),
  binder: msg("Rename binder"),
  plan: msg("Rename study plan"),
};
const NAME: Record<ProjectKind, string> = {
  project: msg("Project name"),
  binder: msg("Binder name"),
  plan: msg("Study plan name"),
};

const GROUP_NAMES: Record<DateGroup, string> = {
  today: msg("Today"),
  yesterday: msg("Yesterday"),
  month: msg("Earlier this month"),
  older: msg("Older"),
};

const ROLE_NAMES = {
  owner: msg("Owner"),
  editor: msg("Editor"),
  commenter: msg("Commenter"),
  viewer: msg("Viewer"),
} as const;

const SOURCE_NAMES = {
  desktop: msg("Shared from the desktop app"),
  linked: msg("Syncs with the desktop app"),
  online: msg("Made in your browser"),
} as const;

/** Under a project's name: who shared it, or where it lives. */
export function projectDetail(project: ListedProject, t: Translator["t"]): string {
  return project.role === "owner"
    ? t(SOURCE_NAMES[project.source ?? "online"])
    : project.team
      ? t("Shared with {team} · {role}", {
          team: project.team.name,
          role: t(ROLE_NAMES[project.role]),
        })
      : t("Shared by {name} · {role}", {
          name: project.owner.name,
          role: t(ROLE_NAMES[project.role]),
        });
}

const never = () => () => {};

/**
 * The reader's own clock, once the page runs in their browser. A server doesn't know their time
 * zone, so it renders the days in UTC with its own time, and the browser starts from the same
 * picture before it switches.
 */
export function useClock(serverNow = 0): { now: Date; utc: boolean } {
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const [browserNow] = useState(() => Date.now());
  return { now: new Date(inBrowser ? browserNow : serverNow), utc: !inBrowser };
}

/** What the ⋯ menu does. Each settles once it's done and the list is read again. */
export interface ProjectActions<P extends ListedProject = ListedProject> {
  rename: (project: P, name: string) => Promise<void>;
  remove: (project: P) => Promise<void>;
  leave: (project: P) => Promise<void>;
}

export interface ProjectListProps<P extends ListedProject> {
  projects: readonly P[];
  kind?: ProjectKind;
  /** Where a project opens. */
  hrefOf: (project: P) => string;
  /** Opens a project in place on a plain click; without it the link does. */
  onOpen?: (project: P) => void;
  actions: ProjectActions<P>;
  /** When the server rendered the page, in milliseconds, on a page a server renders. */
  serverNow?: number;
  /** Beside the search field: the home page's filter by app. */
  filter?: ReactNode;
  /** In place of the list when there is nothing in it and nothing was searched. */
  none?: ReactNode;
  /** Before a project's name: its app's icon, where the list has several. */
  iconOf?: (project: P) => ReactNode;
  /** Under a project's name; who shared it or where it lives by default. */
  detailOf?: (project: P) => string;
  /** `home` for the Scholarkit home, whose text is a size larger. */
  place?: "app" | "home";
  /** For pages that translate per request; the apps leave it out and get the active language. */
  translator?: ListTranslator;
}

/**
 * Projects in one list, most recent first, under Today, Yesterday, Earlier this month and Older,
 * with a search field and a ⋯ menu on each: the same on the Scholarkit home and in every app in
 * the browser. The page mounts the menu's ContextMenuHost.
 */
export function ProjectList<P extends ListedProject>({
  projects,
  kind = "project",
  hrefOf,
  onOpen,
  actions,
  serverNow,
  filter,
  none,
  iconOf,
  detailOf,
  place = "app",
  translator = ACTIVE,
}: ProjectListProps<P>) {
  const { t, formatDate } = translator;
  const { now, utc } = useClock(serverNow);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<{
    action: "rename" | "remove" | "leave";
    project: P;
  } | null>(null);
  const listId = useId();

  const groups = groupProjects(searchProjects(projects, query), now, utc);
  const timeZone = utc ? "UTC" : undefined;

  /** The time for today and yesterday, the day for this year, the full date before that. */
  function when(group: DateGroup, updatedAt: Date): string {
    if (group === "today" || group === "yesterday")
      return formatDate(updatedAt, { hour: "numeric", minute: "2-digit", timeZone });
    const sameYear = utc
      ? updatedAt.getUTCFullYear() === now.getUTCFullYear()
      : updatedAt.getFullYear() === now.getFullYear();
    return formatDate(
      updatedAt,
      sameYear
        ? { month: "short", day: "numeric", timeZone }
        : { dateStyle: "medium", timeZone },
    );
  }

  /** Rename and delete for the owner, leave for everyone else. */
  const changes = (project: P): MenuItem[] =>
    project.role === "owner"
      ? [
          {
            label: t("Rename…"),
            onSelect: () => setDialog({ action: "rename", project }),
          },
          {
            label: t("Delete…"),
            destructive: true,
            onSelect: () => setDialog({ action: "remove", project }),
          },
        ]
      : [
          {
            label: t("Leave…"),
            onSelect: () => setDialog({ action: "leave", project }),
          },
        ];

  const rightClick = (event: React.MouseEvent, project: P) => {
    const href = new URL(hrefOf(project), window.location.href).href;
    openContextMenu(event, [
      {
        label: t("Open"),
        onSelect: () => (onOpen ? onOpen(project) : window.location.assign(href)),
      },
      {
        label: t("Open in new tab"),
        onSelect: () => window.open(href, "_blank", "noopener"),
      },
      {
        label: t("Copy link"),
        onSelect: () => void navigator.clipboard.writeText(href).catch(() => {}),
      },
      "separator",
      ...changes(project),
    ]);
  };

  return (
    <div className="project-list" data-place={place}>
      <div className="project-list-bar">
        <label className="project-list-search">
          <SearchIcon />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(SEARCH[kind])}
            aria-label={t(SEARCH[kind])}
          />
        </label>
        {filter}
      </div>

      {groups.length === 0 && (
        <p role="status" className="project-list-none">
          {query.trim() ? t(NO_MATCH[kind], { query: query.trim() }) : none}
        </p>
      )}

      {groups.map(({ group, projects: rows }) => (
        <section key={group} aria-labelledby={`${listId}${group}`}>
          <h2 id={`${listId}${group}`} className="project-list-group">
            {t(GROUP_NAMES[group])}
          </h2>
          <ul>
            {rows.map((project) => {
              const updatedAt = new Date(project.updatedAt);
              return (
                <li
                  key={project.id}
                  className="project-list-row"
                  onContextMenu={(event) => rightClick(event, project)}
                >
                  {iconOf?.(project)}
                  <div className="project-list-text">
                    {/* The link covers the row. */}
                    <a
                      href={hrefOf(project)}
                      className="project-list-name"
                      onClick={(event) => {
                        // A click for a new tab or window stays the browser's.
                        if (!onOpen || !isPlainClick(event)) return;
                        event.preventDefault();
                        onOpen(project);
                      }}
                    >
                      {project.name}
                    </a>
                    <p className="project-list-detail">
                      {detailOf ? detailOf(project) : projectDetail(project, t)}
                    </p>
                  </div>
                  <time
                    dateTime={project.updatedAt}
                    title={formatDate(updatedAt, {
                      dateStyle: "long",
                      timeStyle: "short",
                      timeZone,
                    })}
                  >
                    {when(group, updatedAt)}
                  </time>
                  <button
                    type="button"
                    className="project-list-more"
                    aria-haspopup="menu"
                    aria-label={t("More actions for {name}", { name: project.name })}
                    onClick={(event) => {
                      const box = event.currentTarget.getBoundingClientRect();
                      showMenu({
                        x: box.left,
                        y: box.bottom + 4,
                        entries: changes(project),
                      });
                    }}
                  >
                    <MoreIcon />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {dialog && (
        <ActionDialog
          key={`${dialog.action} ${dialog.project.id}`}
          {...dialog}
          kind={kind}
          actions={actions}
          t={t}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

/** Whether a click opens a link in place: no key held for a new tab or window. */
export const isPlainClick = (event: React.MouseEvent) =>
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;

/** Asks for a new name, or before a project is deleted or left. */
function ActionDialog<P extends ListedProject>({
  action,
  project,
  kind,
  actions,
  t,
  onClose,
}: {
  action: "rename" | "remove" | "leave";
  project: P;
  kind: ProjectKind;
  actions: ProjectActions<P>;
  t: Translator["t"];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [name, setName] = useState(project.name);
  const [status, setStatus] = useState<"idle" | "pending" | "error">("idle");
  const pending = status === "pending";

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);

  async function run() {
    const wanted = name.trim();
    if (action === "rename" && (wanted === "" || wanted === project.name))
      return onClose();
    setStatus("pending");
    try {
      if (action === "rename") await actions.rename(project, wanted);
      else await actions[action](project);
      onClose();
    } catch {
      setStatus("error");
    }
  }

  const words = {
    rename: {
      title: t(RENAME[kind]),
      go: t("Rename"),
      going: t("Rename"),
      failed: t("Couldn't rename it. Try again."),
    },
    remove: {
      title: t("Delete “{name}”?", { name: project.name }),
      go: t("Delete"),
      going: t("Deleting…"),
      failed: t("Couldn't delete it. Try again."),
    },
    leave: {
      title: t("Leave “{name}”?", { name: project.name }),
      go: t("Leave"),
      going: t("Leaving…"),
      failed: t("Couldn't leave. Try again."),
    },
  }[action];

  return (
    <dialog
      ref={ref}
      className="upgrade-dialog project-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
      >
        <h2 id={titleId}>{words.title}</h2>
        {action === "rename" ? (
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.target.select()}
            aria-label={t(NAME[kind])}
            maxLength={120}
          />
        ) : (
          <p>
            {action === "leave"
              ? t("Only the owner can add you again.")
              : (project.source ?? "online") === "online"
                ? t(
                    "It's deleted from your account for everyone it's shared with. You can't undo this.",
                  )
                : t(
                    "Its copy in your account is deleted for everyone it's shared with. The folder on your computer stays.",
                  )}
          </p>
        )}
        <p aria-live="polite" className="project-dialog-problem">
          {status === "error" ? words.failed : null}
        </p>
        <div className="project-dialog-foot">
          <button
            type="button"
            className="support-button"
            onClick={onClose}
            disabled={pending}
          >
            {t("Cancel")}
          </button>
          <button
            type="submit"
            className="support-button"
            data-primary=""
            data-destructive={action === "rename" ? undefined : ""}
            disabled={pending || (action === "rename" && name.trim() === "")}
          >
            {pending ? words.going : words.go}
          </button>
        </div>
      </form>
    </dialog>
  );
}

// Lucide's search and ellipsis (ISC).
const SearchIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="m21 21-4.34-4.34" />
    <circle cx="11" cy="11" r="8" />
  </svg>
);
const MoreIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <circle cx="12" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
    <circle cx="5" cy="12" r="1" />
  </svg>
);
