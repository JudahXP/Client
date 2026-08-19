use crate::{auth, instances};
use anyhow::{anyhow, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{LazyLock, Mutex};
use std::time::Instant;

const VERSION_MANIFEST: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const FABRIC_LOADERS: &str = "https://meta.fabricmc.net/v2/versions/loader";
const USER_AGENT: &str = "CoderoClient/1.0.27";

static RUNNING_GAMES: LazyLock<Mutex<HashMap<String, u32>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Debug, Serialize)]
pub struct LaunchPlan {
    pub instance_id: String,
    pub instance_path: String,
    pub ram_mb: u32,
    pub java_hint: Option<String>,
    pub command_preview: Vec<String>,
    pub notes: Vec<String>,
}

#[derive(Debug)]
struct RuntimeLaunchData {
    client_jar: PathBuf,
    libraries: Vec<PathBuf>,
    natives_dir: PathBuf,
    assets_dir: PathBuf,
    asset_index: String,
    main_class: String,
    game_args: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct VersionManifest {
    versions: Vec<ManifestVersion>,
}

#[derive(Debug, Deserialize)]
struct ManifestVersion {
    id: String,
    url: String,
}

#[derive(Debug, Deserialize, Clone)]
struct Rule {
    action: String,
    os: Option<RuleOs>,
    features: Option<HashMap<String, bool>>,
}

#[derive(Debug, Deserialize, Clone)]
struct RuleOs {
    name: Option<String>,
    arch: Option<String>,
}

#[derive(Debug, Deserialize, Clone)]
struct VersionJson {
    id: String,
    #[serde(rename = "mainClass")]
    main_class: Option<String>,
    arguments: Option<Arguments>,
    #[serde(rename = "minecraftArguments")]
    minecraft_arguments: Option<String>,
    downloads: Downloads,
    #[serde(rename = "assetIndex")]
    asset_index: AssetIndex,
    assets: Option<String>,
    libraries: Vec<Library>,
}

#[derive(Debug, Deserialize, Clone)]
struct Arguments {
    game: Option<Vec<ArgValue>>,
}

#[derive(Debug, Deserialize, Clone)]
#[serde(untagged)]
enum ArgValue {
    String(String),
    Object { rules: Option<Vec<Rule>>, value: ArgObjectValue },
}

#[derive(Debug, Deserialize, Clone)]
#[serde(untagged)]
enum ArgObjectValue {
    String(String),
    Array(Vec<String>),
}

#[derive(Debug, Deserialize, Clone)]
struct Downloads {
    client: DownloadFile,
}

#[derive(Debug, Deserialize, Clone)]
struct DownloadFile {
    url: String,
    path: Option<String>,
    sha1: Option<String>,
}

#[derive(Debug, Deserialize, Clone)]
struct AssetIndex {
    id: String,
    url: String,
}

#[derive(Debug, Deserialize, Clone)]
struct Library {
    name: String,
    downloads: Option<LibraryDownloads>,
    natives: Option<HashMap<String, String>>,
    rules: Option<Vec<Rule>>,
    url: Option<String>,
}

#[derive(Debug, Deserialize, Clone)]
struct LibraryDownloads {
    artifact: Option<DownloadFile>,
    classifiers: Option<HashMap<String, DownloadFile>>,
}

#[derive(Debug, Deserialize)]
struct AssetIndexJson {
    objects: HashMap<String, AssetObject>,
}

#[derive(Debug, Deserialize)]
struct AssetObject {
    hash: String,
}

#[derive(Debug, Deserialize)]
struct FabricLoaderInfo {
    version: String,
    stable: bool,
}

#[derive(Debug, Deserialize, Clone)]
struct FabricProfile {
    #[serde(rename = "mainClass")]
    main_class: String,
    libraries: Vec<FabricLibrary>,
    arguments: Option<Arguments>,
}

#[derive(Debug, Deserialize, Clone)]
struct FabricLibrary {
    name: String,
    url: String,
}

#[tauri::command]
pub async fn launch_instance(instance_id: String, ram_mb: u32) -> Result<LaunchPlan, String> {
    launch_instance_inner(instance_id, ram_mb, None).await.map_err(|e| e.to_string())
}

pub async fn launch_instance_to_server(instance_id: String, ram_mb: u32, address: String) -> Result<LaunchPlan, String> {
    launch_instance_inner(instance_id, ram_mb, Some(address)).await.map_err(|e| e.to_string())
}

async fn launch_instance_inner(instance_id: String, ram_mb: u32, server_address: Option<String>) -> Result<LaunchPlan> {
    let instance = instances::load_instance(&instance_id)?;
    let session = auth::minecraft_session()?;
    let instance_path = PathBuf::from(&instance.path);
    if !instance_path.exists() {
        return Err(anyhow!("Instance folder does not exist."));
    }

    let java = find_java().ok_or_else(|| anyhow!("Java was not detected. Install Java 21, then try again."))?;
    let ram_mb = ram_mb.clamp(1024, 32768);
    let runtime = ensure_runtime(&instance, &instance_path).await?;
    let mut args = build_java_command(&java, ram_mb, &instance_path, &runtime, &session, &instance.minecraft_version, server_address.as_deref())?;

    let executable = args.remove(0);
    fs::create_dir_all(instance_path.join("logs"))?;
    ensure_instance_options(&instance_path)?;
    ensure_voicechat_mac_marker(&instance_path)?;
    let log_path = instance_path.join("logs").join(format!("codero-{}.log", chrono::Utc::now().format("%Y%m%d-%H%M%S")));
    let stdout_file = fs::OpenOptions::new().create(true).append(true).open(&log_path)?;
    let stderr_file = stdout_file.try_clone()?;
    let started = Instant::now();
    let instance_for_thread = instance.id.clone();

    let mut command = Command::new(executable);
    command.args(args).current_dir(&instance_path).stdout(Stdio::from(stdout_file)).stderr(Stdio::from(stderr_file));
    let mut child = command.spawn().context("Failed to start Minecraft process")?;
    let pid = child.id();
    {
        let mut running = RUNNING_GAMES.lock().map_err(|_| anyhow!("Could not lock running game list."))?;
        if let Some(old_pid) = running.remove(&instance.id) {
            let _ = kill_pid(old_pid);
        }
        running.insert(instance.id.clone(), pid);
    }
    std::thread::spawn(move || {
        let _ = child.wait();
        if let Ok(mut running) = RUNNING_GAMES.lock() {
            if running.get(&instance_for_thread).copied() == Some(pid) {
                running.remove(&instance_for_thread);
            }
        }
        let seconds = started.elapsed().as_secs();
        if seconds > 2 {
            let _ = instances::record_playtime(&instance_for_thread, seconds);
        }
    });

    Ok(LaunchPlan {
        instance_id: instance.id,
        instance_path: instance_path.display().to_string(),
        ram_mb,
        java_hint: Some(java),
        command_preview: Vec::new(),
        notes: vec![match server_address { Some(address) => format!("Started {} {} and joined {} as {}.", instance.loader, instance.minecraft_version, address, session.username), None => format!("Started {} {} for {}.", instance.loader, instance.minecraft_version, session.username) }],
    })
}


#[tauri::command]
pub fn stop_instance(instance_id: String) -> Result<(), String> {
    let pid = {
        let mut running = RUNNING_GAMES.lock().map_err(|_| "Could not lock running game list.".to_string())?;
        running.remove(&instance_id)
    };
    if let Some(pid) = pid {
        kill_pid(pid).map_err(|e| format!("Could not stop Minecraft: {}", e))?;
        return Ok(());
    }
    Err("No running Minecraft process was found for this instance.".to_string())
}

fn kill_pid(pid: u32) -> std::io::Result<()> {
    #[cfg(target_family = "unix")]
    {
        let status = Command::new("kill").arg("-TERM").arg(pid.to_string()).status()?;
        if !status.success() {
            let _ = Command::new("kill").arg("-KILL").arg(pid.to_string()).status();
        }
        return Ok(());
    }
    #[cfg(target_family = "windows")]
    {
        Command::new("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"]).status()?;
        return Ok(());
    }
}

async fn ensure_runtime(instance: &instances::LauncherInstance, instance_path: &Path) -> Result<RuntimeLaunchData> {
    match instance.loader.to_lowercase().as_str() {
        "vanilla" => ensure_vanilla_runtime(instance, instance_path).await,
        "fabric" => ensure_fabric_runtime(instance, instance_path).await,
        "quilt" => Err(anyhow!("Quilt launching is not finished in this build. Vanilla and Fabric launch are active now.")),
        "forge" => Err(anyhow!("Forge launching needs installer-profile support. Vanilla and Fabric launch are active now.")),
        "neoforge" => Err(anyhow!("NeoForge launching needs installer-profile support. Vanilla and Fabric launch are active now.")),
        other => Err(anyhow!("Unsupported loader: {}", other)),
    }
}

async fn ensure_vanilla_runtime(instance: &instances::LauncherInstance, instance_path: &Path) -> Result<RuntimeLaunchData> {
    let client = reqwest::Client::new();
    let version_json = download_version_json(&client, &instance.minecraft_version).await?;
    materialize_runtime(&client, instance_path, &version_json, None).await
}

async fn ensure_fabric_runtime(instance: &instances::LauncherInstance, instance_path: &Path) -> Result<RuntimeLaunchData> {
    let client = reqwest::Client::new();
    let version_json = download_version_json(&client, &instance.minecraft_version).await?;
    let loader_version = latest_fabric_loader(&client).await?;
    let url = format!("{}/{}/{}/profile/json", FABRIC_LOADERS, instance.minecraft_version, loader_version);
    let fabric = client.get(url).header(reqwest::header::USER_AGENT, USER_AGENT).send().await?.error_for_status()?.json::<FabricProfile>().await?;
    materialize_runtime(&client, instance_path, &version_json, Some(fabric)).await
}

async fn latest_fabric_loader(client: &reqwest::Client) -> Result<String> {
    let loaders = client.get(FABRIC_LOADERS).header(reqwest::header::USER_AGENT, USER_AGENT).send().await?.error_for_status()?.json::<Vec<FabricLoaderInfo>>().await?;
    loaders
        .iter()
        .find(|l| l.stable)
        .or_else(|| loaders.first())
        .map(|l| l.version.clone())
        .ok_or_else(|| anyhow!("Could not find a Fabric loader version."))
}

async fn download_version_json(client: &reqwest::Client, version_id: &str) -> Result<VersionJson> {
    let manifest = client.get(VERSION_MANIFEST).header(reqwest::header::USER_AGENT, USER_AGENT).send().await?.error_for_status()?.json::<VersionManifest>().await?;
    let version = manifest.versions.into_iter().find(|v| v.id == version_id).ok_or_else(|| anyhow!("Minecraft version {} was not found.", version_id))?;
    client.get(version.url).header(reqwest::header::USER_AGENT, USER_AGENT).send().await?.error_for_status()?.json::<VersionJson>().await.map_err(Into::into)
}

async fn materialize_runtime(
    client: &reqwest::Client,
    instance_path: &Path,
    version: &VersionJson,
    fabric: Option<FabricProfile>,
) -> Result<RuntimeLaunchData> {
    let app = instances::app_dir();
    let versions_dir = app.join("versions").join(&version.id);
    let libraries_dir = app.join("libraries");
    let assets_dir = app.join("assets");
    let natives_dir = instance_path.join("natives").join(&version.id);
    fs::create_dir_all(&versions_dir)?;
    fs::create_dir_all(&libraries_dir)?;
    fs::create_dir_all(&assets_dir)?;
    fs::create_dir_all(&natives_dir)?;

    let client_jar = versions_dir.join(format!("{}.jar", version.id));
    download_file(client, &version.downloads.client.url, &client_jar).await?;

    let index_path = assets_dir.join("indexes").join(format!("{}.json", version.asset_index.id));
    download_file(client, &version.asset_index.url, &index_path).await?;
    download_assets(client, &assets_dir, &index_path).await?;

    let mut libraries = Vec::new();
    for library in &version.libraries {
        if !rules_allow(library.rules.as_deref()) {
            continue;
        }
        if let Some(downloads) = &library.downloads {
            if let Some(artifact) = &downloads.artifact {
                let path = artifact.path.clone().unwrap_or_else(|| maven_path(&library.name));
                let target = libraries_dir.join(path);
                download_file(client, &artifact.url, &target).await?;
                libraries.push(target);
            }
            if let Some(native) = select_native_download(library, downloads) {
                let path = native.path.clone().unwrap_or_else(|| format!("natives/{}", native.url.rsplit('/').next().unwrap_or("native.jar")));
                let target = libraries_dir.join(path);
                download_file(client, &native.url, &target).await?;
                extract_natives(&target, &natives_dir)?;
            }
        }
    }

    let mut main_class = version.main_class.clone().unwrap_or_else(|| "net.minecraft.client.main.Main".to_string());
    let mut game_args = collect_game_args(version.arguments.as_ref(), version.minecraft_arguments.as_ref());

    if let Some(fabric) = fabric {
        main_class = fabric.main_class.clone();
        for lib in fabric.libraries {
            let rel = maven_path(&lib.name);
            let target = libraries_dir.join(&rel);
            let url = format!("{}{}", lib.url.trim_end_matches('/'), format!("/{}", rel));
            download_file(client, &url, &target).await?;
            libraries.push(target);
        }
        let extra_args = collect_game_args(fabric.arguments.as_ref(), None);
        if !extra_args.is_empty() {
            game_args.extend(extra_args);
        }
    }

    libraries.push(client_jar.clone());

    Ok(RuntimeLaunchData {
        client_jar,
        libraries,
        natives_dir,
        assets_dir,
        asset_index: version.assets.clone().unwrap_or_else(|| version.asset_index.id.clone()),
        main_class,
        game_args,
    })
}

async fn download_assets(client: &reqwest::Client, assets_dir: &Path, index_path: &Path) -> Result<()> {
    let raw = fs::read_to_string(index_path)?;
    let index = serde_json::from_str::<AssetIndexJson>(&raw)?;
    let objects_dir = assets_dir.join("objects");
    fs::create_dir_all(&objects_dir)?;
    for object in index.objects.values() {
        if object.hash.len() < 2 { continue; }
        let prefix = &object.hash[0..2];
        let path = objects_dir.join(prefix).join(&object.hash);
        if path.exists() { continue; }
        let url = format!("https://resources.download.minecraft.net/{}/{}", prefix, object.hash);
        download_file(client, &url, &path).await?;
    }
    Ok(())
}

async fn download_file(client: &reqwest::Client, url: &str, target: &Path) -> Result<()> {
    if target.exists() && target.metadata().map(|m| m.len()).unwrap_or(0) > 0 {
        return Ok(());
    }
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    let bytes = client.get(url).header(reqwest::header::USER_AGENT, USER_AGENT).send().await?.error_for_status()?.bytes().await?;
    let tmp = target.with_extension("download");
    fs::write(&tmp, &bytes)?;
    fs::rename(tmp, target)?;
    Ok(())
}

fn select_native_download<'a>(library: &'a Library, downloads: &'a LibraryDownloads) -> Option<&'a DownloadFile> {
    let classifiers = downloads.classifiers.as_ref()?;
    let keys = if cfg!(target_arch = "aarch64") {
        vec!["natives-macos-arm64", "natives-osx-arm64", "natives-macos", "natives-osx"]
    } else {
        vec!["natives-macos", "natives-osx"]
    };
    for key in keys {
        if let Some(file) = classifiers.get(key) {
            return Some(file);
        }
    }
    if let Some(natives) = &library.natives {
        if let Some(classifier) = natives.get("osx").or_else(|| natives.get("macos")) {
            let classifier = classifier.replace("${arch}", if cfg!(target_arch = "x86_64") { "64" } else { "arm64" });
            return classifiers.get(&classifier);
        }
    }
    None
}

fn extract_natives(zip_path: &Path, natives_dir: &Path) -> Result<()> {
    let file = fs::File::open(zip_path)?;
    let mut archive = zip::ZipArchive::new(file)?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        let name = entry.name().to_string();
        if name.contains("META-INF") || name.ends_with('/') { continue; }
        if !(name.ends_with(".dylib") || name.ends_with(".jnilib") || name.ends_with(".so") || name.ends_with(".dll")) { continue; }
        let Some(file_name) = Path::new(&name).file_name() else { continue; };
        let out = natives_dir.join(file_name);
        let mut out_file = fs::File::create(out)?;
        io::copy(&mut entry, &mut out_file)?;
    }
    Ok(())
}

fn collect_game_args(arguments: Option<&Arguments>, legacy: Option<&String>) -> Vec<String> {
    if let Some(arguments) = arguments {
        let mut out = Vec::new();
        if let Some(game) = &arguments.game {
            for arg in game {
                match arg {
                    ArgValue::String(s) => out.push(s.clone()),
                    ArgValue::Object { rules, value } => {
                        if rules_allow(rules.as_deref()) {
                            match value {
                                ArgObjectValue::String(s) => out.push(s.clone()),
                                ArgObjectValue::Array(values) => out.extend(values.clone()),
                            }
                        }
                    }
                }
            }
        }
        return out;
    }
    legacy.map(|s| s.split_whitespace().map(|v| v.to_string()).collect()).unwrap_or_default()
}

fn build_java_command(
    java: &str,
    ram_mb: u32,
    instance_path: &Path,
    runtime: &RuntimeLaunchData,
    session: &auth::MinecraftSession,
    version_name: &str,
    server_address: Option<&str>,
) -> Result<Vec<String>> {
    let classpath = std::env::join_paths(&runtime.libraries)?.to_string_lossy().to_string();
    let mut cmd = vec![java.to_string()];
    if cfg!(target_os = "macos") {
        cmd.push("-XstartOnFirstThread".to_string());
    }
    cmd.push(format!("-Xmx{}M", ram_mb));
    cmd.push(format!("-Djava.library.path={}", runtime.natives_dir.display()));
    cmd.push("-Dminecraft.launcher.brand=codero-client".to_string());
    cmd.push("-Dminecraft.launcher.version=release27".to_string());
    cmd.push("-cp".to_string());
    cmd.push(classpath);
    cmd.push(runtime.main_class.clone());

    let replacements = HashMap::from([
        ("${auth_player_name}", session.username.clone()),
        ("${version_name}", version_name.to_string()),
        ("${game_directory}", instance_path.display().to_string()),
        ("${assets_root}", runtime.assets_dir.display().to_string()),
        ("${assets_index_name}", runtime.asset_index.clone()),
        ("${auth_uuid}", session.uuid.clone()),
        ("${auth_access_token}", session.access_token.clone()),
        ("${clientid}", "".to_string()),
        ("${auth_xuid}", "".to_string()),
        ("${user_type}", "msa".to_string()),
        ("${version_type}", "release".to_string()),
    ]);

    if runtime.game_args.is_empty() {
        cmd.extend([
            "--username".to_string(), session.username.clone(),
            "--version".to_string(), version_name.to_string(),
            "--gameDir".to_string(), instance_path.display().to_string(),
            "--assetsDir".to_string(), runtime.assets_dir.display().to_string(),
            "--assetIndex".to_string(), runtime.asset_index.clone(),
            "--uuid".to_string(), session.uuid.clone(),
            "--accessToken".to_string(), session.access_token.clone(),
            "--userType".to_string(), "msa".to_string(),
        ]);
    } else {
        for arg in &runtime.game_args {
            let mut value = arg.clone();
            for (key, replacement) in &replacements {
                value = value.replace(key, replacement);
            }
            if !value.trim().is_empty() {
                cmd.push(value);
            }
        }
    }
    cmd = strip_quick_play_args(cmd);

    if let Some(address) = server_address {
        let (host, port) = parse_server_address(address);
        cmd.push("--server".to_string());
        cmd.push(host);
        cmd.push("--port".to_string());
        cmd.push(port.to_string());
    }

    Ok(cmd)
}

fn strip_quick_play_args(input: Vec<String>) -> Vec<String> {
    let quick_flags = [
        "--quickPlayPath",
        "--quickPlaySingleplayer",
        "--quickPlayMultiplayer",
        "--quickPlayRealms",
    ];
    let mut out = Vec::new();
    let mut skip_next = false;
    for arg in input {
        if skip_next {
            skip_next = false;
            continue;
        }
        if quick_flags.contains(&arg.as_str()) {
            skip_next = true;
            continue;
        }
        out.push(arg);
    }
    out
}

fn parse_server_address(address: &str) -> (String, u16) {
    let cleaned = address.trim().trim_start_matches("minecraft://").trim_start_matches("mc://");
    if let Some((host, port)) = cleaned.rsplit_once(':') {
        if let Ok(port) = port.parse::<u16>() {
            return (host.to_string(), port);
        }
    }
    (cleaned.to_string(), 25565)
}

fn ensure_instance_options(instance_path: &Path) -> Result<()> {
    let options = instance_path.join("options.txt");
    if !options.exists() {
        fs::write(&options, "autoJump:false
fullscreen:false
guiScale:2
")?;
    }
    Ok(())
}

fn ensure_voicechat_mac_marker(instance_path: &Path) -> Result<()> {
    if cfg!(target_os = "macos") {
        let config_dir = instance_path.join("config");
        fs::create_dir_all(&config_dir)?;
        let note = config_dir.join("codero-macos-voicechat-note.txt");
        if !note.exists() {
            fs::write(note, "Simple Voice Chat on macOS requires microphone permission for the launcher app. If voice chat says permissions are missing, open System Settings > Privacy & Security > Microphone and allow Codero Client or the built app.
")?;
        }
    }
    Ok(())
}

fn rules_allow(rules: Option<&[Rule]>) -> bool {
    let Some(rules) = rules else { return true; };
    let mut allowed = false;
    for rule in rules {
        if rule_matches(rule) {
            allowed = rule.action == "allow";
        }
    }
    allowed
}

fn rule_matches(rule: &Rule) -> bool {
    // Feature-gated Mojang args include quick-play flags. We enable no feature flags by default,
    // otherwise modern Minecraft receives multiple quick-play options and crashes before opening.
    if rule.features.as_ref().map(|features| !features.is_empty()).unwrap_or(false) {
        return false;
    }
    if let Some(os) = &rule.os {
        if let Some(name) = &os.name {
            if name != os_name() { return false; }
        }
        if let Some(arch) = &os.arch {
            if arch == "x86" && std::env::consts::ARCH != "x86" { return false; }
        }
    }
    true
}

fn os_name() -> &'static str {
    if cfg!(target_os = "macos") { "osx" }
    else if cfg!(target_os = "windows") { "windows" }
    else { "linux" }
}

fn maven_path(name: &str) -> String {
    // group:artifact:version[:classifier][@ext]
    let (coord, ext) = name.split_once('@').unwrap_or((name, "jar"));
    let parts: Vec<&str> = coord.split(':').collect();
    if parts.len() < 3 { return format!("{}.{}", name.replace(':', "/"), ext); }
    let group = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    let classifier = if parts.len() > 3 { format!("-{}", parts[3]) } else { String::new() };
    format!("{}/{}/{}/{}-{}{}.{}", group, artifact, version, artifact, version, classifier, ext)
}

fn find_java() -> Option<String> {
    if let Ok(java_home) = std::env::var("JAVA_HOME") {
        let java = PathBuf::from(java_home).join("bin").join("java");
        if java.exists() { return Some(java.display().to_string()); }
    }

    #[cfg(target_os = "macos")]
    {
        if let Ok(output) = Command::new("/usr/libexec/java_home").arg("-v").arg("21+").output() {
            if output.status.success() {
                let home = String::from_utf8_lossy(&output.stdout).trim().to_string();
                if !home.is_empty() { return Some(PathBuf::from(home).join("bin/java").display().to_string()); }
            }
        }
        if let Ok(output) = Command::new("/usr/libexec/java_home").output() {
            if output.status.success() {
                let home = String::from_utf8_lossy(&output.stdout).trim().to_string();
                if !home.is_empty() { return Some(PathBuf::from(home).join("bin/java").display().to_string()); }
            }
        }
    }

    if let Ok(output) = Command::new("which").arg("java").output() {
        if output.status.success() {
            let java = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !java.is_empty() { return Some(java); }
        }
    }
    None
}
