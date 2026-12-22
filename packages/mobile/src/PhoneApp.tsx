import { useEffect, useState, type ReactNode } from "react";
import { AppLoading } from "@scholarkit/editor/components/AppShell";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import { StartSection } from "@scholarkit/editor/components/StartPage";
import type { Account } from "@scholarkit/editor/lib/account";
import { t } from "@scholarkit/i18n";
import { setAiAllowed } from "./ai-consent";
import { Sheet } from "./Sheet";
import { clearCopies, sendCopies, type KeptCopies } from "./sign-out";
import { SignInScreen } from "./SignInScreen";
import { UpdateRequired } from "./UpdateRequired";
import { needsUpdate } from "./version";

/** A project of the account, as the phone lists it. */
export interface PhoneProject {
  id: string;
  name: string;
  /** False for one the person can only read. */
  writable?: boolean;
}

/** What the shell asks of the app's own Rust side and server. */
export interface PhoneAccount {
  /** Whether the phone holds a sign-in. */
  signedIn(): Promise<boolean>;
  /** The account, or null when its sign-in ended; rejects without a connection. */
  me(): Promise<Account | null>;
  /** Opens the browser sheet; resolves once signed in. */
  signIn(create: boolean): Promise<Account>;
  cancelSignIn(): void;
  signOut(): Promise<void>;
  /** The app's projects in the account. */
  projects(): Promise<PhoneProject[]>;
  /** The oldest app version the server still works with. */
  minVersion(): Promise<string>;
}

/** What the app shows once a project is open. */
export interface OpenProject {
  project: PhoneProject;
  account: Account;
  /** Back to the list of projects. */
  onHome: () => void;
  /** Back to the list without this project: the account no longer has it. */
  onGone: () => void;
  onSignOut: () => Promise<void>;
}

export interface PhoneAppProps {
  /** The app's name, which no language translates. */
  name: string;
  /** The app's icon, for the sign-in and update screens and the list. */
  icon: ReactNode;
  /** The icon at the loading screen's size, where it differs. */
  loadingIcon?: ReactNode;
  /** This build's version. */
  version: string;
  account: PhoneAccount;
  /** What the app keeps on the phone for the account: sent and cleared when signing out. */
  kept: KeptCopies;
  /** Where an older app gets its update. */
  openStore: () => void;
  /** Where the phone remembers the project last open, to open it again next time. */
  rememberKey: string;
  words: {
    /** Under the name on the sign-in screen. */
    tagline: string;
    /** Under the sign-in buttons: "One Scholarkit account for …". */
    accountLine: string;
    /** "Opening Binder…" */
    opening: string;
    /** "Opening your binders…" */
    openingList: string;
    /** "Your binders" */
    listTitle: string;
    /** What to do when the account has none yet. */
    empty: string;
  };
  /** Set once, after the update check: the app's own start-up (reminder buttons). */
  onStart?: () => void;
  children: (open: OpenProject) => ReactNode;
}

function remembered(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key: string, id: string | null) {
  try {
    if (id) localStorage.setItem(key, id);
    else localStorage.removeItem(key);
  } catch {
    // Opens the list next time.
  }
}

/**
 * A phone app's way in: the update check, sign-in, the account's projects, and the project last
 * open opened again. Signed in but offline, the project last open opens from the phone's copy.
 * The app draws the open project (`children`).
 */
/** The update check and sign-in that every phone app starts with. */
function usePhoneStart(
  side: Omit<PhoneAccount, "projects">,
  version: string,
  onStart?: () => void,
) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [tooOld, setTooOld] = useState(false);

  // An app the server no longer works with asks for the update first.
  useEffect(() => {
    void needsUpdate(version, () => side.minVersion()).then(setTooOld);
    onStart?.();
    // Once, when the app starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    side
      .signedIn()
      .then((signedIn) => (signedIn ? side.me() : null))
      .then(
        (me) => setAccount(me ?? null),
        // Offline: the project last open opens from the phone's copy.
        () => setAccount(null),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { account, setAccount, tooOld };
}

/** What shows before the app itself: loading, the update screen or sign-in; null once signed in. */
function startScreen(
  {
    name,
    icon,
    loadingIcon = icon,
    account: side,
    openStore,
    words,
  }: Pick<PhoneAppProps, "name" | "icon" | "loadingIcon" | "openStore"> & {
    account: Omit<PhoneAccount, "projects">;
    words: Pick<PhoneAppProps["words"], "tagline" | "accountLine" | "opening">;
  },
  { account, setAccount, tooOld }: ReturnType<typeof usePhoneStart>,
): ReactNode {
  if (account === undefined)
    return <AppLoading mark={loadingIcon} status={words.opening} />;
  if (tooOld) return <UpdateRequired icon={icon} name={name} openStore={openStore} />;
  if (account === null)
    return (
      <SignInScreen
        icon={icon}
        name={name}
        tagline={words.tagline}
        accountLine={words.accountLine}
        signIn={async (create) => setAccount(await side.signIn(create))}
        cancel={() => side.cancelSignIn()}
      />
    );
  return null;
}

/**
 * A phone app's way in: the update check, sign-in, the account's projects, and the project last
 * open opened again. Signed in but offline, the project last open opens from the phone's copy.
 * The app draws the open project (`children`).
 */
export function PhoneApp(props: PhoneAppProps) {
  const {
    icon,
    loadingIcon = icon,
    version,
    account: side,
    kept,
    rememberKey,
    words,
    onStart,
    children,
  } = props;
  const start = usePhoneStart(side, version, onStart);
  const { account, setAccount } = start;
  const [projects, setProjects] = useState<PhoneProject[] | null>(null);
  const [open, setOpen] = useState<PhoneProject | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The projects whose changes couldn't be sent, while the person decides about signing out.
  const [left, setLeft] = useState<PhoneProject[] | null>(null);

  useEffect(() => {
    if (!account) return;
    side.projects().then(
      (list) => {
        setProjects(list);
        const last = list.find((project) => project.id === remembered(rememberKey));
        if (last) setOpen(last);
      },
      (error: unknown) => setProblem(messageOf(error)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);

  const signOutNow = async () => {
    await side.signOut();
    setLeft(null);
    setOpen(null);
    setProjects(null);
    setAccount(null);
    await clearCopies(kept);
  };
  /** What was changed on the phone goes to the account first; if that fails, it asks. */
  const signOut = async () => {
    const unsent = await sendCopies(kept, projects ?? []);
    if (unsent.length > 0) setLeft(unsent);
    else await signOutNow();
  };

  const before = startScreen(props, start);
  if (before || !account) return before;
  if (open)
    return (
      <>
        <Opened key={open.id}>
          {children({
            project: open,
            account,
            onHome: () => {
              remember(rememberKey, null);
              setOpen(null);
            },
            onGone: () => {
              remember(rememberKey, null);
              setProjects((list) => list?.filter(({ id }) => id !== open.id) ?? null);
              setOpen(null);
            },
            onSignOut: signOut,
          })}
        </Opened>
        {left && (
          <UnsentSheet
            projects={left}
            onStay={() => setLeft(null)}
            onSignOut={signOutNow}
          />
        )}
      </>
    );
  if (!projects)
    return (
      <AppLoading
        mark={loadingIcon}
        failed={Boolean(problem)}
        status={problem ?? words.openingList}
      />
    );
  return (
    <main className="phone-projects">
      <div className="phone-projects-head">
        {icon}
        <h1>{words.listTitle}</h1>
      </div>
      {projects.length === 0 ? (
        <p className="phone-projects-empty">{words.empty}</p>
      ) : (
        <StartSection title={t("In your account")}>
          <ul className="space-y-1">
            {projects.map((project) => (
              <li key={project.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-base hover:bg-muted"
                  onClick={() => {
                    remember(rememberKey, project.id);
                    setOpen(project);
                  }}
                >
                  {project.name}
                </button>
              </li>
            ))}
          </ul>
        </StartSection>
      )}
    </main>
  );
}

/** Before signing out: the projects whose changes may be on this phone only. */
export function UnsentSheet({
  projects,
  onStay,
  onSignOut,
}: {
  projects: PhoneProject[];
  onStay: () => void;
  onSignOut: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Sheet title={t("Sign out?")} onClose={onStay}>
      <p className="phone-sheet-sub">
        {t(
          "Signing out clears what this phone keeps for your account. Changes you made here may not be in your account yet:",
        )}
      </p>
      <ul className="phone-unsent">
        {projects.map((project) => (
          <li key={project.id}>{project.name}</li>
        ))}
      </ul>
      <p className="phone-sheet-sub">
        {t("To keep them, connect to the internet and sign out again.")}
      </p>
      {problem && (
        <p className="phone-problem" role="alert">
          {problem}
        </p>
      )}
      <button type="button" className="phone-button phone-primary" onClick={onStay}>
        {t("Stay signed in")}
      </button>
      <button
        type="button"
        className="phone-button phone-danger"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setProblem(null);
          onSignOut().catch((error: unknown) => {
            setProblem(messageOf(error));
            setBusy(false);
          });
        }}
      >
        {t("Sign out anyway")}
      </button>
    </Sheet>
  );
}

/** Keyed by the project, so opening another starts afresh. */
function Opened({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export interface PhoneAccountAppProps extends Pick<
  PhoneAppProps,
  "name" | "icon" | "loadingIcon" | "version" | "openStore" | "onStart"
> {
  /** The app's Rust side and server; the account is all there is to open. */
  account: Omit<PhoneAccount, "projects">;
  words: Pick<PhoneAppProps["words"], "tagline" | "accountLine" | "opening">;
  children: (open: { account: Account; onSignOut: () => Promise<void> }) => ReactNode;
}

/**
 * The way in for a phone app without projects of its own, such as Rapport, whose recordings
 * belong to the account: the update check and sign-in, then the app (`children`).
 */
export function PhoneAccountApp(props: PhoneAccountAppProps) {
  const start = usePhoneStart(props.account, props.version, props.onStart);
  const { account, setAccount } = start;
  const before = startScreen(props, start);
  if (before || !account) return before;
  return (
    <>
      {props.children({
        account,
        onSignOut: async () => {
          await props.account.signOut();
          // The next account on this phone is asked itself.
          setAiAllowed(false);
          setAccount(null);
        },
      })}
    </>
  );
}
