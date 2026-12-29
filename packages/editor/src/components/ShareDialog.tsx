import { Mail, Sparkles, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { BUTTON, Dialog, messageOf, PRIMARY_BUTTON, QUIET_BUTTON } from "./Dialog";
import { Select } from "./Select";
import { Face } from "@scholarkit/collab";
import { ConfirmDialog } from "./ConfirmDialog";
import type {
  Account,
  AccountServer,
  People,
  ServerProject,
  ShareRole,
} from "../lib/account";
import { sharingOffer, useUpgrade } from "@scholarkit/account-menu";
import { t } from "@scholarkit/i18n";

/** The calls the dialog makes: the account server's sharing calls. */
export type ShareServer = Pick<
  AccountServer,
  "people" | "invite" | "cancelInvite" | "setRole" | "removeMember"
> &
  Partial<Pick<AccountServer, "shareWithTeam" | "unshareTeam">>;

/** What is shared: a Cursive project, or a binder. Each has its own words. */
export type Shared = "project" | "binder";

/** The roles a Cursive project or a binder has. Neither has comments, so no commenters. */
const ROLES = [
  { role: "editor", label: t("Can edit") },
  { role: "viewer", label: t("Can read") },
] as const satisfies ReadonlyArray<{ role: ShareRole; label: string }>;

const ROLE_LABELS: Record<ShareRole | "owner", string> = {
  owner: t("Owner"),
  editor: t("Can edit"),
  viewer: t("Can read"),
  commenter: t("Can read"),
};

const SELECT =
  "h-7 rounded-md border bg-background px-1.5 text-xs text-foreground outline-none focus:border-ring disabled:opacity-50";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function RoleSelect({
  value,
  label,
  disabled,
  className,
  onChange,
}: {
  value: ShareRole;
  label: string;
  disabled?: boolean;
  className?: string;
  onChange: (role: ShareRole) => void;
}) {
  return (
    <Select<ShareRole>
      className={`${SELECT} ${className ?? ""}`}
      value={value === "commenter" ? "viewer" : value}
      aria-label={label}
      disabled={disabled}
      options={ROLES.map(({ role, label }) => ({ value: role, label }))}
      onChange={onChange}
    />
  );
}

function Person({
  userId,
  name,
  photo,
  email,
  you,
  children,
}: {
  userId: string;
  name: string;
  photo?: string | null;
  email?: string;
  you?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-2.5">
      <Face person={{ id: userId, name, photo }} size={24} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">
          {name}
          {you && (
            <span className="font-normal text-muted-foreground"> {t("(you)")}</span>
          )}
        </span>
        {email && (
          <span className="block truncate text-xs text-muted-foreground">{email}</span>
        )}
      </span>
      {children}
    </li>
  );
}

/** A team the project is shared with: its initials, its name and how many people it has. */
function TeamRow({
  name,
  memberCount,
  children,
}: {
  name: string;
  memberCount: number;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-2.5">
      <span
        className="grid size-6 flex-none place-items-center rounded-md bg-foreground text-[10px] font-semibold text-background"
        aria-hidden
      >
        {initials(name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {memberCount === 1
            ? t("Team · 1 person")
            : t("Team · {count} people", { count: memberCount })}
        </span>
      </span>
      {children}
    </li>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0]?.toUpperCase() ?? "")
    .join("");

/** What a member reads first: whose it is, and what they can do in it. */
function standing(shared: Shared, project: ServerProject): string {
  const owner = project.owner.name;
  if (shared === "binder") {
    return project.role === "editor"
      ? t("{owner} owns this binder and decides who works on it. You can edit it.", {
          owner,
        })
      : t("{owner} owns this binder and decides who works on it. You can read it.", {
          owner,
        });
  }
  return project.role === "editor"
    ? t("{owner} owns this project and decides who works on it. You can edit it.", {
        owner,
      })
    : t("{owner} owns this project and decides who works on it. You can read it.", {
        owner,
      });
}

/**
 * Who works on a project in the account: a Cursive project or a binder.
 * Its owner invites people by email to edit or read it, changes their
 * role and removes them; anyone else sees who is in it and can leave.
 */
export function ShareDialog({
  shared,
  server,
  project,
  me,
  onLeft,
  openPlans,
  onClose,
}: {
  shared: Shared;
  server: ShareServer;
  project: ServerProject;
  me: Account;
  /** Opens the plans on the account page; the owner on Free needs Plus or Pro to invite. */
  openPlans?: () => void;
  /** After you left the project: it is no longer in your account. */
  onLeft: () => void;
  onClose: () => void;
}) {
  const owner = project.role === "owner";
  const upgrade = useUpgrade();
  const [people, setPeople] = useState<People | null>(null);
  // A plan that allows some people is Plus: the next step is Pro.
  const onPlus = (people?.people?.limit ?? 0) > 0;
  const seePlans = upgrade
    ? () =>
        upgrade(
          sharingOffer({ binder: shared === "binder", plan: onPlus ? "plus" : null }),
        )
    : openPlans;
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [teamId, setTeamId] = useState("");
  const [teamRole, setTeamRole] = useState<ShareRole>("editor");

  useEffect(() => {
    let current = true;
    server.people(project.id).then(
      (found) => current && setPeople(found),
      (error: unknown) => current && setProblem(messageOf(error)),
    );
    return () => {
      current = false;
    };
  }, [server, project.id]);

  /** Runs one change, then shows the people as the server has them now. */
  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setProblem(null);
    setNote(null);
    try {
      await action();
      setPeople(await server.people(project.id));
      return true;
    } catch (error) {
      setProblem(messageOf(error));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const invite = async () => {
    const to = email.trim();
    if (!to) return;
    if (await run("invite", () => server.invite(project.id, to, role))) {
      setEmail("");
      setNote(t("Invite sent to {email}.", { email: to.toLowerCase() }));
    }
  };

  const teams = people?.teams ?? [];
  const canShareTeams = owner && !!server.shareWithTeam;
  const shareable = (people?.shareTeams ?? []).filter(
    (team) => !teams.some((shared) => shared.id === team.id),
  );
  const chosenTeam = shareable.find((team) => team.id === teamId) ?? shareable[0];

  const shareWithTeam = async () => {
    if (!chosenTeam || !server.shareWithTeam) return;
    const share = server.shareWithTeam;
    if (await run("team", () => share(project.id, chosenTeam.id, teamRole))) {
      setTeamId("");
      setNote(t("Shared with {team}.", { team: chosenTeam.name }));
    }
  };

  const leave = async () => {
    setLeaving(false);
    setBusy("leave");
    setProblem(null);
    try {
      await server.removeMember(project.id, me.id);
      onLeft();
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(null);
    }
  };

  // On Free, or on Plus once 2 people are in, the owner can't invite anyone new; the people already in stay.
  const locked = owner && people?.canInvite === false;
  const mine = people?.members.find((member) => member.userId === me.id);
  const others = people?.members.filter((member) => member.userId !== me.id) ?? [];

  if (leaving) {
    return (
      <ConfirmDialog
        title={t("Leave “{name}”?", { name: project.name })}
        body={t(
          "It goes from your account, and you stop seeing changes to it. To come back, ask {name} for a new invite.",
          { name: project.owner.name },
        )}
        confirmLabel={shared === "binder" ? t("Leave binder") : t("Leave project")}
        onConfirm={() => void leave()}
        onCancel={() => setLeaving(false)}
      />
    );
  }

  return (
    <Dialog title={t("Share “{name}”", { name: project.name })} onClose={onClose}>
      {!owner && (
        <p className="mt-1.5 text-[13px] text-muted-foreground">
          {standing(shared, project)}
          {project.team &&
            ` ${t("You have it through the team {team}.", { team: project.team.name })}`}
        </p>
      )}

      {locked && (
        <button
          type="button"
          className="mt-3 flex w-full items-start gap-1.5 rounded-md bg-muted px-2 py-1.5 text-left text-xs text-tint-foreground"
          onClick={seePlans}
          disabled={!seePlans}
        >
          <Sparkles className="mt-px size-3.5 flex-none" aria-hidden />
          <span>
            {onPlus && people.people ? (
              <>
                <span className="font-medium">
                  {t("{count} of {limit} people", {
                    count: people.people.count,
                    limit: people.people.limit ?? 0,
                  })}
                </span>
                {". "}
                {shared === "binder"
                  ? t(
                      "Plus shares a binder with up to {limit} people, invites included. Pro has no limit.",
                      { limit: people.people.limit ?? 0 },
                    )
                  : t(
                      "Plus shares a project with up to {limit} people, invites included. Pro has no limit.",
                      { limit: people.people.limit ?? 0 },
                    )}
              </>
            ) : people.members.length > 0 ? (
              shared === "binder" ? (
                t(
                  "The people in this binder keep their access. To invite someone new, move to Plus or Pro.",
                )
              ) : (
                t(
                  "The people in this project keep their access. To invite someone new, move to Plus or Pro.",
                )
              )
            ) : (
              t(
                "Sharing comes with Plus and Pro. The people you invite can be on any plan.",
              )
            )}{" "}
            {seePlans && (
              <span className="font-medium underline-offset-2 hover:underline">
                {t("See plans")}
              </span>
            )}
          </span>
        </button>
      )}

      {owner && !locked && onPlus && people?.people && (
        <p className="mt-3 text-xs text-muted-foreground">
          {t("{count} of {limit} people, invites included", {
            count: people.people.count,
            limit: people.people.limit ?? 0,
          })}
        </p>
      )}

      {owner && (
        <form
          className="mt-3 flex gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            void invite();
          }}
        >
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={t("Email address")}
            aria-label={t("Email address")}
            autoComplete="off"
            spellCheck={false}
            maxLength={254}
            disabled={locked}
            className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-[13px] outline-none focus:border-ring disabled:opacity-50"
          />
          <RoleSelect
            value={role}
            label={t("Role of the person you invite")}
            className="h-8"
            disabled={locked}
            onChange={setRole}
          />
          <button
            type="submit"
            className={PRIMARY_BUTTON}
            disabled={locked || busy !== null || email.trim() === ""}
          >
            {busy === "invite" ? t("Sending…") : t("Invite")}
          </button>
        </form>
      )}

      {problem && (
        <p className="mt-2 text-[13px] text-destructive" role="alert">
          {problem}
        </p>
      )}
      {note && (
        <p className="mt-2 text-[13px] text-muted-foreground" role="status">
          {note}
        </p>
      )}

      <h3 className="mt-4 text-xs font-medium">{t("People")}</h3>
      {!people ? (
        !problem && (
          <p className="mt-2 text-[13px] text-muted-foreground" role="status">
            {t("Loading…")}
          </p>
        )
      ) : (
        <ul className="mt-2 max-h-72 space-y-2.5 overflow-y-auto">
          <Person
            userId={project.owner.id}
            name={project.owner.name}
            photo={project.owner.photo}
            email={owner ? me.email : undefined}
            you={owner}
          >
            <span className="text-xs text-muted-foreground">{t("Owner")}</span>
          </Person>
          {mine && (
            <Person userId={me.id} name={me.name} photo={mine.photo} you>
              <span className="text-xs text-muted-foreground">
                {ROLE_LABELS[mine.role]}
              </span>
            </Person>
          )}
          {others.map((member) => (
            <Person
              key={member.userId}
              userId={member.userId}
              name={member.name}
              photo={member.photo}
              email={member.email}
            >
              {owner ? (
                <>
                  <RoleSelect
                    value={member.role}
                    label={t("{name}'s role", { name: member.name })}
                    disabled={busy !== null}
                    onChange={(next) =>
                      void run(`role:${member.userId}`, () =>
                        server.setRole(project.id, member.userId, next),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="grid size-7 flex-none place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                    aria-label={t("Remove {name}", { name: member.name })}
                    title={t("Remove {name}", { name: member.name })}
                    disabled={busy !== null}
                    onClick={() =>
                      void run(`remove:${member.userId}`, () =>
                        server.removeMember(project.id, member.userId),
                      )
                    }
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {ROLE_LABELS[member.role]}
                </span>
              )}
            </Person>
          ))}
          {people.invites.map((open) => (
            <li key={open.id} className="flex items-center gap-2.5">
              <span className="grid size-6 flex-none place-items-center rounded-full border border-dashed text-muted-foreground">
                <Mail className="size-3" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px]">{open.email}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {open.role === "editor"
                    ? t("Invited · can edit · expires {day}", {
                        day: day(open.expiresAt),
                      })
                    : t("Invited · can read · expires {day}", {
                        day: day(open.expiresAt),
                      })}
                </span>
              </span>
              <button
                type="button"
                className={`${QUIET_BUTTON} h-7 px-2 text-xs`}
                disabled={busy !== null}
                onClick={() =>
                  void run(`cancel:${open.id}`, () =>
                    server.cancelInvite(project.id, open.id),
                  )
                }
              >
                {t("Cancel invite")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {people && (teams.length > 0 || (canShareTeams && shareable.length > 0)) && (
        <>
          <h3 className="mt-4 text-xs font-medium">{t("Teams")}</h3>
          {teams.length > 0 && (
            <ul className="mt-2 space-y-2.5">
              {teams.map((team) => (
                <TeamRow key={team.id} name={team.name} memberCount={team.memberCount}>
                  {canShareTeams ? (
                    <>
                      <RoleSelect
                        value={team.role}
                        label={t("{name}'s role", { name: team.name })}
                        disabled={busy !== null}
                        onChange={(next) =>
                          void run(`team:${team.id}`, () =>
                            server.shareWithTeam!(project.id, team.id, next),
                          )
                        }
                      />
                      <button
                        type="button"
                        className="grid size-7 flex-none place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                        aria-label={t("Stop sharing with {name}", { name: team.name })}
                        title={t("Stop sharing with {name}", { name: team.name })}
                        disabled={busy !== null || !server.unshareTeam}
                        onClick={() =>
                          void run(`unshare:${team.id}`, () =>
                            server.unshareTeam!(project.id, team.id),
                          )
                        }
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {ROLE_LABELS[team.role]}
                    </span>
                  )}
                </TeamRow>
              ))}
            </ul>
          )}
          {canShareTeams && chosenTeam && (
            <form
              className="mt-2.5 flex gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                void shareWithTeam();
              }}
            >
              <span className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-md border bg-background pl-2">
                <Users
                  className="size-3.5 flex-none text-muted-foreground"
                  aria-hidden
                />
                <Select<string>
                  className="h-full min-w-0 flex-1 border-0 bg-transparent pr-1.5 pl-0 text-[13px] outline-none"
                  value={chosenTeam.id}
                  aria-label={t("Team to share with")}
                  options={shareable.map((team) => ({
                    value: team.id,
                    label: team.name,
                  }))}
                  onChange={setTeamId}
                />
              </span>
              <RoleSelect
                value={teamRole}
                label={t("Role everyone in the team gets")}
                className="h-8"
                onChange={setTeamRole}
              />
              <button type="submit" className={BUTTON} disabled={busy !== null}>
                {busy === "team" ? t("Sharing…") : t("Share")}
              </button>
            </form>
          )}
          {canShareTeams && (
            <p className="mt-2 text-xs text-muted-foreground">
              {shared === "binder"
                ? t(
                    "Everyone in the team opens the binder, and people who join later too.",
                  )
                : t(
                    "Everyone in the team opens the project, and people who join later too.",
                  )}
            </p>
          )}
        </>
      )}
      {/* Through a team, you leave the team on your account page, not the project. */}
      {!owner && !project.team && (
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            className={BUTTON}
            disabled={busy !== null}
            onClick={() => setLeaving(true)}
          >
            {busy === "leave"
              ? t("Leaving…")
              : shared === "binder"
                ? t("Leave binder")
                : t("Leave project")}
          </button>
        </div>
      )}
    </Dialog>
  );
}
