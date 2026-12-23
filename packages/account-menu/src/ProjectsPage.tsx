import { t } from "@scholarkit/i18n";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ProjectList, type ProjectActions, type ProjectKind } from "./ProjectList";
import type { ListedProject } from "./projects";
import { useAccountChanges } from "./signals";

/** The server calls the page needs: every app's account client has them. */
export interface ProjectsClient {
  /** The account's projects of the app. */
  projects: () => Promise<ListedProject[]>;
  renameProject: (id: string, name: string) => Promise<unknown>;
  deleteProject: (id: string) => Promise<unknown>;
  removeMember: (id: string, userId: string) => Promise<unknown>;
}

export interface ProjectsPageProps {
  /** The app's name, for the tab's title. */
  appName: string;
  kind: ProjectKind;
  /** One client for as long as the page shows. */
  client: ProjectsClient;
  /** The account signed in. */
  userId: string;
  /** The app's icon, before the heading. */
  mark: ReactNode;
  /** Top left: the app's icon with the list of Scholarkit's apps. */
  corner?: ReactNode;
  /** Top right: the account menu. */
  account?: ReactNode;
  /** Over the list, such as which study plan a template goes to. */
  notice?: ReactNode;
  hrefOf: (id: string) => string;
  onOpen: (id: string) => void;
  /** The whole page for an account with nothing in the app yet: the form for the first one. */
  start: ReactNode;
  /** The same form in a dialog, which New … opens. */
  dialog: (close: () => void) => ReactNode;
}

/** Deleting or leaving what is gone already is what was asked for. */
const orGone = (error: unknown) => {
  if ((error as { status?: unknown } | null)?.status !== 404) throw error;
};

/**
 * An app's list in the browser, at /projects: everything of the app in the account, as on the
 * Scholarkit home, with New … on top. An account with nothing in the app gets the form itself.
 */
export function ProjectsPage({
  appName,
  kind,
  client,
  userId,
  mark,
  corner,
  account,
  notice,
  hrefOf,
  onOpen,
  start,
  dialog,
}: ProjectsPageProps) {
  const [projects, setProjects] = useState<ListedProject[] | "failed" | null>(null);
  const [creating, setCreating] = useState(false);

  const read = useCallback(
    () => client.projects().then(setProjects, () => setProjects("failed")),
    [client],
  );
  useEffect(() => void read(), [read]);
  // The form for the first project, once the reader has begun with it: a project made elsewhere
  // doesn't take it away.
  const begun = useRef(false);
  const begin = () => {
    begun.current = true;
  };
  // Made, renamed, shared or deleted elsewhere, such as on the phone.
  useAccountChanges(["projects"], async () => {
    const next = await client.projects();
    if (!begun.current) setProjects(next);
  });

  const words = {
    project: {
      title: t("Projects"),
      create: t("New project"),
      failed: t("Your projects couldn’t be loaded. Reload the page to try again."),
    },
    binder: {
      title: t("Binders"),
      create: t("New binder"),
      failed: t("Your binders couldn’t be loaded. Reload the page to try again."),
    },
    plan: {
      title: t("Study plans"),
      create: t("New study plan"),
      failed: t("Your study plans couldn’t be loaded. Reload the page to try again."),
    },
  }[kind];

  // Not under a form that is open over the list.
  const empty = projects !== null && projects.length === 0 && !creating;
  const title = `${words.title} · ${appName}`;
  useEffect(() => {
    // The form for the first one names the tab itself.
    if (!empty) document.title = title;
  }, [empty, title]);

  if (empty)
    return (
      <div
        style={{ display: "contents" }}
        onInputCapture={begin}
        onClickCapture={begin}
      >
        {start}
      </div>
    );

  const actions: ProjectActions = {
    rename: async (project, name) => {
      await client.renameProject(project.id, name);
      await read();
    },
    remove: async (project) => {
      await client.deleteProject(project.id).catch(orGone);
      await read();
    },
    leave: async (project) => {
      await client.removeMember(project.id, userId).catch(orGone);
      await read();
    },
  };

  return (
    <div className="projects-page">
      {corner && <div className="projects-page-corner">{corner}</div>}
      {account && <div className="projects-page-account">{account}</div>}
      {projects === null ? (
        <p role="status" className="projects-page-status">
          {t("Loading…")}
        </p>
      ) : (
        <main className="projects-page-body">
          <div className="projects-page-head">
            {mark}
            <h1>{words.title}</h1>
            <button
              type="button"
              className="support-button"
              data-primary=""
              onClick={() => setCreating(true)}
            >
              <PlusIcon />
              {words.create}
            </button>
          </div>
          {notice}
          {projects === "failed" ? (
            <p role="alert" className="projects-page-status">
              {words.failed}
            </p>
          ) : (
            <ProjectList
              projects={projects}
              kind={kind}
              hrefOf={(project) => hrefOf(project.id)}
              onOpen={(project) => onOpen(project.id)}
              actions={actions}
            />
          )}
        </main>
      )}
      {creating && dialog(() => setCreating(false))}
    </div>
  );
}

// Lucide's plus (ISC).
const PlusIcon = () => (
  <svg
    viewBox="0 0 24 24"
    width={14}
    height={14}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    aria-hidden
  >
    <path d="M5 12h14" />
    <path d="M12 5v14" />
  </svg>
);
