# @scholarkit/diagrams

The diagram editor in Figure, Cursive and Polemic, and everything around it: the file format, and the pictures it makes (SVG, PNG and PDF). It has no diagram library in it: shapes, arrows and text are drawn by the code here, with React and SVG.

- `model.ts`: what a drawing is made of, and reading and writing it. [docs/format.md](docs/format.md) describes the file.
- `text.ts`, `shapes.ts`, `route.ts`: where lines of text break, what shapes look like and which way arrows go.
- `scene.ts`: a drawing as marks (paths and lines of text). The screen, the SVG, the PNG and the PDF all draw these marks, so they look the same.
- `fonts.ts`, `ttf.ts`: DM Sans, STIX Two Text and JetBrains Mono, with Arimo and Noto Sans Math for signs they don't have. A file gets only the letters it uses.
- `formula.ts`, `typeset.ts`: formulas in a text. MathJax sets them, and we make one outline of each, so every picture draws them as it draws a shape. MathJax is large: it only loads when there is a formula.
- `templates.ts`: the diagrams to start from. The participant flow follows CONSORT 2025 and the literature selection PRISMA 2020: check their wording against a new edition of either.
- `picture.ts`, `png.ts`, `pdf.ts`: the files. `svg.ts` finds the drawing in a picture without loading any of the rest.
- `drawio/`: reads .drawio files, and pictures with one inside, and says what we draw in another way. Written from the public description of the format, without code from draw.io. Import it from `@scholarkit/diagrams/drawio` when it is needed.
- `editor/`: the editor itself.

Text is measured with a table of letter widths, `widths.json`, so lines break at the same place on every computer and on the server. Run `pnpm widths` after an update of a font package.

```tsx
import { DiagramEditor, useDiagramEditor } from "@scholarkit/diagrams";
import "@scholarkit/diagrams/diagrams.css";
```

`DiagramEditor` is the editor alone, as Figure uses it. `useDiagramEditor` gives the dialog around it, as Cursive and Polemic use it: tell it how to read and save the files.

## Try it

`pnpm dev` starts the editor on its own page with a sample drawing. Add `?theme=dark` for the dark version, `?empty` for an empty sheet and `?dialog` for the dialog.
