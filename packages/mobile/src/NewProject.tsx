import { useRef, useState, type ReactNode } from "react";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import { ActionButton } from "./ActionButton";
import { haptic } from "./haptics";
import { Field } from "./Parts";
import type { PhoneProject } from "./PhoneApp";
import { Sheet } from "./Sheet";
import { t } from "@scholarkit/i18n";

/**
 * A new project from the list: its name, what the app asks beside it (a template, a research
 * question, a first year), and the button that makes it. The project opens once it is made.
 */
export function NewProjectSheet({
  title,
  placeholder,
  create,
  check,
  make,
  fill,
  onMade,
  onClose,
  children,
}: {
  /** "New project" */
  title: string;
  /** An example of a name. */
  placeholder: string;
  /** The button: "Create project". */
  create: string;
  /** What is wrong with the app's own fields, or null. */
  check?: () => string | null;
  /** Makes the project in the account. */
  make: (name: string) => Promise<PhoneProject>;
  /** Writes what it starts with. */
  fill?: (id: string) => Promise<void>;
  onMade: (project: PhoneProject) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  // Made, but what it starts with wasn't written: trying again doesn't make a second one.
  const [made, setMade] = useState<PhoneProject | null>(null);

  const submit = async () => {
    const wrong = check?.() ?? null;
    if (wrong) return setProblem(wrong);
    setBusy(true);
    setProblem(null);
    try {
      const project = made ?? (await make(name.trim()));
      setMade(project);
      await fill?.(project.id);
      haptic("success");
      onMade(project);
    } catch (error) {
      haptic("error");
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <Sheet
      title={title}
      // Made already: closing opens it as far as it got.
      onClose={() => {
        if (busy) return;
        if (made) onMade(made);
        else onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (busy) return;
          // An empty name has nothing to create: point at the field.
          if (name.trim() === "") nameInput.current?.focus();
          else void submit();
        }}
      >
        <Field label={t("Name")}>
          <input
            ref={nameInput}
            autoFocus
            className="phone-input"
            value={name}
            maxLength={120}
            placeholder={placeholder}
            enterKeyHint="done"
            autoComplete="off"
            disabled={busy || made !== null}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        {children}
        {problem && (
          <p className="phone-problem phone-new-problem" role="alert">
            {problem}
          </p>
        )}
        <ActionButton
          type="submit"
          className="phone-button phone-primary phone-new-create"
          state={busy ? "busy" : "idle"}
          busyLabel={t("Creating…")}
        >
          {create}
        </ActionButton>
      </form>
    </Sheet>
  );
}
