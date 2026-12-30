use crate::commands::app_log::app_log;
use std::path::{Path, PathBuf};
use std::fs;
use std::time::SystemTime;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use serde::Serialize;
use tauri::command;

// Valheim's Steam App ID
const VALHEIM_APP_ID: &str = "892970";

#[derive(Serialize)]
pub struct GameStatus {
    pub valheim_running: bool,
    pub steam_running: bool,
    pub cloud_syncing: bool,
    pub ready_to_launch: bool,
    pub status_text: String,
}

#[command(async)]
pub fn detect_valheim_path() -> Result<String, String> {
    let candidates = vec![
        r"C:\Program Files (x86)\Steam\steamapps\common\Valheim",
        r"C:\Program Files\Steam\steamapps\common\Valheim",
        r"D:\Steam\steamapps\common\Valheim",
        r"D:\SteamLibrary\steamapps\common\Valheim",
        r"E:\SteamLibrary\steamapps\common\Valheim",
    ];

    for path in candidates {
        let p = PathBuf::from(path);
        if p.join("valheim.exe").exists() {
            return Ok(path.to_string());
        }
    }

    Err("Valheim installation not found. Please set the path manually.".to_string())
}

#[command(async)]
pub fn detect_r2modman_profiles() -> Result<Vec<(String, String)>, String> {
    let app_data = std::env::var("APPDATA").map_err(|e| e.to_string())?;
    let r2_path = PathBuf::from(&app_data)
        .join("r2modmanPlus-local")
        .join("Valheim")
        .join("profiles");

    if !r2_path.exists() {
        return Ok(Vec::new());
    }

    let mut profiles = Vec::new();
    if let Ok(entries) = std::fs::read_dir(&r2_path) {
        for entry in entries.flatten() {
            if entry.path().is_dir() {
                let name = entry.file_name().to_string_lossy().to_string();
                let path = entry.path().to_string_lossy().to_string();
                profiles.push((name, path));
            }
        }
    }

    Ok(profiles)
}

#[command(async)]
pub fn launch_valheim(valheim_path: String, bepinex_path: String) -> Result<(), String> {
    app_log(&format!("Launching Valheim: game={}, bepinex={}", valheim_path, bepinex_path));
    let game_dir = PathBuf::from(&valheim_path);
    let valheim_exe = game_dir.join("valheim.exe");
    if !valheim_exe.exists() {
        return Err("valheim.exe not found".to_string());
    }

    let doorstop_dll = PathBuf::from(&bepinex_path)
        .join("core")
        .join("BepInEx.Preloader.dll");

    if !doorstop_dll.exists() {
        return Err(
            "BepInEx core not found in this profile. Go to the Mods page and use \"Install BepInEx\" to set up BepInEx for this profile.".to_string()
        );
    }

    let winhttp = game_dir.join("winhttp.dll");
    if !winhttp.exists() {
        return Err(
            "Unity Doorstop (winhttp.dll) not found in Valheim directory. BepInEx cannot bootstrap without it. Go to Settings to set up doorstop.".to_string()
        );
    }

    // Ensure steam_appid.txt exists so SteamAPI_Init() works when launching directly
    let appid_path = game_dir.join("steam_appid.txt");
    if !appid_path.exists() {
        fs::write(&appid_path, VALHEIM_APP_ID)
            .map_err(|e| format!("Failed to write steam_appid.txt: {}", e))?;
        app_log("Created steam_appid.txt");
    }

    // === KEY FIX: Rewrite doorstop_config.ini to use the ABSOLUTE path to this profile's BepInEx ===
    // This is what R2Modman does — env vars are unreliable across doorstop versions.
    let doorstop_config_path = game_dir.join("doorstop_config.ini");
    let absolute_preloader = doorstop_dll.to_string_lossy().to_string();
    write_doorstop_config(&doorstop_config_path, &absolute_preloader)?;

    // Launch with env vars as backup (some doorstop versions respect them)
    // -console enables the in-game F5 console (required for devcommands)
    std::process::Command::new(valheim_exe)
        .current_dir(&game_dir)
        .arg("-console")
        .env("DOORSTOP_ENABLE", "true")
        .env("DOORSTOP_INVOKE_DLL_PATH", &absolute_preloader)
        .spawn()
        .map_err(|e| format!("Failed to launch Valheim: {}", e))?;

    app_log("Valheim launched successfully");
    Ok(())
}

/// Write a doorstop_config.ini that points to the given absolute BepInEx.Preloader.dll path.
fn write_doorstop_config(path: &PathBuf, target_assembly: &str) -> Result<(), String> {
    let config = format!(
r#"[General]
enabled=true
target_assembly={target_assembly}
redirect_output_log=false
boot_config_override=
ignore_disable_switch=false

[UnityMono]
dll_search_path_override=
debug_enabled=false
debug_address=127.0.0.1:10000
debug_suspend=false
"#);
    fs::write(path, config)
        .map_err(|e| format!("Failed to write doorstop_config.ini: {}", e))
}

/// Check the current game/Steam status for launch readiness.
#[command(async)]
pub fn check_game_status(valheim_path: String) -> Result<GameStatus, String> {
    let valheim_running = is_process_running("valheim.exe");
    let steam_running = is_process_running("steam.exe");

    // Only check cloud sync if the game isn't running (sync happens after game closes)
    let cloud_syncing = if !valheim_running {
        is_cloud_syncing(&valheim_path)
    } else {
        false
    };

    let ready = !valheim_running && !cloud_syncing;

    let status_text = if valheim_running {
        "Valheim is running".to_string()
    } else if cloud_syncing {
        "Steam Cloud sync in progress...".to_string()
    } else if !steam_running {
        "Ready — Steam will be started automatically".to_string()
    } else {
        "Ready".to_string()
    };

    Ok(GameStatus {
        valheim_running,
        steam_running,
        cloud_syncing,
        ready_to_launch: ready,
        status_text,
    })
}

/// Start Steam if it's not already running. Returns the Steam exe path used.
#[command(async)]
pub fn start_steam(valheim_path: String) -> Result<String, String> {
    if is_process_running("steam.exe") {
        return Ok("already_running".to_string());
    }

    // Derive Steam root from: .../steamapps/common/Valheim → .../Steam/steam.exe
    let game_dir = PathBuf::from(&valheim_path);
    let steam_exe = game_dir
        .parent() // common/
        .and_then(|p| p.parent()) // steamapps/
        .and_then(|p| p.parent()) // Steam/
        .map(|p| p.join("steam.exe"));

    let exe = match steam_exe {
        Some(p) if p.exists() => p,
        _ => {
            // Fallback: try common install locations
            let candidates = [
                r"C:\Program Files (x86)\Steam\steam.exe",
                r"C:\Program Files\Steam\steam.exe",
                r"D:\Steam\steam.exe",
            ];
            match candidates.iter().find(|c| Path::new(c).exists()) {
                Some(c) => PathBuf::from(c),
                None => return Err("Could not find steam.exe. Please start Steam manually.".to_string()),
            }
        }
    };

    app_log(&format!("Starting Steam: {}", exe.display()));
    std::process::Command::new(&exe)
        .spawn()
        .map_err(|e| format!("Failed to start Steam: {}", e))?;

    Ok(exe.to_string_lossy().to_string())
}

/// Check if a process is running by name using tasklist (Windows).
fn is_process_running(name: &str) -> bool {
    let output = std::process::Command::new("tasklist")
        .args(["/FI", &format!("IMAGENAME eq {}", name), "/NH", "/FO", "CSV"])
        .creation_flags(0x08000000) // CREATE_NO_WINDOW — suppress console flash
        .output();

    match output {
        Ok(o) => {
            let stdout = String::from_utf8_lossy(&o.stdout).to_lowercase();
            stdout.contains(&name.to_lowercase())
        }
        Err(_) => false,
    }
}

// Steam writes every cloud operation for the app to <Steam>/logs/cloud_log.txt,
// tagged "[AppID 892970]". A post-exit upload episode — the one we must not race —
// brackets like this:
//
//   Starting sync (up,AC Exit,)                 <- episode opens
//   ... AutoCloud complete ...                  <- (eval phase done; NOT the end)
//   Need to upload file worlds/Underworld.db
//   HTTP upload for file '...' beginning . . .
//   Upload OK for file ...
//   Upload complete, result OK                  <- uploads done
//   YldWriteCacheDirectoryToFile - saved to '...892970/remotecache.vdf'  <- closes
//
// Three things about that log make a naive "last start vs last end" check wrong:
//
//   * It rotates at ~1 MB, mid-upload if that's when it fills: cloud_log.txt is
//     renamed to cloud_log.previous.txt and a fresh file starts. The "Starting
//     sync" line is then in the old file, so both files are read as one stream.
//   * An upload runs as several batches ("Upload batch initiated"), each of which
//     is proof on its own that an upload is open.
//   * The cache write is NOT proof an upload ended. Steam also writes it for every
//     save the running game makes, so relaunching mid-upload logs plenty of them.
//     It only closes an episode that had nothing to upload (no batches).

/// How many bytes to read from the end of the cloud log, across both files. A big
/// world's upload logs ~170 KB, so this keeps a whole episode in view.
const CLOUD_LOG_TAIL_BYTES: u64 = 512 * 1024;
/// Steam writes the cloud log continuously while uploading. If it hasn't been
/// touched within this window, no sync is active — this also clears a stuck or
/// interrupted episode that never logged its terminator.
const CLOUD_LOG_STALE_SECS: u64 = 180;

/// Detect whether a Steam operation that must block launch is in progress.
/// Two independent signals:
///   1. appmanifest_892970.acf StateFlags has active bits → a game update,
///      validation, or download is running (launching mid-update is unsafe).
///   2. The Steam cloud log shows an upload episode that has started but not yet
///      finished → Steam Cloud is actively uploading the previous session's saves.
fn is_cloud_syncing(valheim_path: &str) -> bool {
    let game_dir = PathBuf::from(valheim_path);

    // Navigate: .../steamapps/common/Valheim → .../steamapps/
    let steamapps = match game_dir.parent().and_then(|p| p.parent()) {
        Some(p) => p,
        None => return false,
    };

    // Signal 1: Check app manifest StateFlags
    let manifest_path = steamapps.join(format!("appmanifest_{}.acf", VALHEIM_APP_ID));
    if let Ok(content) = fs::read_to_string(&manifest_path) {
        if let Some(flags_str) = parse_acf_value(&content, "StateFlags") {
            if let Ok(flags) = flags_str.parse::<u32>() {
                // Active-state bits (anything beyond FullyInstalled=4):
                //   64=AppRunning, 256=UpdateRunning, 512=UpdatePaused,
                //   1024=UpdateStarted, 4096=BackupRunning, 8192=Reconfiguring,
                //   16384=Validating, 32768=AddingFiles
                const ACTIVE_BITS: u32 = 64 | 256 | 512 | 1024 | 4096 | 8192 | 16384 | 32768;
                if flags & ACTIVE_BITS != 0 {
                    app_log("[cloud-sync] Signal 1: appmanifest StateFlags has active bits");
                    return true;
                }
            }
        }
    }

    // Signal 2: real Steam Cloud upload in flight (the post-exit sync we race).
    let steam_root = match steamapps.parent() {
        Some(p) => p,
        None => return false,
    };
    if is_cloud_upload_in_flight(steam_root) {
        app_log("[cloud-sync] Signal 2: cloud_log.txt shows an upload episode in flight");
        return true;
    }

    false
}

/// Read the tail of Steam's cloud log and decide whether Valheim's most recent
/// upload episode is still open.
fn is_cloud_upload_in_flight(steam_root: &Path) -> bool {
    let logs = steam_root.join("logs");
    let current = logs.join("cloud_log.txt");
    let previous = logs.join("cloud_log.previous.txt");

    // Recency guard: bounds the bracket check and clears stuck/interrupted
    // episodes. Either file counts — right after a rotation only the old one may
    // exist.
    if !was_modified_within_secs(&current, CLOUD_LOG_STALE_SECS)
        && !was_modified_within_secs(&previous, CLOUD_LOG_STALE_SECS)
    {
        return false;
    }

    // Current file first: if Steam rotates between the two reads, the lines just
    // read turn up again in `previous`, which is harmless. The other order could
    // miss them.
    let newer = read_file_tail(&current, CLOUD_LOG_TAIL_BYTES).unwrap_or_default();
    let remaining = CLOUD_LOG_TAIL_BYTES.saturating_sub(newer.len() as u64);
    let older = if remaining > 0 {
        read_file_tail(&previous, remaining).unwrap_or_default()
    } else {
        String::new()
    };

    is_upload_open(older.lines().chain(newer.lines()))
}

/// Walk cloud log lines oldest to newest and report whether Valheim's last upload
/// episode is still open at the end.
fn is_upload_open<'a>(lines: impl Iterator<Item = &'a str>) -> bool {
    let tag = format!("[AppID {}]", VALHEIM_APP_ID);
    let mut open = false;
    let mut has_batch = false;

    for line in lines.filter(|l| l.contains(&tag)) {
        if line.contains("Starting sync (up") {
            open = true;
            has_batch = false;
        } else if line.contains("Upload batch initiated") {
            open = true;
            has_batch = true;
        } else if line.contains("Upload complete") {
            // "Upload complete, result ..." or "Upload complete in build list".
            open = false;
        } else if line.contains("remotecache.vdf") && !has_batch {
            open = false;
        }
    }

    open
}

/// Read up to `max_bytes` from the end of a file as a lossy UTF-8 string. A
/// partial first line (from seeking mid-file) is harmless — it just won't match
/// any marker. Returns None if the file can't be opened or read.
fn read_file_tail(path: &Path, max_bytes: u64) -> Option<String> {
    use std::io::{Read, Seek, SeekFrom};
    let mut file = fs::File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    let start = len.saturating_sub(max_bytes);
    file.seek(SeekFrom::Start(start)).ok()?;
    let mut buf = Vec::with_capacity((len - start) as usize);
    file.read_to_end(&mut buf).ok()?;
    Some(String::from_utf8_lossy(&buf).into_owned())
}

/// Parse a top-level key-value pair from a Valve ACF/VDF text file.
/// Format: `"key"		"value"`
fn parse_acf_value(content: &str, key: &str) -> Option<String> {
    let needle = format!("\"{}\"", key);
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with(&needle) {
            let parts: Vec<&str> = trimmed.split('"').collect();
            if parts.len() >= 4 {
                return Some(parts[3].to_string());
            }
        }
    }
    None
}

/// Check if a file was modified within the last N seconds.
fn was_modified_within_secs(path: &Path, secs: u64) -> bool {
    fs::metadata(path)
        .ok()
        .and_then(|m| m.modified().ok())
        .and_then(|t| SystemTime::now().duration_since(t).ok())
        .map(|d| d.as_secs() < secs)
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    // Lines as Steam wrote them on 2026-12-30, when the log rotated mid-upload.
    const START: &str = "[2026-12-30 14:50:36] [AppID 892970] Starting sync (up,AC Exit,)";
    const AUTOCLOUD_DONE: &str = "[2026-12-30 14:50:36] [AppID 892970] AutoCloud complete";
    const BATCH: &str = "[2026-12-30 14:50:37] [AppID 892970] Upload batch initiated, ID: 1204654012308182686, ChangeNumber: 3160, App Build ID: 27032906";
    const FILE_OK: &str = "[2026-12-30 14:51:53] [AppID 892970] Upload OK for file worlds/Thrudvangar2/_main.1766.ok";
    const DONE: &str = "[2026-12-30 14:51:54] [AppID 892970] Upload complete, result OK";
    const NOTHING_TO_DO: &str = "[2026-12-30 14:51:55] [AppID 892970] Upload complete in build list";
    const CACHE: &str = r"[2026-12-30 14:51:54] [AppID 892970] YldWriteCacheDirectoryToFile - saved to 'C:\Program Files (x86)\Steam/userdata/1/892970/remotecache.vdf'";

    fn open(lines: &[&str]) -> bool {
        is_upload_open(lines.iter().copied())
    }

    /// A throwaway Steam root holding the given log files.
    fn steam_root(name: &str, previous: Option<&str>, current: Option<&str>) -> PathBuf {
        let root = std::env::temp_dir().join(format!("megaload-cloudlog-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let logs = root.join("logs");
        fs::create_dir_all(&logs).unwrap();
        if let Some(text) = previous {
            fs::write(logs.join("cloud_log.previous.txt"), text).unwrap();
        }
        if let Some(text) = current {
            fs::write(logs.join("cloud_log.txt"), text).unwrap();
        }
        root
    }

    #[test]
    fn normal_episode_opens_and_closes() {
        assert!(open(&[START]));
        assert!(open(&[START, AUTOCLOUD_DONE, BATCH, FILE_OK]));
        assert!(!open(&[START, AUTOCLOUD_DONE, BATCH, FILE_OK, DONE]));
        assert!(!open(&[START, AUTOCLOUD_DONE, BATCH, FILE_OK, DONE, CACHE]));
        assert!(!open(&[]));
    }

    #[test]
    fn a_batch_alone_means_uploading() {
        assert!(open(&[FILE_OK, BATCH, FILE_OK]));
    }

    #[test]
    fn cache_writes_do_not_end_an_upload_with_batches() {
        assert!(open(&[START, BATCH, CACHE, CACHE, FILE_OK]));
    }

    #[test]
    fn episode_with_nothing_to_upload_closes() {
        assert!(!open(&[START, AUTOCLOUD_DONE, CACHE]));
        assert!(!open(&[START, AUTOCLOUD_DONE, NOTHING_TO_DO]));
        // Even straight after an episode that did upload.
        assert!(!open(&[START, BATCH, DONE, START, AUTOCLOUD_DONE, CACHE]));
    }

    #[test]
    fn other_apps_are_ignored() {
        let other_start = START.replace("892970", "2371090");
        let other_done = DONE.replace("892970", "2371090");
        assert!(!open(&[&other_start]));
        assert!(open(&[START, BATCH, &other_done]));
    }

    #[test]
    fn upload_is_still_seen_after_the_log_rotates() {
        let before = [START, AUTOCLOUD_DONE, BATCH].join("\n");

        // Fresh file holds only file lines — nothing in it opens an episode.
        let root = steam_root("rotated", Some(&before), Some(FILE_OK));
        assert!(is_cloud_upload_in_flight(&root));

        fs::write(root.join("logs").join("cloud_log.txt"), [FILE_OK, DONE].join("\n")).unwrap();
        assert!(!is_cloud_upload_in_flight(&root));
        fs::remove_dir_all(&root).unwrap();

        // Caught between the rename and the new file appearing.
        let root = steam_root("renamed", Some(&before), None);
        assert!(is_cloud_upload_in_flight(&root));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn missing_logs_mean_not_uploading() {
        let root = steam_root("missing", None, None);
        assert!(!is_cloud_upload_in_flight(&root));
        fs::remove_dir_all(&root).unwrap();
    }
}
