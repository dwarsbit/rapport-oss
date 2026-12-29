//! What the Scholarkit apps built on Tauri share in Rust, on the computer and on the phone:
//!
//! - `account`: signing in to the Scholarkit account, and asking the server with its token.
//! - `crash`: a panic kept for the page to report.
//! - `links`: the addresses an app opens outside itself.
//! - `push` (feature `push`): the phone's push token, for the apps that push.
//! - `notify` (feature `notify`, desktop): a notification of the computer's own.
//!
//! An app says who it is once, first thing when it starts:
//!
//! ```ignore
//! scholarkit_tauri::start(scholarkit_tauri::App {
//!     name: "Binder",
//!     key: "binder",
//!     version: env!("CARGO_PKG_VERSION"),
//!     slow: &[],
//!     zotero: true,
//! });
//! ```
//!
//! and lists the commands it uses by their path, such as
//! `scholarkit_tauri::account::account_sign_in`, in `tauri::generate_handler!`.

use std::sync::OnceLock;

pub mod account;
pub mod crash;
pub mod links;
#[cfg(all(
    feature = "notify",
    not(any(target_os = "android", target_os = "ios"))
))]
pub mod notify;
#[cfg(feature = "push")]
pub mod push;

/// What tells one app from another in the code they share.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct App {
    /// The app's name as people read it: "Binder".
    pub name: &'static str,
    /// Its key: "binder". It names the sign-in in the system's credential store, the client on
    /// the authorize page, the phone app's own address (`com.dwarsbit.binder:/callback`) and
    /// the variable for another server (`BINDER_SERVER`).
    pub key: &'static str,
    /// Its version, `env!("CARGO_PKG_VERSION")` in the app, for the server's logs.
    pub version: &'static str,
    /// Paths of the API that take longer than half a minute, with the seconds to wait for each.
    pub slow: &'static [(&'static str, u64)],
    /// Whether `open_in_browser` also opens an item in Zotero (`zotero://select/…`).
    pub zotero: bool,
}

static APP: OnceLock<App> = OnceLock::new();

/// Says which app this is. The first call counts; the app makes it before anything else.
pub fn start(app: App) {
    let _ = APP.set(app);
}

/// The app that runs. In this crate's own tests, an app that stands for any of them.
pub(crate) fn app() -> &'static App {
    #[cfg(test)]
    start(App {
        name: "Binder",
        key: "binder",
        version: "0.0.0",
        slow: &[],
        zotero: false,
    });
    APP.get()
        .expect("scholarkit_tauri::start comes before anything else")
}
