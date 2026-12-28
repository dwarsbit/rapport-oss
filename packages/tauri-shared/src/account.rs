//! The Scholarkit account: each app signs in to the Scholarkit server
//! (api.scholarkit.app) with the same account.
//!
//! Sign-in follows RFC 8252: the app listens on a random loopback port,
//! opens the server's /desktop/authorize page in the browser with a
//! PKCE challenge (RFC 7636, S256), and the server sends the browser
//! back to the loopback address with a one-time code. The app trades
//! the code and its verifier for a bearer token, which lives in the
//! system's credential store and never reaches the window: the window
//! asks for the server through `server_request`, which adds the token.
//! Signing out revokes the token on the server.
//!
//! The server can't tell the apps apart except by `client=<key>` on the
//! authorize page, which names the app there. What differs per app comes
//! from `crate::app()`: its name, its key and the requests that take long.
//! The sign-in began as the Polemic editor's.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use base64::Engine;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::app;

pub const DEFAULT_SERVER: &str = "https://api.scholarkit.app";

/// Long enough to create an account and confirm the email address on the way.
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(15 * 60);
const HTTP_TIMEOUT: Duration = Duration::from_secs(30);
const CALLBACK_PATH: &str = "/callback";

/// The signed-in user (`GET /api/me`).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AccountUser {
    pub id: String,
    pub name: String,
    pub email: String,
}

#[derive(Deserialize)]
struct TokenResponse {
    token: String,
    user: AccountUser,
}

#[derive(Deserialize)]
struct ErrorResponse {
    message: String,
}

/// What the credential store holds: the token and the server it is for.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Credential {
    server: String,
    token: String,
}

/// Where the credential is kept. Tests use one in memory.
pub trait Store {
    fn get(&self) -> Result<Option<String>, String>;
    fn set(&self, value: &str) -> Result<(), String>;
    fn delete(&self) -> Result<(), String>;
}

/// The system's credential store, under the app's key as the service. On Android, the
/// app's preferences, encrypted by the Keystore (see `mobile`).
pub struct OsStore;

#[cfg(not(target_os = "android"))]
impl OsStore {
    fn entry(&self) -> Result<keyring::Entry, String> {
        keyring::Entry::new(app().key, "account").map_err(|e| e.to_string())
    }
}

#[cfg(not(target_os = "android"))]
impl Store for OsStore {
    fn get(&self) -> Result<Option<String>, String> {
        match self.entry()?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    fn set(&self, value: &str) -> Result<(), String> {
        self.entry()?.set_password(value).map_err(|e| e.to_string())
    }

    fn delete(&self) -> Result<(), String> {
        match self.entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

/// The running sign-in's cancel flag; a new sign-in cancels the old one.
static PENDING: Mutex<Option<Arc<AtomicBool>>> = Mutex::new(None);

/// A server URL: without trailing slashes; https, or plain http for
/// this computer (a server under development).
pub fn normalize_server(input: &str) -> Result<String, String> {
    let trimmed = input.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(DEFAULT_SERVER.into());
    }
    let url =
        url::Url::parse(trimmed).map_err(|_| "The server URL is not a valid URL".to_string())?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    let scheme_ok = url.scheme() == "https" || (url.scheme() == "http" && local);
    if !scheme_ok
        || url.host_str().is_none()
        || url.query().is_some()
        || url.fragment().is_some()
        || !url.username().is_empty()
        || url.path() != "/"
    {
        return Err("The server URL should look like https://scholarkit.example.org".into());
    }
    Ok(trimmed.to_string())
}

/// The server the app talks to: `<KEY>_SERVER` when set (`BINDER_SERVER`),
/// for a self-hosted server or one under development.
pub fn server() -> Result<String, String> {
    let name = format!("{}_SERVER", app().key.to_ascii_uppercase());
    normalize_server(&std::env::var(name).unwrap_or_default())
}

/// A client for the server, named after the app and its version.
pub fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(HTTP_TIMEOUT)
        .user_agent(format!("{}/{}", app().name, app().version))
        .build()
        .map_err(|e| e.to_string())
}

fn random_token(bytes: usize) -> Result<String, String> {
    let mut buf = vec![0u8; bytes];
    getrandom::fill(&mut buf).map_err(|e| format!("no randomness available: {e}"))?;
    Ok(URL_SAFE_NO_PAD.encode(buf))
}

/// RFC 7636 S256 challenge for a verifier.
pub fn code_challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

/// The browser page that starts the sign-in. `create` opens it on the
/// sign-up form (OpenID Connect's prompt=create).
pub fn authorize_url(
    server: &str,
    challenge: &str,
    redirect_uri: &str,
    state: &str,
    create: bool,
) -> String {
    let mut query = url::form_urlencoded::Serializer::new(String::new());
    query
        .append_pair("code_challenge", challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("redirect_uri", redirect_uri)
        .append_pair("state", state)
        .append_pair("client", app().key);
    if create {
        query.append_pair("prompt", "create");
    }
    format!("{server}/desktop/authorize?{}", query.finish())
}

/// The computer's name, shown on the account page next to the session.
fn device_name() -> Option<String> {
    #[cfg(unix)]
    let name = {
        let mut buf = [0u8; 256];
        // SAFETY: the buffer is valid for its length; gethostname writes at most that much.
        let rc = unsafe { libc::gethostname(buf.as_mut_ptr().cast(), buf.len()) };
        if rc != 0 {
            return None;
        }
        let end = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
        String::from_utf8_lossy(&buf[..end]).trim().to_string()
    };
    #[cfg(windows)]
    let name = std::env::var("COMPUTERNAME").unwrap_or_default();
    if name.is_empty() {
        return None;
    }
    let short: String = name.chars().take(80).collect();
    Some(format!("{short}, {}", app().name))
}

/// What the browser brought back to the loopback address.
#[derive(Debug, PartialEq)]
enum Callback {
    Code(String),
    Denied,
    /// Not the callback (a favicon request) or not ours (wrong state).
    Ignore,
}

/// Reads one request line ("GET /callback?code=…&state=… HTTP/1.1").
// The loopback sign-in below is for the desktop; phones come back through their own address.
#[cfg_attr(mobile, allow(dead_code))]
fn parse_callback(request_line: &str, state: &str) -> Callback {
    let mut parts = request_line.split(' ');
    let (Some("GET"), Some(target)) = (parts.next(), parts.next()) else {
        return Callback::Ignore;
    };
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    parse_query(path, query, state)
}

/// The callback's path and query: the code, when the state is ours.
fn parse_query(path: &str, query: &str, state: &str) -> Callback {
    if path != CALLBACK_PATH {
        return Callback::Ignore;
    }
    let mut code = None;
    let mut got_state = None;
    let mut error = None;
    for (key, value) in url::form_urlencoded::parse(query.as_bytes()) {
        match &*key {
            "code" => code = Some(value.into_owned()),
            "state" => got_state = Some(value.into_owned()),
            "error" => error = Some(value.into_owned()),
            _ => {}
        }
    }
    if got_state.as_deref() != Some(state) {
        return Callback::Ignore;
    }
    match (code, error) {
        (_, Some(_)) => Callback::Denied,
        (Some(code), None) if !code.is_empty() => Callback::Code(code),
        _ => Callback::Ignore,
    }
}

#[cfg_attr(mobile, allow(dead_code))]
fn page(title: &str, text: &str) -> String {
    format!(
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>{title}</title>\
         <meta name=\"viewport\" content=\"width=device-width\">\
         <style>body{{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;\
         color:#222;background:#fafafa}}@media(prefers-color-scheme:dark){{body{{color:#eee;background:#18181b}}}}\
         main{{max-width:28rem;padding:1rem;text-align:center}}h1{{font-size:1.25rem}}</style></head>\
         <body><main><h1>{title}</h1><p>{text}</p></main></body></html>"
    )
}

#[cfg_attr(mobile, allow(dead_code))]
fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\
         Cache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

/// The first line of an HTTP request, read with a size and time limit.
#[cfg_attr(mobile, allow(dead_code))]
fn read_request_line(stream: &mut TcpStream) -> Option<String> {
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let mut buf = Vec::new();
    let mut chunk = [0u8; 1024];
    while !buf.windows(4).any(|w| w == b"\r\n\r\n") && buf.len() < 16 * 1024 {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => buf.extend_from_slice(&chunk[..n]),
            Err(_) => return None,
        }
    }
    let text = String::from_utf8_lossy(&buf);
    text.lines().next().map(str::to_string)
}

/// Serves the loopback address until the browser brings the code back,
/// the user cancels, or time runs out.
#[cfg_attr(mobile, allow(dead_code))]
fn wait_for_code(
    listener: &TcpListener,
    state: &str,
    cancel: &AtomicBool,
    deadline: Instant,
) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err("Sign-in cancelled".into());
        }
        if Instant::now() > deadline {
            return Err("Sign-in timed out. Try again.".into());
        }
        let mut stream = match listener.accept() {
            Ok((stream, _)) => stream,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(100));
                continue;
            }
            Err(e) => return Err(e.to_string()),
        };
        let _ = stream.set_nonblocking(false);
        let Some(line) = read_request_line(&mut stream) else {
            continue;
        };
        match parse_callback(&line, state) {
            Callback::Code(code) => {
                respond(
                    &mut stream,
                    "200 OK",
                    &page(
                        "You're signed in",
                        &format!("Return to {}. You can close this tab.", app().name),
                    ),
                );
                return Ok(code);
            }
            Callback::Denied => {
                respond(
                    &mut stream,
                    "200 OK",
                    &page(
                        "Sign-in cancelled",
                        &format!("{} was not signed in. You can close this tab.", app().name),
                    ),
                );
                return Err("Sign-in cancelled in the browser".into());
            }
            Callback::Ignore => respond(&mut stream, "404 Not Found", &page("Not found", "")),
        }
    }
}

/// What the server said went wrong, or its status when it didn't say.
pub async fn error_message(response: reqwest::Response) -> String {
    let status = response.status();
    match response.json::<ErrorResponse>().await {
        Ok(body) => body.message,
        Err(_) => format!("The server answered {status}"),
    }
}

/// The whole sign-in against `server`: `open` shows the authorize page
/// in the browser. Returns the signed-in user.
#[cfg_attr(mobile, allow(dead_code))]
pub async fn sign_in_with(
    server: &str,
    store: &impl Store,
    create: bool,
    cancel: Arc<AtomicBool>,
    open: impl FnOnce(&str) -> Result<(), String>,
) -> Result<AccountUser, String> {
    let verifier = random_token(32)?;
    let state = random_token(16)?;
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| format!("could not listen for the browser: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect_uri = format!("http://127.0.0.1:{port}{CALLBACK_PATH}");

    open(&authorize_url(
        server,
        &code_challenge(&verifier),
        &redirect_uri,
        &state,
        create,
    ))?;

    let deadline = Instant::now() + SIGN_IN_TIMEOUT;
    let wait_state = state.clone();
    let code = tauri::async_runtime::spawn_blocking(move || {
        wait_for_code(&listener, &wait_state, &cancel, deadline)
    })
    .await
    .map_err(|e| e.to_string())??;

    exchange(server, store, &code, &verifier, &redirect_uri).await
}

/// Trades the one-time code for a token, and keeps the token in `store`.
async fn exchange(
    server: &str,
    store: &impl Store,
    code: &str,
    verifier: &str,
    redirect_uri: &str,
) -> Result<AccountUser, String> {
    let mut body =
        serde_json::json!({ "code": code, "codeVerifier": verifier, "redirectUri": redirect_uri });
    if let Some(name) = device_name() {
        body["deviceName"] = name.into();
    }
    let response = client()?
        .post(format!("{server}/api/desktop/token"))
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Could not reach {server}: {e}"))?;
    if !response.status().is_success() {
        return Err(error_message(response).await);
    }
    let token: TokenResponse = response
        .json()
        .await
        .map_err(|e| format!("Unexpected answer from the server: {e}"))?;

    let credential = Credential {
        server: server.to_string(),
        token: token.token,
    };
    let json = serde_json::to_string(&credential).map_err(|e| e.to_string())?;
    if let Err(e) = store.set(&json) {
        // Without a credential store the token has nowhere safe to go.
        let _ = revoke(&credential).await;
        return Err(format!(
            "Could not save the sign-in in the system's credential store: {e}"
        ));
    }
    Ok(token.user)
}

fn load(store: &impl Store) -> Option<Credential> {
    store
        .get()
        .ok()
        .flatten()
        .and_then(|json| serde_json::from_str(&json).ok())
}

/// The stored token for `server`; None when signed out or signed in
/// to another server.
pub fn token_with(server: &str, store: &impl Store) -> Option<String> {
    load(store)
        .filter(|credential| credential.server == server)
        .map(|credential| credential.token)
}

async fn revoke(credential: &Credential) -> Result<(), String> {
    client()?
        .delete(format!("{}/api/desktop/session", credential.server))
        .bearer_auth(&credential.token)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Revokes the token (best effort: offline, it just expires) and forgets it.
pub async fn sign_out_with(store: &impl Store) -> Result<(), String> {
    if let Some(credential) = load(store) {
        let _ = revoke(&credential).await;
    }
    store.delete()
}

/// The server's answer to one request, for the window.
#[derive(Serialize, Debug, PartialEq)]
pub struct Answer {
    pub status: u16,
    pub body: String,
}

/// Whether `path` names something under the server's `/api/`, read the way the request
/// reads it: the address is parsed first, so dots count however they are written.
fn stays_in_api(path: &str) -> bool {
    if !path.starts_with("/api/") || path.contains("..") || path.contains('\\') {
        return false;
    }
    let Ok(url) = url::Url::parse(&format!("https://server.invalid{path}")) else {
        return false;
    };
    url.host_str() == Some("server.invalid")
        && url.port().is_none()
        && url.username().is_empty()
        && url.path().starts_with("/api/")
}

/// Only the API is reachable through `server_request`, and only with
/// the methods the apps use.
pub fn check_request(method: &str, path: &str) -> Result<reqwest::Method, String> {
    if !stays_in_api(path) {
        return Err("only the server's API can be asked".into());
    }
    match method {
        "GET" => Ok(reqwest::Method::GET),
        "POST" => Ok(reqwest::Method::POST),
        "PUT" => Ok(reqwest::Method::PUT),
        "PATCH" => Ok(reqwest::Method::PATCH),
        "DELETE" => Ok(reqwest::Method::DELETE),
        _ => Err("unsupported method".into()),
    }
}

/// Which new features to show: the one question an app also asks signed out, without a token.
const FEATURES_PATH: &str = "/api/features";

/// One request to `server`'s API with the stored token. A 401 means
/// the token is no longer good, and forgets it.
pub async fn request_with(
    server: &str,
    store: &impl Store,
    method: &str,
    path: &str,
    json: Option<String>,
    bytes: Option<String>,
) -> Result<Answer, String> {
    let method = check_request(method, path)?;
    let token = token_with(server, store);
    if token.is_none() && path != FEATURES_PATH {
        return Ok(Answer {
            status: 401,
            body: String::new(),
        });
    }
    let mut request = client()?.request(method, format!("{server}{path}"));
    if let Some(token) = &token {
        request = request.bearer_auth(token);
    }
    if let Some((_, seconds)) = app().slow.iter().find(|(slow, _)| *slow == path) {
        request = request.timeout(Duration::from_secs(*seconds));
    }
    if let Some(json) = json {
        request = request
            .header("content-type", "application/json")
            .body(json);
    } else if let Some(bytes) = bytes {
        let decoded = STANDARD
            .decode(bytes)
            .map_err(|_| "the request body is not base64".to_string())?;
        request = request
            .header("content-type", "application/octet-stream")
            .body(decoded);
    }
    let response = request.send().await.map_err(|e| {
        if e.is_timeout() {
            "The server took too long to answer.".to_string()
        } else {
            "The server can't be reached. Check your connection.".to_string()
        }
    })?;
    let status = response.status().as_u16();
    if status == 401 && path != "/api/desktop/session" {
        let _ = store.delete();
    }
    let body = response.text().await.map_err(|e| e.to_string())?;
    Ok(Answer { status, body })
}

/// Forgets the stored token, as after a 401.
pub fn forget_token() -> Result<(), String> {
    OsStore.delete()
}

/// Whether a token is stored for the server, without asking the server.
#[tauri::command]
pub fn account_signed_in() -> Result<bool, String> {
    Ok(token_with(&server()?, &OsStore).is_some())
}

/// The server's address, for links to the account page.
#[tauri::command]
pub fn account_server() -> Result<String, String> {
    server()
}

#[tauri::command]
pub async fn account_sign_in(app: tauri::AppHandle, create: bool) -> Result<AccountUser, String> {
    use tauri_plugin_opener::OpenerExt;
    let cancel = Arc::new(AtomicBool::new(false));
    if let Some(previous) = PENDING.lock().unwrap().replace(cancel.clone()) {
        previous.store(true, Ordering::Relaxed);
    }
    let open = |url: &str| {
        app.opener()
            .open_url(url, None::<&str>)
            .map_err(|e| format!("Could not open the browser: {e}"))
    };
    #[cfg(desktop)]
    let result = sign_in_with(&server()?, &OsStore, create, cancel.clone(), open).await;
    #[cfg(mobile)]
    let result = mobile::sign_in(&server()?, &OsStore, create, cancel.clone(), open).await;
    let mut pending = PENDING.lock().unwrap();
    if pending.as_ref().is_some_and(|p| Arc::ptr_eq(p, &cancel)) {
        *pending = None;
    }
    result
}

#[tauri::command]
pub fn account_cancel_sign_in() {
    if let Some(pending) = PENDING.lock().unwrap().take() {
        pending.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub async fn account_sign_out() -> Result<(), String> {
    sign_out_with(&OsStore).await
}

#[tauri::command]
pub async fn server_request(
    method: String,
    path: String,
    json: Option<String>,
    bytes: Option<String>,
) -> Result<Answer, String> {
    request_with(&server()?, &OsStore, &method, &path, json, bytes).await
}

/// The phone app. A phone can't keep a loopback address open while the browser is in front, so
/// the server sends the browser back to the app's own address instead (RFC 8252, section 7.1),
/// which the system hands to the app. PKCE keeps a code another app catches useless to it.
#[cfg(mobile)]
pub mod mobile {
    use super::*;
    use std::sync::mpsc;
    use tauri::Manager;

    /// Where the server sends the browser back to: the app's own scheme, its id reversed
    /// (`com.dwarsbit.binder:/callback`).
    pub fn redirect_uri() -> String {
        format!("com.dwarsbit.{}:{CALLBACK_PATH}", app().key)
    }

    /// The running sign-in's state and where to hand the address the app was opened with.
    static WAITING: Mutex<Option<(String, mpsc::Sender<Callback>)>> = Mutex::new(None);

    /// The app's own data folder, where the Android sign-in was a file.
    #[cfg(target_os = "android")]
    static DATA_DIR: Mutex<Option<std::path::PathBuf>> = Mutex::new(None);

    /// Hands the addresses the app is opened with to a sign-in that waits for one.
    pub fn install(app: &tauri::AppHandle) {
        use tauri_plugin_deep_link::DeepLinkExt;
        #[cfg(target_os = "android")]
        if let Ok(dir) = app.path().app_data_dir() {
            *DATA_DIR.lock().unwrap() = Some(dir);
        }
        #[cfg(not(target_os = "android"))]
        let _ = app.path();
        app.deep_link().on_open_url(|event| {
            for url in event.urls() {
                deliver(&url);
            }
        });
    }

    /// One address the app was opened with: the callback, when a sign-in waits with its state.
    pub(crate) fn deliver(url: &url::Url) {
        let waiting = WAITING.lock().unwrap();
        let Some((state, sender)) = waiting.as_ref() else {
            return;
        };
        if format!("{}:{}", url.scheme(), url.path()) != redirect_uri() {
            return;
        }
        let callback = parse_query(url.path(), url.query().unwrap_or(""), state);
        if callback != Callback::Ignore {
            let _ = sender.send(callback);
        }
    }

    pub async fn sign_in(
        server: &str,
        store: &impl Store,
        create: bool,
        cancel: Arc<AtomicBool>,
        open: impl FnOnce(&str) -> Result<(), String>,
    ) -> Result<AccountUser, String> {
        let verifier = random_token(32)?;
        let state = random_token(16)?;
        let redirect_uri = redirect_uri();
        let (sender, receiver) = mpsc::channel();
        *WAITING.lock().unwrap() = Some((state.clone(), sender));
        let result = async {
            open(&authorize_url(
                server,
                &code_challenge(&verifier),
                &redirect_uri,
                &state,
                create,
            ))?;
            let deadline = Instant::now() + SIGN_IN_TIMEOUT;
            let code = tauri::async_runtime::spawn_blocking(move || loop {
                if cancel.load(Ordering::Relaxed) {
                    return Err("Sign-in cancelled".to_string());
                }
                if Instant::now() > deadline {
                    return Err("Sign-in timed out. Try again.".to_string());
                }
                match receiver.recv_timeout(Duration::from_millis(250)) {
                    Ok(Callback::Code(code)) => return Ok(code),
                    Ok(Callback::Denied) => {
                        return Err("Sign-in cancelled in the browser".to_string())
                    }
                    Ok(Callback::Ignore) | Err(mpsc::RecvTimeoutError::Timeout) => {}
                    Err(mpsc::RecvTimeoutError::Disconnected) => {
                        return Err("Sign-in cancelled".to_string())
                    }
                }
            })
            .await
            .map_err(|e| e.to_string())??;
            exchange(server, store, &code, &verifier, &redirect_uri).await
        }
        .await;
        *WAITING.lock().unwrap() = None;
        result
    }

    /// Before 2026-12 the sign-in was a plain file in the app's own data folder.
    #[cfg(target_os = "android")]
    fn old_credential_file() -> Option<std::path::PathBuf> {
        let dir = DATA_DIR.lock().unwrap();
        dir.as_ref().map(|dir| dir.join("account.json"))
    }

    /// The sign-in on Android: in the app's own preferences, encrypted with a key that never
    /// leaves the Android Keystore, so a copy of the app's folder can't be used anywhere else.
    #[cfg(target_os = "android")]
    fn entry() -> Result<keyring_core::Entry, String> {
        use android_native_keyring_store::by_store::Store as Keystore;
        use keyring_core::{api::CredentialStoreApi, Error};
        let config = std::collections::HashMap::from([("name", "account")]);
        let store = match Keystore::new_with_configuration(&config) {
            // The preferences are there and their key isn't, as after a move to another phone:
            // start again, signed out.
            Err(Error::BadStoreFormat(_)) => {
                Keystore::delete(&config).and_then(|_| Keystore::new_with_configuration(&config))
            }
            opened => opened,
        };
        store
            .and_then(|store| store.build(app().key, "account", None))
            .map_err(|e| e.to_string())
    }

    #[cfg(target_os = "android")]
    impl Store for OsStore {
        fn get(&self) -> Result<Option<String>, String> {
            match entry()?.get_password() {
                Ok(value) => return Ok(Some(value)),
                Err(keyring_core::Error::NoEntry) => {}
                Err(e) => return Err(e.to_string()),
            }
            let Some(value) =
                old_credential_file().and_then(|file| std::fs::read_to_string(file).ok())
            else {
                return Ok(None);
            };
            // Signed in before the update: moved once. When that fails the file stays, and so
            // does the sign-in.
            let _ = self.set(&value);
            Ok(Some(value))
        }

        fn set(&self, value: &str) -> Result<(), String> {
            entry()?.set_password(value).map_err(|e| e.to_string())?;
            remove_old_file()
        }

        fn delete(&self) -> Result<(), String> {
            remove_old_file()?;
            match entry()?.delete_credential() {
                Ok(()) | Err(keyring_core::Error::NoEntry) => Ok(()),
                Err(e) => Err(e.to_string()),
            }
        }
    }

    #[cfg(target_os = "android")]
    fn remove_old_file() -> Result<(), String> {
        match old_credential_file().map(std::fs::remove_file) {
            Some(Err(e)) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[derive(Default)]
    struct MemoryStore(RefCell<Option<String>>);

    impl Store for MemoryStore {
        fn get(&self) -> Result<Option<String>, String> {
            Ok(self.0.borrow().clone())
        }
        fn set(&self, value: &str) -> Result<(), String> {
            *self.0.borrow_mut() = Some(value.to_string());
            Ok(())
        }
        fn delete(&self) -> Result<(), String> {
            *self.0.borrow_mut() = None;
            Ok(())
        }
    }

    #[test]
    fn makes_the_s256_challenge_of_rfc_7636() {
        // The example of RFC 7636, appendix B.
        assert_eq!(
            code_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
    }

    #[test]
    fn builds_the_authorize_page_address() {
        let url = authorize_url(
            "https://api.scholarkit.app",
            "abc",
            "http://127.0.0.1:5000/callback",
            "state123",
            true,
        );
        assert_eq!(
            url,
            "https://api.scholarkit.app/desktop/authorize?code_challenge=abc&code_challenge_method=S256\
             &redirect_uri=http%3A%2F%2F127.0.0.1%3A5000%2Fcallback&state=state123&client=binder&prompt=create"
        );
    }

    #[test]
    fn reads_the_callback_only_with_its_own_state() {
        let line = |target: &str| format!("GET {target} HTTP/1.1");
        assert_eq!(
            parse_callback(&line("/callback?code=c1&state=s1"), "s1"),
            Callback::Code("c1".into())
        );
        assert_eq!(
            parse_callback(&line("/callback?code=c1&state=other"), "s1"),
            Callback::Ignore
        );
        assert_eq!(
            parse_callback(&line("/callback?error=access_denied&state=s1"), "s1"),
            Callback::Denied
        );
        assert_eq!(
            parse_callback(&line("/favicon.ico"), "s1"),
            Callback::Ignore
        );
        assert_eq!(
            parse_callback("POST /callback?code=c1&state=s1 HTTP/1.1", "s1"),
            Callback::Ignore
        );
    }

    #[test]
    fn takes_https_servers_and_this_computer() {
        assert_eq!(normalize_server("").unwrap(), DEFAULT_SERVER);
        assert_eq!(
            normalize_server(" https://scholarkit.example.org/ ").unwrap(),
            "https://scholarkit.example.org"
        );
        assert_eq!(
            normalize_server("http://localhost:4000").unwrap(),
            "http://localhost:4000"
        );
        assert!(normalize_server("http://scholarkit.example.org").is_err());
        assert!(normalize_server("https://user@scholarkit.example.org").is_err());
        assert!(normalize_server("https://scholarkit.example.org/path").is_err());
        assert!(normalize_server("ftp://scholarkit.example.org").is_err());
    }

    #[test]
    fn asks_only_the_api() {
        assert!(check_request("GET", "/api/me").is_ok());
        assert!(check_request("POST", "/api/projects/abc/document/update").is_ok());
        assert!(check_request("GET", "/account").is_err());
        assert!(check_request("GET", "/api/../account").is_err());
        // Dots count however they are written.
        for path in [
            "/api/%2e%2e/account",
            "/api/%2E%2E/account",
            "/api/.%2e/account",
            "/api/%2e./account",
            "/api/x/%2e%2e/%2e%2e/account",
            "/api/%2e%2e",
            "/api/\t../account",
            "/api\\..\\account",
        ] {
            assert!(check_request("GET", path).is_err(), "{path}");
        }
        assert!(check_request("GET", "/api/files/a%20b.pdf?name=a.b").is_ok());
        assert!(check_request("PUT", "/api/projects/abc/learners/u1/grade").is_ok());
        assert!(check_request("TRACE", "/api/me").is_err());
        assert!(check_request("GET", "https://evil.example/api/me").is_err());
    }

    #[test]
    fn keeps_a_token_for_its_own_server_only() {
        let store = MemoryStore::default();
        assert_eq!(token_with("https://a.example", &store), None);
        store
            .set(r#"{"server":"https://a.example","token":"t1"}"#)
            .unwrap();
        assert_eq!(token_with("https://a.example", &store), Some("t1".into()));
        assert_eq!(token_with("https://b.example", &store), None);
    }

    #[test]
    fn answers_401_without_a_token_and_without_asking_the_server() {
        let store = MemoryStore::default();
        let answer = tauri::async_runtime::block_on(request_with(
            "https://a.example",
            &store,
            "GET",
            "/api/me",
            None,
            None,
        ))
        .unwrap();
        assert_eq!(answer.status, 401);
    }

    #[test]
    fn asks_for_the_features_without_a_token_too() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let server = format!("http://{}", listener.local_addr().unwrap());
        let asked = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut head = [0; 2048];
            let read = stream.read(&mut head).unwrap();
            let body = r#"{"shown":["chart"]}"#;
            write!(
                stream,
                "HTTP/1.1 200 OK\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
            String::from_utf8_lossy(&head[..read]).to_lowercase()
        });
        let answer = tauri::async_runtime::block_on(request_with(
            &server,
            &MemoryStore::default(),
            "GET",
            FEATURES_PATH,
            None,
            None,
        ))
        .unwrap();
        assert_eq!(answer.status, 200);
        assert_eq!(answer.body, r#"{"shown":["chart"]}"#);
        let asked = asked.join().unwrap();
        assert!(asked.starts_with("get /api/features http/1.1"));
        assert!(!asked.contains("authorization"));
    }
}
