//! Addresses an app opens outside itself: web pages in the browser and, in an app that says so,
//! items in Zotero by their `zotero://select/…` links.

use crate::app;

/// Whether an address may be opened: a web page, or with `zotero` an item in Zotero. Anything
/// else, such as a file path or a script, stays closed.
fn allowed(url: &str, zotero: bool) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    if url.chars().any(char::is_control) {
        return false;
    }
    let web = ["https://", "http://"]
        .iter()
        .any(|scheme| lower.starts_with(scheme) && lower.len() > scheme.len());
    web || (zotero && lower.starts_with("zotero://select/"))
}

/// Whether this app may open an address.
pub fn openable(url: &str) -> bool {
    allowed(url, app().zotero)
}

/// Opens a web page in the browser, or an item in Zotero where the app opens those.
#[tauri::command]
pub fn open_in_browser(app: tauri::AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let this = crate::app();
    if !openable(&url) {
        return Err(if this.zotero {
            format!(
                "Only web addresses and Zotero links open from {}.",
                this.name
            )
        } else {
            format!("Only web addresses open from {}.", this.name)
        });
    }
    app.opener()
        .open_url(url.trim(), None::<&str>)
        .map_err(|e| format!("The link couldn't be opened: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_web_pages_only() {
        assert!(allowed("https://account.scholarkit.app/account", false));
        assert!(allowed("https://doi.org/10.1000/x", false));
        assert!(allowed(" http://example.org/a ", false));
        assert!(!allowed("zotero://select/library/items/ABCD2345", false));
    }

    #[test]
    fn opens_zotero_items_where_the_app_says_so() {
        assert!(allowed("https://doi.org/10.1000/x", true));
        assert!(allowed("zotero://select/library/items/ABCD2345", true));
        assert!(allowed("zotero://select/groups/42/items/X1", true));
        assert!(!allowed("zotero://attachment/1", true));
    }

    #[test]
    fn leaves_everything_else_closed() {
        for zotero in [false, true] {
            assert!(!allowed("file:///etc/passwd", zotero));
            assert!(!allowed("javascript:alert(1)", zotero));
            assert!(!allowed("https://", zotero));
            assert!(!allowed("", zotero));
            assert!(!allowed("https://example.org/\n", zotero));
        }
    }
}
