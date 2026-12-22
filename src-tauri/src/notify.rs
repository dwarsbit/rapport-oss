// Pushes: the phone's token for APNs or Firebase, which the app hands the server
// (packages/mobile/src/push.ts), for "A transcript is ready to check". On tauri-plugin-notifications,
// the fork of Tauri's notification plugin that can register for pushes, as Waypoint's phone app.
// Rapport has no desktop app; the crate builds on a computer for its tests.

/// Whether the phone lets Rapport show notifications: "granted", "denied" or "prompt" (not
/// asked yet). With `ask`, asks first when it hasn't yet. The desktop app always may.
#[tauri::command]
pub async fn notify_permission(app: tauri::AppHandle, ask: bool) -> Result<String, String> {
    #[cfg(mobile)]
    {
        use tauri::plugin::PermissionState;
        use tauri_plugin_notifications::NotificationsExt;
        let notifications = app.notifications();
        let mut state = notifications
            .permission_state()
            .await
            .map_err(|e| e.to_string())?;
        if ask && !matches!(state, PermissionState::Granted | PermissionState::Denied) {
            state = notifications
                .request_permission()
                .await
                .map_err(|e| e.to_string())?;
        }
        Ok(match state {
            PermissionState::Granted => "granted",
            PermissionState::Denied => "denied",
            _ => "prompt",
        }
        .to_string())
    }
    #[cfg(desktop)]
    {
        let _ = (app, ask);
        Ok("granted".to_string())
    }
}

/// The phone's push token: APNs' on an iPhone (as hex), Firebase's on Android, with whether it
/// is for APNs' sandbox (a build from Xcode). Asks for permission first on an iPhone.
#[derive(serde::Serialize)]
pub struct PushToken {
    platform: &'static str,
    token: String,
    sandbox: bool,
}

#[tauri::command]
pub async fn push_token(app: tauri::AppHandle) -> Result<PushToken, String> {
    #[cfg(mobile)]
    {
        use tauri_plugin_notifications::NotificationsExt;
        let token = app
            .notifications()
            .register_for_push_notifications()
            .await
            .map_err(|e| e.to_string())?;
        Ok(PushToken {
            platform: if cfg!(target_os = "ios") {
                "ios"
            } else {
                "android"
            },
            token,
            // Debug builds are signed for development, which APNs serves from its sandbox.
            sandbox: cfg!(all(target_os = "ios", debug_assertions)),
        })
    }
    #[cfg(desktop)]
    {
        let _ = app;
        Err("Only the phone app gets pushes.".into())
    }
}

/// Stops the pushes on this phone: after signing out, or when they are turned off.
#[tauri::command]
pub fn push_stop(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(mobile)]
    {
        use tauri_plugin_notifications::NotificationsExt;
        app.notifications()
            .unregister_for_push_notifications()
            .map_err(|e| e.to_string())
    }
    #[cfg(desktop)]
    {
        let _ = app;
        Ok(())
    }
}
