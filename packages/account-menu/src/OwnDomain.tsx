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
  /** The domain the owner registered; a server from before the field leaves it out. */
  zone?: string;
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

/** While a domain waits for its records or its certificate, the part asks again this often. */
const POLL_MS = 60_000;
const HOUR_MS = 60 * 60_000;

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
  width: 14,
  height: 14,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;
/** A state's mark sits in an 18px circle. */
const SMALL = { width: 11, height: 11, strokeWidth: 2.6 } as const;

// Lucide's icons (ISC).
const CheckIcon = ({ small = false }: { small?: boolean }) => (
  <svg {...ICON} {...(small && SMALL)}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const CopyIcon = () => (
  <svg {...ICON}>
    <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
  </svg>
);
const ClockIcon = () => (
  <svg {...ICON} {...SMALL}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" />
  </svg>
);
const AlertIcon = () => (
  <svg {...ICON} {...SMALL}>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" x2="12" y1="8" y2="12" />
    <line x1="12" x2="12.01" y1="16" y2="16" />
  </svg>
);
const LockIcon = () => (
  <svg {...ICON} {...SMALL}>
    <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);
const LoaderIcon = () => (
  <svg {...ICON} {...SMALL} className="own-domain-spin">
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </svg>
);
const ChevronIcon = ({ open }: { open: boolean }) => (
  <svg {...ICON}>
    <path d={open ? "m6 9 6 6 6-6" : "m9 18 6-6-6-6"} />
  </svg>
);
const RefreshIcon = () => (
  <svg {...ICON} width={13} height={13}>
    <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
    <path d="M21 3v5h-5" />
    <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
    <path d="M8 16H3v5" />
  </svg>
);

/** Where a record or the certificate stands. */
type Step = "ok" | "wait" | "bad" | "next" | "making";

const Mark = ({ step }: { step: Step }) => (
  <span
    className={`own-domain-mark own-domain-mark-${step === "making" ? "wait" : step}`}
    aria-hidden="true"
  >
    {step === "ok" ? (
      <CheckIcon small />
    ) : step === "bad" ? (
      <AlertIcon />
    ) : step === "next" ? (
      <LockIcon />
    ) : step === "making" ? (
      <LoaderIcon />
    ) : (
      <ClockIcon />
    )}
  </span>
);

const recordOf = (info: OwnDomainInfo, type: OwnDomainRecord["type"]) =>
  info.records.find((record) => record.type === type);

/** A live domain stays in the list of steps until its certificate is there. */
const connecting = (info: OwnDomainInfo) =>
  info.status === "pending" || (info.status === "live" && !info.secure);

const bothFound = (info: OwnDomainInfo) =>
  info.records.length > 0 && info.records.every((record) => record.found);

/** The CNAME is there, and leads somewhere else. */
const elsewhere = (info: OwnDomainInfo) =>
  Boolean(info.pointsTo) && !recordOf(info, "CNAME")?.found;

/**
 * Where a domain stands, in a few words and a sentence: the dialog's chip, and the line a page
 * shows about a domain that isn't simply live. Null for a domain that is live with its certificate.
 */
export function ownDomainStatus(
  info: OwnDomainInfo,
  now = Date.now(),
): { tone: "wait" | "bad" | "off"; label: string; text: string } | null {
  if (info.status === "parked")
    return {
      tone: "off",
      label: t("Paused"),
      text: t("Your plan no longer has own domains."),
    };
  if (info.status === "broken")
    return {
      tone: "bad",
      label: t("Not reachable"),
      text: t("We can't find its records anymore."),
    };
  if (info.status === "live" ? !info.secure : bothFound(info))
    return {
      tone: "wait",
      label: t("Making the certificate"),
      text: t("This takes a few minutes."),
    };
  if (info.status === "live") return null;
  if (elsewhere(info))
    return {
      tone: "bad",
      label: t("Needs a change"),
      text: t("The CNAME record points somewhere else."),
    };
  const found = info.records.filter((record) => record.found).length;
  return {
    tone: "wait",
    label:
      found === 0
        ? t("Waiting for records")
        : t("{found} of {count} records found", { found, count: info.records.length }),
    text: info.checkedAt ? ago(info.checkedAt, now) : "",
  };
}

/**
 * A record's name as most DNS providers ask for it: the part before the owner's own domain, and
 * "@" for that domain itself. They add the rest by themselves, so that part is what Copy gives.
 */
export function recordHost(name: string, zone: string | undefined) {
  if (!zone) return { host: name, rest: "" };
  if (name === zone) return { host: "@", rest: "" };
  return name.endsWith(`.${zone}`)
    ? { host: name.slice(0, -zone.length - 1), rest: `.${zone}` }
    : { host: name, rest: "" };
}

/** A name or value to add at the provider: the whole field copies it. */
function Field({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <span className="own-domain-field-label">{label}</span>
      <button
        type="button"
        className="own-domain-field"
        title={copied ? t("Copied") : t("Copy")}
        aria-label={t("Copy {value}", { value })}
        onClick={() =>
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          })
        }
      >
        <code>{children ?? value}</code>
        {copied ? <CheckIcon /> : <CopyIcon />}
      </button>
    </>
  );
}

/**
 * The two records and the certificate, each a row with where it stands. A record that isn't
 * found is open, with its name and value to copy; a found one closes, and opens on a click.
 */
function Records({ info }: { info: OwnDomainInfo }) {
  const id = useId();
  const [toggled, setToggled] = useState<Partial<Record<string, boolean>>>({});
  // The CNAME first: it is what providers ask for most, and what owners know.
  const records = [...info.records].sort((a, b) =>
    a.type === "CNAME" ? -1 : b.type === "CNAME" ? 1 : 0,
  );
  const making = info.status === "live" ? !info.secure : bothFound(info);
  return (
    <div className="own-domain-rows">
      {records.map((record) => {
        const step: Step = record.found
          ? "ok"
          : record.type === "CNAME" && info.pointsTo
            ? "bad"
            : "wait";
        const open = toggled[record.type] ?? step !== "ok";
        const { host, rest } = recordHost(record.name, info.zone);
        return (
          <div key={record.type} className="own-domain-row">
            <button
              type="button"
              className="own-domain-row-head"
              aria-expanded={open}
              aria-controls={`${id}-${record.type}`}
              onClick={() => setToggled({ ...toggled, [record.type]: !open })}
            >
              <Mark step={step} />
              <b>{record.type === "CNAME" ? t("CNAME record") : t("TXT record")}</b>
              <span className={`own-domain-step own-domain-step-${step}`}>
                {step === "ok"
                  ? t("Found")
                  : step === "bad"
                    ? t("Points to {target}", { target: info.pointsTo ?? "" })
                    : t("Not found yet")}
              </span>
              <ChevronIcon open={open} />
            </button>
            {open && (
              <div id={`${id}-${record.type}`} className="own-domain-row-body">
                {step === "bad" && (
                  <p className="own-domain-alert" role="alert">
                    <b>{t("The domain points somewhere else.")}</b>{" "}
                    {t(
                      "Change the CNAME record to {target}. If it goes through a proxy such as Cloudflare's, turn the proxy off, then check again.",
                      { target: record.value },
                    )}
                  </p>
                )}
                <Field label={t("Name")} value={host}>
                  {host}
                  {rest && <i>{rest}</i>}
                </Field>
                <Field label={t("Value")} value={record.value} />
                {host === "@" && (
                  <p className="own-domain-muted">
                    {t(
                      "@ stands for {domain} itself. Some providers ask for an empty name instead.",
                      { domain: record.name },
                    )}
                  </p>
                )}
                {record.type === "CNAME" && step === "wait" && (
                  <p className="own-domain-muted">
                    {t("On Cloudflare, turn the proxy off (DNS only).")}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
      <div className="own-domain-row">
        <div className="own-domain-row-head">
          <Mark step={making ? "making" : "next"} />
          <b>{t("Certificate")}</b>
          <span
            className={`own-domain-step own-domain-step-${making ? "wait" : "next"}`}
          >
            {making ? t("Making it…") : t("After both records are found")}
          </span>
        </div>
        {making && (
          <div className="own-domain-row-body">
            <p className="own-domain-muted">
              {t(
                "This takes a few minutes. You don't have to wait here: the domain starts working by itself.",
              )}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/** The domain with where it stands, above its rows. */
function Top({ info }: { info: OwnDomainInfo }) {
  const status = ownDomainStatus(info);
  return (
    <p className="own-domain-top">
      <span className="own-domain-name">{info.domain}</span>
      {status && (
        <span className={`own-domain-chip own-domain-chip-${status.tone}`}>
          {status.label}
        </span>
      )}
    </p>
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

  const waiting = state?.domain ? connecting(state.domain) : false;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      client.check().then(take, () => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, client, take]);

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
  } else if (connecting(info)) {
    // After its first days a domain that still waits is looked at once a day.
    const daily =
      info.checkedAt != null &&
      info.nextCheckAt != null &&
      Date.parse(info.nextCheckAt) - Date.parse(info.checkedAt) > HOUR_MS;
    body = (
      <>
        <Top info={info} />
        <p className="own-domain-muted">
          {info.status === "live" || bothFound(info)
            ? t("Both records are in place.")
            : daily
              ? t(
                  "Add these two records where your domain's DNS is managed. We check once a day.",
                )
              : t(
                  "Add these two records where your domain's DNS is managed. We check every few minutes.",
                )}
        </p>
        <Records info={info} />
        <div className="own-domain-buttons">
          <span>
            <button
              type="button"
              className="own-domain-quiet"
              disabled={busy}
              onClick={() => void remove()}
            >
              {t("Remove domain")}
            </button>
          </span>
          <span className="own-domain-muted">
            {info.checkedAt && ago(info.checkedAt, now)}
          </span>
          <button
            type="button"
            className="own-domain-button"
            disabled={busy}
            onClick={() => void check()}
          >
            <RefreshIcon />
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
        ? t("Connected {day}. The certificate renews by itself.", {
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
          {showRecords && info.status === "broken" && <Records info={info} />}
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
