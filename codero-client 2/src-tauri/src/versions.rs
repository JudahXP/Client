use crate::instances;
use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

const VERSION_MANIFEST: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct MinecraftVersion {
    pub id: String,
    #[serde(rename = "type")]
    pub version_type: String,
    pub url: String,
    #[serde(rename = "releaseTime")]
    pub release_time: String,
}

#[derive(Debug, Deserialize)]
struct VersionManifest {
    versions: Vec<MinecraftVersion>,
}

#[derive(Debug, Deserialize)]
pub struct PrepareRuntimeRequest {
    pub instance_id: String,
}

#[derive(Debug, Serialize)]
pub struct RuntimeReport {
    pub instance_id: String,
    pub minecraft_version: String,
    pub loader: String,
    pub installed_files: Vec<String>,
    pub notes: Vec<String>,
}

#[tauri::command]
pub async fn list_minecraft_versions(include_snapshots: bool) -> Result<Vec<MinecraftVersion>, String> {
    list_versions_inner(include_snapshots).await.map_err(|e| e.to_string())
}

async fn list_versions_inner(include_snapshots: bool) -> Result<Vec<MinecraftVersion>> {
    let client = reqwest::Client::new();
    let response = client.get(VERSION_MANIFEST).send().await?.error_for_status()?;
    let manifest = response.json::<VersionManifest>().await?;
    Ok(manifest
        .versions
        .into_iter()
        .filter(|v| include_snapshots || v.version_type == "release")
        .collect())
}

#[tauri::command]
pub async fn prepare_runtime(req: PrepareRuntimeRequest) -> Result<RuntimeReport, String> {
    prepare_runtime_inner(req).await.map_err(|e| e.to_string())
}

async fn prepare_runtime_inner(req: PrepareRuntimeRequest) -> Result<RuntimeReport> {
    let instance = instances::load_instance(&req.instance_id)?;
    let instance_path = PathBuf::from(&instance.path);
    let runtime_dir = instance_path.join("runtime").join(&instance.minecraft_version);
    fs::create_dir_all(&runtime_dir)?;

    let versions = list_versions_inner(true).await?;
    let Some(version) = versions.into_iter().find(|v| v.id == instance.minecraft_version) else {
        return Err(anyhow!("Minecraft version {} was not found in Mojang's manifest.", instance.minecraft_version));
    };

    let client = reqwest::Client::new();
    let version_json = client.get(&version.url).send().await?.error_for_status()?.text().await?;
    let manifest_path = runtime_dir.join("version.json");
    fs::write(&manifest_path, version_json)?;

    let loader_note = match instance.loader.as_str() {
        "vanilla" => "Vanilla runtime metadata prepared. Play will download missing libraries/assets and launch.",
        "fabric" => "Fabric selected. Play will download Fabric loader metadata, libraries/assets, and launch.",
        "quilt" => "Quilt selected. Play will download Quilt loader metadata, libraries/assets, and launch.",
        "forge" => "Forge selected. Play will run the Forge installer once, then download libraries/assets and launch.",
        "neoforge" => "NeoForge selected. Play will run the NeoForge installer once, then download libraries/assets and launch.",
        other => return Err(anyhow!("Unsupported loader: {}", other)),
    };

    Ok(RuntimeReport {
        instance_id: instance.id,
        minecraft_version: instance.minecraft_version,
        loader: instance.loader,
        installed_files: vec![manifest_path.display().to_string()],
        notes: vec![loader_note.to_string()],
    })
}
