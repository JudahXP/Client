use crate::instances;
use anyhow::{anyhow, Context, Result};
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

const MODRINTH_API: &str = "https://api.modrinth.com/v2";
const USER_AGENT: &str = "CoderoClient/1.0.27 (Minecraft client; contact: Codero Devs)";

#[derive(Debug, Deserialize)]
pub struct ModrinthSearchRequest {
    pub query: String,
    pub project_type: String,
    pub game_version: String,
    pub loader: String,
    pub limit: u32,
    pub offset: Option<u32>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ModrinthProject {
    pub project_id: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    pub project_type: String,
    pub downloads: u64,
    pub follows: u64,
    pub icon_url: Option<String>,
    pub author: Option<String>,
    pub versions: Option<Vec<String>>,
    pub categories: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
struct SearchResponse {
    hits: Vec<ModrinthProject>,
}

#[derive(Debug, Deserialize)]
struct ProjectInfo {
    project_type: String,
    title: String,
    icon_url: Option<String>,
}

#[derive(Debug, Deserialize, Clone)]
struct VersionInfo {
    id: String,
    name: String,
    version_number: String,
    files: Vec<VersionFile>,
    dependencies: Vec<VersionDependency>,
}

#[derive(Debug, Deserialize, Clone)]
struct VersionFile {
    url: String,
    filename: String,
    primary: bool,
    hashes: Option<FileHashes>,
}

#[derive(Debug, Deserialize, Clone)]
struct FileHashes {
    sha1: Option<String>,
}

#[derive(Debug, Deserialize, Clone)]
struct VersionDependency {
    version_id: Option<String>,
    project_id: Option<String>,
    dependency_type: String,
}

#[derive(Debug, Serialize)]
pub struct InstallReport {
    pub project_id: String,
    pub target_folder: String,
    pub installed: Vec<String>,
    pub skipped: Vec<String>,
    pub notes: Vec<String>,
}

#[tauri::command]
pub async fn search_modrinth(req: ModrinthSearchRequest) -> Result<Vec<ModrinthProject>, String> {
    search_modrinth_inner(req).await.map_err(|e| e.to_string())
}

async fn search_modrinth_inner(req: ModrinthSearchRequest) -> Result<Vec<ModrinthProject>> {
    let client = reqwest::Client::new();
    let query_value = match req.query.trim() {
        "" if req.project_type == "shader" => "shader".to_string(),
        "" if req.project_type == "resourcepack" => "resource pack".to_string(),
        "" => "fabric".to_string(),
        value => value.to_string(),
    };

    let mut facets: Vec<Vec<String>> = vec![vec![format!("project_type:{}", req.project_type)]];
    if !req.game_version.trim().is_empty() {
        facets.push(vec![format!("versions:{}", req.game_version)]);
    }
    if req.project_type == "mod" && !req.loader.trim().is_empty() {
        facets.push(vec![format!("categories:{}", req.loader)]);
    }

    let facets_json = serde_json::to_string(&facets)?;
    let limit = req.limit.min(100).to_string();
    let offset = req.offset.unwrap_or(0).to_string();
    let response = client
        .get(format!("{}/search", MODRINTH_API))
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .query(&[
            ("query", query_value.as_str()),
            ("facets", facets_json.as_str()),
            ("limit", limit.as_str()),
            ("offset", offset.as_str()),
        ])
        .send()
        .await?;

    if response.status().is_server_error() {
        // Modrinth can occasionally return 500 for a tight facet combination. Retry with
        // the same user query but fewer facets so the browser never dead-ends on a server bug.
        let loose = client
            .get(format!("{}/search", MODRINTH_API))
            .header(reqwest::header::USER_AGENT, USER_AGENT)
            .query(&[
                ("query", query_value.as_str()),
                ("limit", limit.as_str()),
                ("offset", offset.as_str()),
            ])
            .send()
            .await?
            .error_for_status()?;
        let data = loose.json::<SearchResponse>().await?;
        return Ok(data.hits.into_iter().filter(|p| p.project_type == req.project_type).collect());
    }

    let data = response.error_for_status()?.json::<SearchResponse>().await?;
    Ok(data.hits)
}

#[tauri::command]
pub async fn install_modrinth_project(
    project_id: String,
    instance_id: String,
    game_version: String,
    loader: String,
) -> Result<InstallReport, String> {
    install_modrinth_project_inner(project_id, instance_id, game_version, loader)
        .await
        .map_err(|e| e.to_string())
}

async fn install_modrinth_project_inner(
    project_id: String,
    instance_id: String,
    game_version: String,
    loader: String,
) -> Result<InstallReport> {
    let client = reqwest::Client::new();
    let instance = instances::load_instance(&instance_id)?;
    let instance_path = PathBuf::from(instance.path);

    let project = get_project(&client, &project_id).await?;
    if project.project_type == "modpack" {
        return Err(anyhow!("Modpack installation is not wired yet. Use individual mods/packs in this release."));
    }

    let target_folder = folder_for_project_type(&project.project_type);
    let target_path = instance_path.join(target_folder);
    fs::create_dir_all(&target_path)?;

    let version = latest_version(&client, &project_id, &project.project_type, &game_version, &loader).await?;
    let mut report = InstallReport {
        project_id: project_id.clone(),
        target_folder: target_folder.to_string(),
        installed: Vec::new(),
        skipped: Vec::new(),
        notes: vec![format!("Selected {} {}", project.title, version.version_number)],
    };

    let mut visited = HashSet::new();
    download_version_recursive(
        &client,
        &version,
        &project.project_type,
        &game_version,
        &loader,
        &instance_path,
        &mut report,
        &mut visited,
    )
    .await?;

    for file_name in &report.installed {
        let meta_path = target_path.join(format!("{}.codero.json", file_name));
        let meta = serde_json::json!({ "title": project.title, "icon_url": project.icon_url });
        let _ = fs::write(meta_path, serde_json::to_string_pretty(&meta).unwrap_or_default());
    }

    Ok(report)
}

async fn get_project(client: &reqwest::Client, project_id: &str) -> Result<ProjectInfo> {
    let response = client
        .get(format!("{}/project/{}", MODRINTH_API, project_id))
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .send()
        .await?
        .error_for_status()?;
    Ok(response.json::<ProjectInfo>().await?)
}

async fn get_version(client: &reqwest::Client, version_id: &str) -> Result<VersionInfo> {
    let response = client
        .get(format!("{}/version/{}", MODRINTH_API, version_id))
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .send()
        .await?
        .error_for_status()?;
    Ok(response.json::<VersionInfo>().await?)
}

async fn latest_version(
    client: &reqwest::Client,
    project_id: &str,
    project_type: &str,
    game_version: &str,
    loader: &str,
) -> Result<VersionInfo> {
    let mut query: Vec<(&str, String)> = vec![("game_versions", serde_json::to_string(&vec![game_version])?)];
    if project_type == "mod" && !loader.trim().is_empty() {
        query.push(("loaders", serde_json::to_string(&vec![loader])?));
    }

    let response = client
        .get(format!("{}/project/{}/version", MODRINTH_API, project_id))
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .query(&query)
        .send()
        .await?
        .error_for_status()?;

    let versions = response.json::<Vec<VersionInfo>>().await?;
    versions
        .into_iter()
        .next()
        .ok_or_else(|| anyhow!("No compatible Modrinth version found for Minecraft {}{}.", game_version, if loader.is_empty() { "".into() } else { format!(" / {}", loader) }))
}

async fn download_version_recursive(
    client: &reqwest::Client,
    version: &VersionInfo,
    project_type: &str,
    game_version: &str,
    loader: &str,
    instance_path: &Path,
    report: &mut InstallReport,
    visited: &mut HashSet<String>,
) -> Result<()> {
    if !visited.insert(version.id.clone()) {
        return Ok(());
    }

    let file = version
        .files
        .iter()
        .find(|file| file.primary)
        .or_else(|| version.files.first())
        .ok_or_else(|| anyhow!("Version {} has no downloadable file.", version.name))?
        .clone();

    let target_folder = folder_for_project_type(project_type);
    let target_path = instance_path.join(target_folder);
    fs::create_dir_all(&target_path)?;
    download_file(client, &file, &target_path, report).await?;

    for dependency in &version.dependencies {
        if dependency.dependency_type != "required" {
            continue;
        }

        let dep_version = if let Some(version_id) = &dependency.version_id {
            Some(get_version(client, version_id).await?)
        } else if let Some(project_id) = &dependency.project_id {
            let dep_project = get_project(client, project_id).await?;
            Some(latest_version(client, project_id, &dep_project.project_type, game_version, loader).await?)
        } else {
            None
        };

        if let Some(dep_version) = dep_version {
            report.notes.push(format!("Installing required dependency {}", dep_version.version_number));
            Box::pin(download_version_recursive(
                client,
                &dep_version,
                "mod",
                game_version,
                loader,
                instance_path,
                report,
                visited,
            ))
            .await?;
        }
    }

    Ok(())
}

async fn download_file(
    client: &reqwest::Client,
    file: &VersionFile,
    target_path: &Path,
    report: &mut InstallReport,
) -> Result<()> {
    let out_path = target_path.join(&file.filename);
    if out_path.exists() {
        if verify_existing_hash(&out_path, file.hashes.as_ref().and_then(|h| h.sha1.as_deref()))? {
            report.skipped.push(file.filename.clone());
            return Ok(());
        }
    }

    let bytes = client
        .get(&file.url)
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;

    if let Some(expected) = file.hashes.as_ref().and_then(|h| h.sha1.as_deref()) {
        let mut hasher = Sha1::new();
        hasher.update(&bytes);
        let actual = hex::encode(hasher.finalize());
        if actual != expected {
            return Err(anyhow!("Hash mismatch for {}. Expected {}, got {}.", file.filename, expected, actual));
        }
    }

    fs::write(&out_path, &bytes).with_context(|| format!("Could not write {}", out_path.display()))?;
    report.installed.push(file.filename.clone());
    Ok(())
}

fn verify_existing_hash(path: &Path, expected_sha1: Option<&str>) -> Result<bool> {
    let Some(expected) = expected_sha1 else {
        return Ok(true);
    };
    let bytes = fs::read(path)?;
    let mut hasher = Sha1::new();
    hasher.update(bytes);
    let actual = hex::encode(hasher.finalize());
    Ok(actual == expected)
}

fn folder_for_project_type(project_type: &str) -> &'static str {
    match project_type {
        "resourcepack" => "resourcepacks",
        "shader" => "shaderpacks",
        _ => "mods",
    }
}
