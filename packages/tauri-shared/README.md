# Tauri shared

What the Scholarkit apps built on Tauri share in Rust, on the computer and on the phone: Cursive, Binder, Waypoint and Rapport. Each app's `src-tauri` uses the crate by path. The public mirrors get a copy under `packages/tauri-shared`, and `scripts/mirror.mjs` points the path at it.

- `src/account.rs`: signing in to the Scholarkit account (RFC 8252 with PKCE: a loopback address on the computer, the app's own address on the phone), the token in the system's credential store, and `server_request`, which asks the server's API with that token.
- `src/crash.rs`: a panic kept in the app's data folder for the page to report at the next start.
- `src/links.rs`: `open_in_browser`, for web pages and, in Binder, items in Zotero.
- `src/push.rs` (feature `push`): the phone's push token and the permission to notify, for Waypoint and Rapport.

An app says who it is first thing in `run()`, with `scholarkit_tauri::start(App { … })`: its name, its key (`binder`), its version, the requests that take long, and whether it opens Zotero links. The key names the sign-in in the credential store, the client on the authorize page, the phone app's address (`com.dwarsbit.binder:/callback`) and the variable for another server (`BINDER_SERVER`).

The commands are listed in the app's `tauri::generate_handler!` by their path, such as `scholarkit_tauri::account::account_sign_in`. Their names for the page stay the same.

`cargo test --all-features` runs the tests. The crate builds on a computer and for Android and iOS; `desktop` and `mobile` are set by `build.rs`, as tauri-build sets them for an app.
