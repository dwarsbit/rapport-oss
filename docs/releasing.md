# Releasing

Rapport runs in the browser and goes live with Scholarkit's **Promote** workflow, like every web app
there. A release gives a version its number and notes: it has no installers. It is developed in
the Scholarkit repository (`apps/rapport`) and mirrored to dwarsbit/rapport-oss. A release takes two
workflows:

- **Rapport release** in Scholarkit (`.github/workflows/rapport-release.yml` at its root) sets the
  version, commits it and mirrors the commit to dwarsbit/rapport-oss with the tag `vX.Y.Z`.
- **Release** in dwarsbit/rapport-oss (`.github/workflows/release.yml` here) runs on that tag,
  started by the mirror, and publishes the GitHub release with the version's changelog section
  as notes.

It releases the version of the `## X.Y.Z (unreleased)` heading in [CHANGELOG.md](../CHANGELOG.md).

1. Keep the next version's changes under a `## X.Y.Z (unreleased)` heading at the top of the
   changelog. Every pull request that changes, adds or fixes something adds its line there; start
   the heading if there is none yet.
2. Run `pnpm ci:local` on Scholarkit's `main` on your computer, or **CI** from the Actions tab:
   neither runs by itself. Once it is green, and CI on dwarsbit/rapport-oss's `main` is green for
   the same files (the Mirror workflow starts it after a merge), run **Rapport release** from the
   Actions tab of Scholarkit, on `main`. It takes no input. Release after the Promote that
   ships those changes, so the notes describe what is live.

**Rapport release** requires exactly one unreleased heading and a numeric version. It sets the
version in `package.json`, dates the changelog heading, commits "Release Rapport vX.Y.Z" to
Scholarkit's `main` with the tag `rapport-vX.Y.Z`, and mirrors it. If the mirror fails, it deletes
the tag and reverts the commit, so the changelog heading is unreleased again: fix the cause and
run it again.
