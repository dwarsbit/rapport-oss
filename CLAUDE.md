# Notes for agents

- Every piece of user-facing text (interface strings, errors, docs, README, changelog) follows [CONTENT.md](CONTENT.md). It is Polemic's content style; where it says Polemic, read Rapport.
- The interface follows the Polemic UI kit, as Cursive, Binder and Waypoint do: the editor package's tokens (mauve grays), with slate blue `#34508A` as Rapport's one tint (`src/index.css`), 28px rows, sentence case.
- Rapport runs in the browser only, with Plus and Pro, on the Scholarkit API, which transcribes and writes each interview into a binder. What it writes follows Binder's `docs/format.md`; a change to it starts there.
- Every change, feature or bug fix adds its line to the `## X.Y.Z (unreleased)` section at the top of [CHANGELOG.md](CHANGELOG.md), in the same pull request. Start that section with the next version if there is none: a minor bump for new features, a patch bump for fixes only. Changes the reader doesn't see (CI, refactors, tests) get no line.
- Releases are cut from that section by the Rapport release workflow in Scholarkit; see [docs/releasing.md](docs/releasing.md). A release tags the version and publishes its notes; the browser app itself goes live with Promote.
- Rapport is developed in the Scholarkit monorepo, in `apps/rapport`, and mirrored to the public `dwarsbit/rapport-oss` repository (GPL-3.0) on every change. Change it in Scholarkit: the next mirror overwrites changes made in the public repository. Keep it buildable on its own there: it may use the workspace's shared packages, nothing from other apps.
- The workflows in `.github/` run in the public repository, not in Scholarkit: CI and the release.
- Before you push: `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` for `@scholarkit/rapport`.
