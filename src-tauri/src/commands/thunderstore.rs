use crate::commands::app_log::app_log;
use crate::commands::security::{sanitize_path_component, validate_download_url};
use crate::commands::updater::record_update;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::command;
use zip::ZipArchive;

/// Thunderstore API for Valheim packages.
const TS_API_URL: &str = "https://thunderstore.io/c/valheim/api/v1/package/";

/// Cache lifetime in seconds (15 minutes).
const CACHE_TTL_SECS: u64 = 900;

// ── Types ──────────────────────────────────────────────────

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ThunderstorePackage {
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub package_url: String,
    pub rating_score: i32,
    pub is_deprecated: bool,
    pub is_pinned: bool,
    pub categories: Vec<String>,
    pub versions: Vec<ThunderstoreVersion>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ThunderstoreVersion {
    pub name: String,
    pub full_name: String,
    pub version_number: String,
    pub download_url: String,
    pub downloads: u64,
    pub description: String,
    pub icon: String,
    pub dependencies: Vec<String>,
    pub date_created: String,
    pub file_size: u64,
    pub website_url: String,
    pub is_active: bool,
}

/// Slim representation sent to the frontend (full package list can be huge).
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ThunderstoreListItem {
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub version: String,
    pub description: String,
    pub downloads: u64,
    pub rating: i32,
    pub icon: String,
    pub categories: Vec<String>,
    pub is_deprecated: bool,
    pub date_updated: String,
    pub dependency_count: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ThunderstoreModDetail {
    pub full_name: String,
    pub name: String,
    pub owner: String,
    pub description: String,
    pub icon: String,
    pub rating: i32,
    pub is_deprecated: bool,
    pub categories: Vec<String>,
    pub website_url: String,
    pub versions: Vec<ThunderstoreVersionDetail>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ThunderstoreVersionDetail {
    pub version_number: String,
    pub download_url: String,
    pub downloads: u64,
    pub description: String,
    pub dependencies: Vec<String>,
    pub date_created: String,
    pub file_size: u64,
}

// ── Cache ──────────────────────────────────────────────────

#[derive(Serialize, Deserialize)]
struct PackageCache {
    timestamp: u64,
    packages: Vec<ThunderstorePackage>,
}

fn megaload_dir() -> PathBuf {
    std::env::var("APPDATA")
        .map(|r| PathBuf::from(r).join("MegaLoad"))
        .unwrap_or_else(|_| PathBuf::from("."))
}

fn cache_path() -> PathBuf {
    megaload_dir().join("thunderstore_cache.json")
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn load_cache() -> Option<Vec<ThunderstorePackage>> {
    let data = fs::read_to_string(cache_path()).ok()?;
    let cache: PackageCache = serde_json::from_str(&data).ok()?;
    if now_secs().saturating_sub(cache.timestamp) < CACHE_TTL_SECS {
        Some(cache.packages)
    } else {
        None
    }
}

fn save_cache(packages: &[ThunderstorePackage]) {
    let cache = PackageCache {
        timestamp: now_secs(),
        packages: packages.to_vec(),
    };
    if let Ok(json) = serde_json::to_string(&cache) {
        let dir = megaload_dir();
        let _ = fs::create_dir_all(&dir);
        let _ = fs::write(cache_path(), json);
    }
}

// ── API ────────────────────────────────────────────────────

fn fetch_packages() -> Result<Vec<ThunderstorePackage>, String> {
    if let Some(cached) = load_cache() {
        return Ok(cached);
    }

    app_log("Fetching Thunderstore package list...");
    let resp = crate::commands::http::agent().get(TS_API_URL)
        .set("User-Agent", concat!("MegaLoad/", env!("CARGO_PKG_VERSION")))
        .set("Accept", "application/json")
        .call()
        .map_err(|e| format!("Thunderstore API error: {}", e))?;

    let body = {
        let mut buf = Vec::new();
        resp.into_reader()
            .read_to_end(&mut buf)
            .map_err(|e| format!("Read error: {}", e))?;
        String::from_utf8(buf).map_err(|e| format!("UTF-8 error: {}", e))?
    };

    let packages: Vec<ThunderstorePackage> =
        serde_json::from_str(&body).map_err(|e| format!("Parse error: {}", e))?;

    save_cache(&packages);
    app_log(&format!(
        "Fetched {} Thunderstore packages",
        packages.len()
    ));
    Ok(packages)
}

// ── Commands ───────────────────────────────────────────────

/// Browse/search Thunderstore mods. Returns a slim list for the UI.
#[command(async)]
pub fn search_thunderstore(
    query: Option<String>,
    category: Option<String>,
    page: Option<usize>,
    per_page: Option<usize>,
) -> Result<ThunderstoreSearchResult, String> {
    let packages = fetch_packages()?;
    let per_page = per_page.unwrap_or(20).min(100);
    let page = page.unwrap_or(0);

    let query_lower = query
        .as_deref()
        .unwrap_or("")
        .to_lowercase();
    let cat_lower = category
        .as_deref()
        .unwrap_or("")
        .to_lowercase();

    // Filter, keeping each hit's match tier so name hits rank above
    // description-only hits ("enhanced" matches 60+ blurbs).
    let mut sorted: Vec<(u8, u64, &ThunderstorePackage)> = packages
        .iter()
        .filter_map(|p| {
            // Skip deprecated unless explicitly searching
            if p.is_deprecated && query_lower.is_empty() {
                return None;
            }
            // Category filter
            if !cat_lower.is_empty()
                && !p
                    .categories
                    .iter()
                    .any(|c| c.to_lowercase().contains(&cat_lower))
            {
                return None;
            }
            let tier = if query_lower.is_empty() {
                0
            } else {
                match_tier(p, &query_lower)?
            };
            Some((tier, total_downloads(p), p))
        })
        .collect();

    let total = sorted.len();

    // Best match tier first, then most popular. Popularity is the sum over
    // every version — the latest version alone resets to ~0 on each release.
    sorted.sort_by(|a, b| a.0.cmp(&b.0).then(b.1.cmp(&a.1)));

    // Paginate
    let start = page * per_page;
    let items: Vec<ThunderstoreListItem> = sorted
        .into_iter()
        .skip(start)
        .take(per_page)
        .filter_map(|(_, downloads, p)| {
            let latest = p.versions.first()?;
            Some(ThunderstoreListItem {
                full_name: p.full_name.clone(),
                name: p.name.clone(),
                owner: p.owner.clone(),
                version: latest.version_number.clone(),
                description: latest.description.clone(),
                downloads,
                rating: p.rating_score,
                icon: latest.icon.clone(),
                categories: p.categories.clone(),
                is_deprecated: p.is_deprecated,
                date_updated: latest.date_created.clone(),
                dependency_count: latest.dependencies.len(),
            })
        })
        .collect();

    Ok(ThunderstoreSearchResult {
        items,
        total,
        page,
        per_page,
    })
}

/// How well a package matches a (lowercased) query, lower is better:
/// 0 = the name is the query, 1 = name/owner/full_name contains it,
/// 2 = only the latest description does. None = no match.
/// Spaces are ignored on the name side so "enhanced edition" finds
/// ValheimEnhancedEdition (Thunderstore names use underscores, not spaces).
fn match_tier(p: &ThunderstorePackage, query: &str) -> Option<u8> {
    let squash = |s: &str| s.to_lowercase().replace(['_', ' ', '-'], "");
    let q = squash(query);
    let name = squash(&p.name);
    if !q.is_empty() && name == q {
        return Some(0);
    }
    if (!q.is_empty() && (name.contains(&q) || squash(&p.owner).contains(&q)))
        || p.full_name.to_lowercase().contains(query)
    {
        return Some(1);
    }
    let desc_hit = p
        .versions
        .first()
        .map_or(false, |v| v.description.to_lowercase().contains(query));
    desc_hit.then_some(2)
}

fn total_downloads(p: &ThunderstorePackage) -> u64 {
    p.versions.iter().map(|v| v.downloads).sum()
}

/// Thunderstore owner/package names are `[A-Za-z0-9_]`; versions are dotted digits.
fn is_ts_ident(s: &str, extra: char) -> bool {
    !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == extra)
}

#[derive(Deserialize)]
struct ReadmeResponse {
    markdown: String,
}

/// Fetch a package version's README (markdown) for the Browse description panel.
/// The cached package list only carries the 250-char summary.
#[command(async)]
pub fn get_thunderstore_readme(owner: String, name: String, version: String) -> Result<String, String> {
    if !is_ts_ident(&owner, '-') || !is_ts_ident(&name, '-') || !is_ts_ident(&version, '.') {
        return Err("Invalid package identifier".into());
    }
    let url = format!(
        "https://thunderstore.io/api/experimental/package/{}/{}/{}/readme/",
        owner, name, version
    );
    validate_download_url(&url)?;
    let resp = crate::commands::http::agent()
        .get(&url)
        .set("User-Agent", concat!("MegaLoad/", env!("CARGO_PKG_VERSION")))
        .set("Accept", "application/json")
        .call()
        .map_err(|e| format!("Thunderstore readme error: {}", e))?;
    // READMEs are a few KB; cap at 2 MB so a bad response can't balloon.
    let mut buf = Vec::new();
    resp.into_reader()
        .take(2 * 1024 * 1024)
        .read_to_end(&mut buf)
        .map_err(|e| format!("Read error: {}", e))?;
    let body: ReadmeResponse =
        serde_json::from_slice(&buf).map_err(|e| format!("Readme parse error: {}", e))?;
    Ok(body.markdown)
}

#[derive(Serialize, Clone, Debug)]
pub struct ThunderstoreSearchResult {
    pub items: Vec<ThunderstoreListItem>,
    pub total: usize,
    pub page: usize,
    pub per_page: usize,
}

/// Get detailed info for a specific Thunderstore package.
#[command(async)]
pub fn get_thunderstore_detail(full_name: String) -> Result<ThunderstoreModDetail, String> {
    let packages = fetch_packages()?;
    let pkg = packages
        .iter()
        .find(|p| p.full_name == full_name)
        .ok_or_else(|| format!("Package not found: {}", full_name))?;

    let latest = pkg
        .versions
        .first()
        .ok_or("No versions available")?;

    Ok(ThunderstoreModDetail {
        full_name: pkg.full_name.clone(),
        name: pkg.name.clone(),
        owner: pkg.owner.clone(),
        description: latest.description.clone(),
        icon: latest.icon.clone(),
        rating: pkg.rating_score,
        is_deprecated: pkg.is_deprecated,
        categories: pkg.categories.clone(),
        website_url: latest.website_url.clone(),
        versions: pkg
            .versions
            .iter()
            .take(10) // Only send last 10 versions
            .map(|v| ThunderstoreVersionDetail {
                version_number: v.version_number.clone(),
                download_url: v.download_url.clone(),
                downloads: v.downloads,
                description: v.description.clone(),
                dependencies: v.dependencies.clone(),
                date_created: v.date_created.clone(),
                file_size: v.file_size,
            })
            .collect(),
    })
}

/// Get all unique categories from Thunderstore.
#[command(async)]
pub fn get_thunderstore_categories() -> Result<Vec<String>, String> {
    let packages = fetch_packages()?;
    let mut cats: Vec<String> = packages
        .iter()
        .flat_map(|p| p.categories.iter().cloned())
        .collect::<std::collections::HashSet<_>>()
        .into_iter()
        .collect();
    cats.sort();
    Ok(cats)
}

/// Install a mod from Thunderstore into the active profile — the player's own
/// choice, so a previous deletion of it is lifted (see sync::clear_mod_tombstone).
/// Sync mirroring calls `install_thunderstore_mod_inner`, which never does.
#[command(async)]
pub fn install_thunderstore_mod(
    bepinex_path: String,
    full_name: String,
    download_url: String,
    version: String,
) -> Result<String, String> {
    let folder = full_name.replace('/', "-");
    let was_on_disk = ts_folder_on_disk(&bepinex_path, &folder);
    let mut out = install_thunderstore_mod_inner(bepinex_path.clone(), full_name, download_url, version)?;
    if !was_on_disk {
        crate::commands::sync::clear_mod_tombstone(&bepinex_path, &[folder]);
    }
    // Its dependencies too (Jotunn and friends): without them BepInEx won't load it.
    // The player chose this mod, so a dependency they once deleted comes back with it.
    match install_missing_dependencies_inner(&bepinex_path, false) {
        Ok(deps) if !deps.is_empty() => {
            let folders: Vec<String> = deps.iter().map(|d| d.dependency.replace('/', "-")).collect();
            crate::commands::sync::clear_mod_tombstone(&bepinex_path, &folders);
            let names: Vec<String> = deps.iter().map(|d| d.dependency.clone()).collect();
            out.push_str(&format!(" (+ dependencies: {})", names.join(", ")));
        }
        Ok(_) => {}
        Err(e) => app_log(&format!("Thunderstore: dependency check after install failed: {}", e)),
    }
    Ok(out)
}

// ── Dependencies ───────────────────────────────────────────

/// One dependency installed to repair a profile.
#[derive(Serialize, Clone, Debug)]
pub struct TsDependencyInstall {
    /// Who needed it, e.g. "NexusPort-SeafloorWalkingBoots".
    pub required_by: String,
    /// What was installed, e.g. "ValheimModding-Jotunn".
    pub dependency: String,
    pub version: String,
}

/// "Owner-Name-1.2.3" -> ("Owner-Name", "1.2.3").
fn split_dependency(dep: &str) -> Option<(String, String)> {
    let (name, ver) = dep.rsplit_once('-')?;
    if name.is_empty() || ver.is_empty() || !ver.chars().next()?.is_ascii_digit() {
        return None;
    }
    Some((name.to_string(), ver.to_string()))
}

/// BepInEx itself comes with the profile; MegaLoad manages it, never Thunderstore.
fn is_bepinex_pack(full_name: &str) -> bool {
    full_name.to_ascii_lowercase().contains("bepinexpack")
}

/// Is a dependency already present: tracked and on disk, its Thunderstore folder
/// on disk, or (installed by hand) a DLL with the package's name anywhere in plugins/.
fn dependency_present(bepinex_path: &str, state: &TsInstalledState, full_name: &str) -> bool {
    if state.mods.iter().any(|m| m.full_name == full_name && ts_folder_on_disk(bepinex_path, &m.folder_name)) {
        return true;
    }
    if ts_folder_on_disk(bepinex_path, &full_name.replace('/', "-")) {
        return true;
    }
    let Some((_, name)) = full_name.split_once('-') else { return false };
    let dll = format!("{}.dll", name).to_ascii_lowercase();
    let bep = PathBuf::from(bepinex_path);
    [bep.join("plugins"), bep.join("disabled_plugins")]
        .iter()
        .any(|dir| dir_has_file(dir, &dll, 4))
}

fn dir_has_file(dir: &Path, lower_name: &str, depth: u32) -> bool {
    let Ok(rd) = fs::read_dir(dir) else { return false };
    for e in rd.flatten() {
        let path = e.path();
        if path.is_dir() {
            if depth > 0 && dir_has_file(&path, lower_name, depth - 1) {
                return true;
            }
        } else if e.file_name().to_string_lossy().to_ascii_lowercase() == lower_name {
            return true;
        }
    }
    false
}

/// Install every dependency the profile's Thunderstore mods name but don't have,
/// and theirs in turn. A mod installed before MegaLoad resolved dependencies (or
/// mirrored by sync) gets repaired here: Lady Emz's SeafloorWalkingBoots sat
/// unloaded for weeks for want of Jotunn ("missing dependencies: com.jotunn.jotunn").
/// `respect_deletions`: automatic repairs (sync, profile activation) skip a
/// dependency the player deleted; a player's own install brings it back.
pub(crate) fn install_missing_dependencies_inner(bepinex_path: &str, respect_deletions: bool) -> Result<Vec<TsDependencyInstall>, String> {
    let mut done: Vec<TsDependencyInstall> = Vec::new();
    let mut tried: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut packages: Option<Vec<ThunderstorePackage>> = None;
    // Each round installs what's missing; a new dependency's own needs show up next round.
    for _round in 0..6 {
        let state = load_ts_state(bepinex_path);
        let installed: Vec<&InstalledTsMod> = state
            .mods
            .iter()
            .filter(|m| ts_folder_on_disk(bepinex_path, &m.folder_name))
            .collect();
        if installed.is_empty() {
            break;
        }
        if packages.is_none() {
            packages = Some(fetch_packages()?);
        }
        let pkgs = packages.as_ref().unwrap();

        let mut wanted: Vec<(String, String, String)> = Vec::new(); // (required_by, dep full name, wanted version)
        for m in &installed {
            let Some(pkg) = pkgs.iter().find(|p| p.full_name == m.full_name) else { continue };
            let ver = pkg
                .versions
                .iter()
                .find(|v| v.version_number == m.version)
                .or_else(|| pkg.versions.first());
            let Some(ver) = ver else { continue };
            for dep in &ver.dependencies {
                let Some((name, want)) = split_dependency(dep) else { continue };
                if is_bepinex_pack(&name) || tried.contains(&name) || wanted.iter().any(|w| w.1 == name) {
                    continue;
                }
                if dependency_present(bepinex_path, &state, &name) {
                    continue;
                }
                if respect_deletions && crate::commands::sync::mod_tombstoned(bepinex_path, &name.replace('/', "-")) {
                    tried.insert(name.clone());
                    app_log(&format!("Thunderstore: {} needs {}, but it was deleted - leaving it out", m.full_name, name));
                    continue;
                }
                wanted.push((m.full_name.clone(), name, want));
            }
        }
        if wanted.is_empty() {
            break;
        }

        for (by, name, want) in wanted {
            tried.insert(name.clone());
            let Some(pkg) = pkgs.iter().find(|p| p.full_name == name) else {
                app_log(&format!("Thunderstore: {} needs {}, which isn't on Thunderstore", by, name));
                continue;
            };
            // The newest release: what's asked for is a minimum, and the newest is
            // what the update checker would move it to anyway.
            let Some(ver) = pkg.versions.first().or_else(|| pkg.versions.iter().find(|v| v.version_number == want)) else {
                continue;
            };
            app_log(&format!(
                "Thunderstore: {} needs {} (>= {}) - installing v{}",
                by, name, want, ver.version_number
            ));
            match install_thunderstore_mod_inner(
                bepinex_path.to_string(),
                name.clone(),
                ver.download_url.clone(),
                ver.version_number.clone(),
            ) {
                Ok(_) => done.push(TsDependencyInstall {
                    required_by: by,
                    dependency: name,
                    version: ver.version_number.clone(),
                }),
                Err(e) => app_log(&format!("Thunderstore: failed to install dependency {}: {}", name, e)),
            }
        }
    }
    Ok(done)
}

/// Repair the active profile: install whatever its Thunderstore mods depend on
/// and is missing. Run once per profile activation, beside the update check.
#[command(async)]
pub fn install_missing_ts_dependencies(bepinex_path: String) -> Result<Vec<TsDependencyInstall>, String> {
    install_missing_dependencies_inner(&bepinex_path, true)
}

/// Downloads the zip, extracts DLLs into plugins/<folder_name>/.
pub(crate) fn install_thunderstore_mod_inner(
    bepinex_path: String,
    full_name: String,
    download_url: String,
    version: String,
) -> Result<String, String> {
    app_log(&format!(
        "Installing Thunderstore mod: {} v{}",
        full_name, version
    ));

    // Validate download URL
    validate_download_url(&download_url)?;

    // 1. Download the zip
    let bytes = download_ts_file(&download_url)?;

    // 2. Extract into the profile's plugins directory
    let plugins_dir = PathBuf::from(&bepinex_path).join("plugins");
    let mod_folder_name = full_name.replace('/', "-"); // e.g. "Author-ModName"

    // Validate the derived folder name
    sanitize_path_component(&mod_folder_name)?;
    let mod_dir = plugins_dir.join(&mod_folder_name);

    extract_thunderstore_zip(&bytes, &mod_dir)?;

    // 3. Track the installed version
    save_ts_installed_mod(&bepinex_path, &full_name, &version, &mod_folder_name);

    // 4. Record in update log
    record_update("thunderstore", &full_name, None, &version);

    app_log(&format!("Installed {} v{}", full_name, version));
    Ok(format!("Installed {} v{}", full_name, version))
}

/// Update an already-installed Thunderstore mod.
#[command(async)]
pub fn update_thunderstore_mod(
    bepinex_path: String,
    full_name: String,
    download_url: String,
    version: String,
    folder_name: String,
) -> Result<String, String> {
    app_log(&format!(
        "Updating Thunderstore mod: {} to v{}",
        full_name, version
    ));

    // Validate download URL and folder name
    validate_download_url(&download_url)?;
    sanitize_path_component(&folder_name)?;

    // An update is only for a mod that is actually installed. If the folder is
    // gone the mod was deleted — "updating" it would reinstall it (how a deleted
    // Server devcommands came back on 2026-09-28). Forget the stale entry instead.
    let Some(mod_dir) = ts_folder_path(&bepinex_path, &folder_name) else {
        forget_ts_folder(&bepinex_path, &folder_name);
        app_log(&format!("Not updating {} - it is no longer installed (deleted)", full_name));
        return Err(format!("{} is no longer installed", full_name));
    };

    // Get old version before overwriting
    let old_version = load_ts_state(&bepinex_path)
        .mods
        .iter()
        .find(|m| m.full_name == full_name)
        .map(|m| m.version.clone());

    let bytes = download_ts_file(&download_url)?;

    // Remove old files before extracting new version. mod_dir is wherever the
    // mod lives — a disabled mod is updated in disabled_plugins/ and stays off.
    if mod_dir.exists() {
        let _ = fs::remove_dir_all(&mod_dir);
    }

    extract_thunderstore_zip(&bytes, &mod_dir)?;
    save_ts_installed_mod(&bepinex_path, &full_name, &version, &folder_name);

    // Record in update log
    record_update("thunderstore", &full_name, old_version.as_deref(), &version);

    app_log(&format!("Updated {} to v{}", full_name, version));
    Ok(format!("Updated {} to v{}", full_name, version))
}

/// Get list of Thunderstore mods installed in the current profile.
#[command(async)]
pub fn get_installed_thunderstore_mods(
    bepinex_path: String,
) -> Result<Vec<InstalledTsMod>, String> {
    let state = load_ts_state(&bepinex_path);
    Ok(state.mods)
}

/// Uninstall a Thunderstore mod.
#[command(async)]
pub fn uninstall_thunderstore_mod(
    bepinex_path: String,
    full_name: String,
) -> Result<(), String> {
    let mut state = load_ts_state(&bepinex_path);
    if let Some(pos) = state.mods.iter().position(|m| m.full_name == full_name) {
        let removed = state.mods.remove(pos);

        // Validate folder name before deletion
        sanitize_path_component(&removed.folder_name)?;

        // Remove the folder
        let plugins_dir = PathBuf::from(&bepinex_path).join("plugins");
        let mod_dir = plugins_dir.join(&removed.folder_name);
        if mod_dir.exists() {
            fs::remove_dir_all(&mod_dir)
                .map_err(|e| format!("Failed to remove mod folder: {}", e))?;
        }
        save_ts_state(&bepinex_path, &state);
        app_log(&format!("Uninstalled Thunderstore mod: {}", full_name));
    }
    Ok(())
}

// ── Helpers ────────────────────────────────────────────────

fn download_ts_file(url: &str) -> Result<Vec<u8>, String> {
    let resp = crate::commands::http::agent().get(url)
        .set("User-Agent", concat!("MegaLoad/", env!("CARGO_PKG_VERSION")))
        .call()
        .map_err(|e| format!("Download error: {}", e))?;

    let mut bytes = Vec::new();
    resp.into_reader()
        .read_to_end(&mut bytes)
        .map_err(|e| format!("Read error: {}", e))?;

    if bytes.len() < 100 {
        return Err("Downloaded file is too small — download may have failed".to_string());
    }
    Ok(bytes)
}

/// Extract a Thunderstore zip into the mod's install directory.
/// Thunderstore zips have varying structures, so we handle multiple layouts:
/// - DLLs at root level
/// - DLLs inside plugins/ subfolder
/// - Nested Author-ModName/plugins/ structure
///
/// The zip is extracted verbatim, so nested layouts stay nested on disk;
/// `mods::find_mod_dlls` is what finds the DLLs inside them.
fn extract_thunderstore_zip(bytes: &[u8], mod_dir: &Path) -> Result<(), String> {
    let reader = Cursor::new(bytes);
    let mut archive =
        ZipArchive::new(reader).map_err(|e| format!("Failed to open zip: {}", e))?;

    fs::create_dir_all(mod_dir)
        .map_err(|e| format!("Failed to create mod dir: {}", e))?;

    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|e| format!("Zip entry error: {}", e))?;

        // Security: guard against path traversal
        let name = match file.enclosed_name() {
            Some(n) => n.to_path_buf(),
            None => continue,
        };

        let name_str = name.to_string_lossy().replace('\\', "/");

        // Skip icon.png and README.md at the extraction stage — keep them for metadata
        // We want everything: DLLs, configs, assets, manifests
        if file.is_dir() {
            let outpath = mod_dir.join(&name_str);
            let _ = fs::create_dir_all(&outpath);
        } else {
            let outpath = mod_dir.join(&name_str);
            if let Some(parent) = outpath.parent() {
                let _ = fs::create_dir_all(parent);
            }
            let mut outfile = fs::File::create(&outpath)
                .map_err(|e| format!("Create file error: {}", e))?;
            std::io::copy(&mut file, &mut outfile)
                .map_err(|e| format!("Extract error: {}", e))?;
        }
    }

    Ok(())
}

// ── Installed mod tracking ─────────────────────────────────

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct InstalledTsMod {
    pub full_name: String,
    pub version: String,
    pub folder_name: String,
    pub installed_at: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
struct TsInstalledState {
    mods: Vec<InstalledTsMod>,
}

fn ts_state_path(bepinex_path: &str) -> PathBuf {
    PathBuf::from(bepinex_path)
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join("thunderstore_mods.json")
}

fn load_ts_state(bepinex_path: &str) -> TsInstalledState {
    let path = ts_state_path(bepinex_path);
    if let Ok(data) = fs::read_to_string(&path) {
        serde_json::from_str(&data).unwrap_or_default()
    } else {
        TsInstalledState::default()
    }
}

fn save_ts_state(bepinex_path: &str, state: &TsInstalledState) {
    let path = ts_state_path(bepinex_path);
    if let Ok(json) = serde_json::to_string_pretty(state) {
        let _ = fs::write(path, json);
    }
}

/// Where a Thunderstore mod folder lives: plugins/ or disabled_plugins/, or None.
fn ts_folder_path(bepinex_path: &str, folder_name: &str) -> Option<PathBuf> {
    if folder_name.is_empty() || sanitize_path_component(folder_name).is_err() {
        return None;
    }
    let bep = PathBuf::from(bepinex_path);
    [bep.join("plugins").join(folder_name), bep.join("disabled_plugins").join(folder_name)]
        .into_iter()
        .find(|p| p.is_dir())
}

fn ts_folder_on_disk(bepinex_path: &str, folder_name: &str) -> bool {
    ts_folder_path(bepinex_path, folder_name).is_some()
}

/// Drop a Thunderstore folder from thunderstore_mods.json. Called when the mod
/// is deleted by any route, so the update checker can't bring it back.
pub(crate) fn forget_ts_folder(bepinex_path: &str, folder_name: &str) {
    let mut state = load_ts_state(bepinex_path);
    let before = state.mods.len();
    state.mods.retain(|m| m.folder_name != folder_name);
    if state.mods.len() != before {
        save_ts_state(bepinex_path, &state);
    }
}

fn save_ts_installed_mod(
    bepinex_path: &str,
    full_name: &str,
    version: &str,
    folder_name: &str,
) {
    let mut state = load_ts_state(bepinex_path);
    // Update or insert
    if let Some(existing) = state.mods.iter_mut().find(|m| m.full_name == full_name) {
        existing.version = version.to_string();
        existing.installed_at = now_secs();
    } else {
        state.mods.push(InstalledTsMod {
            full_name: full_name.to_string(),
            version: version.to_string(),
            folder_name: folder_name.to_string(),
            installed_at: now_secs(),
        });
    }
    save_ts_state(bepinex_path, &state);
}

// ── Sync + Update commands ────────────────────────────────

/// Install Thunderstore mods that are tracked in sync but missing locally.
/// Used during sync pull to replicate a profile across machines.
#[command]
pub async fn sync_install_thunderstore_mods(
    bepinex_path: String,
    remote_mods_json: String,
) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || {
        sync_install_thunderstore_mods_impl(bepinex_path, remote_mods_json)
    })
    .await
    .map_err(|e| format!("sync_install_thunderstore_mods task panicked: {}", e))?
}

fn sync_install_thunderstore_mods_impl(
    bepinex_path: String,
    remote_mods_json: String,
) -> Result<u32, String> {
    let remote_mods: Vec<SyncTsMod> = serde_json::from_str(&remote_mods_json)
        .map_err(|e| format!("Parse error: {}", e))?;

    if remote_mods.is_empty() {
        return Ok(0);
    }

    let local_state = load_ts_state(&bepinex_path);
    let local_names: std::collections::HashSet<String> =
        local_state.mods.iter().map(|m| m.full_name.clone()).collect();

    let packages = fetch_packages()?;
    let mut installed: u32 = 0;

    for remote in &remote_mods {
        if local_names.contains(&remote.full_name) {
            continue; // Already installed
        }

        // Look up package on Thunderstore to get download URL
        let pkg = match packages.iter().find(|p| p.full_name == remote.full_name) {
            Some(p) => p,
            None => {
                app_log(&format!("Sync: TS mod not found on Thunderstore: {}", remote.full_name));
                continue;
            }
        };

        // Find the exact version or fall back to latest
        let version = pkg.versions.iter()
            .find(|v| v.version_number == remote.version)
            .or_else(|| pkg.versions.first());

        let ver = match version {
            Some(v) => v,
            None => {
                app_log(&format!("Sync: No version found for {}", remote.full_name));
                continue;
            }
        };

        app_log(&format!("Sync: installing TS mod {} v{}", remote.full_name, ver.version_number));

        match install_thunderstore_mod_inner(
            bepinex_path.clone(),
            remote.full_name.clone(),
            ver.download_url.clone(),
            ver.version_number.clone(),
        ) {
            Ok(_) => installed += 1,
            Err(e) => app_log(&format!("Sync: failed to install {}: {}", remote.full_name, e)),
        }
    }

    // What they depend on, so the mirrored profile actually loads.
    match install_missing_dependencies_inner(&bepinex_path, true) {
        Ok(deps) => installed += deps.len() as u32,
        Err(e) => app_log(&format!("Sync: dependency check failed: {}", e)),
    }

    app_log(&format!("Sync: installed {} Thunderstore mods", installed));
    Ok(installed)
}

#[derive(Deserialize)]
struct SyncTsMod {
    full_name: String,
    version: String,
    #[allow(dead_code)]
    folder_name: String,
}

/// Check installed Thunderstore mods for available updates.
/// Returns a list of mods that have newer versions on Thunderstore.
#[derive(Serialize, Clone, Debug)]
pub struct TsUpdateInfo {
    pub full_name: String,
    pub installed_version: String,
    pub latest_version: String,
    pub download_url: String,
    pub folder_name: String,
}

#[command(async)]
pub fn check_thunderstore_updates(bepinex_path: String) -> Result<Vec<TsUpdateInfo>, String> {
    let mut local_state = load_ts_state(&bepinex_path);
    // Only mods that are really installed can be updated. A tracking entry whose
    // folder is gone is a deleted mod — drop it so nothing ever "updates" it
    // back into existence.
    let before = local_state.mods.len();
    local_state.mods.retain(|m| ts_folder_on_disk(&bepinex_path, &m.folder_name));
    if local_state.mods.len() != before {
        app_log(&format!(
            "Thunderstore: forgot {} deleted mod(s) from the update list",
            before - local_state.mods.len()
        ));
        save_ts_state(&bepinex_path, &local_state);
    }
    if local_state.mods.is_empty() {
        return Ok(Vec::new());
    }

    let packages = fetch_packages()?;
    let mut updates = Vec::new();

    for installed in &local_state.mods {
        let pkg = match packages.iter().find(|p| p.full_name == installed.full_name) {
            Some(p) => p,
            None => continue,
        };

        let latest = match pkg.versions.first() {
            Some(v) => v,
            None => continue,
        };

        if latest.version_number != installed.version {
            updates.push(TsUpdateInfo {
                full_name: installed.full_name.clone(),
                installed_version: installed.version.clone(),
                latest_version: latest.version_number.clone(),
                download_url: latest.download_url.clone(),
                folder_name: installed.folder_name.clone(),
            });
        }
    }

    app_log(&format!("Thunderstore update check: {} updates available", updates.len()));
    Ok(updates)
}

#[cfg(test)]
mod dependency_tests {
    use super::*;

    #[test]
    fn splits_dependency_strings() {
        assert_eq!(split_dependency("ValheimModding-Jotunn-2.7.7"), Some(("ValheimModding-Jotunn".into(), "2.7.7".into())));
        assert_eq!(split_dependency("denikson-BepInExPack_Valheim-5.4.1901"), Some(("denikson-BepInExPack_Valheim".into(), "5.4.1901".into())));
        assert_eq!(split_dependency("Some-Odd-Name-Here-1.0.0"), Some(("Some-Odd-Name-Here".into(), "1.0.0".into())));
        assert_eq!(split_dependency("NoVersion"), None);
        assert_eq!(split_dependency("Owner-Name-beta"), None);
        assert!(is_bepinex_pack("denikson-BepInExPack_Valheim"));
        assert!(!is_bepinex_pack("ValheimModding-Jotunn"));
    }

    #[test]
    fn finds_hand_installed_dependency_dll() {
        let root = std::env::temp_dir().join(format!("ml_dep_test_{}", now_secs()));
        let bep = root.join("BepInEx");
        fs::create_dir_all(bep.join("plugins").join("SomeFolder").join("plugins")).unwrap();
        fs::write(bep.join("plugins").join("SomeFolder").join("plugins").join("Jotunn.dll"), b"x").unwrap();
        let state = TsInstalledState::default();
        let b = bep.to_string_lossy().to_string();
        assert!(dependency_present(&b, &state, "ValheimModding-Jotunn"));
        assert!(!dependency_present(&b, &state, "Azumatt-AzuExtendedPlayerInventory"));
        let _ = fs::remove_dir_all(&root);
    }
}
