use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};

const CURSEFORGE_API: &str = "https://api.curseforge.com/v1";
const MINECRAFT_GAME_ID: u32 = 432;
/// Bundled default API key so the browser works out of the box. Prefer the
/// `CURSEFORGE_API_KEY` environment variable when present (it wins).
const DEFAULT_CURSEFORGE_API_KEY: &str = "$2a$10$nQfT.6SM4S0nExxptRr7le6wPnTRZN3LExm4.UAn3e.cq7cLoBSZW";

#[derive(Debug, Deserialize)]
pub struct CurseForgeSearchRequest {
    pub query: String,
    pub api_key: String,
    pub game_version: String,
    pub class_id: Option<u32>,
    pub limit: u32,
    pub offset: Option<u32>,
}

#[derive(Debug, Serialize)]
pub struct CurseForgeProject {
    pub id: u64,
    pub name: String,
    pub summary: Option<String>,
    pub slug: Option<String>,
    pub download_count: Option<f64>,
    pub logo_url: Option<String>,
    pub website_url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct CurseSearchResponse {
    data: Vec<CurseMod>,
}

#[derive(Debug, Deserialize)]
struct CurseMod {
    id: u64,
    name: String,
    summary: Option<String>,
    slug: Option<String>,
    #[serde(rename = "downloadCount")]
    download_count: Option<f64>,
    logo: Option<CurseAsset>,
    links: Option<CurseLinks>,
}

#[derive(Debug, Deserialize)]
struct CurseAsset {
    url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct CurseLinks {
    #[serde(rename = "websiteUrl")]
    website_url: Option<String>,
}

#[tauri::command]
pub async fn search_curseforge(req: CurseForgeSearchRequest) -> Result<Vec<CurseForgeProject>, String> {
    search_curseforge_inner(req).await.map_err(|e| e.to_string())
}

async fn search_curseforge_inner(req: CurseForgeSearchRequest) -> Result<Vec<CurseForgeProject>> {
    let api_key = if req.api_key.trim().is_empty() {
        std::env::var("CURSEFORGE_API_KEY")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_CURSEFORGE_API_KEY.to_string())
    } else {
        req.api_key.clone()
    };

    if api_key.trim().is_empty() {
        return Err(anyhow!("CurseForge is not connected. Set the CURSEFORGE_API_KEY environment variable."));
    }

    let client = reqwest::Client::new();
    let mut query: Vec<(&str, String)> = vec![
        ("gameId", MINECRAFT_GAME_ID.to_string()),
        ("searchFilter", req.query),
        ("pageSize", req.limit.min(50).to_string()),
        ("index", req.offset.unwrap_or(0).to_string()),
    ];

    if !req.game_version.trim().is_empty() {
        query.push(("gameVersion", req.game_version));
    }
    if let Some(class_id) = req.class_id {
        query.push(("classId", class_id.to_string()));
    }

    let response = client
        .get(format!("{}/mods/search", CURSEFORGE_API))
        .header("Accept", "application/json")
        .header("x-api-key", api_key)
        .query(&query)
        .send()
        .await?
        .error_for_status()?;

    let parsed = response.json::<CurseSearchResponse>().await?;
    Ok(parsed
        .data
        .into_iter()
        .map(|item| CurseForgeProject {
            id: item.id,
            name: item.name,
            summary: item.summary,
            slug: item.slug,
            download_count: item.download_count,
            logo_url: item.logo.and_then(|logo| logo.url),
            website_url: item.links.and_then(|links| links.website_url),
        })
        .collect())
}
