# @scholarkit/passages

The numbers scholars cite a work by, whatever the edition: Stephanus pages for Plato, Bekker numbers for Aristotle, the Akademie edition for Kant. Binder, Cursive, Polemic and the server share it, so a passage reads the same everywhere. It works offline and asks no outside service.

- `@scholarkit/passages`: the twelve numberings (`SCHEMES`), `readPassage(scheme, text)` for a passage as someone types it, `compare` and `covers`, and `citePassage(work, locator)` for what a citation prints, such as `Rep. 514a`.
- `@scholarkit/passages/works`: `knownWork(authors, title)`, the works whose numbering we know, with their short title and first and last number.
- `@scholarkit/passages/margins`: finds the numbers on the pages of an edition. `candidatesOn(page)` picks what may be a number from the text at the edge of a page or between brackets. `readMarks(candidates, scheme)` keeps the ones that follow each other and leaves the rest out: a number that can't be placed is missing, never guessed. `passageAt` and `placeOf` go from a place to its number and back.

It is built to `dist/` with `pnpm build`, as the API runs plain JavaScript.

## The list of works

`src/works-data.ts` is made from the catalogue of the [Perseus Digital Library](https://www.perseus.tufts.edu), with `node scripts/works.mjs <folder>`, where the folder holds copies of `PerseusDL/canonical-greekLit` and `PerseusDL/canonical-latinLit`. Perseus shares it under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), so `src/works-data.ts` is under that license too. The rest of the package is under the license of the repository. We wrote the works in `src/works.ts` and every short title ourselves.
