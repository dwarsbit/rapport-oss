# Rapport

Rapport turns a recording into a checked transcript, and saves it as an interview in a binder. It
runs in the browser only, at [rapport.scholarkit.app](https://rapport.scholarkit.app), with Plus and
Pro.

- **Recordings:** every recording with its length, language, binder and status: transcribing, to
  check, checked. Drop audio or video up to 3 hours on the page, or record in the browser.
- **New recording:** a name, the language (or have it found), the speakers' names, names and
  terms to spell right, and the binder it goes to. The first recording makes a **Transcriptions**
  binder, the default until Settings names another.
- **Check:** rename the speakers, correct each turn, and mark it as checked. Every change is
  written into the binder's document over the same live sync Binder uses, so Binder has it at
  once. Download as Word, text, WebVTT, SubRip or the Markdown Binder keeps.

Rapport keeps nothing of its own besides the list of recordings. The API transcribes each recording
with Mistral's Voxtral in the EU, writes the interview's item and `<item>.transcript.md` into the
binder ([Binder's format](https://github.com/dwarsbit/binder-oss/blob/main/docs/format.md)) and
deletes the audio. The API's side is described in `docs/services.md` in the Scholarkit monorepo.

## The Scholarkit apps

Rapport is one of eleven open-source apps for students and academics. One free
Scholarkit account keeps your projects together.

| App                                         | What it's for                                                   | Source code                                              |
| ------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------- |
| [Binder](https://scholarkit.app/binder)     | Collect, read and understand your sources                       | [binder-oss](https://github.com/dwarsbit/binder-oss)     |
| [Polemic](https://scholarkit.app/polemic)   | Write, compile and revise your paper in LaTeX                   | [polemic-oss](https://github.com/dwarsbit/polemic-oss)   |
| [Cursive](https://scholarkit.app/cursive)   | Turn your notes into talks, tutorials and sites                 | [cursive-oss](https://github.com/dwarsbit/cursive-oss)   |
| [Waypoint](https://scholarkit.app/waypoint) | Plan your courses, keep up and know what to review              | [waypoint-oss](https://github.com/dwarsbit/waypoint-oss) |
| [Primer](https://scholarkit.app/primer)     | Practice for your exams and keep what you learn on cards        | [primer-oss](https://github.com/dwarsbit/primer-oss)     |
| [Rapport](https://scholarkit.app/rapport)   | Turn an interview recording into a checked transcript           | [rapport-oss](https://github.com/dwarsbit/rapport-oss)   |
| [Automata](https://scholarkit.app/automata) | Build and test automata, parse with grammars and draw L-systems | [automata-oss](https://github.com/dwarsbit/automata-oss) |
| [Figure](https://scholarkit.app/figure)     | Draw diagrams for your paper, slides and notes                  | [figure-oss](https://github.com/dwarsbit/figure-oss)     |
| [Logic](https://scholarkit.app/logic)       | Make truth tables and write proofs that are checked as you go   | [logic-oss](https://github.com/dwarsbit/logic-oss)       |
| [Formula](https://scholarkit.app/formula)   | Solve equations, plot functions and check your own steps        | [formula-oss](https://github.com/dwarsbit/formula-oss)   |
| [Chart](https://scholarkit.app/chart)       | Make charts from your data, with the numbers behind them        | [chart-oss](https://github.com/dwarsbit/chart-oss)       |

## Develop

```sh
pnpm dev      # at http://localhost:1460, against the API on localhost:4000 (`pnpm dev` in apps/api)
pnpm test     # the transcript, download and address helpers, and the language catalogs
pnpm build    # dist-web/, which docker/web serves
pnpm i18n     # brings src/locales up to date with the code
```

Set `RAPPORT_SERVER` to use another API. The image is `ghcr.io/dwarsbit/scholarkit-rapport-web`,
built by the Rapport web image workflow and shipped with Promote.

Rapport is developed in the Scholarkit monorepo, in `apps/rapport`, and mirrored to
[dwarsbit/rapport-oss](https://github.com/dwarsbit/rapport-oss) with every change there. Pull requests are
welcome there: an accepted one is applied in Scholarkit and comes back with the next update.
[CONTRIBUTING.md](CONTRIBUTING.md) says how.

- [Documentation](https://scholarkit.app/docs/rapport/): how to use Rapport
- [Changelog](CHANGELOG.md): what changed in each version
- [Releasing](docs/releasing.md): how a version is tagged and published

## License

[GPL-3.0](LICENSE)
