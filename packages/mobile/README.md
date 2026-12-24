# @scholarkit/mobile

What every phone app shares. Waypoint was the first; Binder and Cursive build their phone apps on it too. The phone app is the app's own React front end in Tauri 2 on iOS and Android, so this package only holds what a phone needs and the desktop and the browser don't.

- `src/PhoneApp.tsx`: the way in: the update check, sign-in, the account's projects, and the project last open opened again. The app draws the open project.
- `src/ProjectList.tsx`: the account's projects before one is open: what the person was last doing (`resume`), their own projects, those shared with them, and the button for a new one.
- `src/NewProject.tsx`: the sheet that makes a project: its name, the app's own fields and what it starts with.
- `src/AccountSide.tsx`: the account around the list and an open project: its menu, the Account section of the settings, and plans and AI credits from the phone's store.
- `src/kept.ts`: the account and its projects as the server last gave them, so the app starts without a connection.
- `src/TabBar.tsx`: the bar at the foot of the screen, up to five tabs with an icon, a label and a count.
- `src/PhoneHeader.tsx`: the top of a screen: what is open (a degree, a project), which opens the picker, and the buttons and avatar on the right.
- `src/Sheet.tsx`: the phone's dialog, a sheet from the foot of the screen. It slides away when it closes, and its handle drags it down.
- `src/Stack.tsx`: the screens that are open, one over the other. A new one slides in from the right, going back slides it out, and the ones under it stay as they were, with their scroll. On the iPhone a swipe from the left edge goes back.
- `src/TabViews.tsx`: the views behind a tab bar. Each stays as it was while another shows.
- `src/Skeleton.tsx`: a screen that is still opening: its header and title, and grey rows where its list comes.
- `src/PullToRefresh.tsx`: a list that loads again when it is pulled down, for a list that only changes when asked again, such as the account's projects.
- `src/scrolled.ts`: the line under a screen's top while its list is scrolled.
- `src/back.ts`: going back (`useBack`, `goBack`): the phone's Back button on Android closes the sheet that is up, else the deepest screen, and leaves the app from the first screen.
- `src/haptics.ts`, `src/toast.ts` and `src/Toasts.tsx`, `src/ActionButton.tsx`: what answers a touch: a tap from the phone (`haptic`), a short message at the foot of the screen with **Undo** (`toast`), and a button that shows it is working and that it is done.
- `src/SignInScreen.tsx`: the first screen while signed out. Sign-in opens the system's secure browser sheet; the app's Rust side does the rest (`account_sign_in`, as on the desktop, returning through the app link `com.dwarsbit.<app>:/callback` with PKCE).
- `src/UpdateRequired.tsx` and `src/version.ts`: the oldest app version the server still works with (`GET /api/mobile/min-version?app=<app>`), and the screen that asks for the update.
- `src/offline-store.ts`: a project of the account on the phone: its Yjs document with a copy in IndexedDB, so it opens and changes without a connection and merges when the phone is back online.
- `src/offline-connect.ts`: the same copy on the phone for an app whose store takes a `Connect` (Binder's and Cursive's server stores): the document opens from the copy, and the connection counts a change as saved once the copy has it.
- `src/sign-out.ts`: signing out sends what was changed on the phone, names the projects for which that didn't work, and clears every copy, file and remembered choice; the phone's own settings (language, theme, reminders, error reports) stay.
- `src/file-cache.ts`: a project's files on the phone (PDFs, EPUBs, images) by hash, up to 2 GB; past that the files opened longest ago go first, those kept on purpose last.
- `src/shown-files.ts`: the addresses the window shows those files from, and the memory behind them: the last few stay, and all go when the project closes.
- `src/KeyboardBar.tsx`: the bar on top of the phone's keyboard while writing, whose buttons keep the focus in the text.
- `ios/Keyboard.mm` and `src/keyboard.ts`: on the iPhone the page ends where the keyboard starts, so its header stays in place and its foot sits on the keyboard. Each app's iOS project compiles the first; `PhoneApp` runs the second.
- `src/notifications.ts`: local reminders, handed to the phone to show at a set time, also while the app is closed (the app's `notify_cancel_all` and `notify_at` commands).
- `src/phone.ts`: `isPhone`, true in the phone app only.
- `src/mobile.css`: the styles. Import it in the app's CSS. It is plain CSS on the page's own tokens, so each app shows the parts in its own tint and in dark mode, with phone sizes: 44px tap targets, 16px text in fields and the safe areas.

Like `packages/editor`, it is mirrored with each app that uses it.
