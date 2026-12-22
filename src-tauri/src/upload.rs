//! Sending recordings from the phone: the audio streams from its file to the API, without the
//! web view holding it, and the page hears how far it got.
//!
//! Recordings made with the recorder are in its folder (`recordings/<id>/`, recorder/). Files
//! brought in from the phone's Files are copied into `imports/<id>/` in the app's data folder,
//! a piece at a time, so they wait on the phone like a recording until they are sent.

use std::path::{Component, Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use futures_util::stream;
use serde::{Deserialize, Serialize};
use tauri::ipc::{Channel, InvokeBody, Request};
use tauri::Manager;
use tokio::io::AsyncReadExt;

use crate::account::{self, Answer, OsStore};

/// The pieces a file is read and sent in.
const CHUNK: usize = 256 * 1024;
/// How long the server may go silent before the upload is given up, to be tried again.
const READ_TIMEOUT: Duration = Duration::from_secs(120);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(20);

/// A folder of one recording: a UUID, as the recorder and imports name them.
fn is_id(name: &str) -> bool {
    name.len() == 36
        && name.chars().enumerate().all(|(i, c)| match i {
            8 | 13 | 18 | 23 => c == '-',
            _ => c.is_ascii_hexdigit(),
        })
}

/// Only a file of a recording on this phone can be sent: `<…>/recordings/<id>/<file>` or
/// `<…>/imports/<id>/<file>`, never another of the app's files.
pub fn recording_file(path: &str) -> Result<PathBuf, String> {
    let path = Path::new(path);
    if !path.is_absolute() || path.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("only a recording on this phone can be sent".into());
    }
    let id = path
        .parent()
        .and_then(Path::file_name)
        .and_then(|n| n.to_str());
    let folder = path
        .parent()
        .and_then(Path::parent)
        .and_then(Path::file_name)
        .and_then(|n| n.to_str());
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
    match (folder, id) {
        (Some("recordings" | "imports"), Some(id))
            if is_id(id) && !name.ends_with(".json") && !name.starts_with('.') =>
        {
            Ok(path.to_path_buf())
        }
        _ => Err("only a recording on this phone can be sent".into()),
    }
}

/// The types the API takes for a recording: `audio/…` and `video/…`.
fn audio_type(content_type: &str) -> Result<&str, String> {
    let lower = content_type.trim();
    let ok = lower.split_once('/').is_some_and(|(kind, sub)| {
        (kind == "audio" || kind == "video")
            && !sub.is_empty()
            && sub
                .chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || ".+-".contains(c))
    });
    if ok {
        Ok(lower)
    } else {
        Err("Rapport takes audio and video files.".into())
    }
}

/// How far an upload got.
#[derive(Clone, Serialize)]
pub struct Progress {
    sent: u64,
    total: u64,
}

/// Sends the audio of recording `id` (the server's) from `path`, telling `progress` along the
/// way. The answer is the server's, as `server_request` gives it.
#[tauri::command]
pub async fn upload_audio(
    id: String,
    path: String,
    content_type: String,
    progress: Channel<Progress>,
) -> Result<Answer, String> {
    let server = account::server()?;
    let file = recording_file(&path)?;
    let content_type = audio_type(&content_type)?.to_string();
    if id.is_empty()
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_".contains(c))
    {
        return Err("no such recording".into());
    }
    let Some(token) = account::token_with(&server, &OsStore) else {
        return Ok(Answer {
            status: 401,
            body: String::new(),
        });
    };
    let opened = tokio::fs::File::open(&file)
        .await
        .map_err(|_| "The recording isn't on this phone any more.".to_string())?;
    let total = opened.metadata().await.map_err(|e| e.to_string())?.len();
    let _ = progress.send(Progress { sent: 0, total });

    // Read a piece, tell how far it got, send it: the body streams as it is read.
    let body = stream::unfold(
        (opened, 0u64, 0u64, progress),
        move |(mut file, sent, told, progress)| async move {
            let mut buf = vec![0u8; CHUNK];
            match file.read(&mut buf).await {
                Ok(0) => None,
                Ok(n) => {
                    buf.truncate(n);
                    let sent = sent + n as u64;
                    // About every percent, so the page isn't asked to draw for each piece.
                    let told = if sent - told >= total / 100 || sent == total {
                        let _ = progress.send(Progress { sent, total });
                        sent
                    } else {
                        told
                    };
                    Some((Ok::<_, std::io::Error>(buf), (file, sent, told, progress)))
                }
                Err(e) => Some((Err(e), (file, sent, told, progress))),
            }
        },
    );

    let client = reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(READ_TIMEOUT)
        .user_agent(concat!("Rapport/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())?;
    let response = client
        .put(format!("{server}/api/rapport/recordings/{id}/audio"))
        .bearer_auth(&token)
        .header("content-type", content_type)
        .header("content-length", total)
        .body(reqwest::Body::wrap_stream(body))
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                "The server took too long to answer.".to_string()
            } else {
                "The server can't be reached. Check your connection.".to_string()
            }
        })?;
    let status = response.status().as_u16();
    if status == 401 {
        let _ = account::forget_token();
    }
    let body = response.text().await.map_err(|e| e.to_string())?;
    Ok(Answer { status, body })
}

/// A file brought in from the phone's Files, waiting to be sent.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Imported {
    pub id: String,
    pub name: String,
    /// When it was brought in, in milliseconds since 1970.
    pub added: u64,
    pub seconds: f64,
    #[serde(rename = "type")]
    pub content_type: String,
    pub file: String,
}

fn imports_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("imports"))
}

fn import_dir(app: &tauri::AppHandle, id: &str) -> Result<PathBuf, String> {
    if !is_id(id) {
        return Err("no such file".into());
    }
    Ok(imports_dir(app)?.join(id))
}

/// A file's name as it is kept: no folders, nothing hidden.
pub fn file_name(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("");
    let clean: String = base
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .trim_start_matches('.')
        .trim()
        .chars()
        .take(120)
        .collect();
    if clean.is_empty() || clean.ends_with(".json") {
        "recording".into()
    } else {
        clean
    }
}

/// One piece of a file from Files, in order: the body is the bytes, the headers say which file
/// (`x-import-id`, a UUID the page made), its name and whether it is the first piece.
#[tauri::command]
pub fn import_chunk(app: tauri::AppHandle, request: Request<'_>) -> Result<(), String> {
    use std::io::Write;
    let header = |key: &str| {
        request
            .headers()
            .get(key)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_string()
    };
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("send the file's bytes".into());
    };
    let dir = import_dir(&app, &header("x-import-id"))?;
    let first = header("x-import-first") == "1";
    if first {
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    let name = file_name(&urlish_decode(&header("x-import-name")));
    let mut file = std::fs::OpenOptions::new()
        .create(first)
        .append(true)
        .open(dir.join(name))
        .map_err(|_| "The file couldn't be kept on this phone.".to_string())?;
    file.write_all(bytes)
        .map_err(|_| "There's no room on this phone for the file.".to_string())
}

/// Headers carry ASCII: the page sends the name percent-encoded.
fn urlish_decode(text: &str) -> String {
    url::form_urlencoded::parse(format!("n={}", text.replace('+', "%2B")).as_bytes())
        .next()
        .map(|(_, v)| v.into_owned())
        .unwrap_or_default()
}

/// Ends bringing a file in: its name, length and type are kept next to it.
#[tauri::command]
pub fn import_finish(
    app: tauri::AppHandle,
    id: String,
    file: String,
    name: String,
    seconds: f64,
    content_type: String,
) -> Result<Imported, String> {
    let dir = import_dir(&app, &id)?;
    let file = file_name(&file);
    if !dir.join(&file).is_file() {
        return Err("The file couldn't be kept on this phone.".into());
    }
    let added = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let imported = Imported {
        id,
        name: name.trim().chars().take(200).collect(),
        added,
        seconds,
        content_type: audio_type(&content_type)
            .unwrap_or("audio/mpeg")
            .to_string(),
        file,
    };
    let json = serde_json::to_string(&imported).map_err(|e| e.to_string())?;
    std::fs::write(dir.join("import.json"), json).map_err(|e| e.to_string())?;
    Ok(imported)
}

/// A file from Files as the page lists it, with its whole path.
#[derive(Serialize)]
pub struct ImportedFile {
    #[serde(flatten)]
    imported: Imported,
    path: String,
    size: u64,
}

/// The files brought in that wait on this phone, oldest first.
#[tauri::command]
pub fn imports_list(app: tauri::AppHandle) -> Result<Vec<ImportedFile>, String> {
    let Ok(entries) = std::fs::read_dir(imports_dir(&app)?) else {
        return Ok(vec![]);
    };
    let mut found: Vec<ImportedFile> = entries
        .flatten()
        .filter_map(|entry| {
            let dir = entry.path();
            let text = std::fs::read_to_string(dir.join("import.json")).ok()?;
            let imported: Imported = serde_json::from_str(&text).ok()?;
            let path = dir.join(&imported.file);
            let size = std::fs::metadata(&path).ok()?.len();
            Some(ImportedFile {
                path: path.to_string_lossy().into_owned(),
                size,
                imported,
            })
        })
        .collect();
    found.sort_by_key(|file| file.imported.added);
    Ok(found)
}

/// Removes a file brought in, once it is sent or no longer wanted.
#[tauri::command]
pub fn import_remove(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let dir = import_dir(&app, &id)?;
    match std::fs::remove_dir_all(dir) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// A binder's id, as the server makes them.
fn is_project_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn is_hash(hash: &str) -> bool {
    hash.len() == 64
        && hash
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// The bytes of a recording kept in a binder, to listen to while checking: the window can't add
/// the account's token itself. Checked against their hash.
#[tauri::command]
pub async fn asset_read(project_id: String, hash: String) -> Result<tauri::ipc::Response, String> {
    use sha2::{Digest, Sha256};
    if !is_project_id(&project_id) || !is_hash(&hash) {
        return Err("not a file of a binder".into());
    }
    let server = account::server()?;
    let token = account::token_with(&server, &OsStore)
        .ok_or("Sign in to your Scholarkit account first.")?;
    let offline = || "The server can't be reached. Check your connection.".to_string();
    let response = reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(READ_TIMEOUT)
        .user_agent(concat!("Rapport/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())?
        .get(format!("{server}/api/projects/{project_id}/assets/{hash}"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|_| offline())?;
    if !response.status().is_success() {
        return Err(account::error_message(response).await);
    }
    let bytes = response.bytes().await.map_err(|_| offline())?;
    let digest: String = Sha256::digest(&bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    if digest != hash {
        return Err("The recording arrived damaged. Try again.".into());
    }
    Ok(tauri::ipc::Response::new(bytes.to_vec()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "0b6f1c2e-6c1d-4b8e-9a51-3f0d2a7c9e44";

    #[test]
    fn sends_only_the_files_of_recordings() {
        let ok = format!("/data/user/0/com.dwarsbit.rapport/files/recordings/{ID}/part-1.m4a");
        assert!(recording_file(&ok).is_ok());
        let import = format!("/var/mobile/Containers/Data/x/imports/{ID}/Lecture 4.mp3");
        assert!(recording_file(&import).is_ok());
        for bad in [
            format!("/data/files/recordings/{ID}/session.json"),
            format!("/data/files/recordings/{ID}/../credential"),
            "/data/files/recordings/not-an-id/part-1.m4a".to_string(),
            format!("/data/files/other/{ID}/part-1.m4a"),
            format!("recordings/{ID}/part-1.m4a"),
        ] {
            assert!(recording_file(&bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn reads_only_a_binder_file_by_its_hash() {
        assert!(is_hash(&"a".repeat(64)));
        assert!(!is_hash(&"A".repeat(64)));
        assert!(is_project_id("p_3Fz-9"));
        assert!(!is_project_id("../admin"));
    }

    #[test]
    fn takes_audio_and_video_types_only() {
        assert_eq!(audio_type("audio/mp4"), Ok("audio/mp4"));
        assert_eq!(audio_type("video/quicktime"), Ok("video/quicktime"));
        assert!(audio_type("text/plain").is_err());
        assert!(audio_type("audio/").is_err());
        assert!(audio_type("audio/mp4\r\nx: y").is_err());
    }

    #[test]
    fn keeps_a_file_name_without_folders() {
        assert_eq!(file_name("../../Lecture 4.mp3"), "Lecture 4.mp3");
        assert_eq!(file_name(".hidden.m4a"), "hidden.m4a");
        assert_eq!(file_name("import.json"), "recording");
        assert_eq!(file_name(""), "recording");
        assert_eq!(urlish_decode("Les%20%C3%A9t%C3%A9+1.m4a"), "Les été+1.m4a");
    }
}
