# Polemic content style

> This file is a copy of the **Content** section of the Polemic design system (https://claude.ai/artifact/3JkEix2wDtryweGKGMxZdX), the source of truth. Change the rules there first, then copy the file here; the mirrors take it from Scholarkit.

How Polemic writes. These rules cover every piece of public text: the editor's interface, the website, the docs, the server's pages and emails, READMEs and release notes. This section is the source of truth; each repository carries a copy as `CONTENT.md`. Change the rules here first, then copy the file to the repositories.

## Voice

Plain, precise and calm, for researchers and students who write papers.

- **Talk to the reader.** Address them as "you". Use "we" only for the Polemic project itself, in release notes and announcements.
- **Lead with what the reader can do**, not how it works internally. "Compile your project with Cmd/Ctrl + S", not "Polemic invokes latexmk on save".
- **Confident, not salesy.** State what Polemic does and let the reader judge. No superlatives ("best", "powerful", "blazing fast"), no hype ("seamless", "revolutionary"), no exclamation marks, no emoji.
- **No minimizers.** Drop "just", "simply", "easy", "obviously" and "it just works": what is easy for one reader is not for the next.
- **Name LaTeX things by their LaTeX names**: `\section`, preamble, BibTeX, `latexmk`. Readers know them; do not invent friendlier names.
- **Be honest about limits.** Say what Polemic does not do yet rather than hiding it.
- **Don't talk about internals.** Name a technology only if the reader sees, installs, configures or types it: LaTeX, BibTeX, Git, `latexmk`, TeX Live, MiKTeX, Zotero, SyncTeX. Never the frameworks, languages, libraries, databases, hosting or protocols Polemic is built with (React, Rust, Tauri, Tailwind and the like): describe what they do for the reader instead ("syncs in real time", not "uses CRDTs").
  - *Exception:* third parties that receive the reader's data (an AI provider, the payment processor) are named where it matters, such as the security and privacy pages. Honesty beats hiding internals.
  - *Out of scope:* developer documentation (READMEs, CONTRIBUTING, build docs) is written for contributors and may name the stack.

## Language

- **US English**: color, license, organize, behavior, catalog.
- **Contractions are fine** ("don't", "it's", "you'll"); they keep the tone relaxed.
- **Short sentences**, one idea each. Many readers are not native English speakers, so avoid idioms and wordplay.
- **Gender-neutral**: "they", "the author", "your co-author".

## Capitalization

- **Sentence case everywhere**: page titles, headings, nav, docs titles, buttons, menu items, dialog titles, tabs, table headers. "Download for macOS", "New file", "Compile and preview".
- Proper names keep their own case: LaTeX, BibTeX, Git, GitHub, Zotero, macOS. Plan names are capitalized: Free, Plus, Pro. Plus's lower price for students is "the student price", never a plan of its own.
- Nothing is set in all caps, the logo included: it reads "Polemic".

## Punctuation

- **No serial comma**: "macOS, Windows and Linux". Add one only where a list would otherwise be ambiguous.
- **No full stop on headings** of any level, page titles or headlines. A question mark is fine ("Ready to write?").
- **Full stops on sentences**: body text, descriptions, help text and messages that form a sentence. Labels, buttons, tabs and table cells have none.
- **No em dashes.** Use a colon, comma, parentheses or a new sentence.
- **Colons introduce** a list, an example or an explanation; the word after a colon is lowercase unless it starts a full sentence that stands alone.
- **Ellipsis (…, one character)** for ongoing states ("Loading…", "Detecting…") and for menu items or buttons that open a dialog asking for more input ("Custom…", "Rename…"). Not for trailing off.
- **Ampersand**: write "and" in prose; "&" only in short labels where space is tight ("Figures & tables").
- **Quotes**: curly quotes (“ ” ‘ ’) in prose; straight quotes inside code.
- **Arrows**: "→" for menu paths (**File → New project**) and trailing "go to" links ("Manage packages →").

## Terminology

| Write | Not | Note |
| --- | --- | --- |
| Polemic | POLEMIC, polemic | Title case everywhere, the logo included |
| mark | symbol, glyph | The tile with the page knocked out and the slash, on its own |
| logo | wordmark, lockup | The mark next to "Polemic" |
| app icon | tile, favicon | The plum tile with the white page and the slash: dock, taskbar, browser tab |
| app icon and name | lockup | The app icon with "Polemic", horizontal or vertical |
| Free, Plus, Pro, student price | Community, Professional, Premium, tier, Student plan | The plans of the online services; "the Pro plan" in running text, "Polemic Pro" where it stands alone, as at checkout |
| online services | hosted services, cloud services | Storage, review links, grammar checking and cloud compile; every plan has them, with different limits |
| cloud compile | online compile, server compile | Compiling on Polemic's servers instead of your own TeX distribution |
| % used | minutes, seconds, fair use | How much of today's cloud compile you've used, on every plan: "34% used", rounded to a whole percent and never over 100%. Minutes stay on the server |
| Limited, N× more | minutes per day, fair use, unlimited | How plans compare cloud compile: Free "Limited", Plus "5× more", Pro "20× more", from the server's numbers |
| LaTeX, TeX, BibTeX, biblatex, XeLaTeX, LuaLaTeX, pdfLaTeX | Latex, latex, LATEX, Bibtex | Always this casing, also in headings |
| TeX distribution | TeX install | TeX Live, MacTeX, MiKTeX by name |
| Git | git | `git` in code font only for the command |
| macOS, Windows, Linux | MacOS, OSX, Mac OS | |
| local-first | local first | |
| open source (noun), open-source (adjective) | Open-Source, opensource | "Polemic is open source", "an open-source editor" |
| project | workspace, document folder | A folder with your `.tex` and `.bib` files |
| snapshot | backup, version | Polemic's built-in history |
| review link | share link | The link a reviewer opens in the browser |
| comment | note, annotation | |
| sign in, sign out (verbs), sign-in (noun) | log in, login | |
| email | e-mail | |
| two-step verification | 2FA, two-factor authentication, MFA | The code after the password; "turn on two-step verification" |
| authenticator app | OTP app, TOTP | The phone app that shows the 6-digit code |
| recovery code | backup code | One of the ten codes that sign you in once without your phone |
| passkey | WebAuthn, security key, FIDO | Signs in with a fingerprint, face or device PIN, without a password |
| trusted browser | remembered device | A browser that skips the code for 30 days |
| PDF, DOI, arXiv | pdf, Arxiv | |
| Cmd/Ctrl + S | Command-S | In docs and on the website: Mac and Windows/Linux together, in `<kbd>`. In an app: the keys of the reader's own system, "⌘S" on a Mac and "Ctrl+S" elsewhere |

Add a row whenever a new name comes up. Use one term per concept in every surface: if the editor says "snapshot", the docs and the website say "snapshot".

## Formatting

- **UI labels in bold** when docs refer to them: "open **Document settings**". Write the label exactly as the interface shows it.
- **Code font** for files, folders, commands, packages and macros: `main.tex`, `build/`, `latexmk`, `fontspec`, `\section`.
- **Keys** as `<kbd>Cmd/Ctrl</kbd> + <kbd>S</kbd>` on the web; "Cmd/Ctrl + S" in plain text. An app shows the keys of the reader's own system instead: "⌘S" on a Mac, "Ctrl+S" elsewhere.
- **Lists**: numbered for steps in order, bullets for everything else. Items are parallel (all verbs or all nouns). Items that are full sentences end with a full stop; fragments do not.
- **Links** say where they go ("see [comments](/docs/guides/comments)"), never "click here" or a bare URL in prose.

## Numbers, dates and units

- Numerals for 10 and above, words for one to nine, except for versions, sizes, keys, steps and anything the reader types or compares ("3 MB", "step 2", "4 spaces").
- Dates: "November 1, 2026"; in tight UI, "Nov 1, 2026". Relative times in lists ("2 hours ago").
- Versions: "Polemic 0.4", "version 0.4.1"; no "v" in prose (tags keep `v0.4.1`).
- Units with a space: "10 MB", "16 px". Times in 24-hour or with "a.m."/"p.m."; never mixed in one surface.

## The editor and server interface

- **Buttons and menu items start with a verb** and say what happens: "Insert table", "Share for review", "Delete row". Not "OK", "Yes" or "Submit" when a verb fits.
- **Confirmations name the action** in the title and the button: "Delete chapter2.tex?" with **Delete** and **Cancel**. State what cannot be undone.
- **Errors** say what happened and what the reader can do next, in that order, without blame or internal detail: "This link is invalid or has expired. Ask the author for a new one." Codes and stack traces go in the log, not the message.
- **Empty states** are a short label without a full stop ("No comments yet"). An empty view shows an icon, the label and at most one button that fills it; add a sentence only when no button can say how ("Type [[ to link a page, or @ to cite a work.").
- **Placeholders** show an example, not an instruction: "10.1000/xyz123", not "Enter a DOI here".
- **Status and progress**: present participle with an ellipsis ("Compiling…"), then a plain result ("Compiled in 1.2 s", "3 errors").
- **Tooltips** name the control and its shortcut ("Bold (⌘B)" on a Mac, "Bold (Ctrl+B)" elsewhere); no full stop.

## The website and docs

**Marketing pages**

- A headline is a short claim about what the reader can do ("Write LaTeX on your own machine"); the subheadline backs it with concrete facts.
- Every claim is true for the current release. Features that are not released yet say "Coming soon"; online services name the plans whose limits they mention (Free, Plus, Pro).
- Competitors (Overleaf, TeXstudio) are named only on Compare and in the FAQ, factually and without digs.
- No lorem ipsum or "Placeholder copy" in anything that ships: a section waits until its copy exists.

**Docs**

- Guide titles are tasks or topics ("Compile and preview", "Your first project"); reference titles are nouns ("Keyboard shortcuts").
- The `description` is one sentence, with a full stop, saying what the page lets you do.
- Open with the outcome, then the steps. Headings are tasks ("Create a project"), not labels ("Project creation").
- Callouts only for something the reader would otherwise get wrong; one or two per page at most.
- End with the next step when there is a natural one.

**Images** have alt text that says what they show ("The editor with the PDF preview on the right"); decorative images have empty alt.

## READMEs, release notes and emails

- **READMEs** open with one sentence on what the repository is, then how to run it. Same voice and rules as the docs.
- **Release notes** (`CHANGELOG.md`, GitHub releases) group changes under **Added**, **Changed**, **Fixed**, **Removed**, each item a sentence from the reader's side: "Comments now show in the PDF preview." Name the version and date in the heading.
- **Emails** from the server (sign-in links, review invites) have a subject that says what the email is for ("Your Polemic sign-in link"), one short paragraph, one button, and a plain-text fallback link.

## Translations

The interface is written in English first; every other language translates it (see `packages/i18n`). A translation follows the voice above and the rules of its own section below. A draft stays out of release builds until a fluent reader has reviewed it.

What stays English in every language: the names Scholarkit, Polemic, Binder and Cursive, the plan names Free, Plus and Pro, LaTeX names (commands, environments, packages, `latexmk`), Git verbs where Git shows them (commit, push, pull), and anything the reader types or that is written into their files.

### Dutch (Nederlands)

- **Informal "je"**, never "u". "Je" in running text, "jij" or "jouw" only for emphasis ("Jij kunt het bewerken").
- **Buttons and menu items are infinitives**: "Opslaan", "Project openen", "Link kopiëren". Titles and labels that are not actions are nouns: "Instellingen", "Leeslijst".
- **Sentence case**, as in English. Only names and the first word get a capital.
- **Compounds are one word** ("reviewlink", "literatuurlijst"). Use a hyphen with a name, an abbreviation or a number: "Scholarkit-account", "Zotero-app", "pdf-voorbeeld", "{plan}-abonnement".
- **Abbreviations**: "pdf" in running text and lowercase ("de pdf", "Pdf exporteren"); DOI, ISBN, URL and API stay in capitals.
- **Punctuation**: the English rules hold: no serial comma, no em dashes, curly quotes (“ ”), one-character ellipsis. Decimal comma ("5,7 m").
- **Errors** say what happened and what to do, with "Probeer het opnieuw" rather than "Gelieve…".

| English | Dutch | Note |
| --- | --- | --- |
| sign in, sign out | inloggen, uitloggen | "Log in om…" |
| account | account | "je Scholarkit-account" |
| plan | abonnement | "het Pro-abonnement" |
| online services | onlinediensten | |
| cloud compile | cloudcompilatie | "compileren" for the verb |
| review link | reviewlink | |
| comment | opmerking | "opmerkingen plaatsen" |
| suggestion, Suggest mode | suggestie, de modus Voorstellen | |
| snapshot | snapshot | |
| project, file, folder | project, bestand, map | |
| source (a work) | bron | |
| references, bibliography | literatuurlijst | |
| citation, cite | bronvermelding or citaat, citeren | "bronvermelding" for the formatted text |
| entry (BibTeX) | entry | |
| item, inbox | item, inbox | |
| reading list | leeslijst | |
| note, thought | notitie, gedachte | |
| highlight | markering | |
| assistant, provider | assistent, aanbieder | |
| key (API) | sleutel | "API-sleutel" |
| sync | synchroniseren | "gesynchroniseerd" |
| trash | prullenmand | |
| template | sjabloon | |
| slide, speaker notes | dia, sprekersnotities | |
| learner | lerende | |
| Settings | Instellingen | |
| owner, editor, commenter, viewer | eigenaar, bewerker, commentator, lezer | |
| two-step verification | verificatie in twee stappen | |
| authenticator app, recovery code | authenticator-app, herstelcode | |
| passkey | toegangssleutel | |

### German (Deutsch)

- **Informal "du"**, never "Sie". Lowercase "du", "dein" in running text.
- **Buttons and menu items are infinitives**: "Speichern", "Projekt öffnen", "Link kopieren". Titles and labels that are not actions are nouns: "Einstellungen", "Leseliste".
- **Sentence case**, as in English, with German nouns capitalized as always.
- **Compounds** are one word for common nouns ("Literaturverzeichnis", "Ordnername"). Use a hyphen with a name, an abbreviation or an English word: "Scholarkit-Konto", "Zotero-App", "PDF-Vorschau", "Review-Link", "Cloud-Kompilierung".
- **Abbreviations**: PDF, DOI, ISBN, URL and API stay in capitals. Keys are "Cmd/Strg", "Umschalt" and "Eingabe". No abbreviations ending in a full stop in short labels: "vor {minutes} min", not "vor {minutes} Min.".
- **Gender**: a person's role uses the colon form when it names a person ("Eigentümer:in"). Prefer a neutral word where there is one ("Lernende").
- **Punctuation**: no serial comma, no em dashes, German quotes („ “), one-character ellipsis. Decimal comma ("5,7 m").
- **Errors** say what happened and what to do, with "Versuch es noch einmal" (a button: "Erneut versuchen") rather than "Bitte versuche…".

| English | German | Note |
| --- | --- | --- |
| sign in, sign out | anmelden, abmelden | "Melde dich an, um…" |
| account | Konto | "dein Scholarkit-Konto" |
| plan | Tarif | "der Pro-Tarif" |
| online services | Online-Dienste | |
| cloud compile | Cloud-Kompilierung | "kompilieren" for the verb |
| review link | Review-Link | |
| comment | Kommentar | |
| suggestion, Suggest mode | Vorschlag, der Modus Vorschlagen | |
| snapshot | Snapshot | |
| project, file, folder | Projekt, Datei, Ordner | |
| source (a work) | Quelle | |
| references, bibliography | Literatur, Literaturverzeichnis | |
| citation, cite | Literaturangabe, zitieren | |
| entry (BibTeX), item (Binder) | Eintrag | |
| inbox | Eingang | |
| reading list | Leseliste | |
| note, thought | Notiz, Gedanke | |
| highlight | Markierung | "hervorheben" for the verb |
| assistant, provider | Assistent, Anbieter | |
| key (API) | Schlüssel | "API-Schlüssel" |
| sync | synchronisieren | |
| trash | Papierkorb | |
| template | Vorlage | |
| slide, speaker notes | Folie, Sprechernotizen | |
| learner | Lernende | |
| package (LaTeX), float | Paket, Gleitobjekt | |
| Settings | Einstellungen | |
| owner, editor, commenter, viewer | Eigentümer:in, Bearbeiten, Kommentieren, Lesen | roles name what the person can do |
| two-step verification | Bestätigung in zwei Schritten | |
| authenticator app, recovery code | Authenticator-App, Wiederherstellungscode | |
| passkey | Passkey | "der Passkey" |
| commit, push, pull, stage | Committen, Push, Pull, Stagen | Git verbs stay as Git shows them |

### French (Français)

- **Formal "vous"**, never "tu". It is what French software and universities use.
- **Buttons and menu items are infinitives**: "Enregistrer", "Ouvrir le projet", "Copier le lien". Titles and labels that are not actions are nouns: "Paramètres", "Liste de lecture".
- **Sentence case**, as in English. Only names and the first word get a capital.
- **Abbreviations**: PDF, DOI, ISBN, URL and API stay in capitals ("Clé API", "le PDF"). Keys are "Cmd/Ctrl", "Maj", "Entrée" and "Échap". Sizes use French units: "Mo", "Go".
- **Typography**: a non-breaking space (U+00A0) before ":", ";", "?" and "!" and inside guillemets: « texte ». Typographic apostrophe (’). No serial comma, no em dashes, one-character ellipsis. Decimal comma ("5,7 m").
- **Errors** say what happened and what to do, with "Réessayez" rather than "Veuillez réessayer".

| English | French | Note |
| --- | --- | --- |
| sign in, sign out | se connecter, se déconnecter | "Connectez-vous pour…" |
| account | compte | "votre compte Scholarkit" |
| plan | offre | "l’offre Pro" |
| online services | services en ligne | |
| cloud compile | compilation en ligne | "compiler" for the verb |
| review link | lien de relecture | |
| comment | commentaire | |
| suggestion, Suggest mode | suggestion, le mode Suggérer | |
| snapshot | instantané | |
| project, file, folder | projet, fichier, dossier | |
| source (a work) | source | |
| references, bibliography | références, bibliographie | |
| citation, cite | référence, citer | |
| entry (BibTeX), item (Binder) | entrée, élément | |
| inbox | boîte de réception | |
| reading list | liste de lecture | |
| note, thought | note, idée | |
| highlight | surlignage | "surligner" for the verb |
| assistant, provider | assistant, fournisseur | |
| key (API) | clé | "clé API" |
| sync | synchroniser | |
| trash | corbeille | |
| template | modèle | |
| slide, speaker notes | diapositive, notes de l’orateur | |
| learner | apprenant | |
| package (LaTeX), float | package, flottant | |
| binder (the noun) | binder | "ce binder" |
| Settings | Paramètres | |
| owner, editor, commenter, viewer | Propriétaire, Peut modifier, Peut commenter, Peut lire | roles name what the person can do |
| two-step verification | validation en deux étapes | |
| authenticator app, recovery code | application d’authentification, code de récupération | |
| passkey | clé d’accès | |
| commit, push, pull, stage | Commit, Push, Pull, Indexer | Git verbs stay as Git shows them |

### Spanish (Español)

- **Informal "tú"**, never "usted": "Guarda tu proyecto", "Inicia sesión".
- **Buttons and menu items are infinitives**: "Guardar", "Abrir proyecto", "Copiar enlace". Instructions in running text use the imperative: "Vuelve a intentarlo". Titles and labels that are not actions are nouns: "Ajustes", "Lista de lectura".
- **Sentence case**, as in English. Only names and the first word get a capital.
- **Spain Spanish** for words that differ: "ordenador", "archivo", "carpeta".
- **Abbreviations**: PDF, DOI, ISBN, URL and API stay in capitals ("Clave de API", "el PDF"). Keys are "Cmd/Ctrl", "Mayús", "Intro" and "Esc". "p. ej." for "e.g.".
- **Punctuation**: opening ¿ and ¡. Quotes are « », with straight quotes kept for code-like text such as label names. No serial comma, no em dashes, one-character ellipsis. Decimal comma ("5,7 m") and a space before % ("40 %").
- **Errors** say what happened and what to do, with "Vuelve a intentarlo" rather than "Por favor, inténtelo".

| English | Spanish | Note |
| --- | --- | --- |
| sign in, sign out | iniciar sesión, cerrar sesión | "Inicia sesión para…" |
| account | cuenta | "tu cuenta de Scholarkit" |
| plan | plan | "el plan Pro" |
| online services | servicios en línea | |
| cloud compile | compilación en la nube | "compilar" for the verb |
| review link | enlace de revisión | |
| comment | comentario | |
| suggestion, Suggest mode | sugerencia, el modo Sugerir | |
| snapshot | instantánea | |
| project, file, folder | proyecto, archivo, carpeta | |
| source (a work) | fuente | |
| references, bibliography | referencias, bibliografía | |
| citation, cite | cita, citar | |
| cross-reference (\ref) | referencia cruzada | |
| entry (BibTeX), item (Binder) | entrada, elemento | |
| inbox | bandeja de entrada | |
| reading list | lista de lectura | |
| note, thought | nota, idea | |
| highlight | resaltado | "resaltar" for the verb |
| assistant, provider | asistente, proveedor | |
| key (API) | clave | "clave de API" |
| sync | sincronizar | |
| trash | papelera | |
| template | plantilla | |
| slide, speaker notes | diapositiva, notas del orador | |
| learner | estudiante | |
| package (LaTeX), float | paquete, flotante | |
| binder (the noun) | binder | "este binder" |
| Settings | Ajustes | |
| owner, editor, commenter, viewer | propietario, editor, comentador, lector | |
| two-step verification | verificación en dos pasos | |
| authenticator app, recovery code | aplicación de autenticación, código de recuperación | |
| passkey | llave de acceso | |
| commit, push, pull, stage | commit, push, pull, preparar | Git verbs stay as Git shows them |

## Checklist

1. US spelling, sentence case, no serial comma?
2. No internals: nothing the reader doesn't see, install, configure or type?
3. No full stop on headings; full stops on sentences only?
4. No em dashes, exclamation marks, emoji, superlatives or "just"?
5. Terms from the table, the same in every surface?
6. Buttons start with a verb; errors say what happened and what to do?
7. Every claim true for the current release, and no placeholder copy?
