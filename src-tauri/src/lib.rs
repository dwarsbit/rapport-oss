mod account;
mod crash;
mod links;
mod notify;
mod upload;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_recorder::init());

    // The phone app is updated by the store, and sign-in comes back to it through its own link.
    #[cfg(mobile)]
    let builder = builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_iap::init())
        .plugin(tauri_plugin_notifications::init());

    builder
        .setup(|app| {
            crash::install(app.handle());
            #[cfg(mobile)]
            account::mobile::install(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            crash::take_last_crash,
            account::account_signed_in,
            account::account_server,
            account::account_sign_in,
            account::account_cancel_sign_in,
            account::account_sign_out,
            account::server_request,
            links::open_in_browser,
            notify::notify_permission,
            notify::push_token,
            notify::push_stop,
            upload::asset_read,
            upload::upload_audio,
            upload::import_chunk,
            upload::import_finish,
            upload::imports_list,
            upload::import_remove,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Rapport");
}
