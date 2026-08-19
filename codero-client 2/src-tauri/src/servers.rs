use crate::minecraft;
use anyhow::Result;
use serde::{Deserialize, Serialize};

const STATUS_API: &str = "https://api.mcsrvstat.us/3";
const USER_AGENT: &str = "CoderoClient/1.0.26 (server-browser)";
const MODRINTH_SEARCH: &str = "https://api.modrinth.com/v2/search";

#[derive(Debug, Deserialize)]
pub struct ServerSearchRequest {
    pub query: Option<String>,
    pub tag: Option<String>,
    pub limit: Option<usize>,
    pub offset: Option<usize>,
}

#[derive(Debug, Serialize, Clone)]
pub struct ServerEntry {
    pub id: String,
    pub name: String,
    pub address: String,
    pub description: String,
    pub tags: Vec<String>,
    pub region: String,
    pub online: bool,
    pub players_online: Option<u32>,
    pub players_max: Option<u32>,
    pub version: Option<String>,
    pub icon_url: Option<String>,
    pub source_url: String,
}

#[derive(Debug, Deserialize)]
struct ServerStatus {
    online: bool,
    icon: Option<String>,
    version: Option<String>,
    players: Option<Players>,
}

#[derive(Debug, Deserialize)]
struct Players {
    online: Option<u32>,
    max: Option<u32>,
}

#[derive(Clone)]
struct SeedServer {
    id: &'static str,
    name: &'static str,
    address: &'static str,
    description: &'static str,
    tags: &'static [&'static str],
    region: &'static str,
}


#[derive(Debug, Deserialize)]
struct ModrinthSearchResponse {
    hits: Vec<ModrinthServerHit>,
}

#[derive(Debug, Deserialize)]
struct ModrinthServerHit {
    project_id: String,
    slug: String,
    title: String,
    description: String,
    categories: Option<Vec<String>>,
    icon_url: Option<String>,
}

const SERVERS: &[SeedServer] = &[
    SeedServer { id: "hypixel", name: "Hypixel", address: "mc.hypixel.net", description: "Large minigame network with SkyBlock, Bed Wars, SkyWars, arcade games, and PvP.", tags: &["Minigames", "PvP", "Skyblock", "Network", "English"], region: "US" },
    SeedServer { id: "mcc-island", name: "MCC Island", address: "play.mccisland.net", description: "Competitive Minecraft Championship style games and cosmetic progression.", tags: &["Minigames", "Competitive", "PvP", "Social", "English"], region: "US/EU" },
    SeedServer { id: "wynncraft", name: "Wynncraft", address: "play.wynncraft.com", description: "Massive Minecraft MMORPG server with quests, classes, dungeons, and custom content.", tags: &["RPG", "MMO", "Questing", "Classes", "Custom Content"], region: "US/EU" },
    SeedServer { id: "cubecraft", name: "CubeCraft", address: "play.cubecraft.net", description: "Network server focused on polished minigames, SkyBlock, PvP, and seasonal events.", tags: &["Minigames", "Skyblock", "PvP", "Network", "Crossplay"], region: "EU" },
    SeedServer { id: "mineberry", name: "MineBerry", address: "mc.mineberry.org", description: "Survival, skyblock, prison, and community modes with progression systems.", tags: &["Survival Mode", "Skyblock", "Prison", "Economy", "SMP"], region: "EU" },
    SeedServer { id: "jartex", name: "JartexNetwork", address: "jartexnetwork.com", description: "Public network with factions, prison, skyblock, bed wars, and PvP modes.", tags: &["Factions", "Prison", "Skyblock", "Bed Wars", "PvP"], region: "EU" },
    SeedServer { id: "pvpwars", name: "PvPWars", address: "pvpwars.net", description: "PvP-centered network with skyblock, prisons, and seasonal competitive resets.", tags: &["PvP", "Skyblock", "Prison", "Competitive", "Teams"], region: "US" },
    SeedServer { id: "complex", name: "Complex Gaming", address: "hub.mc-complex.com", description: "Large network known for Pixelmon, survival, skyblock, prison, and modded servers.", tags: &["Modded", "Pokémon", "Survival Mode", "Skyblock", "Network"], region: "US" },
    SeedServer { id: "poke-central", name: "PokeCentral", address: "pokecentral.org", description: "Pokémon-style modded Minecraft network with survival progression and community features.", tags: &["Modded", "Pokémon", "Survival Mode", "Social", "English"], region: "US" },
    SeedServer { id: "mc-central", name: "Minecraft Central", address: "mc-central.net", description: "Classic public server network with survival, skyblock, prison, factions, and minigames.", tags: &["Survival Mode", "Skyblock", "Prison", "Factions", "Minigames"], region: "US/EU" },
];

#[tauri::command]
pub async fn search_servers(req: ServerSearchRequest) -> Result<Vec<ServerEntry>, String> {
    search_servers_inner(req).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn launch_server(instance_id: String, ram_mb: u32, address: String) -> Result<minecraft::LaunchPlan, String> {
    minecraft::launch_instance_to_server(instance_id, ram_mb, address).await
}

async fn search_servers_inner(req: ServerSearchRequest) -> Result<Vec<ServerEntry>> {
    let query = req.query.unwrap_or_default().to_lowercase();
    let tag = req.tag.unwrap_or_default().to_lowercase();
    let offset = req.offset.unwrap_or(0);
    let limit = req.limit.unwrap_or(20).clamp(1, 40);
    let client = reqwest::Client::builder().user_agent(USER_AGENT).build()?;

    // Try Modrinth's public search index first. If their server index changes or is unavailable,
    // keep the launcher useful with curated public entries and live status checks.
    if let Ok(mut modrinth) = fetch_modrinth_server_index(&client, &query, &tag, limit, offset).await {
        if !modrinth.is_empty() {
            for entry in &mut modrinth {
                if let Ok(status) = fetch_status(&client, &entry.address).await {
                    entry.online = status.online;
                    entry.players_online = status.players.as_ref().and_then(|p| p.online);
                    entry.players_max = status.players.as_ref().and_then(|p| p.max);
                    entry.version = status.version;
                    if entry.icon_url.is_none() { entry.icon_url = status.icon; }
                }
            }
            return Ok(modrinth);
        }
    }

    let filtered: Vec<SeedServer> = SERVERS
        .iter()
        .filter(|server| {
            let matches_query = query.trim().is_empty()
                || server.name.to_lowercase().contains(&query)
                || server.address.to_lowercase().contains(&query)
                || server.description.to_lowercase().contains(&query)
                || server.tags.iter().any(|t| t.to_lowercase().contains(&query));
            let matches_tag = tag.trim().is_empty()
                || tag == "all"
                || server.tags.iter().any(|t| t.to_lowercase() == tag);
            matches_query && matches_tag
        })
        .skip(offset)
        .take(limit)
        .cloned()
        .collect();

    let mut out = Vec::new();
    for server in filtered {
        let status = fetch_status(&client, server.address).await.ok();
        out.push(ServerEntry {
            id: server.id.to_string(),
            name: server.name.to_string(),
            address: server.address.to_string(),
            description: server.description.to_string(),
            tags: server.tags.iter().map(|t| t.to_string()).collect(),
            region: server.region.to_string(),
            online: status.as_ref().map(|s| s.online).unwrap_or(false),
            players_online: status.as_ref().and_then(|s| s.players.as_ref().and_then(|p| p.online)),
            players_max: status.as_ref().and_then(|s| s.players.as_ref().and_then(|p| p.max)),
            version: status.as_ref().and_then(|s| s.version.clone()),
            icon_url: status.as_ref().and_then(|s| s.icon.clone()),
            source_url: "https://modrinth.com/discover/servers".to_string(),
        });
    }
    Ok(out)
}

async fn fetch_modrinth_server_index(client: &reqwest::Client, query: &str, tag: &str, limit: usize, offset: usize) -> Result<Vec<ServerEntry>> {
    let mut facets = vec!["[\"project_type:server\"]".to_string()];
    if !tag.trim().is_empty() && tag != "all" {
        facets.push(format!("[\"categories:{}\"]", tag));
    }
    let facets = format!("[{}]", facets.join(","));
    let limit_s = limit.to_string();
    let offset_s = offset.to_string();
    let parsed = client
        .get(MODRINTH_SEARCH)
        .query(&[
            ("query", query),
            ("facets", facets.as_str()),
            ("limit", limit_s.as_str()),
            ("offset", offset_s.as_str()),
        ])
        .send()
        .await?
        .error_for_status()?
        .json::<ModrinthSearchResponse>()
        .await?;

    Ok(parsed.hits.into_iter().map(|hit| {
        let address = hit.slug.replace('-', ".");
        let tags = hit.categories.unwrap_or_default();
        ServerEntry {
            id: hit.project_id,
            name: hit.title,
            address,
            description: hit.description,
            tags,
            region: "Listed".to_string(),
            online: false,
            players_online: None,
            players_max: None,
            version: None,
            icon_url: hit.icon_url,
            source_url: format!("https://modrinth.com/server/{}", hit.slug),
        }
    }).collect())
}

async fn fetch_status(client: &reqwest::Client, address: &str) -> Result<ServerStatus> {
    let encoded = address.replace('/', "%2F");
    let response = client
        .get(format!("{}/{}", STATUS_API, encoded))
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .send()
        .await?
        .error_for_status()?;
    response.json::<ServerStatus>().await.map_err(Into::into)
}
