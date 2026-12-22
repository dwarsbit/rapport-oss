//! Addresses Rapport opens outside itself: web pages in the browser, such
//! as the account page or a course's site.

/// Whether an address may be opened: a web page. Anything else, such as a
/// file path or a script, stays closed.
pub fn openable(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    if url.chars().any(char::is_control) {
        return false;
    }
    ["https://", "http://"]
        .iter()
        .any(|scheme| lower.starts_with(scheme) && lower.len() > scheme.len())
}

/// Opens a web page in the browser.
#[tauri::command]
pub fn open_in_browser(app: tauri::AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    if !openable(&url) {
        return Err("Only web addresses open from Rapport.".into());
    }
    app.opener()
        .open_url(url.trim(), None::<&str>)
        .map_err(|e| format!("The link couldn't be opened: {e}"))
}

#[cfg(test)]
mod tests {
    use super::openable;

    #[test]
    fn opens_web_pages_only() {
        assert!(openable("https://account.scholarkit.app/account"));
        assert!(openable("http://example.org/page"));
        assert!(!openable("https://"));
        assert!(!openable("file:///etc/passwd"));
        assert!(!openable("javascript:alert(1)"));
        assert!(!openable("zotero://select/library/items/ABCD2345"));
        assert!(!openable("https://example.org/\nrm"));
    }
}
