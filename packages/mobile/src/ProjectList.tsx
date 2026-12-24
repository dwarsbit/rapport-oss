import type { ReactNode } from "react";
import { ArrowRight, ChevronRight, CloudOff, Plus, Users } from "lucide-react";
import { t } from "@scholarkit/i18n";
import { Section } from "./Parts";
import type { PhoneProject } from "./PhoneApp";
import { PhoneHeader } from "./PhoneHeader";
import { PullToRefresh } from "./PullToRefresh";
import { whenLabel } from "./when";

/** What the person was last doing on this phone, to go on with: a page, a source. */
export interface Resume {
  /** The project it is in. */
  project: string;
  /** What it is, as the app wrote it: the open project gets it back. */
  place: string;
  title: string;
  /** When it was last open. */
  at: number;
}

/** The app's own words on the list. */
export interface ListWords {
  /** The screen's title: "Projects". */
  title: string;
  /** Over your own: "Your projects". */
  listTitle: string;
  /** While there are none: "No projects yet". */
  empty: string;
  /** Without a connection: what still works. */
  offline: string;
  /** The button at the foot: "New project". */
  create: string;
  /** On the card on top: "Continue writing". Without it, the app has no such card. */
  resume?: string;
}

/** Shared with the account by someone else, themselves or through a team. */
const isShared = (project: PhoneProject) =>
  project.role !== undefined && project.role !== "owner";

/** The line under a project's name: who it is from, and when it was edited. */
function lineOf(project: PhoneProject): string {
  const edited = project.updatedAt
    ? t("Edited {when}", { when: whenLabel(Date.parse(project.updatedAt)) })
    : null;
  if (!isShared(project)) return edited ?? "";
  return [
    project.owner && t("From {name}", { name: project.owner.name }),
    project.writable === false ? t("Can read") : edited,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The last edited first. */
const byEdited = (a: PhoneProject, b: PhoneProject) =>
  (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");

/** The list itself: one that loads again when pulled down, where the app can ask again. */
function Scroller({
  onRefresh,
  children,
}: {
  onRefresh?: () => Promise<unknown> | void;
  children: ReactNode;
}) {
  if (!onRefresh) return <div className="phone-scroll phone-appear">{children}</div>;
  return (
    <PullToRefresh
      className="phone-appear"
      onRefresh={onRefresh}
      label={t("Loading the list again…")}
    >
      {children}
    </PullToRefresh>
  );
}

/**
 * The account's projects, before one is open: what the person was last doing on top, then their
 * own projects and those shared with them, and a button at the foot for a new one.
 */
export function ProjectList({
  name,
  icon,
  tile,
  words,
  projects,
  resume,
  offline,
  problem,
  menu,
  onOpen,
  onNew,
  onRefresh,
}: {
  /** The app's name. */
  name: string;
  icon: ReactNode;
  /** The icon in front of each project. */
  tile: ReactNode;
  words: ListWords;
  projects: PhoneProject[];
  resume?: Resume | null;
  offline: boolean;
  /** Why the list may be out of date, other than being offline. */
  problem?: string | null;
  /** The avatar, which opens the account. */
  menu?: ReactNode;
  onOpen: (project: PhoneProject, place?: string) => void;
  onNew: () => void;
  /** Asks the server for the list again, when it is pulled down. */
  onRefresh?: () => Promise<unknown> | void;
}) {
  const sorted = [...projects].sort(byEdited);
  const own = sorted.filter((project) => !isShared(project));
  const shared = sorted.filter(isShared);
  // Not in a project that went away.
  const last = resume && projects.find((project) => project.id === resume.project);
  const rows = (list: PhoneProject[], icon: ReactNode) =>
    list.map((project) => (
      <button
        key={project.id}
        type="button"
        className="phone-item phone-project"
        onClick={() => onOpen(project)}
      >
        <span className="phone-project-tile" aria-hidden>
          {icon}
        </span>
        <span className="phone-item-text">
          <span className="phone-item-title">{project.name}</span>
          <span className="phone-item-meta">
            <span>{lineOf(project)}</span>
          </span>
        </span>
        <ChevronRight aria-hidden className="phone-project-open" />
      </button>
    ));

  return (
    <main className="phone-shell">
      <div className="phone-top">
        <PhoneHeader icon={icon} place={name}>
          {menu}
        </PhoneHeader>
        <h1 className="phone-title">{words.title}</h1>
        {offline && (
          <p role="status" className="phone-banner">
            <CloudOff aria-hidden />
            <span>
              <b>{t("You're offline.")}</b> {words.offline}
            </span>
          </p>
        )}
      </div>
      <Scroller onRefresh={onRefresh}>
        {problem && (
          <p className="phone-problem phone-list-problem" role="alert">
            {problem}
          </p>
        )}
        {resume && last && words.resume && (
          <button
            type="button"
            className="phone-resume"
            onClick={() => onOpen(last, resume.place)}
          >
            <span className="phone-resume-label">{words.resume}</span>
            <span className="phone-resume-row">
              <span className="phone-item-text">
                <span className="phone-resume-title">{resume.title}</span>
                <span className="phone-resume-meta">
                  {last.name} · {whenLabel(resume.at)}
                </span>
              </span>
              <span className="phone-resume-go" aria-hidden>
                <ArrowRight />
              </span>
            </span>
          </button>
        )}
        {projects.length === 0 && (
          <div className="phone-none">
            <span className="phone-project-tile" aria-hidden>
              {tile}
            </span>
            <p>{words.empty}</p>
          </div>
        )}
        {own.length > 0 && <Section title={words.listTitle}>{rows(own, tile)}</Section>}
        {shared.length > 0 && (
          <Section title={t("Shared with you")}>{rows(shared, <Users />)}</Section>
        )}
      </Scroller>
      <div className="phone-foot">
        <button
          type="button"
          className="phone-button phone-primary"
          disabled={offline}
          onClick={onNew}
        >
          <Plus aria-hidden />
          {words.create}
        </button>
      </div>
    </main>
  );
}
