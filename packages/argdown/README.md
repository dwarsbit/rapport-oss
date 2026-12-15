# @scholarkit/argdown

Argument maps as Binder and Cursive write them, shared with the server so a published Cursive site shows the map the app shows.

- `readArgdown(text)` and `writeArgdown(map)`: the text of a fenced `argdown` block. We read and write a small part of [Argdown](https://argdown.org): claims in `[Title]: text` form, `<+` for a reason and `<-` for an objection, `#unstated` for an unstated premise, and a link or citation at the end of a claim for where its words come from. Lines outside that part are kept as written.
- `addClaim`, `updateClaim`, `moveClaim`, `removeClaim`: changes, each giving a new map.
- `numberClaims`, `formSections`, `standardFormMarkdown`: the numbers claims go by, and the map in standard form.
- `layoutMap`: where each box goes on the map.

It is built to `dist/` with `pnpm build`, as the API runs plain JavaScript.
