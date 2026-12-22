//! Rapport's recorder. The microphone is recorded by the phone itself, not the web view, so a
//! recording goes on with the screen locked or another app in front: on iOS with the audio
//! background mode (AVAudioRecorder), on Android in a foreground service of the microphone type
//! (MediaRecorder), with a notification that pauses, marks and stops.
//!
//! The commands live in the Kotlin and Swift plugins (`android/`, `ios/`); this crate only
//! registers them. Each recording is a folder of AAC (ADTS) parts and a JSON file in the app's
//! own data folder: ADTS needs no index at the end, so a recording cut off by a crash or a dead
//! battery keeps everything up to that moment. After Stop, each part is wrapped as M4A without
//! encoding it again.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_recorder);

/// The plugin: on a computer it has no commands, and the page says recording needs the phone.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("recorder")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("com.dwarsbit.rapport.recorder", "RecorderPlugin")?;
            #[cfg(target_os = "ios")]
            _api.register_ios_plugin(init_plugin_recorder)?;
            Ok(())
        })
        .build()
}
