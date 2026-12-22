# Releasing

Rapport runs in the browser and goes live with Scholarkit's **Promote** workflow, like every web app
there. A release gives a version its number and notes, and builds the phone apps for the stores (see
[the phone apps](#the-phone-apps)). It is developed in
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
version in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `Cargo.lock`, dates the changelog heading, commits "Release Rapport vX.Y.Z" to
Scholarkit's `main` with the tag `rapport-vX.Y.Z`, and mirrors it. If the mirror fails, it deletes
the tag and reverts the commit, so the changelog heading is unreleased again: fix the cause and
run it again.

## The phone apps

The same **Release** run builds the iPhone and Android apps of that version
(`.github/workflows/phone.yml`) and uploads them to TestFlight and Google Play's internal testing.
They aren't attached to the GitHub release: people get them from the stores. **Test build** builds
them too, without uploading, and keeps them as downloads on the run's page for 7 days.

Each store takes a build number only once, and the number comes from the version (0.14.0 becomes
14000 on Android). A fix to a phone build always ships as the next Rapport version.

Until these secrets are set in dwarsbit/rapport-oss, the phone jobs only build (the iPhone one for
the Simulator) and upload nothing. The iPhone job builds once the iOS project is in
`src-tauri/gen/apple` (see [the iPhone project](#the-iphone-project)); until then it skips with a
warning.

| Secret                                                            | What                                                                                                                                                                             |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APPLE_API_ISSUER`, `APPLE_API_KEY`, `APPLE_API_KEY_P8`           | App Store Connect API key (Users and Access, Integrations, Team keys, Admin role): Issuer ID, Key ID and the `.p8` file's text. Xcode signs with it and `altool` uploads with it |
| `APPLE_DEVELOPMENT_TEAM`                                          | The Team ID of the Dwarsbit developer account                                                                                                                                    |
| `ANDROID_KEY_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | The upload key: `base64 -i upload.jks`, its alias and password. The build writes `src-tauri/gen/android/keystore.properties` from them                                           |
| `PLAY_SERVICE_ACCOUNT_JSON`                                       | A Google Cloud service account's JSON key, added in Play Console with release rights for Rapport                                                                                 |
| `GOOGLE_SERVICES_JSON`                                            | Firebase's `google-services.json` for `com.dwarsbit.rapport`, for push on Android                                                                                                |

`scripts/play/upload-keys.mjs` in Scholarkit makes the upload key and stores its three secrets; docs/google-play.md there covers it, the products and the store page.

Google wants the first build of a new app uploaded by hand: take the `.aab` from the run's
downloads and upload it in Play Console under Testing, Internal testing. While the app is a draft,
Play only takes draft releases; set the repository variable `PLAY_RELEASE_STATUS` to `completed`
once it is published.

Play asks every app that records in the background to declare it: in Play Console, App content,
Foreground service permissions, choose **Microphone** and link a short video of a recording that
goes on with the screen off. Apple's review asks the same in the review notes: say that the
microphone records in the background only while the person records an interview or a lecture.

The phone icons come from `assets/phone-icon.json`: run `pnpm icons:phone` after changing them,
or after `pnpm tauri ios init`.

Before you submit a version for review, open **Admin → Store review** on the account pages. It has
two accounts, both with samples for every app: one on Free for Apple, one on Pro for Google. Choose
**Reset account** on the one you need, and paste its password, shown once, with **Copy review
notes** into App Store Connect (App Review Information) or Play Console (App access). The four apps
share the accounts, so reset once and paste the same password in each app you submit. The store
listings link to [Delete your
account](https://scholarkit.app/docs/rapport/reference/delete-your-account/) for Google's account
deletion question.

## The iPhone project

`src-tauri/gen/apple` is made on a Mac, once, with `pnpm tauri ios init`. Then, in its
`project.yml`, as in Waypoint's:

- iPhone only, iOS 16 or later, upright; the app's `Info.plist` keeps the keys of
  `src-tauri/Info.ios.plist` under `info.properties` (`xcodegen generate` drops them otherwise),
  with `UIBackgroundModes: [audio]`, `NSSupportsLiveActivities: true` and the sign-in's URL scheme
  `com.dwarsbit.rapport`.
- The entitlement `aps-environment: development`, for the transcript-ready notification.
- `src-tauri/ios/PrivacyInfo.xcprivacy` copied into the app bundle (`buildPhase: resources`).
- A widget extension target `RecordingWidget` (`type: app-extension`, bundle ID
  `com.dwarsbit.rapport.RecordingWidget`, `src-tauri/ios/RecordingWidget`, embedded in the app),
  for the Live Activity on the lock screen. `RecordingIntents.swift` is in the app target too:
  iOS runs the buttons' intents in the app, where the recorder plugin listens.

Then run `pnpm icons:phone` and build once for the Simulator before you commit it.
