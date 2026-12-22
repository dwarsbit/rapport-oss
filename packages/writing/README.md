# @scholarkit/writing

The spelling and grammar checks of Cursive and Binder. Polemic uses the spellchecker (`./spell`) and the LanguageTool helpers (`./languagetool`) in the browser.

- **Spelling** runs on the device, with the word lists in `lists/`. An app loads a list when it first checks a text in that language.
- **Language**: each paragraph is checked in the language it is written in, found by its most used words (`src/detect.ts`). A short text, such as a heading, goes by the page around it, and its words may be in any language you write in. A paragraph in a language you didn't turn on isn't checked.
- **Compounds**: in Dutch and German, common words written as one are right (`onderzoeksvraag`).
- **Grammar** goes to the server's LanguageTool (`POST /api/grammar/v2/check`), one request per language, with the paragraphs that changed.
- **Settings**, your dictionary and the words a project ignores are kept on the device (`src/settings.ts`).

The editor (`packages/editor`) draws the underlines and the right-click menu, and has the Writing section of the settings.

## Use it

```ts
import { WritingChecks, WritingStore } from "@scholarkit/writing";
import { loadDictionary } from "@scholarkit/writing/dictionaries";

const store = new WritingStore("cursive", true);
const checks = new WritingChecks(store, projectId, loadDictionary, server.checkGrammar);
```

Give `checks` to the editor as `writing` in its `Workspace`. Import `./dictionaries` only in an app that checks spelling: it adds 8 MB of word lists to the build.

## Word lists

`lists/LICENSE.md` says where they come from. To make them again, download the `<language>_full.txt` files of FrequencyWords to a folder and run:

```bash
pnpm lists <folder> ../../apps/polemic/src-tauri/assets/words-en.txt
```

A word that is missing in English goes in `scripts/words-en-extra.txt`.
