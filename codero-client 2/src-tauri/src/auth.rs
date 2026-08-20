use crate::instances;
use anyhow::{anyhow, Result};
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine as _};
use std::fs;
use std::process::Command;

/// Bundled default Microsoft public-client Application ID so device-code login
/// works out of the box. `CODERO_MS_CLIENT_ID` (env) or the saved
/// `ms-client-id.txt` file take precedence when present.
const DEFAULT_MICROSOFT_CLIENT_ID: &str = "71241d08-e7e6-4de1-a1cf-b4c5242369e1";

const DEVICE_CODE_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode";
const TOKEN_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
const XBL_AUTH_URL: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_AUTH_URL: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_LOGIN_URL: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";
const MC_ENTITLEMENTS_URL: &str = "https://api.minecraftservices.com/entitlements/mcstore";

fn microsoft_client_id() -> String {
    std::env::var("CODERO_MS_CLIENT_ID")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .or_else(|| {
            std::fs::read_to_string(instances::app_dir().join("ms-client-id.txt"))
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        })
        .unwrap_or_else(|| DEFAULT_MICROSOFT_CLIENT_ID.to_string())
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AccountState {
    pub logged_in: bool,
    pub username: Option<String>,
    pub uuid: Option<String>,
    pub skin_url: Option<String>,
    pub note: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct MinecraftSession {
    pub username: String,
    pub uuid: String,
    pub access_token: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct StoredAccount {
    username: String,
    uuid: String,
    skin_url: Option<String>,
    minecraft_access_token: String,
    expires_at: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct PendingDeviceLogin {
    device_code: String,
    interval: u64,
    expires_at: String,
}

#[derive(Debug, Serialize)]
pub struct AuthStart {
    pub login_url: String,
    pub verification_uri: String,
    pub user_code: String,
    pub expires_in: u64,
    pub device_code_note: String,
}

#[derive(Debug, Deserialize)]
struct DeviceCodeResponse {
    device_code: String,
    user_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: Option<u64>,
    message: Option<String>,
}

#[derive(Debug, Deserialize)]
struct MicrosoftTokenResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: Option<u64>,
}

#[derive(Debug, Deserialize)]
struct OAuthErrorResponse {
    error: String,
    error_description: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct OfflinePlayerRequest {
    pub username: String,
}

#[derive(Debug, Deserialize)]
struct XblDisplayClaims {
    xui: Vec<XuiClaim>,
}

#[derive(Debug, Deserialize)]
struct XuiClaim {
    uhs: String,
}

#[derive(Debug, Deserialize)]
struct XblResponse {
    #[serde(rename = "Token")]
    token: String,
    #[serde(rename = "DisplayClaims")]
    display_claims: XblDisplayClaims,
}

#[derive(Debug, Deserialize)]
struct MinecraftLoginResponse {
    access_token: String,
    expires_in: u64,
}

#[derive(Debug, Deserialize)]
struct EntitlementsResponse {
    items: Vec<EntitlementItem>,
}

#[derive(Debug, Deserialize)]
struct EntitlementItem {
    name: Option<String>,
}

#[derive(Debug, Deserialize)]
struct MinecraftProfileResponse {
    id: String,
    name: String,
    skins: Option<Vec<MinecraftSkin>>,
}

#[derive(Debug, Deserialize)]
struct MinecraftSkin {
    url: Option<String>,
    state: Option<String>,
}

#[derive(Debug, Deserialize)]
struct MojangNameProfile {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize)]
struct MojangSessionProfile {
    name: String,
}

fn account_path() -> std::path::PathBuf {
    instances::app_dir().join("account.json")
}

fn pending_path() -> std::path::PathBuf {
    instances::app_dir().join("pending-login.json")
}

fn default_account() -> AccountState {
    AccountState {
        logged_in: false,
        username: None,
        uuid: None,
        skin_url: None,
        note: "Not signed in. The launcher shows a Sign In preview until Microsoft returns your Minecraft profile.".to_string(),
    }
}

fn public_account(stored: StoredAccount) -> AccountState {
    AccountState {
        logged_in: true,
        username: Some(stored.username),
        uuid: Some(stored.uuid),
        skin_url: stored.skin_url,
        note: "Microsoft account connected. Minecraft launch is enabled for supported loaders.".to_string(),
    }
}

fn load_stored_account() -> Result<StoredAccount> {
    let path = account_path();
    let raw = fs::read_to_string(path)?;
    let stored = serde_json::from_str::<StoredAccount>(&raw)?;
    Ok(stored)
}

pub fn minecraft_session() -> Result<MinecraftSession> {
    if let Ok(stored) = load_stored_account() {
        let expires_at = chrono::DateTime::parse_from_rfc3339(&stored.expires_at)?.with_timezone(&Utc);
        if expires_at > Utc::now() + Duration::minutes(2) {
            return Ok(MinecraftSession {
                username: stored.username,
                uuid: stored.uuid,
                access_token: stored.minecraft_access_token,
            });
        }
    }
    // Local launch fallback: starts Minecraft without Microsoft auth so users can sign in through in-game mods such as Essential.
    Ok(MinecraftSession {
        username: "CoderoPlayer".to_string(),
        uuid: "00000000000000000000000000000000".to_string(),
        access_token: "0".to_string(),
    })
}

#[tauri::command]
pub fn account_state() -> Result<AccountState, String> {
    let path = account_path();
    if !path.exists() {
        return Ok(default_account());
    }
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let stored = serde_json::from_str::<StoredAccount>(&raw).map_err(|e| e.to_string())?;
    Ok(public_account(stored))
}

#[tauri::command]
pub async fn start_microsoft_login() -> Result<AuthStart, String> {
    start_microsoft_login_inner().await.map_err(|e| e.to_string())
}

async fn start_microsoft_login_inner() -> Result<AuthStart> {
    fs::create_dir_all(instances::app_dir())?;
    let client = reqwest::Client::builder()
        .user_agent("CoderoClient/1.0.27")
        .build()?;
    let client_id = microsoft_client_id();
    if client_id.trim().is_empty() {
        return Err(anyhow!("Microsoft login needs a registered Azure public-client Application ID. Add it in Account > Login Setup, then try again."));
    }

    async fn request_device_code(client: &reqwest::Client, client_id: &str, scope: &str) -> Result<DeviceCodeResponse> {
        let body = format!(
            "client_id={}&scope={}",
            urlencoding::encode(client_id),
            urlencoding::encode(scope)
        );
        let raw = client
            .post(DEVICE_CODE_URL)
            .header(reqwest::header::CONTENT_TYPE, "application/x-www-form-urlencoded")
            .body(body)
            .send()
            .await?;
        let status = raw.status();
        let text = raw.text().await.unwrap_or_default();
        if !status.is_success() {
            if let Ok(err) = serde_json::from_str::<OAuthErrorResponse>(&text) {
                return Err(anyhow!("Microsoft login setup failed: {}", err.error_description.unwrap_or(err.error)));
            }
            return Err(anyhow!("Microsoft login setup failed: HTTP {} {}", status, text));
        }
        serde_json::from_str::<DeviceCodeResponse>(&text).map_err(Into::into)
    }

    let response = match request_device_code(&client, &client_id, "XboxLive.signin offline_access").await {
        Ok(value) => value,
        Err(first_error) => {
            // Some Microsoft client IDs reject the XboxLive scope on device-code.
            // Retry the legacy Minecraft/Xbox scope before surfacing a clean error.
            match request_device_code(&client, &client_id, "service::user.auth.xboxlive.com::MBI_SSL offline_access").await {
                Ok(value) => value,
                Err(_) => return Err(first_error),
            }
        }
    };

    let pending = PendingDeviceLogin {
        device_code: response.device_code.clone(),
        interval: response.interval.unwrap_or(5).max(3),
        expires_at: (Utc::now() + Duration::seconds(response.expires_in as i64)).to_rfc3339(),
    };
    fs::write(pending_path(), serde_json::to_string_pretty(&pending)?)?;

    #[cfg(target_os = "macos")]
    let _ = Command::new("open").arg(&response.verification_uri).spawn();
    #[cfg(target_os = "windows")]
    let _ = Command::new("cmd").args(["/C", "start", &response.verification_uri]).spawn();
    #[cfg(target_os = "linux")]
    let _ = Command::new("xdg-open").arg(&response.verification_uri).spawn();

    Ok(AuthStart {
        login_url: response.verification_uri.clone(),
        verification_uri: response.verification_uri,
        user_code: response.user_code,
        expires_in: response.expires_in,
        device_code_note: response.message.unwrap_or_else(|| "Browser opened. Enter the shown code, then wait for the launcher to finish sign in.".to_string()),
    })
}

#[tauri::command]
pub async fn poll_microsoft_login() -> Result<AccountState, String> {
    poll_microsoft_login_inner().await.map_err(|e| e.to_string())
}

async fn poll_microsoft_login_inner() -> Result<AccountState> {
    let pending_raw = fs::read_to_string(pending_path()).map_err(|_| anyhow!("Start Microsoft login first."))?;
    let pending = serde_json::from_str::<PendingDeviceLogin>(&pending_raw)?;
    let expires_at = chrono::DateTime::parse_from_rfc3339(&pending.expires_at)?.with_timezone(&Utc);
    if expires_at <= Utc::now() {
        let _ = fs::remove_file(pending_path());
        return Err(anyhow!("Microsoft login code expired. Start login again."));
    }

    let client_id = microsoft_client_id();
    if client_id.trim().is_empty() { return Err(anyhow!("Microsoft login setup is missing. Add a public-client Application ID first.")); }
    let client = reqwest::Client::new();
    let raw_response = client
        .post(TOKEN_URL)
        .form(&[
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
            ("client_id", client_id.as_str()),
            ("device_code", pending.device_code.as_str()),
        ])
        .send()
        .await?;

    if !raw_response.status().is_success() {
        let status = raw_response.status();
        let text = raw_response.text().await.unwrap_or_default();
        if let Ok(err) = serde_json::from_str::<OAuthErrorResponse>(&text) {
            if err.error == "authorization_pending" || err.error == "slow_down" {
                return Err(anyhow!("WAITING_FOR_MICROSOFT_LOGIN"));
            }
            return Err(anyhow!(err.error_description.unwrap_or(err.error)));
        }
        return Err(anyhow!("Microsoft token request failed: {} {}", status, text));
    }

    let token = raw_response.json::<MicrosoftTokenResponse>().await?;
    let mc = complete_xbox_minecraft_login(&client, &token.access_token).await?;
    fs::create_dir_all(instances::app_dir())?;
    save_account_to_list(mc.clone())?;
    let _ = fs::remove_file(pending_path());
    Ok(public_account(mc))
}

async fn complete_xbox_minecraft_login(client: &reqwest::Client, microsoft_access_token: &str) -> Result<StoredAccount> {
    async fn xbox_auth(client: &reqwest::Client, microsoft_access_token: &str, prefix_d: bool) -> Result<XblResponse> {
        let rps_ticket = if prefix_d { format!("d={}", microsoft_access_token) } else { microsoft_access_token.to_string() };
        let xbl_payload = serde_json::json!({
            "Properties": {
                "AuthMethod": "RPS",
                "SiteName": "user.auth.xboxlive.com",
                "RpsTicket": rps_ticket
            },
            "RelyingParty": "http://auth.xboxlive.com",
            "TokenType": "JWT"
        });
        let response = client.post(XBL_AUTH_URL).json(&xbl_payload).send().await?;
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(anyhow!("Xbox authentication failed at user/authenticate: HTTP {} {}", status, body));
        }
        serde_json::from_str::<XblResponse>(&body).map_err(Into::into)
    }

    async fn xsts_auth(client: &reqwest::Client, xbl_token: &str) -> Result<XblResponse> {
        let xsts_payload = serde_json::json!({
            "Properties": {
                "SandboxId": "RETAIL",
                "UserTokens": [xbl_token]
            },
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT"
        });
        let response = client.post(XSTS_AUTH_URL).json(&xsts_payload).send().await?;
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        if !status.is_success() {
            let mut detail = format!("XSTS authorization failed: HTTP {} {}", status, body);
            if body.contains("2148916233") { detail.push_str(" Account has no Xbox profile. Open xbox.com once, create/finish the profile, then retry."); }
            if body.contains("2148916235") { detail.push_str(" Xbox is unavailable in this region/account setup."); }
            if body.contains("2148916238") { detail.push_str(" This appears to be a child/family account restriction."); }
            return Err(anyhow!(detail));
        }
        serde_json::from_str::<XblResponse>(&body).map_err(Into::into)
    }

    async fn minecraft_login(client: &reqwest::Client, uhs: &str, xsts_token: &str) -> Result<MinecraftLoginResponse> {
        let identity = format!("XBL3.0 x={};{}", uhs, xsts_token);
        let mc_payload = serde_json::json!({ "identityToken": identity });
        let response = client.post(MC_LOGIN_URL).json(&mc_payload).send().await?;
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        if !status.is_success() {
            let mut detail = format!("Minecraft Services login failed at login_with_xbox: HTTP {} {}", status, body);
            detail.push_str(" This usually means the Azure app is not approved for XboxLive.signin/Minecraft Services, the XSTS token is malformed, or the account cannot access Minecraft Java.");
            return Err(anyhow!(detail));
        }
        serde_json::from_str::<MinecraftLoginResponse>(&body).map_err(Into::into)
    }

    let xbl = match xbox_auth(client, microsoft_access_token, true).await {
        Ok(value) => value,
        Err(first) => match xbox_auth(client, microsoft_access_token, false).await {
            Ok(value) => value,
            Err(_) => return Err(first),
        },
    };

    let xsts = xsts_auth(client, &xbl.token).await?;
    let uhs = xsts
        .display_claims
        .xui
        .first()
        .or_else(|| xbl.display_claims.xui.first())
        .ok_or_else(|| anyhow!("Xbox/XSTS response did not include a user hash."))?
        .uhs
        .clone();

    let mc_login = minecraft_login(client, &uhs, &xsts.token).await?;

    let entitlements = client
        .get(MC_ENTITLEMENTS_URL)
        .bearer_auth(&mc_login.access_token)
        .send()
        .await?
        .error_for_status()?
        .json::<EntitlementsResponse>()
        .await?;
    if entitlements.items.is_empty() {
        return Err(anyhow!("This Microsoft account does not appear to own Minecraft: Java Edition."));
    }

    let profile = client
        .get(MC_PROFILE_URL)
        .bearer_auth(&mc_login.access_token)
        .send()
        .await?
        .error_for_status()?
        .json::<MinecraftProfileResponse>()
        .await?;

    let skin_url = profile
        .skins
        .unwrap_or_default()
        .into_iter()
        .find(|s| s.state.as_deref().unwrap_or("ACTIVE") == "ACTIVE")
        .and_then(|s| s.url);

    Ok(StoredAccount {
        username: profile.name,
        uuid: profile.id,
        skin_url,
        minecraft_access_token: mc_login.access_token,
        expires_at: (Utc::now() + Duration::seconds(mc_login.expires_in as i64)).to_rfc3339(),
    })
}

#[tauri::command]
pub fn save_offline_player(_req: OfflinePlayerRequest) -> Result<AccountState, String> {
    Err("Offline preview editing was removed. Use Microsoft Login for the real player profile.".to_string())
}

#[tauri::command]
pub fn logout_account() -> Result<AccountState, String> {
    let path = account_path();
    if path.exists() { fs::remove_file(path).map_err(|e| e.to_string())?; }
    let pending = pending_path();
    if pending.exists() { let _ = fs::remove_file(pending); }
    Ok(default_account())
}

#[tauri::command]
pub fn save_microsoft_client_id(client_id: String) -> Result<(), String> {
    let trimmed = client_id.trim();
    if trimmed.is_empty() { return Err("Client ID cannot be empty.".to_string()); }
    fs::create_dir_all(instances::app_dir()).map_err(|e| e.to_string())?;
    fs::write(instances::app_dir().join("ms-client-id.txt"), trimmed).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn microsoft_client_id_state() -> Result<bool, String> {
    Ok(!microsoft_client_id().trim().is_empty())
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct LauncherAccount {
    pub username: String,
    pub uuid: String,
    pub skin_url: Option<String>,
    pub active: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct AccountListFile {
    accounts: Vec<StoredAccount>,
    active_uuid: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SkinEntry {
    pub id: String,
    pub name: String,
    pub file_name: String,
    pub path: String,
    pub model: String,
    pub size_bytes: u64,
    #[serde(default)]
    pub data_url: Option<String>,
}

fn accounts_path() -> std::path::PathBuf { instances::app_dir().join("accounts.json") }
fn skins_dir() -> std::path::PathBuf { instances::app_dir().join("skins") }
fn skin_meta_path() -> std::path::PathBuf { skins_dir().join("skins.json") }


fn skin_with_data_url(mut entry: SkinEntry) -> SkinEntry {
    if entry.data_url.is_none() {
        if let Ok(bytes) = fs::read(&entry.path) {
            entry.data_url = Some(format!("data:image/png;base64,{}", BASE64_STANDARD.encode(bytes)));
        }
    }
    entry
}

fn strip_uuid_prefix(file_name: &str) -> String {
    let mut name = file_name.trim_end_matches(".png").to_string();
    if name.len() > 33 && name.chars().take(32).all(|c| c.is_ascii_hexdigit()) && name.chars().nth(32) == Some('-') {
        name = name[33..].to_string();
    }
    name.trim_matches('-').to_string()
}

fn load_accounts_file() -> AccountListFile {
    if let Ok(raw) = fs::read_to_string(accounts_path()) {
        if let Ok(file) = serde_json::from_str::<AccountListFile>(&raw) { return file; }
    }
    let mut accounts = Vec::new();
    if let Ok(active) = load_stored_account() { accounts.push(active.clone()); return AccountListFile { active_uuid: Some(active.uuid), accounts }; }
    AccountListFile { accounts, active_uuid: None }
}

fn save_accounts_file(file: &AccountListFile) -> Result<()> {
    fs::create_dir_all(instances::app_dir())?;
    fs::write(accounts_path(), serde_json::to_string_pretty(file)?)?;
    if let Some(active_uuid) = &file.active_uuid {
        if let Some(active) = file.accounts.iter().find(|a| &a.uuid == active_uuid) {
            fs::write(account_path(), serde_json::to_string_pretty(active)?)?;
        }
    }
    Ok(())
}

pub fn save_account_to_list(stored: StoredAccount) -> Result<()> {
    let mut list = load_accounts_file();
    list.accounts.retain(|a| a.uuid != stored.uuid);
    list.active_uuid = Some(stored.uuid.clone());
    list.accounts.insert(0, stored);
    save_accounts_file(&list)
}

#[tauri::command]
pub fn list_accounts() -> Result<Vec<LauncherAccount>, String> {
    let list = load_accounts_file();
    Ok(list.accounts.into_iter().map(|a| LauncherAccount {
        active: list.active_uuid.as_deref() == Some(a.uuid.as_str()),
        username: a.username,
        uuid: a.uuid,
        skin_url: a.skin_url,
    }).collect())
}

#[tauri::command]
pub fn switch_account(uuid: String) -> Result<AccountState, String> {
    let mut list = load_accounts_file();
    let Some(active) = list.accounts.iter().find(|a| a.uuid == uuid).cloned() else { return Err("Account not found.".to_string()); };
    list.active_uuid = Some(active.uuid.clone());
    save_accounts_file(&list).map_err(|e| e.to_string())?;
    Ok(public_account(active))
}

#[tauri::command]
pub fn remove_account(uuid: String) -> Result<AccountState, String> {
    let mut list = load_accounts_file();
    list.accounts.retain(|a| a.uuid != uuid);
    if list.active_uuid.as_deref() == Some(uuid.as_str()) {
        list.active_uuid = list.accounts.first().map(|a| a.uuid.clone());
    }
    save_accounts_file(&list).map_err(|e| e.to_string())?;
    if let Some(active_uuid) = list.active_uuid {
        let active = load_accounts_file().accounts.into_iter().find(|a| a.uuid == active_uuid).ok_or_else(|| "Active account missing.".to_string())?;
        Ok(public_account(active))
    } else {
        let _ = fs::remove_file(account_path());
        Ok(default_account())
    }
}

fn load_skins() -> Vec<SkinEntry> {
    if let Ok(raw) = fs::read_to_string(skin_meta_path()) {
        serde_json::from_str::<Vec<SkinEntry>>(&raw).unwrap_or_default()
    } else { Vec::new() }
}

fn save_skins(skins: &[SkinEntry]) -> Result<()> {
    fs::create_dir_all(skins_dir())?;
    fs::write(skin_meta_path(), serde_json::to_string_pretty(skins)?)?;
    Ok(())
}

#[tauri::command]
pub fn list_skins() -> Result<Vec<SkinEntry>, String> {
    Ok(load_skins().into_iter().map(skin_with_data_url).collect())
}

#[tauri::command]
pub fn import_skin_file(file_name: String, bytes: Vec<u8>, model: String, display_name: Option<String>) -> Result<SkinEntry, String> {
    if !file_name.to_lowercase().ends_with(".png") { return Err("Skin must be a PNG file.".to_string()); }
    if bytes.len() < 8 || &bytes[0..8] != b"\x89PNG\r\n\x1a\n" { return Err("That file is not a valid PNG skin.".to_string()); }
    let model = if model == "slim" { "slim".to_string() } else { "classic".to_string() };
    fs::create_dir_all(skins_dir()).map_err(|e| e.to_string())?;
    let id = uuid::Uuid::new_v4().simple().to_string();
    let safe = file_name.chars().map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '-' }).collect::<String>();
    let stored_name = format!("{}-{}", id, safe);
    let path = skins_dir().join(&stored_name);
    fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    let clean_name = display_name.as_deref().map(str::trim).filter(|v| !v.is_empty()).map(|v| v.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-' || *c == ' ').collect::<String>()).filter(|v| !v.trim().is_empty()).unwrap_or_else(|| strip_uuid_prefix(&safe));
    let data_url = Some(format!("data:image/png;base64,{}", BASE64_STANDARD.encode(&bytes)));
    let entry = SkinEntry { id: id.clone(), name: clean_name, file_name: stored_name, path: path.display().to_string(), model, size_bytes: bytes.len() as u64, data_url };
    let mut skins = load_skins();
    skins.insert(0, entry.clone());
    save_skins(&skins).map_err(|e| e.to_string())?;
    Ok(entry)
}

#[tauri::command]
pub async fn import_skin_from_username(username: String, model: String) -> Result<SkinEntry, String> {
    let input = username.trim().to_string();
    if input.is_empty() {
        return Err("Enter a Minecraft username, UUID, or skin URL.".to_string());
    }
    let client = reqwest::Client::builder().user_agent("CoderoClient/1.0.27").build().map_err(|e| e.to_string())?;

    // Source 1: a UUID (32 hex chars, or 36 with hyphens).
    if is_uuid(&input) {
        let profile = client
            .get(format!("https://sessionserver.mojang.com/session/minecraft/profile/{}", input))
            .send()
            .await
            .map_err(|e| e.to_string())?
            .error_for_status()
            .map_err(|e| format!("Could not find that Minecraft UUID: {}", e))?
            .json::<MojangSessionProfile>()
            .await
            .map_err(|e| e.to_string())?;
        let bytes = client
            .get(format!("https://minotar.net/skin/{}", profile.name))
            .send()
            .await
            .map_err(|e| e.to_string())?
            .error_for_status()
            .map_err(|e| format!("Could not download skin: {}", e))?
            .bytes()
            .await
            .map_err(|e| e.to_string())?
            .to_vec();
        return import_skin_file(format!("{}.png", profile.name), bytes, model, Some(profile.name.clone()));
    }

    // Source 2: a direct skin URL.
    if input.starts_with("http://") || input.starts_with("https://") {
        let bytes = client
            .get(&input)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .error_for_status()
            .map_err(|e| format!("Could not download skin: {}", e))?
            .bytes()
            .await
            .map_err(|e| e.to_string())?
            .to_vec();
        let file_name = input.rsplit('/').next().unwrap_or("skin.png").to_string();
        let display = file_name.trim_end_matches(".png").to_string();
        return import_skin_file(file_name, bytes, model, Some(display));
    }

    // Source 3: a Minecraft username.
    if !input.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err("Enter a valid Minecraft username, UUID, or skin URL.".to_string());
    }
    let profile = client
        .get(format!("https://api.mojang.com/users/profiles/minecraft/{}", input))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| format!("Could not find that Minecraft username: {}", e))?
        .json::<MojangNameProfile>()
        .await
        .map_err(|e| e.to_string())?;

    let bytes = client
        .get(format!("https://minotar.net/skin/{}", profile.name))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| format!("Could not download skin: {}", e))?
        .bytes()
        .await
        .map_err(|e| e.to_string())?
        .to_vec();

    import_skin_file(format!("{}.png", profile.name), bytes, model, Some(profile.name.clone()))
}

fn is_uuid(value: &str) -> bool {
    let compact = value.replace('-', "");
    if compact.len() != 32 || !compact.chars().all(|c| c.is_ascii_hexdigit()) {
        return false;
    }
    if value.len() == 36 {
        let parts: Vec<&str> = value.split('-').collect();
        return parts.len() == 5
            && parts.iter().map(|p| p.len()).collect::<Vec<_>>() == vec![8, 4, 4, 4, 12];
    }
    value.len() == 32
}

#[tauri::command]
pub fn delete_skin_file(id: String) -> Result<Vec<SkinEntry>, String> {
    let mut skins = load_skins();
    if let Some(entry) = skins.iter().find(|s| s.id == id) { let _ = fs::remove_file(&entry.path); }
    skins.retain(|s| s.id != id);
    save_skins(&skins).map_err(|e| e.to_string())?;
    Ok(skins)
}

#[tauri::command]
pub async fn upload_skin_to_minecraft(id: String) -> Result<AccountState, String> {
    let session = minecraft_session().map_err(|e| e.to_string())?;
    let skins = load_skins();
    let skin = skins.into_iter().find(|s| s.id == id).ok_or_else(|| "Skin not found.".to_string())?;
    let bytes = fs::read(&skin.path).map_err(|e| e.to_string())?;
    let model = if skin.model == "slim" { "slim" } else { "" };
    let part = reqwest::multipart::Part::bytes(bytes).file_name("skin.png").mime_str("image/png").map_err(|e| e.to_string())?;
    let form = reqwest::multipart::Form::new().text("model", model.to_string()).part("file", part);
    let url = format!("https://api.mojang.com/user/profile/{}/skin", session.uuid);
    let response = reqwest::Client::new().put(url).bearer_auth(&session.access_token).multipart(form).send().await.map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        return Err(format!("Skin upload failed: {} {}", status, text));
    }
    account_state()
}
