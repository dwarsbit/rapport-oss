import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AppLoading } from "@scholarkit/editor/components/AppShell";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import {
  onNotSignedIn,
  ServerError,
  type Account,
} from "@scholarkit/editor/lib/account";
import { t } from "@scholarkit/i18n";
import { setAiAllowed } from "./ai-consent";
import {
  forgetAccount,
  keepAccount,
  keepOwner,
  keepProjects,
  keptAccount,
  keptOwner,
  keptProjects,
} from "./kept";
import { watchKeyboard } from "./keyboard";
import { Toasts } from "./Toasts";
import { watchTouch } from "./touch";
import { watchScrolled } from "./scrolled";
import { PhoneSkeleton } from "./Skeleton";
import { isOnline, subscribeOnline } from "./online";
import { ProjectList, type ListWords, type Resume } from "./ProjectList";
import { Sheet } from "./Sheet";
import { clearCopies, sendCopies, type KeptCopies } from "./sign-out";
import { SignInScreen } from "./SignInScreen";
import { Stack, type StackScreen } from "./Stack";
import { UpdateRequired } from "./UpdateRequired";
import { needsUpdate } from "./version";

/** A project of the account, as the phone lists it. */
export interface PhoneProject {
  id: string;
  name: string;
  /** False for one the person can only read. */
  writable?: boolean;
  /** The person's role in it: not "owner" when someone else shared it. */
  role?: string;
  /** Whose it is. */
  owner?: { name: string };
  /** When it last changed, as an ISO date. */
  updatedAt?: string;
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
  /** What to open in it: the place the app gave for the card on top of the list. */
  place?: string;
  /** Back to the list of projects. */
  onHome: () => void;
  /** Back to the list without this project: the account no longer has it. */
  onGone: () => void;
  onSignOut: () => Promise<void>;
  /** A purchase gave the account this plan. */
  onPlan: (plan: string) => void;
}

/** What the avatar on the list opens the account with. */
export type OpenAccount = Pick<OpenProject, "account" | "onSignOut" | "onPlan">;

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
  /** The icon in front of each project on the list. */
  tile: ReactNode;
  words: ListWords & {
    /** Under the name on the sign-in screen. */
    tagline: string;
    /** Under the sign-in buttons: "One Scholarkit account for …". */
    accountLine: string;
    /** "Opening Binder…" */
    opening: string;
    /** "Opening your binders…" */
    openingList: string;
  };
  /** What the person was last doing, for the card on top of the list. */
  resume?: () => Resume | null;
  /** The avatar on the list, with what it opens. */
  menu: (open: OpenAccount) => ReactNode;
  /** The sheet that makes a new project; it opens once made. */
  newProject: (sheet: {
    onMade: (project: PhoneProject) => void;
    onClose: () => void;
  }) => ReactNode;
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
 * The update check and sign-in that every phone app starts with. Signed in but without an answer
 * from the server, the app starts with the account as the phone last knew it.
 */
function usePhoneStart(
  side: Omit<PhoneAccount, "projects">,
  version: string,
  onStart?: () => void,
  /** Clears what the phone kept for the account before, when another one signs in. */
  clearOthers?: () => Promise<void>,
) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [tooOld, setTooOld] = useState(false);
  /** The sign-in ended while the app was open: the sign-in screen says so. */
  const [ended, setEnded] = useState(false);

  /**
   * The account that is signed in. What the phone still holds is the last account's: its copies
   * and its yes to AI. The same account finds them again; another one starts without them. With
   * no account on record, a sign-in that was already on the phone (`fresh` false) goes on with
   * what is there, and a new sign-in starts clean.
   */
  const take = async (me: Account, fresh: boolean) => {
    const owner = keptOwner();
    if (owner ? owner !== me.id : fresh) {
      await clearOthers?.();
      setAiAllowed(false);
    }
    keepOwner(me.id);
    keepAccount(me);
    setEnded(false);
    setAccount(me);
  };

  // An app the server no longer works with asks for the update first.
  useEffect(() => {
    void needsUpdate(version, () => side.minVersion()).then(setTooOld);
    onStart?.();
    // Once, when the app starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(watchKeyboard, []);
  useEffect(watchTouch, []);
  useEffect(watchScrolled, []);

  // The server hasn't confirmed the account yet: it is asked again once there is a connection.
  const unconfirmed = useRef(true);
  const confirm = useEffectEvent(async () => {
    if (!unconfirmed.current) return;
    if (!(await side.signedIn())) return setAccount(null);
    let me: Account | null;
    try {
      me = await side.me();
    } catch {
      setAccount((before) => before ?? keptAccount());
      return;
    }
    unconfirmed.current = false;
    if (me) return take(me, false);
    forgetAccount();
    setAccount(null);
  });
  useEffect(() => {
    const check = () => void confirm().catch(() => setAccount(null));
    check();
    window.addEventListener("online", check);
    return () => window.removeEventListener("online", check);
  }, []);

  // The server no longer knows the sign-in: the sign-in screen shows at once, and says why.
  // What was changed on the phone stays, for when the same account is back.
  const signedOut = useEffectEvent(async () => {
    if (!account || (await side.signedIn())) return;
    forgetAccount();
    setEnded(true);
    setAccount(null);
  });
  useEffect(() => onNotSignedIn(() => void signedOut().catch(() => {})), []);

  return { account, setAccount, take, ended, tooOld };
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
  { account, take, ended, tooOld }: ReturnType<typeof usePhoneStart>,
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
        notice={
          ended
            ? t(
                "Your sign-in ended. Sign in again to go on. What you changed on this phone is still here.",
              )
            : null
        }
        signIn={async (create) => take(await side.signIn(create), true)}
        cancel={() => side.cancelSignIn()}
      />
    );
  return null;
}

/** What asking for the account's projects gave. */
interface Answer {
  /** The projects: the server's, or the ones the phone last knew; null without either. */
  list: PhoneProject[] | null;
  /** Whether they came from the server now. */
  fresh: boolean;
  /** The server couldn't be reached. */
  unreached: boolean;
  problem: string | null;
}

/** The account's projects from the server, or else as the phone last knew them. */
async function askProjects(side: PhoneAccount): Promise<Answer> {
  try {
    const list = await side.projects();
    return { list, fresh: true, unreached: false, problem: null };
  } catch (error) {
    const list = keptProjects();
    const unreached = error instanceof ServerError && error.status === 0;
    const problem = unreached && list ? null : messageOf(error);
    return { list, fresh: false, unreached, problem };
  }
}

/**
 * A phone app's way in: the update check, sign-in, the account's projects, and the project last
 * open opened again. Without a connection the projects are the ones the phone last knew, and
 * each opens from the phone's copy. The app draws the open project (`children`).
 */
export function PhoneApp(props: PhoneAppProps) {
  const {
    name,
    icon,
    loadingIcon = icon,
    tile,
    version,
    account: side,
    kept,
    rememberKey,
    words,
    resume,
    menu,
    newProject,
    onStart,
    children,
  } = props;
  const start = usePhoneStart(side, version, onStart, () => clearCopies(kept));
  const { account, setAccount } = start;
  const accountId = account?.id;
  // With whose they are: an answer that comes after signing out isn't shown to the next account.
  const [loaded, setLoaded] = useState<{
    account: string;
    list: PhoneProject[];
  } | null>(null);
  const projects = loaded && loaded.account === accountId ? loaded.list : null;
  const change = (next: (list: PhoneProject[]) => PhoneProject[]) =>
    setLoaded((now) => now && { ...now, list: next(now.list) });
  const [open, setOpen] = useState<{ project: PhoneProject; place?: string } | null>(
    null,
  );
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The projects whose changes couldn't be sent, while the person decides about signing out.
  const [left, setLeft] = useState<PhoneProject[] | null>(null);
  const online = useSyncExternalStore(subscribeOnline, isOnline);
  // The last answer didn't come, though the phone says it has a connection.
  const [unreached, setUnreached] = useState(false);

  /** Shows an answer about the account's projects. Returns the ones it shows. */
  const take = useCallback(
    ({ list, fresh, unreached, problem }: Answer): PhoneProject[] | null => {
      if (!accountId) return null;
      if (list)
        setLoaded((now) =>
          !fresh && now?.account === accountId ? now : { account: accountId, list },
        );
      setUnreached(unreached);
      setProblem(problem);
      return list;
    },
    [accountId],
  );
  const load = useCallback(() => askProjects(side).then(take), [side, take]);
  useEffect(() => {
    if (projects) keepProjects(projects);
  }, [projects]);

  const openLast = useEffectEvent((list: PhoneProject[] | null) => {
    const last = list?.find((project) => project.id === remembered(rememberKey));
    if (last) setOpen((now) => now ?? { project: last });
  });
  useEffect(() => {
    if (!accountId) return;
    let live = true;
    void askProjects(side).then((answer) => live && openLast(take(answer)));
    return () => {
      live = false;
    };
  }, [accountId, side, take]);

  // Back in the app or back online: the list as it is now.
  const listed = Boolean(accountId) && !open;
  useEffect(() => {
    if (!listed) return;
    const again = () => {
      if (document.visibilityState !== "hidden") void load();
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [listed, load]);

  const signOutNow = async () => {
    await side.signOut();
    setLeft(null);
    setOpen(null);
    setLoaded(null);
    setAccount(null);
    await clearCopies(kept);
  };
  /** What was changed on the phone goes to the account first; if that fails, it asks. */
  const signOut = async () => {
    const unsent = await sendCopies(kept, projects ?? []);
    if (unsent.length > 0) setLeft(unsent);
    else await signOutNow();
  };
  const onPlan = (plan: string) =>
    setAccount((now) => {
      if (!now) return now;
      keepAccount({ ...now, plan });
      return { ...now, plan };
    });

  const openProject = (project: PhoneProject, place?: string) => {
    remember(rememberKey, project.id);
    setOpen({ project, place });
  };
  const goHome = () => {
    remember(rememberKey, null);
    setOpen(null);
    void load();
  };

  const before = startScreen(props, start);
  if (before || !account) return before;
  const unsent = (
    <>
      {left && (
        <UnsentSheet
          projects={left}
          onStay={() => setLeft(null)}
          onSignOut={signOutNow}
        />
      )}
      <Toasts />
    </>
  );
  // The list is on its way: its shape, with rows that fill in.
  if (!projects && !open && !problem)
    return (
      <PhoneSkeleton
        icon={icon}
        place={name}
        title={words.title}
        status={words.openingList}
      />
    );
  if (!projects && !open)
    return (
      <AppLoading mark={loadingIcon} failed status={problem ?? words.openingList}>
        <button
          type="button"
          className="phone-link"
          onClick={() => {
            setProblem(null);
            void load().then((list) => {
              const last = list?.find(({ id }) => id === remembered(rememberKey));
              if (last) setOpen({ project: last });
            });
          }}
        >
          {t("Try again")}
        </button>
      </AppLoading>
    );
  // The list stays under the open project, as it was: going back finds it there.
  const screens: StackScreen[] = [];
  if (projects)
    screens.push({
      key: "list",
      node: (
        <>
          <ProjectList
            name={name}
            icon={icon}
            tile={tile}
            words={words}
            projects={projects}
            resume={resume?.()}
            offline={!online || unreached}
            problem={problem}
            menu={menu({ account, onSignOut: signOut, onPlan })}
            onOpen={openProject}
            onNew={() => setAdding(true)}
            onRefresh={online ? load : undefined}
          />
          {adding &&
            newProject({
              onMade: (project) => {
                setAdding(false);
                change((list) => [project, ...list]);
                openProject(project);
              },
              onClose: () => setAdding(false),
            })}
        </>
      ),
    });
  if (open)
    screens.push({
      key: `project:${open.project.id}`,
      node: children({
        project: open.project,
        place: open.place,
        account,
        onHome: goHome,
        onGone: () => {
          change((list) => list.filter(({ id }) => id !== open.project.id));
          goHome();
        },
        onSignOut: signOut,
        onPlan,
      }),
    });
  return (
    <>
      <Stack screens={screens} onBack={goHome} />
      {unsent}
    </>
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
          forgetAccount();
          // The next account on this phone is asked itself.
          setAiAllowed(false);
          setAccount(null);
        },
      })}
      <Toasts />
    </>
  );
}
