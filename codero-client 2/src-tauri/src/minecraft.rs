use crate::{auth, instances};
use anyhow::{anyhow, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{LazyLock, Mutex};
use std::time::Instant;

const VERSION_MANIFEST: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const FABRIC_LOADERS: &str = "https://meta.fabricmc.net/v2/versions/loader";
const QUILT_LOADERS: &str = "https://meta.quiltmc.org/v3/versions/loader";
const FORGE_PROMOS: &str = "https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json";
const FORGE_MAVEN: &str = "https://maven.minecraftforge.net/net/minecraftforge/forge";
const NEOFORGE_MAVEN: &str = "https://maven.neoforged.net/releases/net/neoforged/neoforge";
const MODRINTH_TAG_LOADERS: &str = "https://api.modrinth.com/v2/tag/loader";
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
    libraries_dir: PathBuf,
    natives_dir: PathBuf,
    assets_dir: PathBuf,
    asset_index: String,
    main_class: String,
    game_args: Vec<String>,
    jvm_args: Vec<String>,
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
    #[serde(default)]
    downloads: Option<Downloads>,
    #[serde(rename = "assetIndex")]
    asset_index: AssetIndex,
    assets: Option<String>,
    libraries: Vec<Library>,
    #[serde(rename = "inheritsFrom")]
    inherits_from: Option<String>,
}

#[derive(Debug, Deserialize, Clone)]
struct Arguments {
    game: Option<Vec<ArgValue>>,
    #[serde(default)]
    jvm: Option<Vec<ArgValue>>,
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
    #[serde(default)]
    client: Option<DownloadFile>,
}

#[derive(Debug, Deserialize, Clone)]
struct DownloadFile {
    #[serde(default)]
    url: Option<String>,
    path: Option<String>,
    sha1: Option<String>,
}

#[derive(Debug, Deserialize, Clone)]
struct AssetIndex {
    id: String,
    #[serde(default)]
    url: Option<String>,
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
        "quilt" => ensure_quilt_runtime(instance, instance_path).await,
        "forge" => ensure_forge_runtime(instance, instance_path).await,
        "neoforge" => ensure_neoforge_runtime(instance, instance_path).await,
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

/* -------------------------------------------------------------------------- */
/* Quilt                                                                       */
/* -------------------------------------------------------------------------- */
#[derive(Debug, Deserialize)]
struct QuiltLoaderInfo {
    version: String,
}

async fn ensure_quilt_runtime(instance: &instances::LauncherInstance, instance_path: &Path) -> Result<RuntimeLaunchData> {
    let client = reqwest::Client::new();
    let version_json = download_version_json(&client, &instance.minecraft_version).await?;
    let loader_version = latest_quilt_loader(&client).await?;
    let url = format!("{}/{}/{}/profile/json", QUILT_LOADERS, instance.minecraft_version, loader_version);
    let profile = client.get(url).header(reqwest::header::USER_AGENT, USER_AGENT).send().await?.error_for_status()?.json::<FabricProfile>().await?;
    materialize_runtime(&client, instance_path, &version_json, Some(profile)).await
}

async fn latest_quilt_loader(client: &reqwest::Client) -> Result<String> {
    let loaders = client.get(QUILT_LOADERS).header(reqwest::header::USER_AGENT, USER_AGENT).send().await?.error_for_status()?.json::<Vec<QuiltLoaderInfo>>().await?;
    loaders
        .iter()
        .map(|l| l.version.clone())
        .find(|v| !v.contains('-'))
        .or_else(|| loaders.first().map(|l| l.version.clone()))
        .ok_or_else(|| anyhow!("Could not find a Quilt loader version."))
}

/* -------------------------------------------------------------------------- */
/* Forge & NeoForge (installer-profile based)                                  */
/* -------------------------------------------------------------------------- */
#[derive(Debug, Deserialize)]
struct ForgePromotions {
    promos: HashMap<String, String>,
}

async fn ensure_forge_runtime(instance: &instances::LauncherInstance, instance_path: &Path) -> Result<RuntimeLaunchData> {
    let client = reqwest::Client::new();
    let build = resolve_forge_build(&client, &instance.minecraft_version).await?;
    let version = format!("{}-{}", instance.minecraft_version, build);
    run_mod_loader_installer(&client, &version, FORGE_MAVEN, "forge").await?;
    let version_json = read_installed_version_json(&version)?;
    materialize_installed_runtime(&client, instance_path, &version_json).await
}

async fn ensure_neoforge_runtime(instance: &instances::LauncherInstance, instance_path: &Path) -> Result<RuntimeLaunchData> {
    let client = reqwest::Client::new();
    let version = resolve_neoforge_version(&client, &instance.minecraft_version).await?;
    run_mod_loader_installer(&client, &version, NEOFORGE_MAVEN, "neoforge").await?;
    let version_json = read_installed_version_json(&version)?;
    materialize_installed_runtime(&client, instance_path, &version_json).await
}

async fn resolve_forge_build(client: &reqwest::Client, mc_version: &str) -> Result<String> {
    let promos = client
        .get(FORGE_PROMOS)
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .send()
        .await?
        .error_for_status()?
        .json::<ForgePromotions>()
        .await?;
    for key in [format!("{}-latest", mc_version), format!("{}-recommended", mc_version)] {
        if let Some(build) = promos.promos.get(&key) {
            return Ok(build.clone());
        }
    }
    Err(anyhow!("No Forge build is available for Minecraft {}.", mc_version))
}

async fn resolve_neoforge_version(client: &reqwest::Client, mc_version: &str) -> Result<String> {
    let prefix = neoforge_version_prefix(mc_version)
        .ok_or_else(|| anyhow!("NeoForge does not support Minecraft {} (expected a 1.x.y version).", mc_version))?;
    let xml = client
        .get(format!("{}/maven-metadata.xml", NEOFORGE_MAVEN))
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .send()
        .await?
        .error_for_status()?
        .text()
        .await?;
    let mut best: Option<String> = None;
    for chunk in xml.split("<version>").skip(1) {
        let Some(end) = chunk.find("</version>") else { continue };
        let version = chunk[..end].trim().to_string();
        if !version.starts_with(&format!("{}.", prefix)) {
            continue;
        }
        match &best {
            None => best = Some(version),
            Some(current) if compare_versions(&version, current).is_gt() => best = Some(version),
            _ => {}
        }
    }
    best.ok_or_else(|| anyhow!("No NeoForge version found for Minecraft {}.", mc_version))
}

/// Maps a Minecraft version to the NeoForge version prefix. NeoForge versions
/// `>= 20.2` encode the game version as `<minor>.<patch>`, while the initial
/// 1.20.x releases kept Forge's `47.x` numbering.
fn neoforge_version_prefix(mc_version: &str) -> Option<String> {
    let parts: Vec<&str> = mc_version.split('.').collect();
    if parts.len() < 2 {
        return None;
    }
    let minor: u32 = parts[1].parse().ok()?;
    let patch: u32 = parts.get(2).copied().unwrap_or("0").parse().ok()?;
    if minor == 20 && patch <= 1 {
        return Some(format!("47.{}", patch));
    }
    Some(format!("{}.{}", minor, patch))
}

fn compare_versions(a: &str, b: &str) -> std::cmp::Ordering {
    let nums = |s: &str| -> Vec<u64> {
        s.split(|c: char| !c.is_ascii_digit())
            .filter(|p| !p.is_empty())
            .filter_map(|p| p.parse::<u64>().ok())
            .collect()
    };
    nums(a).cmp(&nums(b))
}

async fn run_mod_loader_installer(client: &reqwest::Client, version: &str, maven_base: &str, artifact: &str) -> Result<()> {
    let app = instances::app_dir();
    let installers_dir = app.join("installers");
    fs::create_dir_all(&installers_dir)?;

    let installer_jar = installers_dir.join(format!("{}-{}-installer.jar", artifact, version));
    if !installer_jar.exists() || installer_jar.metadata().map(|m| m.len()).unwrap_or(0) == 0 {
        let url = format!("{}/{}/{}-{}-installer.jar", maven_base, version, artifact, version);
        let bytes = client.get(&url).header(reqwest::header::USER_AGENT, USER_AGENT).send().await?.error_for_status()?.bytes().await?;
        let tmp = installers_dir.join(format!("{}-{}-installer.jar.part", artifact, version));
        fs::write(&tmp, &bytes)?;
        fs::rename(&tmp, &installer_jar)?;
    }

    // The Forge/NeoForge installer requires a launcher profiles file to exist.
    let profiles = app.join("launcher_profiles.json");
    if !profiles.exists() {
        fs::write(&profiles, "{}")?;
    }

    // Idempotent: skip the (slow) install step once the version JSON exists.
    let installed_json = app.join("versions").join(version).join(format!("{}.json", version));
    if installed_json.exists() {
        return Ok(());
    }

    let java = find_java().ok_or_else(|| anyhow!("Java was not detected. Install Java 21, then try installing {} again.", artifact))?;
    let output = Command::new(&java)
        .arg("-jar")
        .arg(&installer_jar)
        .arg("--installClient")
        .arg(&app)
        .current_dir(&app)
        .output()
        .with_context(|| format!("Failed to run the {} installer.", artifact))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let tail = stderr.lines().rev().take(12).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n");
        return Err(anyhow!("{} installer failed:\n{}", artifact, tail));
    }
    Ok(())
}

fn read_installed_version_json(version: &str) -> Result<VersionJson> {
    let json_path = instances::app_dir().join("versions").join(version).join(format!("{}.json", version));
    let raw = fs::read_to_string(&json_path)
        .with_context(|| format!("The installer finished but did not produce {}.", json_path.display()))?;
    serde_json::from_str::<VersionJson>(&raw).map_err(|e| anyhow!("Could not parse {}: {}", json_path.display(), e))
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
    loader: Option<FabricProfile>,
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
    let client_url = version
        .downloads
        .as_ref()
        .and_then(|d| d.client.as_ref())
        .and_then(|c| c.url.as_deref())
        .ok_or_else(|| anyhow!("Version {} is missing its client download URL.", version.id))?;
    download_file(client, client_url, &client_jar).await?;

    let index_path = assets_dir.join("indexes").join(format!("{}.json", version.asset_index.id));
    if let Some(asset_url) = version.asset_index.url.as_deref() {
        download_file(client, asset_url, &index_path).await?;
    }
    download_assets(client, &assets_dir, &index_path).await?;

    let mut libraries = materialize_libraries(client, &libraries_dir, &natives_dir, version).await?;

    let mut main_class = version.main_class.clone().unwrap_or_else(|| "net.minecraft.client.main.Main".to_string());
    let mut game_args = collect_game_args(version.arguments.as_ref(), version.minecraft_arguments.as_ref());

    if let Some(loader) = loader {
        main_class = loader.main_class.clone();
        for lib in loader.libraries {
            let rel = maven_path(&lib.name);
            let target = libraries_dir.join(&rel);
            let url = format!("{}/{}", lib.url.trim_end_matches('/'), rel);
            download_file(client, &url, &target).await?;
            libraries.push(target);
        }
        let extra_args = collect_game_args(loader.arguments.as_ref(), None);
        if !extra_args.is_empty() {
            game_args.extend(extra_args);
        }
    }

    libraries.push(client_jar.clone());

    Ok(RuntimeLaunchData {
        client_jar,
        libraries,
        libraries_dir,
        natives_dir,
        assets_dir,
        asset_index: version.assets.clone().unwrap_or_else(|| version.asset_index.id.clone()),
        main_class,
        game_args,
        jvm_args: Vec::new(),
    })
}

/// Materializes a runtime from a version JSON produced by the Forge/NeoForge
/// installer (already complete, with its libraries downloaded alongside).
async fn materialize_installed_runtime(
    client: &reqwest::Client,
    instance_path: &Path,
    version: &VersionJson,
) -> Result<RuntimeLaunchData> {
    let app = instances::app_dir();
    let libraries_dir = app.join("libraries");
    let assets_dir = app.join("assets");
    let natives_dir = instance_path.join("natives").join(&version.id);
    fs::create_dir_all(&libraries_dir)?;
    fs::create_dir_all(&assets_dir)?;
    fs::create_dir_all(&natives_dir)?;

    // Legacy Forge (1.12.2 and earlier) generates a JSON that inherits from the
    // vanilla version, so its libraries, arguments, and main class must be
    // merged with the parent before we can launch.
    let inherited_parent = match version.inherits_from.as_deref() {
        Some(parent_id) => Some(download_version_json(client, parent_id).await?),
        None => None,
    };
    let merged = inherited_parent
        .as_ref()
        .map(|parent| merge_inherited(version, parent))
        .unwrap_or_else(|| version.clone());

    let index_path = assets_dir.join("indexes").join(format!("{}.json", merged.asset_index.id));
    if let Some(asset_url) = merged.asset_index.url.as_deref() {
        download_file(client, asset_url, &index_path).await?;
    }
    download_assets(client, &assets_dir, &index_path).await?;

    let mut libraries = materialize_libraries(client, &libraries_dir, &natives_dir, &merged).await?;

    // For inherited (legacy) versions the client jar is not a library, so it
    // must be downloaded from the parent and appended to the classpath.
    let client_jar = match version.inherits_from.as_deref() {
        Some(parent_id) => {
            let jar = app.join("versions").join(parent_id).join(format!("{}.jar", parent_id));
            let url = merged
                .downloads
                .as_ref()
                .and_then(|d| d.client.as_ref())
                .and_then(|c| c.url.as_deref())
                .ok_or_else(|| anyhow!("Version {} is missing its client download URL.", version.id))?;
            download_file(client, url, &jar).await?;
            libraries.push(jar.clone());
            jar
        }
        None => app.join("versions").join(&version.id).join(format!("{}.jar", version.id)),
    };

    let main_class = merged.main_class.clone().unwrap_or_else(|| "net.minecraft.client.main.Main".to_string());
    let game_args = collect_game_args(merged.arguments.as_ref(), merged.minecraft_arguments.as_ref());
    let jvm_args = collect_jvm_args(merged.arguments.as_ref());

    Ok(RuntimeLaunchData {
        client_jar,
        libraries,
        libraries_dir,
        natives_dir,
        assets_dir,
        asset_index: merged.assets.clone().unwrap_or_else(|| merged.asset_index.id.clone()),
        main_class,
        game_args,
        jvm_args,
    })
}

fn merge_inherited(child: &VersionJson, parent: &VersionJson) -> VersionJson {
    let mut merged = child.clone();
    if merged.main_class.is_none() {
        merged.main_class = parent.main_class.clone();
    }
    if merged.arguments.is_none() {
        merged.arguments = parent.arguments.clone();
    }
    if merged.minecraft_arguments.is_none() {
        merged.minecraft_arguments = parent.minecraft_arguments.clone();
    }
    if merged.downloads.is_none() {
        merged.downloads = parent.downloads.clone();
    }
    if merged.asset_index.url.is_none() {
        merged.asset_index = parent.asset_index.clone();
    }
    if merged.assets.is_none() {
        merged.assets = parent.assets.clone();
    }
    let mut libraries = parent.libraries.clone();
    libraries.extend(merged.libraries);
    merged.libraries = libraries;
    merged
}

async fn materialize_libraries(
    client: &reqwest::Client,
    libraries_dir: &Path,
    natives_dir: &Path,
    version: &VersionJson,
) -> Result<Vec<PathBuf>> {
    let mut libraries = Vec::new();
    for library in &version.libraries {
        if !rules_allow(library.rules.as_deref()) {
            continue;
        }
        if let Some(downloads) = &library.downloads {
            if let Some(artifact) = &downloads.artifact {
                let target = resolve_library_file(client, libraries_dir, &library.name, Some(artifact), library.url.as_deref()).await?;
                libraries.push(target);
            }
            if let Some(native) = select_native_download(library, downloads) {
                let file_name = native
                    .path
                    .as_deref()
                    .and_then(|p| Path::new(p).file_name().map(|n| n.to_string_lossy().to_string()))
                    .or_else(|| native.url.as_deref().map(|u| u.rsplit('/').next().unwrap_or("native.jar").to_string()))
                    .unwrap_or_else(|| "native.jar".to_string());
                let target = libraries_dir.join("natives").join(&file_name);
                if let Some(url) = native.url.as_deref().filter(|u| !u.is_empty()) {
                    download_file(client, url, &target).await?;
                }
                extract_natives(&target, natives_dir)?;
            }
        } else if let Some(url) = library.url.as_deref().filter(|u| !u.is_empty()) {
            let rel = maven_path(&library.name);
            let target = libraries_dir.join(&rel);
            let full = format!("{}/{}", url.trim_end_matches('/'), rel);
            download_file(client, &full, &target).await?;
            libraries.push(target);
        }
    }
    Ok(libraries)
}

async fn resolve_library_file(
    client: &reqwest::Client,
    libraries_dir: &Path,
    name: &str,
    artifact: Option<&DownloadFile>,
    library_url: Option<&str>,
) -> Result<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(path) = artifact.and_then(|a| a.path.as_deref()) {
        candidates.push(libraries_dir.join(path));
    }
    candidates.push(libraries_dir.join(maven_path(name)));
    if name.split(':').count() > 3 {
        candidates.push(libraries_dir.join(maven_path_no_classifier(name)));
    }
    for candidate in &candidates {
        if candidate.exists() && candidate.metadata().map(|m| m.len()).unwrap_or(0) > 0 {
            return Ok(candidate.clone());
        }
    }
    if let Some(url) = artifact.and_then(|a| a.url.as_deref()).filter(|u| !u.is_empty()) {
        let target = candidates.first().cloned().unwrap_or_else(|| libraries_dir.join(maven_path(name)));
        download_file(client, url, &target).await?;
        return Ok(target);
    }
    if let Some(root) = library_url.filter(|u| !u.is_empty()) {
        let rel = maven_path(name);
        let target = libraries_dir.join(&rel);
        let full = format!("{}/{}", root.trim_end_matches('/'), rel);
        download_file(client, &full, &target).await?;
        return Ok(target);
    }
    Err(anyhow!("Library {} is missing and has no download URL.", name))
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

/// Collects `arguments.jvm` entries (used by Forge/NeoForge 1.17+ for the
/// module-opens flags the SecureJarHandler needs).
fn collect_jvm_args(arguments: Option<&Arguments>) -> Vec<String> {
    let Some(arguments) = arguments else { return Vec::new(); };
    let Some(jvm) = &arguments.jvm else { return Vec::new(); };
    let mut out = Vec::new();
    for arg in jvm {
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
    out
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

    if runtime.jvm_args.is_empty() {
        // Vanilla / Fabric / Quilt: standard JVM flags.
        cmd.push(format!("-Djava.library.path={}", runtime.natives_dir.display()));
        cmd.push("-Dminecraft.launcher.brand=codero-client".to_string());
        cmd.push("-Dminecraft.launcher.version=release27".to_string());
        cmd.push("-cp".to_string());
        cmd.push(classpath);
    } else {
        // Forge / NeoForge: honor the generated JVM arguments (which carry the
        // required module-opens flags), substituting the resolved paths.
        for arg in &runtime.jvm_args {
            let value = arg
                .replace("${classpath}", &classpath)
                .replace("${natives_directory}", &runtime.natives_dir.display().to_string())
                .replace("${library_directory}", &runtime.libraries_dir.display().to_string())
                .replace("${version_name}", version_name)
                .replace("${launcher_name}", "codero-client")
                .replace("${launcher_version}", "release27");
            if !value.trim().is_empty() {
                cmd.push(value);
            }
        }
    }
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

/// Same as `maven_path` but ignores the classifier. Some installers place the
/// patched client jar without its classifier suffix while the version JSON
/// still references the classified coordinate.
fn maven_path_no_classifier(name: &str) -> String {
    let (coord, ext) = name.split_once('@').unwrap_or((name, "jar"));
    let parts: Vec<&str> = coord.split(':').collect();
    if parts.len() < 3 {
        return maven_path(name);
    }
    let group = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    format!("{}/{}/{}/{}-{}.{}", group, artifact, version, artifact, version, ext)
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
