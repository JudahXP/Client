mod auth;
mod curseforge;
mod instances;
mod minecraft;
mod modrinth;
mod servers;
mod versions;

use serde::Serialize;

#[derive(Serialize)]
struct LauncherState {
    app_dir: String,
    instances_dir: String,
    platform: String,
    arch: String,
}

#[tauri::command]
fn launcher_state() -> Result<LauncherState, String> {
    Ok(LauncherState {
        app_dir: instances::app_dir().display().to_string(),
        instances_dir: instances::instances_dir().display().to_string(),
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            launcher_state,
            auth::account_state,
            auth::start_microsoft_login,
            auth::poll_microsoft_login,
            auth::save_offline_player,
            auth::logout_account,
            auth::list_accounts,
            auth::switch_account,
            auth::remove_account,
            auth::save_microsoft_client_id,
            auth::microsoft_client_id_state,
            auth::list_skins,
            auth::import_skin_file,
            auth::import_skin_from_username,
            auth::delete_skin_file,
            auth::upload_skin_to_minecraft,
            versions::list_minecraft_versions,
            versions::prepare_runtime,
            instances::create_instance,
            instances::list_instances,
            instances::open_instance_folder,
            instances::delete_instance,
            instances::duplicate_instance,
            instances::edit_instance,
            instances::export_instance,
            instances::read_instance_logs,
            instances::list_instance_log_files,
            instances::read_instance_log_file,
            instances::list_instance_content,
            instances::import_instance_file,
            instances::toggle_instance_file,
            instances::delete_instance_file,
            instances::set_instance_file_update_paused,
            minecraft::launch_instance,
            minecraft::stop_instance,
            modrinth::search_modrinth,
            modrinth::install_modrinth_project,
            curseforge::search_curseforge,
            servers::search_servers,
            servers::launch_server
        ])
        .run(tauri::generate_context!())
        .expect("error while running Codero Client");
}
