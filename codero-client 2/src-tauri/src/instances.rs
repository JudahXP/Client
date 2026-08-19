use anyhow::{Context, Result};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use uuid::Uuid;

fn default_ram_mb() -> u32 { 4096 }

#[derive(Debug, Serialize)]
pub struct LogFileEntry {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct LauncherInstance {
    pub id: String,
    pub name: String,
    pub minecraft_version: String,
    pub loader: String,
    pub path: String,
    pub created_at: String,
    #[serde(default = "default_ram_mb")]
    pub ram_mb: u32,
    #[serde(default)]
    pub playtime_seconds: u64,
    pub last_played_at: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateInstanceRequest {
    pub name: String,
    pub minecraft_version: String,
    pub loader: String,
    pub ram_mb: Option<u32>,
}

pub fn app_dir() -> PathBuf {
    dirs::data_dir()
        .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")))
        .join("CoderoClient")
}

pub fn instances_dir() -> PathBuf {
    app_dir().join("instances")
}

pub fn instance_dir(instance_id: &str) -> PathBuf {
    instances_dir().join(instance_id)
}

pub fn instance_meta_path(instance_id: &str) -> PathBuf {
    instance_dir(instance_id).join("instance.json")
}

fn safe_name(value: &str) -> String {
    let clean: String = value
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect();
    clean.trim_matches('-').to_lowercase()
}

pub fn load_instance(instance_id: &str) -> Result<LauncherInstance> {
    let path = instance_meta_path(instance_id);
    let raw = fs::read_to_string(&path).with_context(|| format!("Could not read {}", path.display()))?;
    let instance: LauncherInstance = serde_json::from_str(&raw)?;
    Ok(instance)
}

pub fn save_instance(instance: &LauncherInstance) -> Result<()> {
    let meta = serde_json::to_string_pretty(instance)?;
    fs::write(instance_meta_path(&instance.id), meta)?;
    Ok(())
}

pub fn record_playtime(instance_id: &str, seconds: u64) -> Result<()> {
    let mut instance = load_instance(instance_id)?;
    instance.playtime_seconds = instance.playtime_seconds.saturating_add(seconds);
    instance.last_played_at = Some(Utc::now().to_rfc3339());
    save_instance(&instance)
}

#[tauri::command]
pub fn read_instance_logs(instance_id: String, limit: Option<usize>) -> Result<Vec<String>, String> {
    let instance = load_instance(&instance_id).map_err(|e| e.to_string())?;
    let dir = PathBuf::from(instance.path).join("logs");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut entries: Vec<_> = fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten().collect();
    entries.sort_by_key(|e| e.metadata().and_then(|m| m.modified()).ok());
    let Some(entry) = entries.into_iter().rev().find(|e| e.path().extension().and_then(|v| v.to_str()) == Some("log")) else {
        return Ok(Vec::new());
    };
    let raw = fs::read_to_string(entry.path()).map_err(|e| e.to_string())?;
    let lines: Vec<String> = raw.lines().map(|l| l.to_string()).collect();
    let max = limit.unwrap_or(800).min(5000);
    let start = lines.len().saturating_sub(max);
    Ok(lines[start..].to_vec())
}

#[tauri::command]
pub fn list_instance_log_files(instance_id: String) -> Result<Vec<LogFileEntry>, String> {
    let instance = load_instance(&instance_id).map_err(|e| e.to_string())?;
    let dir = PathBuf::from(instance.path).join("logs");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut entries: Vec<_> = fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten()
        .filter(|e| e.path().extension().and_then(|v| v.to_str()) == Some("log"))
        .collect();
    entries.sort_by_key(|e| std::cmp::Reverse(e.metadata().and_then(|m| m.modified()).ok()));
    Ok(entries.into_iter().take(30).filter_map(|e| {
        let name = e.file_name().to_str()?.to_string();
        Some(LogFileEntry { name, path: e.path().display().to_string() })
    }).collect())
}

#[tauri::command]
pub fn read_instance_log_file(instance_id: String, file_name: String, limit: Option<usize>) -> Result<Vec<String>, String> {
    let instance = load_instance(&instance_id).map_err(|e| e.to_string())?;
    let name = clean_file_name(&file_name).map_err(|e| e.to_string())?;
    if !name.ends_with(".log") { return Err("Only .log files can be opened.".to_string()); }
    let path = PathBuf::from(instance.path).join("logs").join(name);
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let lines: Vec<String> = raw.lines().map(|l| l.to_string()).collect();
    let max = limit.unwrap_or(800).min(5000);
    let start = lines.len().saturating_sub(max);
    Ok(lines[start..].to_vec())
}


#[tauri::command]
pub fn create_instance(req: CreateInstanceRequest) -> Result<LauncherInstance, String> {
    let id = format!("{}-{}", safe_name(&req.name), Uuid::new_v4().simple());
    let root = instance_dir(&id);

    fs::create_dir_all(root.join("mods")).map_err(|e| e.to_string())?;
    fs::create_dir_all(root.join("resourcepacks")).map_err(|e| e.to_string())?;
    fs::create_dir_all(root.join("shaderpacks")).map_err(|e| e.to_string())?;
    fs::create_dir_all(root.join("config")).map_err(|e| e.to_string())?;
    fs::create_dir_all(root.join("logs")).map_err(|e| e.to_string())?;

    let instance = LauncherInstance {
        id: id.clone(),
        name: req.name,
        minecraft_version: req.minecraft_version,
        loader: req.loader,
        path: root.display().to_string(),
        created_at: Utc::now().to_rfc3339(),
        ram_mb: req.ram_mb.unwrap_or(4096).clamp(1024, 32768),
        playtime_seconds: 0,
        last_played_at: None,
    };

    let meta = serde_json::to_string_pretty(&instance).map_err(|e| e.to_string())?;
    fs::write(instance_meta_path(&id), meta).map_err(|e| e.to_string())?;
    Ok(instance)
}

#[tauri::command]
pub fn list_instances() -> Result<Vec<LauncherInstance>, String> {
    let dir = instances_dir();
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    let entries = fs::read_dir(&dir).map_err(|e| e.to_string())?;
    for entry in entries.flatten() {
        let meta = entry.path().join("instance.json");
        if meta.exists() {
            if let Ok(raw) = fs::read_to_string(&meta) {
                if let Ok(instance) = serde_json::from_str::<LauncherInstance>(&raw) {
                    out.push(instance);
                }
            }
        }
    }
    out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(out)
}

#[tauri::command]
pub fn open_instance_folder(instance_id: String, kind: Option<String>) -> Result<(), String> {
    let instance = load_instance(&instance_id).map_err(|e| e.to_string())?;
    let mut path = PathBuf::from(instance.path);
    if let Some(kind) = kind {
        if matches!(kind.as_str(), "mods" | "resourcepacks" | "shaderpacks") {
            path = path.join(kind);
        }
    }
    if !path.exists() {
        return Err("Instance folder does not exist yet.".to_string());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
}


#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct InstanceFile {
    pub name: String,
    pub kind: String,
    pub enabled: bool,
    pub size_bytes: u64,
    pub update_paused: bool,
    pub icon_url: Option<String>,
}

fn valid_kind(kind: &str) -> bool {
    matches!(kind, "mods" | "resourcepacks" | "shaderpacks")
}

fn content_dir(instance_id: &str, kind: &str) -> Result<PathBuf> {
    if !valid_kind(kind) {
        anyhow::bail!("Unsupported content type.");
    }
    Ok(instance_dir(instance_id).join(kind))
}

fn clean_file_name(file_name: &str) -> Result<String> {
    let name = PathBuf::from(file_name)
        .file_name()
        .and_then(|v| v.to_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if name.is_empty() || name.contains('/') || name.contains('\\') {
        anyhow::bail!("Invalid file name.");
    }
    Ok(name)
}

fn pause_marker(dir: &PathBuf, file_name: &str) -> PathBuf {
    dir.join(format!("{}.pause-update", file_name.trim_end_matches(".disabled")))
}

#[tauri::command]
pub fn list_instance_content(instance_id: String) -> Result<Vec<InstanceFile>, String> {
    let mut files = Vec::new();
    for kind in ["mods", "resourcepacks", "shaderpacks"] {
        let dir = content_dir(&instance_id, kind).map_err(|e| e.to_string())?;
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        for entry in fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
            let path = entry.path();
            if !path.is_file() { continue; }
            let Some(name) = path.file_name().and_then(|v| v.to_str()).map(|v| v.to_string()) else { continue; };
            if name.ends_with(".pause-update") { continue; }
            let base = name.trim_end_matches(".disabled");
            let ok_ext = base.ends_with(".jar") || base.ends_with(".zip");
            if !ok_ext { continue; }
            let meta = fs::metadata(&path).map_err(|e| e.to_string())?;
            let icon_url = fs::read_to_string(dir.join(format!("{}.codero.json", base)))
                .ok()
                .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
                .and_then(|json| json.get("icon_url").and_then(|v| v.as_str()).map(|v| v.to_string()));
            files.push(InstanceFile {
                name: name.clone(),
                kind: kind.to_string(),
                enabled: !name.ends_with(".disabled"),
                size_bytes: meta.len(),
                update_paused: pause_marker(&dir, &name).exists(),
                icon_url,
            });
        }
    }
    files.sort_by(|a, b| a.kind.cmp(&b.kind).then(a.name.cmp(&b.name)));
    Ok(files)
}

#[tauri::command]
pub fn import_instance_file(instance_id: String, kind: String, file_name: String, bytes: Vec<u8>) -> Result<(), String> {
    let dir = content_dir(&instance_id, &kind).map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let name = clean_file_name(&file_name).map_err(|e| e.to_string())?;
    let lower = name.to_lowercase();
    if !(lower.ends_with(".jar") || lower.ends_with(".zip")) {
        return Err("Only .jar and .zip files can be imported here.".to_string());
    }
    fs::write(dir.join(name), bytes).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn toggle_instance_file(instance_id: String, kind: String, file_name: String) -> Result<(), String> {
    let dir = content_dir(&instance_id, &kind).map_err(|e| e.to_string())?;
    let name = clean_file_name(&file_name).map_err(|e| e.to_string())?;
    let from = dir.join(&name);
    if !from.exists() { return Err("File does not exist.".to_string()); }
    let to = if name.ends_with(".disabled") {
        dir.join(name.trim_end_matches(".disabled"))
    } else {
        dir.join(format!("{}.disabled", name))
    };
    fs::rename(from, to).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_instance_file(instance_id: String, kind: String, file_name: String) -> Result<(), String> {
    let dir = content_dir(&instance_id, &kind).map_err(|e| e.to_string())?;
    let name = clean_file_name(&file_name).map_err(|e| e.to_string())?;
    let path = dir.join(&name);
    if path.exists() { fs::remove_file(&path).map_err(|e| e.to_string())?; }
    let marker = pause_marker(&dir, &name);
    if marker.exists() { let _ = fs::remove_file(marker); }
    Ok(())
}

#[tauri::command]
pub fn set_instance_file_update_paused(instance_id: String, kind: String, file_name: String, paused: bool) -> Result<(), String> {
    let dir = content_dir(&instance_id, &kind).map_err(|e| e.to_string())?;
    let name = clean_file_name(&file_name).map_err(|e| e.to_string())?;
    let marker = pause_marker(&dir, &name);
    if paused {
        fs::write(marker, b"paused").map_err(|e| e.to_string())?;
    } else if marker.exists() {
        fs::remove_file(marker).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn copy_dir_all(from: &PathBuf, to: &PathBuf) -> Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let src = entry.path();
        let dst = to.join(entry.file_name());
        if src.is_dir() {
            copy_dir_all(&src, &dst)?;
        } else {
            fs::copy(&src, &dst)?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn delete_instance(instance_id: String) -> Result<(), String> {
    let dir = instance_dir(&instance_id);
    let base = instances_dir();
    fs::create_dir_all(&base).map_err(|e| e.to_string())?;
    let base_canon = base.canonicalize().unwrap_or(base.clone());
    let dir_parent = dir.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| base.clone());
    let parent_canon = dir_parent.canonicalize().unwrap_or(dir_parent);
    if parent_canon != base_canon {
        return Err("Refusing to delete a folder outside the Codero instances directory.".to_string());
    }
    if dir.exists() {
        let tombstone = base.join(format!(".deleted-{}-{}", instance_id, Uuid::new_v4().simple()));
        let delete_target = match fs::rename(&dir, &tombstone) {
            Ok(()) => tombstone,
            Err(_) => dir.clone(),
        };
        if delete_target.exists() {
            let mut last_err = None;
            for _ in 0..5 {
                match fs::remove_dir_all(&delete_target) {
                    Ok(()) => { last_err = None; break; }
                    Err(e) => { last_err = Some(e.to_string()); std::thread::sleep(std::time::Duration::from_millis(180)); }
                }
            }
            if delete_target.exists() {
                #[cfg(target_family = "unix")]
                {
                    let _ = std::process::Command::new("rm").arg("-rf").arg(&delete_target).status();
                }
            }
            if delete_target.exists() {
                return Err(format!("Could not delete instance completely. Stop Minecraft, close Finder windows using it, then try again. Details: {}", last_err.unwrap_or_else(|| "folder is still locked".into())));
            }
        }
    }
    if dir.exists() {
        return Err("Instance folder still exists after delete.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn duplicate_instance(instance_id: String) -> Result<LauncherInstance, String> {
    let source = load_instance(&instance_id).map_err(|e| e.to_string())?;
    let new_id = format!("{}-copy-{}", safe_name(&source.name), Uuid::new_v4().simple());
    let new_root = instance_dir(&new_id);
    copy_dir_all(&PathBuf::from(&source.path), &new_root).map_err(|e| e.to_string())?;

    let mut copy = source.clone();
    copy.id = new_id.clone();
    copy.name = format!("{} Copy", source.name);
    copy.path = new_root.display().to_string();
    copy.created_at = Utc::now().to_rfc3339();

    let meta = serde_json::to_string_pretty(&copy).map_err(|e| e.to_string())?;
    fs::write(instance_meta_path(&new_id), meta).map_err(|e| e.to_string())?;
    Ok(copy)
}

#[tauri::command]
pub fn edit_instance(instance_id: String, name: String, minecraft_version: String, loader: String, ram_mb: Option<u32>) -> Result<LauncherInstance, String> {
    let mut instance = load_instance(&instance_id).map_err(|e| e.to_string())?;
    let clean_name = name.trim();
    if clean_name.is_empty() {
        return Err("Instance name cannot be empty.".to_string());
    }
    if !matches!(loader.as_str(), "vanilla" | "fabric" | "forge" | "neoforge" | "quilt") {
        return Err("Unsupported loader.".to_string());
    }
    instance.name = clean_name.to_string();
    instance.minecraft_version = minecraft_version.trim().to_string();
    instance.loader = loader;
    if let Some(ram_mb) = ram_mb { instance.ram_mb = ram_mb.clamp(1024, 32768); }

    let meta = serde_json::to_string_pretty(&instance).map_err(|e| e.to_string())?;
    fs::write(instance_meta_path(&instance_id), meta).map_err(|e| e.to_string())?;
    Ok(instance)
}

#[tauri::command]
pub fn export_instance(instance_id: String) -> Result<(), String> {
    let instance = load_instance(&instance_id).map_err(|e| e.to_string())?;
    let exports = app_dir().join("exports");
    fs::create_dir_all(&exports).map_err(|e| e.to_string())?;
    let target = exports.join(format!("{}-export-{}", safe_name(&instance.name), Utc::now().timestamp()));
    copy_dir_all(&PathBuf::from(&instance.path), &target).map_err(|e| e.to_string())?;

    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open").arg(&target).spawn();
    }
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("explorer").arg(&target).spawn();
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = std::process::Command::new("xdg-open").arg(&target).spawn();
    }
    Ok(())
}
