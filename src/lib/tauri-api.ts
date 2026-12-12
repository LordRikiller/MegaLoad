import { invoke } from "@tauri-apps/api/core";

// --- Profile types & commands ---

export interface Profile {
  id: string;
  name: string;
  created: string;
  last_used: string;
  bepinex_path: string;
}

export interface ProfileStore {
  active_profile: string | null;
  profiles: Profile[];
}

export const getProfiles = () => invoke<ProfileStore>("get_profiles");
export const createProfile = (name: string) =>
  invoke<Profile>("create_profile", { name });
export const deleteProfile = (id: string) =>
  invoke<void>("delete_profile", { id });
export const setActiveProfile = (id: string) =>
  invoke<void>("set_active_profile", { id });
export const renameProfile = (id: string, newName: string) =>
  invoke<void>("rename_profile", { id, newName });
export const getProfilePath = (id: string) =>
  invoke<string>("get_profile_path", { id });

// --- Mod types & commands ---

export interface ModInfo {
  name: string;
  file_name: string;
  folder: string;
  enabled: boolean;
  version: string | null;
  guid: string | null;
  description: string | null;
}

export const getMods = (bepinexPath: string) =>
  invoke<ModInfo[]>("get_mods", { bepinexPath });
export const toggleMod = (
  bepinexPath: string,
  folder: string,
  fileName: string,
  enable: boolean
) => invoke<void>("toggle_mod", { bepinexPath, folder, fileName, enable });
export const deleteMod = (
  bepinexPath: string,
  folder: string,
  fileName: string,
  enabled: boolean
) => invoke<void>("delete_mod", { bepinexPath, folder, fileName, enabled });
export const installMod = (bepinexPath: string, sourcePath: string) =>
  invoke<string>("install_mod", { bepinexPath, sourcePath });

// --- BepInEx validation ---

export interface BepInExStatus {
  has_core: boolean;
  has_plugins: boolean;
  has_config: boolean;
  plugin_count: number;
  path_exists: boolean;
}

export const validateBepinex = (bepinexPath: string) =>
  invoke<BepInExStatus>("validate_bepinex", { bepinexPath });

// --- Config types & commands ---

export interface ConfigEntry {
  key: string;
  value: string;
  default_value: string | null;
  description: string | null;
  value_type: string | null;
  acceptable_values: string[] | null;
}

export interface ConfigSection {
  name: string;
  entries: ConfigEntry[];
}

export interface ConfigFile {
  file_name: string;
  mod_name: string;
  path: string;
  sections: ConfigSection[];
}

export const getConfigFiles = (bepinexPath: string) =>
  invoke<ConfigFile[]>("get_config_files", { bepinexPath });
export const saveConfigValue = (
  configPath: string,
  section: string,
  key: string,
  value: string
) => invoke<void>("save_config_value", { configPath, section, key, value });
export const resetConfigFile = (configPath: string) =>
  invoke<ConfigFile>("reset_config_file", { configPath });
export const cleanOrphanConfigs = (bepinexPath: string) =>
  invoke<string[]>("clean_orphan_configs", { bepinexPath });
export const deleteConfigFile = (configPath: string) =>
  invoke<void>("delete_config_file", { configPath });
export const startConfigWatcher = (bepinexPath: string) =>
  invoke<void>("start_config_watcher", { bepinexPath });
export const stopConfigWatcher = () =>
  invoke<void>("stop_config_watcher");

export interface MegaDebugEntry {
  file_name: string;
  mod_name: string;
  debug_mode: boolean | null;
}
export interface MegaDebugResult {
  enabled: boolean;
  updated: string[];
  skipped: string[];
}
export const getMegaDebugStatus = (bepinexPath: string) =>
  invoke<MegaDebugEntry[]>("get_mega_debug_status", { bepinexPath });
export const toggleAllMegaDebug = (bepinexPath: string, enabled: boolean) =>
  invoke<MegaDebugResult>("toggle_all_mega_debug", { bepinexPath, enabled });

// --- Log types & commands ---

export interface LogLine {
  text: string;
  level: string;
}

export const readLogFile = (bepinexPath: string, maxLines?: number) =>
  invoke<LogLine[]>("read_log_file", { bepinexPath, maxLines });
export const readLogTail = (bepinexPath: string, tailBytes?: number) =>
  invoke<LogLine[]>("read_log_tail", { bepinexPath, tailBytes });
export const getLogSize = (bepinexPath: string) =>
  invoke<number>("get_log_size", { bepinexPath });
export const clearLog = (bepinexPath: string) =>
  invoke<void>("clear_log", { bepinexPath });
export const saveLogFile = (bepinexPath: string, destPath: string) =>
  invoke<void>("save_log_file", { bepinexPath, destPath });
export const saveTextFile = (destPath: string, content: string) =>
  invoke<void>("save_text_file", { destPath, content });

// Valheim's Unity output log (Player.log in LocalLow) — path resolved
// backend-side, so these take no bepinex path.
export const getPlayerLogPath = () =>
  invoke<string | null>("get_player_log_path");
export const readPlayerLogTail = (tailBytes?: number) =>
  invoke<LogLine[]>("read_player_log_tail", { tailBytes });
export const getPlayerLogSize = () =>
  invoke<number>("get_player_log_size");
export const savePlayerLogFile = (destPath: string) =>
  invoke<void>("save_player_log_file", { destPath });

// --- Sync event log (structured per-action audit trail) ---

export interface SyncEvent {
  id: string;
  timestamp: string;
  action: string;
  result: "success" | "skipped" | "noop" | "failed";
  detail: string;
}

export const readSyncEvents = (limit?: number) =>
  invoke<SyncEvent[]>("read_sync_events", { limit });

export const clearSyncEvents = () =>
  invoke<void>("clear_sync_events");

// --- Import commands ---

export const importR2modmanProfile = (
  profileName: string,
  r2ProfilePath: string
) => invoke<string>("import_r2modman_profile", { profileName, r2ProfilePath });

// --- Launcher commands ---

export interface GameStatus {
  valheim_running: boolean;
  steam_running: boolean;
  cloud_syncing: boolean;
  ready_to_launch: boolean;
  status_text: string;
}

export const detectValheimPath = () =>
  invoke<string>("detect_valheim_path");
export const detectR2modmanProfiles = () =>
  invoke<[string, string][]>("detect_r2modman_profiles");
export const launchValheim = (valheimPath: string, bepinexPath: string) =>
  invoke<void>("launch_valheim", { valheimPath, bepinexPath });
export const checkGameStatus = (valheimPath: string) =>
  invoke<GameStatus>("check_game_status", { valheimPath });
export const startSteam = (valheimPath: string) =>
  invoke<string>("start_steam", { valheimPath });

// --- BepInEx bootstrap commands ---

export const findBepinexSources = (valheimPath?: string) =>
  invoke<[string, string][]>("find_bepinex_sources", { valheimPath: valheimPath ?? null });
export const installBepinexCore = (sourceCorePath: string, profileBepinexPath: string) =>
  invoke<void>("install_bepinex_core", { sourceCorePath, profileBepinexPath });
export const ensureDoorstop = (valheimPath: string) =>
  invoke<boolean>("ensure_doorstop", { valheimPath });
export const downloadBepinex = (valheimPath: string, profileBepinexPath: string) =>
  invoke<string>("download_bepinex", { valheimPath, profileBepinexPath });

// --- Mod updater types & commands ---

export interface ModUpdateInfo {
  name: string;
  installed_version: string | null;
  latest_version: string | null;
  has_update: boolean;
  download_url: string | null;
  status: string; // "up-to-date" | "update-available" | "not-installed" | "error" | "updated"
  error: string | null;
}

export interface UpdateCheckResult {
  mods: ModUpdateInfo[];
  total_updates: number;
  from_cache: boolean;
}

export interface StarterMod {
  name: string;
  version: string;
  download_url: string;
  description: string | null;
  /**
   * A mod that REPLACES parts of the Mega series rather than complementing it
   * (currently MiniQoL). It re-implements features from other mods, so running
   * both double-patches the same vanilla methods. Never tick these by default
   * and skip them in "Select all" — the user must opt in deliberately.
   */
  standalone: boolean;
  /** Safe beside a standalone mod (MegaPortals) — never evicted either way. */
  standalone_compatible?: boolean;
}

export const getStarterMods = () =>
  invoke<StarterMod[]>("get_starter_mods");
export const checkModUpdates = (bepinexPath: string, force = false) =>
  invoke<UpdateCheckResult>("check_mod_updates", { bepinexPath, force });
export const installModUpdate = (
  bepinexPath: string,
  modName: string,
  downloadUrl: string,
  version: string
) =>
  invoke<string>("install_mod_update", { bepinexPath, modName, downloadUrl, version });
export const autoUpdateMods = (bepinexPath: string, force = false) =>
  invoke<UpdateCheckResult>("auto_update_mods", { bepinexPath, force });
export const setModVersion = (bepinexPath: string, modName: string, version: string) =>
  invoke<void>("set_mod_version", { bepinexPath, modName, version });
export interface PluginDeployOutcome {
  folder: string;
  dll: string;
  /** "installed" | "upgraded" | "kept" | "resource_missing" | "failed" */
  action: string;
  installed_version: string | null;
  bundled_version: string | null;
  error: string | null;
}

export interface DeployBundledResult {
  outcomes: PluginDeployOutcome[];
  success_count: number;
  failure_count: number;
}

export const deployBundledPlugins = (bepinexPath: string) =>
  invoke<DeployBundledResult>("deploy_bundled_plugins", { bepinexPath });

// --- Update log ---

export interface UpdateLogEntry {
  timestamp: string;
  update_type: string;
  name: string;
  from_version: string | null;
  to_version: string;
}

export const getUpdateLog = () =>
  invoke<UpdateLogEntry[]>("get_update_log");
export const recordAppUpdate = (fromVersion: string, toVersion: string) =>
  invoke<void>("record_app_update", { fromVersion, toVersion });

// --- App logging commands ---

export const getLoggingEnabled = () =>
  invoke<boolean>("get_logging_enabled");
export const setLoggingEnabled = (enabled: boolean) =>
  invoke<void>("set_logging_enabled", { enabled });
export const readAppLog = (tailLines?: number) =>
  invoke<string>("read_app_log", { tailLines });
export const clearAppLog = () =>
  invoke<void>("clear_app_log");
export const getAppLogPath = () =>
  invoke<string>("get_app_log_path");
export const logFromFrontend = (message: string) =>
  invoke<void>("log_from_frontend", { message });
export const openDataDir = () =>
  invoke<void>("open_data_dir");
export const openFolder = (path: string) =>
  invoke<void>("open_folder", { path });

// --- Thunderstore types & commands ---

export interface ThunderstoreListItem {
  full_name: string;
  name: string;
  owner: string;
  version: string;
  description: string;
  downloads: number;
  rating: number;
  icon: string;
  categories: string[];
  is_deprecated: boolean;
  date_updated: string;
  dependency_count: number;
}

export interface ThunderstoreSearchResult {
  items: ThunderstoreListItem[];
  total: number;
  page: number;
  per_page: number;
}

export interface ThunderstoreVersionDetail {
  version_number: string;
  download_url: string;
  downloads: number;
  description: string;
  dependencies: string[];
  date_created: string;
  file_size: number;
}

export interface ThunderstoreModDetail {
  full_name: string;
  name: string;
  owner: string;
  description: string;
  icon: string;
  rating: number;
  is_deprecated: boolean;
  categories: string[];
  website_url: string;
  versions: ThunderstoreVersionDetail[];
}

export interface InstalledTsMod {
  full_name: string;
  version: string;
  folder_name: string;
  installed_at: number;
}

export const searchThunderstore = (
  query?: string,
  category?: string,
  page?: number,
  perPage?: number
) =>
  invoke<ThunderstoreSearchResult>("search_thunderstore", {
    query: query ?? null,
    category: category ?? null,
    page: page ?? null,
    perPage: perPage ?? null,
  });

export const getThunderstoreDetail = (fullName: string) =>
  invoke<ThunderstoreModDetail>("get_thunderstore_detail", { fullName });

/** A package version's README markdown (the full description). */
export const getThunderstoreReadme = (owner: string, name: string, version: string) =>
  invoke<string>("get_thunderstore_readme", { owner, name, version });

export const getThunderstoreCategories = () =>
  invoke<string[]>("get_thunderstore_categories");

export const installThunderstoreMod = (
  bepinexPath: string,
  fullName: string,
  downloadUrl: string,
  version: string
) =>
  invoke<string>("install_thunderstore_mod", {
    bepinexPath,
    fullName,
    downloadUrl,
    version,
  });

export const updateThunderstoreMod = (
  bepinexPath: string,
  fullName: string,
  downloadUrl: string,
  version: string,
  folderName: string
) =>
  invoke<string>("update_thunderstore_mod", {
    bepinexPath,
    fullName,
    downloadUrl,
    version,
    folderName,
  });

export const getInstalledThunderstoreMods = (bepinexPath: string) =>
  invoke<InstalledTsMod[]>("get_installed_thunderstore_mods", { bepinexPath });

export const uninstallThunderstoreMod = (
  bepinexPath: string,
  fullName: string
) =>
  invoke<void>("uninstall_thunderstore_mod", { bepinexPath, fullName });

// --- Trainer types & commands ---

export interface CheatDef {
  id: string;
  name: string;
  description: string;
  category: string;
  enabled: boolean;
}

export interface SavedTrainerProfile {
  name: string;
  cheats: { id: string; enabled: boolean }[];
  created_at: number;
}

export const getTrainerCheats = (bepinexPath: string) =>
  invoke<CheatDef[]>("get_trainer_cheats", { bepinexPath });

export const toggleTrainerCheat = (
  bepinexPath: string,
  cheatId: string,
  enabled: boolean
) =>
  invoke<void>("toggle_trainer_cheat", { bepinexPath, cheatId, enabled });

export const saveTrainerProfile = (bepinexPath: string, name: string) =>
  invoke<void>("save_trainer_profile", { bepinexPath, name });

export const loadTrainerProfile = (bepinexPath: string, name: string) =>
  invoke<CheatDef[]>("load_trainer_profile", { bepinexPath, name });

export const deleteTrainerProfile = (bepinexPath: string, name: string) =>
  invoke<void>("delete_trainer_profile", { bepinexPath, name });

export const getTrainerProfiles = (bepinexPath: string) =>
  invoke<SavedTrainerProfile[]>("get_trainer_profiles", { bepinexPath });

export const resetTrainer = (bepinexPath: string) =>
  invoke<void>("reset_trainer", { bepinexPath });

export const getTrainerMultipliers = (bepinexPath: string) =>
  invoke<[number, number]>("get_trainer_multipliers", { bepinexPath });

export const setTrainerMultiplier = (
  bepinexPath: string,
  kind: string,
  value: number
) =>
  invoke<void>("set_trainer_multiplier", { bepinexPath, kind, value });

// --- Player Data types & commands ---

export interface CharacterSummary {
  name: string;
  path: string;
  modified: string;
  size: number;
}

export interface SkillData {
  id: number;
  name: string;
  level: number;
  accumulator: number;
}

export interface InventoryItem {
  name: string;
  stack: number;
  durability: number;
  grid_x: number;
  grid_y: number;
  equipped: boolean;
  quality: number;
  variant: number;
  crafter_name: string;
  world_level: number;
  /** The item's m_cheated byte (spawned / cheat-modified). Absent on older cached snapshots. */
  cheated?: boolean;
}

export interface StationKnowledge {
  name: string;
  level: number;
}

export interface FoodData {
  name: string;
  time: number;
  health: number;
  stamina: number;
}

export interface KnownText {
  key: string;
  value: string;
}

export interface CharacterData {
  name: string;
  version: number;
  kills: number;
  deaths: number;
  crafts: number;
  builds: number;
  boss_kills: number;
  player_id: number;
  guardian_power: string;
  max_hp: number;
  hp: number;
  stamina: number;
  max_eitr: number;
  model: number;
  beard: string;
  hair: string;
  skin_color: [number, number, number];
  hair_color: [number, number, number];
  known_biomes: string[];
  skills: SkillData[];
  inventory: InventoryItem[];
  known_recipes: string[];
  known_stations: StationKnowledge[];
  known_materials: string[];
  trophies: string[];
  uniques: string[];
  active_foods: FoodData[];
  known_texts: KnownText[];
  world_count: number;
  /** Index = DifficultyRequirement: 0 lifetime, 1 Any, 6 Normal, 7 Hard, 9 Hardcore … (see StatBlock). */
  stat_blocks?: StatBlock[];
  /** Unix seconds, 0 when unknown. */
  date_created?: number;
  used_cheats?: boolean;
}

/** One parallel stat block from a Valheim 1.0 save. `stats` is indexed by the 1.0
 *  PlayerStatType enum (empty for pre-1.0 saves); dictionaries are keyed by
 *  localisation token ($enemy_greydwarf, $item_…, $piece_…). */
export interface StatBlock {
  stats: number[];
  kills: Record<string, number>;
  item_pickups: Record<string, number>;
  item_crafts: Record<string, number>;
  pickables: Record<string, number>;
  foods_eaten: Record<string, number>;
  pieces_placed: Record<string, number>;
  known_worlds: Record<string, number>;
}

export const listCharacters = () =>
  invoke<CharacterSummary[]>("list_characters");

/** The character last chosen in Valheim's character select (its file name, e.g. "thor"), or null. */
export const lastPlayedCharacter = () => invoke<string | null>("last_played_character");

export const readCharacter = (path: string) =>
  invoke<CharacterData>("read_character", { path });

export const getCharacterPortraitPng = (name: string) =>
  invoke<string | null>("get_character_portrait_png", { name });

export const startPlayerDataWatcher = () =>
  invoke<void>("start_player_data_watcher");

export const stopPlayerDataWatcher = () =>
  invoke<void>("stop_player_data_watcher");

// ---------------------------------------------------------------------------
// MegaBugs
// ---------------------------------------------------------------------------

export interface MegaBugsAccess {
  enabled: boolean;
  is_admin: boolean;
}

export interface UserIdentity {
  user_id: string;
  display_name: string;
}

export interface ImageData {
  filename: string;
  base64_data: string;
}

export interface TicketMessage {
  id: string;
  author_id: string;
  author_name: string;
  text: string;
  images: string[];
  timestamp: string;
  is_admin: boolean;
}

export interface SystemInfo {
  megaload_version: string;
  os: string;
  profile_name: string;
  installed_mods: string[];
}

export type TicketPriority = "urgent" | "normal" | "low";

export interface TicketSummary {
  id: string;
  type: string;
  title: string;
  status: string;
  author_id: string;
  author_name: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  labels: string[];
  priority?: TicketPriority;
}

export interface Ticket {
  id: string;
  type: string;
  title: string;
  status: string;
  labels: string[];
  author_id: string;
  author_name: string;
  created_at: string;
  updated_at: string;
  system_info: SystemInfo;
  messages: TicketMessage[];
  has_log: boolean;
  priority?: TicketPriority;
}

export const checkMegabugsAccess = (bepinexPath: string) =>
  invoke<MegaBugsAccess>("check_megabugs_access", { bepinexPath });

export const getMegabugsIdentity = () =>
  invoke<UserIdentity>("get_megabugs_identity");

export const setMegabugsIdentity = (displayName: string) =>
  invoke<UserIdentity>("set_megabugs_identity", { displayName });

export const fetchTickets = (userId?: string) =>
  invoke<TicketSummary[]>("fetch_tickets", { userId: userId ?? null });

export const fetchTicketDetail = (ticketId: string) =>
  invoke<Ticket>("fetch_ticket_detail", { ticketId });

export const submitTicket = (
  ticketType: string,
  title: string,
  description: string,
  images: ImageData[],
  bepinexPath: string,
  userId: string,
  userName: string,
  priority: TicketPriority = "normal",
  modTags: string[] = [],
) => invoke<TicketSummary>("submit_ticket", { ticketType, title, description, images, bepinexPath, userId, userName, priority, modTags });

export const updateTicketPriority = (
  ticketId: string,
  priority: TicketPriority,
  callerUserId: string,
) => invoke<void>("update_ticket_priority", { ticketId, priority, callerUserId });

export const replyToTicket = (
  ticketId: string,
  text: string,
  images: ImageData[],
  userId: string,
  userName: string,
  isAdmin: boolean,
) => invoke<void>("reply_to_ticket", { ticketId, text, images, userId, userName, isAdmin });

export const updateTicketStatus = (
  ticketId: string,
  status: string,
  labels: string[],
  callerUserId: string,
) => invoke<void>("update_ticket_status", { ticketId, status, labels, callerUserId });

export const deleteTicket = (ticketId: string) =>
  invoke<void>("delete_ticket", { ticketId });

export const fetchAttachment = (path: string) =>
  invoke<string>("fetch_attachment", { path });

/// Owner-only: pull log.txt for a ticket into the configured diagnostic logs
/// folder. Resolves to the absolute path written.
export const downloadTicketLog = (ticketId: string, authorName: string) =>
  invoke<string>("download_ticket_log", { ticketId, authorName });

export const getDiagnosticLogsPath = () =>
  invoke<string | null>("get_diagnostic_logs_path");

export const setDiagnosticLogsPath = (path: string | null) =>
  invoke<void>("set_diagnostic_logs_path", { path });

// ── Collaborator roles ──────────────────────────────────────────────

export type MegaBugsRole = "owner" | "collaborator" | "user";

export interface CollaboratorEntry {
  user_id: string;
  display_name: string;
  added_at: string;
}

export const getMegabugsRole = (userId: string) =>
  invoke<MegaBugsRole>("get_megabugs_role", { userId });

export const listCollaborators = () =>
  invoke<CollaboratorEntry[]>("list_collaborators");

export const addCollaborator = (userId: string, displayName: string) =>
  invoke<void>("add_collaborator", { userId, displayName });

export const removeCollaborator = (userId: string) =>
  invoke<void>("remove_collaborator", { userId });

// ---------------------------------------------------------------------------
// MegaChat
// ---------------------------------------------------------------------------

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface DailyUsage {
  date: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  request_count: number;
}

export interface ChatResponse {
  text: string;
  input_tokens: number;
  output_tokens: number;
  daily_usage: DailyUsage;
}

export const chatCheckAvailable = () =>
  invoke<boolean>("chat_check_available");

export const chatSendMessage = (messages: ChatMessage[], staticContext: string, dynamicContext: string) =>
  invoke<ChatResponse>("chat_send_message", { messages, staticContext, dynamicContext });

export const chatGetUsage = () =>
  invoke<DailyUsage>("chat_get_usage");

export const chatResetUsage = () =>
  invoke<void>("chat_reset_usage");

export const chatGetDebugEnabled = () =>
  invoke<boolean>("chat_get_debug_enabled");

export const chatSetDebugEnabled = (enabled: boolean) =>
  invoke<void>("chat_set_debug_enabled", { enabled });

export const chatSaveApiKey = (key: string) =>
  invoke<void>("chat_save_api_key", { key });

export const chatClearApiKey = () =>
  invoke<void>("chat_clear_api_key");

export const chatGetApiKeyStatus = () =>
  invoke<boolean>("chat_get_api_key_status");

// ---------------------------------------------------------------------------
// Identity & User Management
// ---------------------------------------------------------------------------

export interface MegaLoadIdentity {
  user_id: string;
  display_name: string;
}

export interface ChatUsageStats {
  total_tokens: number;
  total_requests: number;
}

export interface AdminUserInfo {
  user_id: string;
  display_name: string;
  registered_at: string;
  last_active: string;
  is_admin: boolean;
  flags: string[];
  megachat_usage: ChatUsageStats;
  megabugs_tickets: number;
}

export interface ChatHistoryMessage {
  role: string;
  content: string;
  timestamp: string;
  input_tokens?: number;
  output_tokens?: number;
}

export interface ChatHistoryFile {
  user_id: string;
  messages: ChatHistoryMessage[];
  last_updated: string;
}

export interface IdentityResult {
  user_id: string;
  display_name: string;
  link_code: string | null;
}

export const getMegaloadIdentity = () =>
  invoke<MegaLoadIdentity>("get_megaload_identity");

export const setMegaloadIdentity = (displayName: string) =>
  invoke<IdentityResult>("set_megaload_identity", { displayName });

export const checkUsernameAvailable = (displayName: string) =>
  invoke<boolean>("check_username_available", { displayName });

export const linkExistingAccount = (displayName: string, linkCode: string) =>
  invoke<MegaLoadIdentity>("link_existing_account", { displayName, linkCode });

export const clearMegaloadIdentity = () =>
  invoke<void>("clear_megaload_identity");

export const regenerateLinkCode = () =>
  invoke<string>("regenerate_link_code");

export const validateIdentity = () =>
  invoke<boolean>("validate_identity");

export const checkIsAdmin = () =>
  invoke<boolean>("check_is_admin");

export const checkUserBanned = () =>
  invoke<boolean>("check_user_banned");

export const chatLoadHistory = () =>
  invoke<ChatHistoryFile>("chat_load_history");

export const chatSaveHistory = (messages: ChatHistoryMessage[]) =>
  invoke<void>("chat_save_history", { messages });

// Admin moderation
export const adminListUsers = () =>
  invoke<AdminUserInfo[]>("admin_list_users");

export const adminBanUser = (userId: string) =>
  invoke<void>("admin_ban_user", { userId });

export const adminUnbanUser = (userId: string) =>
  invoke<void>("admin_unban_user", { userId });

export const adminGetUserChatHistory = (userId: string) =>
  invoke<ChatHistoryFile>("admin_get_user_chat_history", { userId });

// ---------------------------------------------------------------------------
// Cloud Sync
// ---------------------------------------------------------------------------

export interface SyncProfileEntry {
  id: string;
  name: string;
  is_active: boolean;
  is_linked: boolean;
  updated_at?: string;
}

export interface RemovedProfile {
  id: string;
  name: string;
  updated_at: string;
}

export interface SyncStatus {
  enabled: boolean;
  last_push: string | null;
  last_pull: string | null;
  syncing: boolean;
  error: string | null;
  remote_profiles: SyncProfileEntry[];
}

export interface SyncSettings {
  enabled: boolean;
  auto_sync: boolean;
  last_push: string | null;
  last_pull: string | null;
  machine_id: string;
}

export interface SyncManifest {
  user_id: string;
  last_sync: string;
  machine_id: string;
  profiles: SyncProfileEntry[];
  removed_profiles?: RemovedProfile[];
}

export interface SyncModEntry {
  name: string;
  file_name: string;
  version: string | null;
  enabled: boolean;
  source: string;
}

export interface SyncThunderstoreMod {
  full_name: string;
  version: string;
  folder_name: string;
}

export interface SyncConfigHash {
  file_name: string;
  hash: string;
}

export interface SyncConfigEntry {
  content: string;
  updated_at: string;
}

export interface SyncProfileState {
  profile_id: string;
  profile_name: string;
  last_updated: string;
  mods: SyncModEntry[];
  thunderstore_mods: SyncThunderstoreMod[];
  configs: Record<string, SyncConfigEntry>;
  trainer_state?: SyncConfigEntry;
  config_hashes?: SyncConfigHash[];
}

export interface SyncPullResult {
  profile_name: string;
  toggled_mods: string[];
  installed_mods: string[];
  uninstalled_mods: string[];
  configs_updated: number;
  missing_mods: string[];
  thunderstore_mods: SyncThunderstoreMod[];
  last_updated: string;
}

export const syncGetStatus = () =>
  invoke<SyncStatus>("sync_get_status");

export const syncSetEnabled = (enabled: boolean) =>
  invoke<void>("sync_set_enabled", { enabled });

export const syncSetAutoSync = (autoSync: boolean) =>
  invoke<void>("sync_set_auto_sync", { autoSync });

export const syncGetSettings = () =>
  invoke<SyncSettings>("sync_get_settings");

export const syncPushProfile = (profileId: string, profileName: string, bepinexPath: string) =>
  invoke<void>("sync_push_profile", { profileId, profileName, bepinexPath });

export const syncPushAll = (profilesJson: string) =>
  invoke<void>("sync_push_all", { profilesJson });

export const syncPullManifest = () =>
  invoke<SyncManifest>("sync_pull_manifest");

export const syncPullProfileState = (profileId: string) =>
  invoke<SyncProfileState>("sync_pull_profile_state", { profileId });

export const syncPullConfigs = (profileId: string, bepinexPath: string) =>
  invoke<number>("sync_pull_configs", { profileId, bepinexPath });

export const syncPullProfile = (profileId: string, bepinexPath: string) =>
  invoke<SyncPullResult>("sync_pull_profile", { profileId, bepinexPath });

export const syncPullBundle = (profileId: string, bepinexPath: string) =>
  invoke<SyncPullResult>("sync_pull_bundle", { profileId, bepinexPath });

export const syncCheckRemoteChanged = () =>
  invoke<boolean>("sync_check_remote_changed");

export const syncMarkRemoteSeen = (lastSync: string) =>
  invoke<void>("sync_mark_remote_seen", { lastSync });

export const syncMarkProfileCanonical = (profileId: string, bepinexPath: string) =>
  invoke<void>("sync_mark_profile_canonical", { profileId, bepinexPath });

export const syncApplyProfileTombstones = (removedJson: string) =>
  invoke<string[]>("sync_apply_profile_tombstones", { removedJson });

export const syncInstallAllMods = (bepinexPath: string) =>
  invoke<number>("sync_install_all_mods", { bepinexPath });

export const syncInstallThunderstoreMods = (bepinexPath: string, remoteModsJson: string) =>
  invoke<number>("sync_install_thunderstore_mods", { bepinexPath, remoteModsJson });

export interface TsUpdateInfo {
  full_name: string;
  installed_version: string;
  latest_version: string;
  download_url: string;
  folder_name: string;
}

export const checkThunderstoreUpdates = (bepinexPath: string) =>
  invoke<TsUpdateInfo[]>("check_thunderstore_updates", { bepinexPath });

export interface TsDependencyInstall {
  required_by: string;
  dependency: string;
  version: string;
}

/** Install whatever the profile's Thunderstore mods depend on and is missing (e.g. Jotunn). */
export const installMissingTsDependencies = (bepinexPath: string) =>
  invoke<TsDependencyInstall[]>("install_missing_ts_dependencies", { bepinexPath });

export const syncPushPlayerData = () =>
  invoke<number>("sync_push_player_data");

export interface PlayerReconcileSummary {
  pushed: number;
  pulled: number;
  skipped: number;
  details: string[];
}

export const syncReconcilePlayerData = () =>
  invoke<PlayerReconcileSummary>("sync_reconcile_player_data");

/// Manually delete a character's cloud copy. Auto-propagation from local-disk
/// deletions was deliberately not implemented — see ticket
/// 20260425-022017-3390a591 for the propagation rule.
export const syncDeletePlayerData = (characterName: string) =>
  invoke<void>("sync_delete_player_data", { characterName });

export const _syncPullPlayerDataLegacy = () =>
  invoke<CharacterData[]>("sync_pull_player_data");

// ── MegaList sync ─────────────────────────────────────────────────────────
// Blob-level LWW on `updated_at`. The backend returns and accepts the blob
// as raw JSON text so the TS side owns the shape.

export const syncPullMegaLists = () =>
  invoke<string>("sync_pull_mega_lists");

/** Server-side merge-and-push. Caller sends the local blob; receives the merged blob
 *  (local ∪ remote, tombstones honoured) which has been written to remote already.
 *  The caller MUST overwrite its local state with the returned blob. */
export const syncReconcileMegaLists = (localBlobJson: string) =>
  invoke<string>("sync_reconcile_mega_lists", { localBlobJson });

// ── Theme sync ────────────────────────────────────────────────────────────
// Opt-in, blob-level last-writer-wins. The theme prefs are a tiny JSON object
// stored at sync/{user_id}/theme.json. Pull returns "null" when no remote
// exists. Both require cloud sync to be enabled (else they error).

export const syncPullTheme = () =>
  invoke<string>("sync_pull_theme");

export const syncPushTheme = (blobJson: string) =>
  invoke<void>("sync_push_theme", { blobJson });

// ---------------------------------------------------------------------------
// World Map — valheim-map.world exports built into atlas packs (map_atlas.rs),
// synced between machines (map_sync.rs).
// ---------------------------------------------------------------------------

/** `pack.json` of an installed world. The first eight fields are MegaServer's
 *  pack schema; the rest are MegaLoad's own bookkeeping. */
export interface MapPackInfo {
  schema: number;
  seed: string;
  worldVersion: string;
  world: number;
  edge: number;
  locations: number;
  basemap: string;
  builtAt: string;
  id: string;
  atlasSha: string;
  basemapSha: string;
  atlasBytes: number;
  basemapBytes: number;
  updatedAt: number;
  /** "export" | "pack" | "sync" */
  source: string;
  tileSide: number;
}

export interface MapWorlds {
  worlds: MapPackInfo[];
  active: string | null;
}

/** A file offered for import, read without building it. */
export interface MapSourcePeek {
  path: string;
  /** "export" (valheim-map.world All Data) | "pack" (atlas pack zip) */
  kind: string;
  seed: string;
  worldVersion: string;
  id: string;
  tileSide: number;
  resolution: number;
  bytes: number;
  modified: number;
  installed: boolean;
}

export interface MapImportProgress {
  stage: string;
  detail: string;
  fraction: number;
}

/** Column-oriented location data. Parallel arrays rather than an array of
 *  objects: about a third of the size and no per-row parsing. */
export interface AtlasData {
  seed: string;
  version: string;
  world: number;
  edge: number;
  prefabs: string[];
  biomes: string[];
  kinds: string[];
  details: string[];
  rooms: string[];
  ids: number[];
  p: number[];
  x: number[];
  y: number[];
  z: number[];
  b: number[];
  h: number[];
  f: number[];
  s: number[];
  cOff: number[];
  cKind: number[];
  cDetail: number[];
  cCount: number[];
  rOff: number[];
  rRoom: number[];
  rCount: number[];
  /** Distinct chest drop tables (optional in older packs). */
  loot?: LootTable[];
  /** Parallel to cKind: the loot table a Container row rolls, or -1. */
  cLoot?: number[];
  items?: string[];
  itemNames?: string[];
}

/** One Container's m_defaultItems, as DropTable.GetDropListItems rolls it. */
export interface LootTable {
  n: [number, number];
  c: number;
  o: 0 | 1;
  /** [item index, stack min, stack max, weight] */
  d: [number, number, number, number][];
}

export interface SeedMarks {
  traders: number[];
  updatedAt: number;
}

export interface MapSyncReport {
  skipped: string | null;
  pushed: string[];
  pulled: string[];
  removed: string[];
  marksChanged: boolean;
}

export const mapListWorlds = () => invoke<MapWorlds>("map_list_worlds");
export const mapSetActive = (id: string) => invoke<void>("map_set_active", { id });
export const mapAtlasPayload = (id: string) => invoke<string>("map_atlas_payload", { id });
export const mapBasemap = (id: string) => invoke<ArrayBuffer>("map_basemap", { id });
export const mapPeekSource = (path: string) => invoke<MapSourcePeek>("map_peek_source", { path });
export const mapFindDownloads = () => invoke<MapSourcePeek[]>("map_find_downloads");
export const mapImport = (path: string) => invoke<MapPackInfo>("map_import", { path });
export const mapDeleteWorld = (id: string) => invoke<void>("map_delete_world", { id });
export const mapExportPack = (id: string, dest: string) =>
  invoke<void>("map_export_pack", { id, dest });
export const mapMarks = () => invoke<Record<string, SeedMarks>>("map_marks");
export const mapSetTraderMarks = (seed: string, ids: number[]) =>
  invoke<Record<string, SeedMarks>>("map_set_trader_marks", { seed, ids });
export const mapOpenGenerator = () => invoke<void>("map_open_generator");
export const mapOpenFolder = () => invoke<void>("map_open_folder");
export const mapSync = () => invoke<MapSyncReport>("map_sync");

/** A world save on this PC (Steam Cloud or worlds_local), read from its meta. */
export interface WorldSave {
  path: string;
  name: string;
  seed: string;
  uid: string;
  /** "cloud" | "local" | "folder" */
  location: string;
  backup: boolean;
  saveNumber: number;
  /** Unix secs the current save was written. */
  savedAt: number;
}

export interface SaveChest {
  prefab: string;
  /** x, y, z — y is height. */
  pos: [number, number, number];
  /** Player id for a built container, 0 for a world one. */
  creator: number;
  creatorName: string;
  /** [item prefab, stack, quality] */
  items: [string, number, number][];
}

export interface SaveScan {
  world: WorldSave;
  chests: SaveChest[];
  skippedChunks: number;
  emptyContainers: number;
}

export const mapListWorldSaves = () => invoke<WorldSave[]>("map_list_world_saves");
export const mapDescribeWorldSave = (path: string) => invoke<WorldSave>("map_describe_world_save", { path });
export const mapScanWorldSave = (path: string) => invoke<SaveScan>("map_scan_world_save", { path });
