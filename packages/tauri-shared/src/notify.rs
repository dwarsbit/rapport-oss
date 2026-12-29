//! A notification of the computer's own, for what arrives in the account's notifications while
//! the app's window is in the background (packages/account-menu/src/notifications.ts). The
//! desktop apps only: a phone gets a push from the server instead (`push`).

use tauri_plugin_notification::NotificationExt;

/// The longest title and text a notification gets: the system cuts them shorter anyway.
const MAX_TITLE: usize = 120;
const MAX_BODY: usize = 240;

/// A text cut to `max` characters, with an ellipsis when it was longer.
fn cut(text: &str, max: usize) -> String {
    let text = text.trim();
    if text.chars().count() <= max {
        return text.to_string();
    }
    let mut short: String = text.chars().take(max - 1).collect();
    short.push('…');
    short
}

/// The plugin that shows them; the app adds it when it starts.
pub fn plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri_plugin_notification::init()
}

/// Shows a notification with a title and, when there is one, a line of text.
#[tauri::command]
pub fn system_notify(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    if title.trim().is_empty() {
        return Err("A notification needs a title.".into());
    }
    let mut notification = app.notification().builder().title(cut(&title, MAX_TITLE));
    if !body.trim().is_empty() {
        notification = notification.body(cut(&body, MAX_BODY));
    }
    notification
        .show()
        .map_err(|e| format!("The notification couldn't be shown: {e}"))
}

#[cfg(test)]
mod tests {
    use super::cut;

    #[test]
    fn cuts_long_texts_by_characters() {
        assert_eq!(cut("  Short  ", 10), "Short");
        assert_eq!(cut("Ünïcödé text", 5), "Ünïc…");
    }
}
