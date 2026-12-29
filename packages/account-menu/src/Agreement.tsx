import { currentLanguage, t as activeT, type Translator } from "@scholarkit/i18n";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { countriesIn, likelyCountry } from "./countries";

// The processor agreement a teacher needs for student accounts: what stands in the way, reading
// and accepting it, and asking someone else to. The same in Primer, Cursive and on the account
// page, on the API's /api/agreements routes (docs/services.md).

/** `agreementBlock` in @scholarkit/contracts. */
export type AgreementBlock =
  | { kind: "text"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] };

/** `agreementText` in @scholarkit/contracts. */
export interface AgreementText {
  version: string;
  draft: boolean;
  date: string;
  title: string;
  parties: string;
  sections: Array<{ heading: string; blocks: AgreementBlock[] }>;
  changes: string[];
}

/** `processorAgreement` in @scholarkit/contracts. */
export interface AcceptedAgreement {
  id: string;
  version: string;
  party: "institution" | "self";
  institution: string | null;
  country: string;
  signerName: string;
  signerRole: string | null;
  signerEmail: string;
  acceptedAt: string;
  endedAt: string | null;
  deletesAt: string | null;
}

/** `agreementStanding` in @scholarkit/contracts. */
export interface AgreementStanding {
  needed: boolean;
  covered: boolean;
  version: string;
  agreement: AcceptedAgreement | null;
  update: { changes: string[]; acceptBy: string } | null;
  asked: {
    name: string;
    email: string;
    institution: string;
    country: string;
    message: string;
    sentAt: string;
    url: string;
    declinedAt: string | null;
  } | null;
}

/** `acceptAgreementRequest` in @scholarkit/contracts. */
export type AcceptAgreement = {
  version: string;
  name: string;
  country: string;
  authority: true;
} & ({ party: "institution"; institution: string; role: string } | { party: "self" });

/** `askAgreementRequest` in @scholarkit/contracts. */
export interface AskAgreement {
  name: string;
  email: string;
  institution: string;
  country: string;
  message: string;
}

/** The API's agreement routes. Each throws an Error with the API's message. */
export interface AgreementClient {
  get(): Promise<AgreementStanding>;
  text(): Promise<AgreementText>;
  accept(request: AcceptAgreement): Promise<AgreementStanding>;
  ask(request: AskAgreement): Promise<AgreementStanding>;
  askAgain(): Promise<AgreementStanding>;
  withdraw(): Promise<AgreementStanding>;
  end(): Promise<AgreementStanding>;
}

type Send = <T>(method: string, path: string, body?: object) => Promise<T>;

/** The client on whatever an app sends its requests with. */
export function agreementClient(send: Send): AgreementClient {
  const at = "/api/agreements";
  return {
    get: () => send("GET", at),
    text: () => send("GET", `${at}/text`),
    accept: (request) => send("POST", at, request),
    ask: (request) => send("POST", `${at}/request`, request),
    askAgain: () => send("POST", `${at}/request/again`),
    withdraw: () => send("DELETE", `${at}/request`),
    end: () => send("POST", `${at}/end`),
  };
}

/** The newest version as a PDF, on the account's host. Anyone can download it. */
export const AGREEMENT_DRAFT_PDF = "/api/agreements/draft.pdf";

type Words = Pick<Translator, "t" | "language">;
/** The app's own language. The account page is made on the server and hands in a translator. */
const ACTIVE: Words = {
  t: activeT,
  get language() {
    return currentLanguage();
  },
};

const messageOf = (error: unknown, { t }: Words) =>
  error instanceof Error && error.message
    ? error.message
    : t("Something went wrong. Try again.");

export const agreementDay = (iso: string, language: string = currentLanguage()) =>
  new Date(iso).toLocaleDateString(language === "en" ? "en-US" : language, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

// ---------- Where the teacher is with it, for a whole app ----------

interface AgreementContext {
  /** Null until it is loaded, and when it doesn't load. */
  standing: AgreementStanding | null;
  /** Opens the agreement to read and accept, or the form to ask someone else. */
  open: (what: "accept" | "ask") => void;
  /** Runs one of the client's requests and keeps the answer. */
  run: (
    request: (client: AgreementClient) => Promise<AgreementStanding>,
  ) => Promise<void>;
  words: Words;
}
const Context = createContext<AgreementContext>({
  standing: null,
  open: () => {},
  run: async () => {},
  words: ACTIVE,
});
const useWords = () => useContext(Context).words;

/** Where the signed-in teacher is with the agreement, and what they can do about it. */
export const useAgreement = () => useContext(Context);

/**
 * Loads where the teacher is with the agreement, for the notices inside, and has the dialogs they
 * open. `off` for a server or an account without student accounts.
 */
export function AgreementProvider({
  client,
  name,
  openPdf,
  off = false,
  translator = ACTIVE,
  children,
}: {
  client: AgreementClient;
  /** The teacher's name, filled in where they accept it. */
  name: string;
  /** Downloads AGREEMENT_DRAFT_PDF from the account's host. */
  openPdf: () => void;
  off?: boolean;
  /** The words and their language, for a page that is made on the server. */
  translator?: Words;
  children: ReactNode;
}) {
  const [standing, setStanding] = useState<AgreementStanding | null>(null);
  const [opened, setOpened] = useState<"accept" | "ask" | null>(null);

  useEffect(() => {
    if (off) return;
    let live = true;
    const load = () =>
      client.get().then(
        (found) => live && setStanding(found),
        () => undefined,
      );
    void load();
    // Someone else may have accepted it while this window was in the background.
    const back = () => void (document.visibilityState === "visible" && load());
    document.addEventListener("visibilitychange", back);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", back);
    };
  }, [client, off]);

  const run = useCallback<AgreementContext["run"]>(
    async (request) => setStanding(await request(client)),
    [client],
  );
  const value = useMemo(
    () => ({
      standing: off ? null : standing,
      open: setOpened,
      run,
      words: translator,
    }),
    [standing, off, run, translator],
  );
  const shared = { name, onClose: () => setOpened(null) };
  return (
    <Context.Provider value={value}>
      {children}
      {opened === "accept" && standing && (
        <AcceptDialog
          {...shared}
          client={client}
          standing={standing}
          openPdf={openPdf}
          onAsk={() => setOpened("ask")}
          run={run}
        />
      )}
      {opened === "ask" && standing && (
        <AskDialog
          {...shared}
          standing={standing}
          onBack={() => setOpened("accept")}
          run={run}
        />
      )}
    </Context.Provider>
  );
}

// ---------- What stands in the way ----------

/** Whether students can't use a student account for this teacher yet. */
export const agreementMissing = (standing: AgreementStanding | null) =>
  standing !== null && standing.needed && !standing.covered;

/** What needs the agreement: students in Primer, learners of a tutorial, or the readers of a site. */
export type AgreementUse = "students" | "learners" | "readers";

/**
 * What a teacher without an agreement sees where they would use student accounts: why it is
 * needed, with reading and accepting it, or whom it waits for. Nothing once it is accepted.
 */
export function AgreementNotice({ about }: { about: AgreementUse }) {
  const { standing, open, run, words } = useAgreement();
  const { t, language } = words;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  if (!standing || !agreementMissing(standing)) return null;

  const send = async (request: Parameters<typeof run>[0], done?: string) => {
    setBusy(true);
    setProblem(null);
    setNote(null);
    try {
      await run(request);
      if (done) setNote(done);
    } catch (error) {
      setProblem(messageOf(error, words));
    } finally {
      setBusy(false);
    }
  };
  const { asked, update } = standing;
  const says = problem ? (
    <p className="agreement-problem" role="alert">
      {problem}
    </p>
  ) : note ? (
    <p className="agreement-note" role="status">
      {note}
    </p>
  ) : null;

  if (asked && !asked.declinedAt)
    return (
      <div className="agreement-notice">
        <Icon name="clock" />
        <div>
          <h3>{t("Waiting for {name}", { name: asked.name })}</h3>
          <p>
            {t(
              "We emailed {email} on {day}. We'll email you once the agreement is accepted.",
              { email: asked.email, day: agreementDay(asked.sentAt, language) },
            )}{" "}
            {about === "learners"
              ? t("Until then everyone can read and practice.")
              : about === "readers"
                ? t("Until then nobody can sign in. A password works right away.")
                : t("Until then students can answer quizzes anonymously.")}
          </p>
          {says}
          <div className="agreement-buttons">
            <button
              type="button"
              className="agreement-button"
              disabled={busy}
              onClick={() => void send((client) => client.askAgain(), t("Sent again."))}
            >
              <Icon name="send" />
              {t("Send again")}
            </button>
            <button
              type="button"
              className="agreement-button"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(asked.url)
                  .then(() => setNote(t("Link copied.")))
              }
            >
              <Icon name="link" />
              {t("Copy link")}
            </button>
            <button
              type="button"
              className="agreement-button"
              data-quiet=""
              disabled={busy}
              onClick={() => void send((client) => client.withdraw())}
            >
              {t("Cancel request")}
            </button>
          </div>
        </div>
      </div>
    );

  return (
    <div className="agreement-notice">
      <Icon name="file" />
      <div>
        <h3>
          {asked
            ? t("{name} declined the processor agreement", { name: asked.name })
            : update
              ? t("The processor agreement has a new version")
              : about === "learners"
                ? t("Learners need a processor agreement to sign in")
                : about === "readers"
                  ? t("A list of people needs a processor agreement")
                  : t("Student accounts need a processor agreement")}
        </h3>
        <p>
          {update
            ? t(
                "Accept it to let students start new work with a student account again. What they started goes on.",
              )
            : about === "learners"
              ? t(
                  "Without one everyone can read and practice, and progress stays in their browser. With one you see who did what, and learners can hand in assignments.",
                )
              : about === "readers"
                ? t(
                    "You keep names and email addresses of your readers, and see who signed in. The agreement says how Scholarkit handles them for you or your university. You accept it once, for all your sites and classes.",
                  )
                : t(
                    "You'll see names, email addresses and results of students. The agreement says how Scholarkit handles them for you or your university. You accept it once, for all your classes.",
                  )}
        </p>
        {says}
        <div className="agreement-buttons">
          <button
            type="button"
            className="agreement-button"
            data-primary=""
            onClick={() => open("accept")}
          >
            {t("Read and accept…")}
          </button>
          <button
            type="button"
            className="agreement-button"
            onClick={() => open("ask")}
          >
            {t("Someone else has to accept it…")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Across the top of an app: a newer version that has to be accepted in time. */
export function AgreementBanner() {
  const { standing, open, words } = useAgreement();
  const { t, language } = words;
  if (!standing?.needed || !standing.covered || !standing.update) return null;
  const { asked, update } = standing;
  const day = agreementDay(update.acceptBy, language);
  return (
    <div className="agreement-banner" role="status">
      <Icon name="alert" />
      <p>
        {asked && !asked.declinedAt
          ? t(
              "The processor agreement has a new version. We asked {name} to accept it. From {day}, students can't start new work with a student account without it.",
              { name: asked.name, day },
            )
          : t(
              "The processor agreement has a new version. Accept it before {day} to keep giving work to students with a student account.",
              { day },
            )}
      </p>
      <button type="button" className="agreement-button" onClick={() => open("accept")}>
        {t("See what changed…")}
      </button>
    </div>
  );
}

// ---------- The text ----------

/** The agreement itself, as it is accepted: in English, whatever language the app has. */
export function AgreementDocument({ text }: { text: AgreementText }) {
  return (
    <article className="agreement-text" lang="en">
      <h1>{text.title}</h1>
      <p className="agreement-version">
        {[
          `Version ${text.version}`,
          agreementDay(`${text.date}T12:00:00Z`, "en"),
          text.draft && "Draft, not in force",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <p>{text.parties}</p>
      {text.sections.map((section) => (
        <section key={section.heading}>
          <h2>{section.heading}</h2>
          {section.blocks.map((block, n) =>
            block.kind === "text" ? (
              <p key={n}>{block.text}</p>
            ) : block.kind === "list" ? (
              <ul key={n}>
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <table key={n}>
                <thead>
                  <tr>
                    {block.head.map((cell) => (
                      <th key={cell}>{cell}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row) => (
                    <tr key={row[0]}>
                      {row.map((cell, column) => (
                        <td key={column}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ),
          )}
        </section>
      ))}
    </article>
  );
}

// ---------- The dialogs ----------

/** A modal at the end of the page: the apps open these from inside a dialog and its form. */
function Modal({
  title,
  className,
  busy,
  onClose,
  onSubmit,
  children,
  foot,
}: {
  title: string;
  className: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: () => void;
  children: ReactNode;
  foot: ReactNode;
}) {
  const { t } = useWords();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className={`upgrade-dialog agreement-dialog ${className}`}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          // A portal's events go on to the form of the dialog this was opened from.
          event.stopPropagation();
          onSubmit();
        }}
      >
        <header>
          <h2 id={id} className="upgrade-dialog-title">
            {title}
          </h2>
          <button
            type="button"
            className="upgrade-dialog-close"
            aria-label={t("Close")}
            disabled={busy}
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </header>
        {children}
        <footer>{foot}</footer>
      </form>
    </dialog>,
    document.body,
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="agreement-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function CountryField({
  value,
  onChange,
}: {
  value: string;
  onChange: (code: string) => void;
}) {
  const { t, language } = useWords();
  const countries = useMemo(() => countriesIn(language), [language]);
  return (
    <Field label={t("Country")}>
      <select
        required
        value={value}
        autoComplete="country"
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="" disabled>
          {t("Pick a country")}
        </option>
        {countries.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </Field>
  );
}

interface DialogProps {
  name: string;
  standing: AgreementStanding;
  run: AgreementContext["run"];
  onClose: () => void;
}

/** The whole agreement, with who accepts it and for whom beside it. */
function AcceptDialog({
  name: ownName,
  standing,
  run,
  onClose,
  client,
  openPdf,
  onAsk,
}: DialogProps & {
  client: AgreementClient;
  openPdf: () => void;
  onAsk: () => void;
}) {
  const words = useWords();
  const { t } = words;
  const last = standing.agreement;
  const own = last && last.party === "self";
  const [text, setText] = useState<AgreementText | null>(null);
  const [party, setParty] = useState<"institution" | "self">(
    last?.party ?? "institution",
  );
  const [institution, setInstitution] = useState(
    last?.institution ?? standing.asked?.institution ?? "",
  );
  const [country, setCountry] = useState(
    last?.country ?? standing.asked?.country ?? likelyCountry(),
  );
  const [name, setName] = useState(ownName);
  const [role, setRole] = useState(
    // Theirs only when they accepted the last one themselves.
    (!own && last?.signerName === ownName && last.signerRole) || "",
  );
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const radio = useId();

  useEffect(() => {
    let live = true;
    client.text().then(
      (found) => live && setText(found),
      (error: unknown) => live && setProblem(messageOf(error, words)),
    );
    return () => {
      live = false;
    };
  }, [client, words]);

  const accept = async () => {
    if (!text) return;
    setBusy(true);
    setProblem(null);
    const common = { version: text.version, name, country, authority: true } as const;
    try {
      await run((to) =>
        to.accept(
          party === "self"
            ? { ...common, party }
            : { ...common, party, institution, role },
        ),
      );
      onClose();
    } catch (error) {
      setProblem(messageOf(error, words));
      setBusy(false);
    }
  };
  const changes = standing.update?.changes ?? [];
  const parties = [
    {
      value: "institution",
      label: t("My university or school"),
      note: t("You teach there and it decides about student data."),
    },
    {
      value: "self",
      label: t("Me"),
      note: t("You teach on your own, such as private lessons."),
    },
  ] as const;

  return (
    <Modal
      title={t("Accept the processor agreement")}
      className="agreement-accept"
      busy={busy}
      onClose={onClose}
      onSubmit={() => void accept()}
      foot={
        <>
          <button type="button" className="agreement-button" onClick={openPdf}>
            <Icon name="download" />
            {t("Download PDF")}
          </button>
          <p className="agreement-unsure">
            {t("Not sure? Ask your privacy officer first.")}{" "}
            <button type="button" className="agreement-link" onClick={onAsk}>
              {t("Let someone else accept it")}
            </button>
          </p>
          <button
            type="submit"
            className="agreement-button"
            data-primary=""
            disabled={busy || !text}
          >
            {busy ? t("Accepting…") : t("Accept agreement")}
          </button>
        </>
      }
    >
      <div className="agreement-columns">
        {/* Scrolls by itself, so the keyboard has to reach it. */}
        <div
          className="agreement-reader"
          tabIndex={0}
          role="region"
          aria-label={t("The agreement")}
        >
          {changes.length > 0 && (
            <div className="agreement-changes">
              <h3>{t("What changed")}</h3>
              <ul lang="en">
                {changes.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            </div>
          )}
          {text ? (
            <AgreementDocument text={text} />
          ) : (
            <p className="agreement-loading" role="status">
              {t("Loading…")}
            </p>
          )}
        </div>
        <div className="agreement-form">
          <fieldset>
            <legend>{t("Who is the agreement with?")}</legend>
            {parties.map((one) => (
              <label key={one.value} className="agreement-choice">
                <input
                  type="radio"
                  name={radio}
                  checked={party === one.value}
                  onChange={() => setParty(one.value)}
                />
                <span>
                  {one.label}
                  <small>{one.note}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {party === "institution" && (
            <Field label={t("University or school")}>
              <input
                required
                maxLength={150}
                autoComplete="organization"
                value={institution}
                onChange={(event) => setInstitution(event.target.value)}
              />
            </Field>
          )}
          <CountryField value={country} onChange={setCountry} />
          <div className={party === "institution" ? "agreement-pair" : undefined}>
            <Field label={t("Your name")}>
              <input
                required
                maxLength={100}
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            {party === "institution" && (
              <Field label={t("Your role")}>
                <input
                  required
                  maxLength={100}
                  autoComplete="organization-title"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                />
              </Field>
            )}
          </div>
          <label className="agreement-choice">
            <input
              type="checkbox"
              required
              checked={sure}
              onChange={(event) => setSure(event.target.checked)}
            />
            <span>
              {party === "self"
                ? t("I teach on my own and accept this agreement for myself.")
                : institution.trim()
                  ? t("I may accept this agreement for {institution}.", {
                      institution: institution.trim(),
                    })
                  : t("I may accept this agreement for my university or school.")}
            </span>
          </label>
          <p className="agreement-hint">
            {t("We email you a copy. You find it back on your account page.")}
          </p>
          {problem && (
            <p className="agreement-problem" role="alert">
              {problem}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Asks someone who may accept it for the university. They need no account. */
function AskDialog({
  standing,
  run,
  onClose,
  onBack,
}: DialogProps & { onBack: () => void }) {
  const words = useWords();
  const { t } = words;
  const { agreement: last, asked } = standing;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [institution, setInstitution] = useState(
    asked?.institution ?? last?.institution ?? "",
  );
  const [country, setCountry] = useState(
    asked?.country ?? last?.country ?? likelyCountry(),
  );
  const [message, setMessage] = useState(asked?.message ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const ask = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await run((client) => client.ask({ name, email, institution, country, message }));
      onClose();
    } catch (error) {
      setProblem(messageOf(error, words));
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t("Ask someone to accept it")}
      className="agreement-ask"
      busy={busy}
      onClose={onClose}
      onSubmit={() => void ask()}
      foot={
        <>
          <span className="agreement-space" />
          <button
            type="button"
            className="agreement-button"
            disabled={busy}
            onClick={onBack}
          >
            {t("Back")}
          </button>
          <button
            type="submit"
            className="agreement-button"
            data-primary=""
            disabled={busy}
          >
            <Icon name="send" />
            {busy ? t("Sending…") : t("Send request")}
          </button>
        </>
      }
    >
      <div className="agreement-form">
        <p className="agreement-intro">
          {t(
            "Someone who may sign for your university, such as a head of department or the privacy office. They need no Scholarkit account.",
          )}
        </p>
        <div className="agreement-pair">
          <Field label={t("Their name")}>
            <input
              required
              autoFocus
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label={t("Their email")}>
            <input
              required
              type="email"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
        </div>
        <Field label={t("University or school")}>
          <input
            required
            maxLength={150}
            autoComplete="organization"
            value={institution}
            onChange={(event) => setInstitution(event.target.value)}
          />
        </Field>
        <CountryField value={country} onChange={setCountry} />
        <Field label={t("Message, if you like")}>
          <textarea
            rows={3}
            maxLength={500}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </Field>
        {problem && (
          <p className="agreement-problem" role="alert">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}

// Lucide's file-check, clock, send, link, circle-alert, download and x (ISC).
const ICONS = {
  file: (
    <>
      <path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" />
      <path d="M14 2v5a1 1 0 0 0 1 1h5" />
      <path d="m9 15 2 2 4-4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  send: (
    <>
      <path d="M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z" />
      <path d="M20.7 3.3 9.34 14.66" />
    </>
  ),
  link: (
    <>
      <path d="m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13" />
      <path d="m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11" />
      <path d="m9 15 6-6" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="10" />
      <line x1="12" x2="12" y1="8" y2="12" />
      <line x1="12" x2="12.01" y1="16" y2="16" />
    </>
  ),
  download: (
    <>
      <path d="M12 15V3" />
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
    </>
  ),
  x: (
    <>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </>
  ),
};
const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg
    className="agreement-icon"
    viewBox="0 0 24 24"
    width={name === "send" || name === "link" || name === "download" ? 14 : 16}
    height={name === "send" || name === "link" || name === "download" ? 14 : 16}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {ICONS[name]}
  </svg>
);
