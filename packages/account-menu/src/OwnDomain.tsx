import { t, tn } from "@scholarkit/i18n";
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { useUpgrade } from "./upgrade";

// "Your own domain": a published site's, in Cursive's Publish dialog, or the sites page's, on the
// account page. The same part in both places, on the API's domain routes (docs/services.md).

/** A DNS record to add (`domainRecord` in @scholarkit/contracts). */
export interface OwnDomainRecord {
  type: "TXT" | "CNAME";
  name: string;
  value: string;
  found: boolean;
}

/** `domainInfo` in @scholarkit/contracts. */
export interface OwnDomainInfo {
  domain: string;
  url: string;
  status: "pending" | "live" | "broken" | "parked";
  records: OwnDomainRecord[];
  pointsTo: string | null;
  redirect: boolean;
  secure: boolean;
  checkedAt: string | null;
  nextCheckAt: string | null;
  liveAt: string | null;
  removeAt: string | null;
}

/** `domainResponse` in @scholarkit/contracts. */
export interface OwnDomainState {
  domain: OwnDomainInfo | null;
  limit: number;
  used: number;
  available: boolean;
}

/** The API's domain routes for one site, or for the sites page. Each throws an Error with the API's message. */
export interface OwnDomainClient {
  get(): Promise<OwnDomainState>;
  connect(domain: string, redirect: boolean): Promise<OwnDomainState>;
  update(redirect: boolean): Promise<OwnDomainState>;
  check(): Promise<OwnDomainState>;
  remove(): Promise<void>;
}

export interface OwnDomainProps {
  client: OwnDomainClient;
  /** A site's domain, or the sites page's. */
  kind: "site" | "page";
  /** The scholark.it address the domain stands in for, without https://. */
  oldAddress: string;
  /** Opens the plans, where the app has no upgrade dialog. */
  openPlans: () => void;
  /** Tells the page what the domain is now, for the address's hint. */
  onChange?: (domain: OwnDomainInfo | null) => void;
  /** Leaves out the "Your own domain" heading, where the page labels the part itself. */
  bare?: boolean;
}

/** While a domain waits for its records, the part asks again this often. */
const POLL_MS = 60_000;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

function ago(iso: string, now: number): string {
  const minutes = Math.round((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return t("Checked just now");
  if (minutes < 60)
    return tn(minutes, "Checked 1 minute ago", "Checked {count} minutes ago");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return tn(hours, "Checked 1 hour ago", "Checked {count} hours ago");
  return t("Checked {day}", { day: day(iso) });
}

/** The API's own message; the browser's, for a lost connection, says nothing to a reader. */
const messageOf = (error: unknown) =>
  (error instanceof Error && !(error instanceof TypeError) && error.message) ||
  t("Something went wrong. Try again.");

const ICON = {
  width: 11,
  height: 11,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.4,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

// Lucide's check and copy (ISC).
const CheckIcon = () => (
  <svg {...ICON}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const CopyIcon = () => (
  <svg {...ICON}>
    <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
  </svg>
);

function Copy({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="own-domain-copy"
      title={copied ? t("Copied") : t("Copy")}
      aria-label={t("Copy {value}", { value })}
      onClick={() =>
        void navigator.clipboard?.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </button>
  );
}

function Records({ info }: { info: OwnDomainInfo }) {
  // The CNAME first: it is what providers ask for most, and what owners know.
  const records = [...info.records].sort((a, b) =>
    a.type === "CNAME" ? -1 : b.type === "CNAME" ? 1 : 0,
  );
  return (
    <>
      <table className="own-domain-records">
        <thead>
          <tr>
            <th>{t("Type")}</th>
            <th>{t("Name")}</th>
            <th>{t("Value")}</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => (
            <tr key={record.type}>
              <td>{record.type}</td>
              <td>
                <span className="own-domain-code">{record.name}</span>
                <Copy value={record.name} />
              </td>
              <td>
                <span className="own-domain-code">{record.value}</span>
                <Copy value={record.value} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="own-domain-muted">
        {t(
          "Some providers add your domain to the name by themselves: then enter only the part before it. On Cloudflare, turn the proxy off (DNS only).",
        )}
      </p>
    </>
  );
}

function Checks({ info }: { info: OwnDomainInfo }) {
  const txt = info.records.find((r) => r.type === "TXT");
  const cname = info.records.find((r) => r.type === "CNAME");
  const line = (state: "ok" | "wait" | "bad" | "next", label: string, text: string) => (
    <li className={`own-domain-check own-domain-check-${state}`}>
      <span aria-hidden="true">
        {state === "ok" ? (
          <CheckIcon />
        ) : state === "bad" ? (
          "!"
        ) : state === "next" ? (
          "3"
        ) : (
          "…"
        )}
      </span>
      <span>
        <b>{label}</b> · {text}
      </span>
    </li>
  );
  return (
    <>
      <ul className="own-domain-checks">
        {line(
          txt?.found ? "ok" : "wait",
          t("TXT record"),
          txt?.found ? t("found. The domain is yours.") : t("not found yet"),
        )}
        {cname?.found
          ? line("ok", t("CNAME record"), t("found"))
          : info.pointsTo
            ? line(
                "bad",
                t("CNAME record"),
                t("points to {target}", { target: info.pointsTo }),
              )
            : line("wait", t("CNAME record"), t("not found yet"))}
        {txt?.found && cname?.found
          ? line(
              "wait",
              t("Certificate"),
              t("we're setting it up. This can take a few minutes."),
            )
          : line("next", t("Certificate"), t("after both records are found"))}
      </ul>
      {info.pointsTo && !cname?.found && (
        <p className="own-domain-alert" role="alert">
          <b>{t("The domain points somewhere else.")}</b>{" "}
          {t(
            "Change the CNAME record to {target}. If it goes through a proxy such as Cloudflare's, turn the proxy off, then check again.",
            {
              target: cname?.value ?? "",
            },
          )}
        </p>
      )}
    </>
  );
}

/** Send visitors to the domain, or keep both addresses. */
function RedirectChoice({
  name,
  redirect,
  oldAddress,
  onPick,
}: {
  name: string;
  redirect: boolean;
  oldAddress: string;
  onPick: (redirect: boolean) => void;
}) {
  return (
    <fieldset className="own-domain-choice">
      <legend>{t("The old address")}</legend>
      <label>
        <input
          type="radio"
          name={name}
          checked={redirect}
          onChange={() => onPick(true)}
        />
        <span>
          {t("Send visitors to the domain")}
          <small>
            {t(
              "Links to {address} keep working. Search engines list only the domain.",
              {
                address: oldAddress,
              },
            )}
          </small>
        </span>
      </label>
      <label>
        <input
          type="radio"
          name={name}
          checked={!redirect}
          onChange={() => onPick(false)}
        />
        <span>{t("Keep both addresses")}</span>
      </label>
    </fieldset>
  );
}

export function OwnDomain({
  client,
  kind,
  oldAddress,
  openPlans,
  onChange,
  bare = false,
}: OwnDomainProps) {
  const upgrade = useUpgrade();
  const id = useId();
  const [state, setState] = useState<OwnDomainState | null>(null);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const [showRecords, setShowRecords] = useState(false);
  const [domain, setDomain] = useState("");
  const [redirect, setRedirect] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const take = useCallback(
    (next: OwnDomainState) => {
      setState(next);
      setNow(Date.now());
      onChange?.(next.domain);
    },
    [onChange],
  );

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    client.get().then(
      (loaded) => current && take(loaded),
      (error: unknown) => current && setProblem(messageOf(error)),
    );
    return () => {
      current = false;
    };
  }, [client, take, attempt]);

  const pending = state?.domain?.status === "pending";
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      client.check().then(take, () => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [pending, client, take]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  if (!state)
    return problem ? (
      <section className="own-domain">
        <p className="own-domain-alert" role="alert">
          {problem}
        </p>
        <button
          type="button"
          className="own-domain-button"
          onClick={() => {
            setProblem(null);
            setAttempt(attempt + 1);
          }}
        >
          {t("Try again")}
        </button>
      </section>
    ) : null;
  if (!state.available) return null;
  const info = state.domain;
  const pro = state.limit > 0;
  const room = state.used < state.limit;
  const intro =
    kind === "site"
      ? t("Show this site at an address of your own, such as course.example.com.")
      : t(
          "Show your sites page at an address of your own, such as example.com. Your sites without a domain of their own are there too.",
        );

  const plans = (
    <button
      type="button"
      className="own-domain-link"
      onClick={
        upgrade
          ? () =>
              upgrade({
                plan: "pro",
                feature: t("Your own domain"),
                title: t("Get your own domain and more with Pro"),
                sentence: t("Show your sites at addresses of your own."),
                highlight: t("Your own domain for sites"),
              })
          : openPlans
      }
    >
      {t("See plans")}
    </button>
  );

  const remove = () =>
    run(async () => {
      await client.remove();
      take({ ...state, domain: null, used: Math.max(0, state.used - 1) });
      setShowRecords(false);
      setSettings(false);
    });
  const check = () => run(async () => take(await client.check()));

  let body: ReactNode;
  if (!info && !adding) {
    body = (
      <>
        <p className="own-domain-muted">
          {intro} {pro && t("You need access to the domain's DNS settings.")}
        </p>
        <button
          type="button"
          className="own-domain-button"
          disabled={!pro || !room}
          onClick={() => {
            setAdding(true);
            setProblem(null);
          }}
        >
          {t("Add a domain")}
        </button>
        {!pro && (
          <p className="own-domain-muted">
            {t("Pro has up to 5 own domains, for sites and your sites page.")} {plans}
          </p>
        )}
        {pro && !room && (
          <p className="own-domain-muted">
            {tn(
              state.limit,
              "Your plan has 1 own domain, and it is in use.",
              "Your plan has {count} own domains, and they are all in use.",
            )}
          </p>
        )}
      </>
    );
  } else if (!info) {
    body = (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            take(await client.connect(domain.trim(), redirect));
            setAdding(false);
          });
        }}
      >
        <p className="own-domain-muted">
          {t(
            "Use a domain you own. A subdomain such as course.example.com works with every DNS provider.",
          )}
        </p>
        <label htmlFor={`${id}-domain`} className="own-domain-label">
          {t("Domain")}
        </label>
        <input
          id={`${id}-domain`}
          className="own-domain-input"
          value={domain}
          onChange={(event) => setDomain(event.target.value)}
          placeholder="course.example.com"
          spellCheck={false}
          autoCapitalize="none"
          autoFocus
        />
        <p className="own-domain-muted">{t("Without https:// or a path.")}</p>
        <RedirectChoice
          name={`${id}-redirect`}
          redirect={redirect}
          oldAddress={oldAddress}
          onPick={setRedirect}
        />
        <div className="own-domain-buttons">
          <span />
          <button
            type="button"
            className="own-domain-button"
            onClick={() => setAdding(false)}
          >
            {t("Cancel")}
          </button>
          <button
            type="submit"
            className="own-domain-button own-domain-primary"
            disabled={busy || domain.trim() === ""}
          >
            {busy ? t("Working…") : t("Continue")}
          </button>
        </div>
      </form>
    );
  } else if (info.status === "pending") {
    body = (
      <>
        <p className="own-domain-title">
          {t("Connect {domain}", { domain: info.domain })}
        </p>
        <p className="own-domain-muted">
          {t(
            "Add these two records where your domain's DNS is managed, then come back. We check every few minutes for 3 days, then daily.",
          )}
        </p>
        <Records info={info} />
        <Checks info={info} />
        <div className="own-domain-buttons">
          <span className="own-domain-muted">
            {info.checkedAt && ago(info.checkedAt, now)}
          </span>
          <button
            type="button"
            className="own-domain-link own-domain-danger"
            disabled={busy}
            onClick={() => void remove()}
          >
            {t("Remove")}
          </button>
          <button
            type="button"
            className="own-domain-button"
            disabled={busy}
            onClick={() => void check()}
          >
            {busy ? t("Checking…") : t("Check now")}
          </button>
        </div>
      </>
    );
  } else {
    const badge =
      info.status === "live"
        ? t("Live")
        : info.status === "broken"
          ? t("Not reachable")
          : t("Paused");
    const removeDay = info.removeAt ? day(info.removeAt) : "";
    const text =
      info.status === "live"
        ? info.secure
          ? t("Connected {day}. The certificate renews by itself.", {
              day: day(info.liveAt ?? info.checkedAt ?? ""),
            })
          : t("Connected {day}. The secure connection takes a few more minutes.", {
              day: day(info.liveAt ?? info.checkedAt ?? ""),
            })
        : info.status === "broken"
          ? t(
              "We can't find the records of {domain} anymore. Until they're back, visitors go to {address}. On {day} we disconnect the domain.",
              {
                domain: info.domain,
                address: oldAddress,
                day: removeDay,
              },
            )
          : t(
              "Your plan no longer has own domains. Until {day}, visitors go to {address}; then we disconnect the domain. Change your plan to keep it.",
              {
                address: oldAddress,
                day: removeDay,
              },
            );
    body = (
      <>
        <div className={`own-domain-card own-domain-${info.status}`}>
          <p className="own-domain-head">
            <span className="own-domain-dot" aria-hidden="true" />
            <a href={info.url} target="_blank" rel="noreferrer">
              {info.domain}
            </a>
            <span className="own-domain-badge">{badge}</span>
          </p>
          <p className="own-domain-muted">
            {text} {info.status === "parked" && plans}
          </p>
          {settings && info.status === "live" && (
            <RedirectChoice
              name={`${id}-settings`}
              redirect={info.redirect}
              oldAddress={oldAddress}
              onPick={(next) => void run(async () => take(await client.update(next)))}
            />
          )}
          {showRecords && info.status === "broken" && (
            <>
              <Records info={info} />
              <Checks info={info} />
            </>
          )}
          <div className="own-domain-buttons own-domain-start">
            {info.status === "live" && (
              <button
                type="button"
                className="own-domain-button"
                onClick={() => setSettings(!settings)}
              >
                {t("Address settings")}
              </button>
            )}
            {info.status === "broken" && (
              <>
                <button
                  type="button"
                  className="own-domain-button"
                  onClick={() => setShowRecords(!showRecords)}
                >
                  {showRecords ? t("Hide records") : t("Show records")}
                </button>
                <button
                  type="button"
                  className="own-domain-button"
                  disabled={busy}
                  onClick={() => void check()}
                >
                  {busy ? t("Checking…") : t("Check now")}
                </button>
              </>
            )}
            <button
              type="button"
              className="own-domain-link own-domain-danger"
              disabled={busy}
              onClick={() => void remove()}
            >
              {t("Remove domain")}
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <section className="own-domain" aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`} className="own-domain-label" hidden={bare}>
        {t("Your own domain")}{" "}
        {!pro && !info && <span className="own-domain-pro">{t("Pro")}</span>}
      </h3>
      {body}
      {problem && (
        <p className="own-domain-alert" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

/** The address's hint while a domain stands in for it: where visitors go. Null when nothing to say. */
export function ownDomainHint(info: OwnDomainInfo | null): string | null {
  if (!info) return null;
  if (info.status === "live")
    return info.redirect
      ? t("Visitors to this address go to {domain}.", { domain: info.domain })
      : t("The site is also at {domain}.", { domain: info.domain });
  if (info.status === "broken")
    return t("While your domain is down, the site is shown here again.");
  return null;
}
