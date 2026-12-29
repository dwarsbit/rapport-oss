# @scholarkit/account-menu

The account menu of every app: Polemic, Cursive, Binder and the Scholarkit home page. The avatar at the end of the header opens who is signed in, the plan, the storage and cloud compile used today, the active review links, **Upgrade to Plus** or **Upgrade to Pro**, **Manage account** and **Sign out**. In the Cursive and Binder desktop apps it also says whether the open project syncs with the account.

- `src/AccountMenu.tsx`: the menu, `Avatar` and `UsageMeters`.
- `src/format.ts`: plan names, storage sizes, initials and the plan to upgrade to.
- `src/UpgradeDialog.tsx`: the upgrade dialog. The Upgrade row opens it, and so can any feature that needs Plus or Pro: it shows the feature, the plan's price monthly or yearly, the student price on Plus, what the plan adds and **Get Plus** or **Get Pro**. The choice goes to the account page in the address (`planPath`), which preselects it (`readPlanChoice`).
- `src/plans.ts`: the plans' prices (`PLAN_PRICES`), the same on the website's pricing page (it imports `@scholarkit/account-menu/plans`), in the dialog and on the account page. Stripe charges what its own prices say: change both together.
- `src/Agreement.tsx`: the processor agreement a teacher needs for student accounts. `AgreementProvider` loads where the teacher is with it and has the dialogs to accept it or ask someone else; `AgreementNotice` goes where student accounts would be used, `AgreementBanner` across the top of an app when there is a new version, and `AgreementDocument` shows the text. With `src/agreement.css` and the countries in `src/countries.ts`.
- `src/DownloadApps.tsx`: the button for the desktop and phone apps, above Settings in the browser, and its dialog. The app draws the button; the dialog offers the installer for this computer first, and the phone app as **Coming soon**, then as a QR code.
- `src/AppSwitcher.tsx`: the list of apps behind the app's icon at the top left. On the dashboard it has Scholarkit's icon, and the page gives it `shown` (`GET /api/features`) and its `translator`.
- `src/TaskTray.tsx`: AI work in the background, of all apps, at the bottom right: a button with how many run, a list with progress and **Stop**, and a card when one is ready. Each app shows it once, with `onOpen` for its own results; `openPage` opens those of other apps. The texts per kind of work are in `src/task-texts.ts`, the styles in `src/tasks.css`.
- `src/tasks.ts`: what the tray lists. `connectTasks` ties it to the account's server while someone is signed in, `startTask` hands work over (to the server, or done here with the person's own model), and `taskResult` and `dismissTask` read and throw away a result. For work that takes a model more than about 10 seconds, use this instead of waiting. The server's side is in `docs/services.md`, under Work in the background.
- `src/downloads.ts`: what there is to download of each app: the installers, and the store pages. **When an app is in a store, set its `live` there to `true`**: the dialog then shows the QR code, and `scholarkit.app/get/<app>` (the page the code opens, in `apps/website`) sends that phone to the store. It needs a Promote and the Website workflow.
- `src/qr.tsx`: the QR code, also on Cursive's posters.
- `src/account-menu.css`: the styles. Import it in the app's CSS. It is plain CSS on the page's own tokens (`--popover`, `--muted`, `--accent`, `--border`, `--primary-fill` or `--primary`, `--warning`), so each app shows the menu in its own color and in dark mode.

The numbers come from `GET /api/usage`, which the app fetches each time the menu opens (`loadUsage`). Without them the menu still works, with the plan from `GET /api/me`.

The apps translate with the active language. A page that translates per request, as the home page does, passes its `translator`. Each app's `pnpm i18n` and catalog test read `node_modules/@scholarkit/account-menu/src` for the messages.

The package is MIT, as Polemic is, so Cursive and Binder (GPL-3.0) can use it too.
