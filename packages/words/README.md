# @scholarkit/words

Counting words as the apps count them, shared with the server so a word count in Waypoint is the one the app shows.

- `pageWords(source)`: a Cursive page's file, without its front matter. Citations, equations and the reference list aren't words.
- `countLatexWords(source)`: a Polemic source, texcount-style, with every suggestion accepted. Use `totalWords` for one number.
- `latex/changes`, `latex/document-markers` and `latex/packages`: the LaTeX reading the count needs, which Polemic uses for its suggestions too.

It is built to `dist/` with `pnpm build`, as the API runs plain JavaScript.
