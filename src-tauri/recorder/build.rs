// The commands the page may call. Tauri hands each to the Kotlin or Swift plugin (RecorderPlugin),
// as start → start, check_permissions → checkPermissions.
const COMMANDS: &[&str] = &[
    "check_permissions",
    "request_permissions",
    "register_listener",
    "remove_listener",
    "start",
    "pause",
    "resume",
    "stop",
    "mark",
    "label",
    "status",
    "list",
    "remove",
    "room",
    "network",
    "share",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .ios_path("ios")
        .build();
}
