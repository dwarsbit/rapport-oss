# @scholarkit/diagrams

The diagram editor in Figure, Cursive and Polemic, and everything around it: the file format, and the pictures it makes (SVG, PNG and PDF). It has no diagram library in it: shapes, arrows and text are drawn by the code here, with React and SVG.

- `model.ts`: what a drawing is made of, and reading and writing it. [docs/format.md](docs/format.md) describes the file.
- `text.ts`, `shapes.ts`, `route.ts`: where lines of text break, what shapes look like and which way arrows go.
- `grid.ts`: the rows and columns of tables, lanes, classes and database tables.
- `tidy/`: **Tidy up**. It puts what arrows connect in layers, keeps lanes and sequences as they are read, and leads arrows around shapes. Our own code, without a layout library; the tests run it on every template.
- `scene.ts`: a drawing as marks (paths and lines of text). The screen, the SVG, the PNG and the PDF all draw these marks, so they look the same.
- `fonts.ts`, `ttf.ts`: DM Sans, STIX Two Text and JetBrains Mono, with Arimo and Noto Sans Math for signs they don't have. A file gets only the letters it uses.
- `formula.ts`, `typeset.ts`: formulas in a text. MathJax sets them, and we make one outline of each, so every picture draws them as it draws a shape. MathJax is large: it only loads when there is a formula.
- `letters.ts`, `letters.json`: the letters with accents that MathJax 3 doesn't have, for words in a formula. Most are a letter of MathJax with its accent above. The others, such as “ß” and “ç”, come from New Computer Modern: `scripts/letters.mjs` writes them.
- `templates.ts`: the diagrams to start from. The participant flow follows CONSORT 2025 and the literature selection PRISMA 2020: check their wording against a new edition of either.
- `picture.ts`, `png.ts`, `pdf.ts`: the files. `svg.ts` finds the drawing in a picture without loading any of the rest.
- `drawio/`: reads .drawio files, and pictures with one inside, and says what we draw in another way. Written from the public description of the format, without code from draw.io. Import it from `@scholarkit/diagrams/drawio` when it is needed.
- `draft/`: a diagram from a text. A model says what the shapes are and what they say; this reads that, lays it out, and checks every number and quote against the text. `sheet.ts` describes a drawing to a model, and `change.ts` makes the changes it asks for. Plain functions without React or the page: import them from `@scholarkit/diagrams/draft`.
- `ask/`: the bar to ask the assistant from, its two tools and its prompt, on the shared `@scholarkit/assistant`.
- `editor/`: the editor itself.

Text is measured with a table of letter widths, `widths.json`, so lines break at the same place on every computer and on the server. Run `pnpm widths` after an update of a font package.

```tsx
import { DiagramEditor, useDiagramEditor } from "@scholarkit/diagrams";
import "@scholarkit/diagrams/diagrams.css";
```

For the assistant's bar, also import `@scholarkit/assistant/assistant.css` and give the editor an `assistant`: which model answers, and why it can't when it can't. Without one there is no Ask.

`DiagramEditor` is the editor alone, as Figure uses it. `useDiagramEditor` gives the dialog around it, as Cursive and Polemic use it: tell it how to read and save the files.

## Try it

`pnpm dev` starts the editor on its own page with a sample drawing. Add `?theme=dark` for the dark version, `?empty` for an empty sheet and `?dialog` for the dialog. With `?ask` the assistant answers with drafts that are ready: paste one of the texts in `src/draft/trials.ts`, or type its name, such as `lanes`.

`MISTRAL_API_KEY=… pnpm drafts` asks the real model to draw ten methods and to make a change in each. It writes `drafts.local/index.html` to look at them, and costs about 20 cents. Run it after a change to the prompt, the tools or the model.
