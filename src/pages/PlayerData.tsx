import { useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { useNavigate } from "react-router-dom";
import {
  User,
  Shield,
  ChevronDown,
  Search,
  Eye,
  EyeOff,
  Crown,
  Heart,
  Zap,
  Flame,
  MapPin,
  Package,
  Utensils,
  Loader2,
  AlertCircle,
  Cloud,
  CloudOff,
  Copy,
  Trophy,
} from "lucide-react";
import { cn } from "../lib/utils";
import { usePlayerDataStore } from "../stores/playerDataStore";
import { pickHeroPath } from "../lib/lastPlayed";
import { useValheimDataStore, BIOME_ORDER } from "../stores/valheimDataStore";
import { useToastStore } from "../stores/toastStore";
import { VALHEIM_ITEMS, itemMap, tokenMap, type ValheimItem } from "../data/valheim-items";
import type { InventoryItem, SkillData } from "../lib/tauri-api";
import {
  startPlayerDataWatcher,
  stopPlayerDataWatcher,
  syncReconcilePlayerData,
  syncDeletePlayerData,
} from "../lib/tauri-api";
import { useSyncStore } from "../stores/syncStore";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { EquipPanel, usesEquipPanel, wornItems } from "../components/playerdata/EquipPanel";
import { GameBag } from "../components/playerdata/GameBag";
import { KpiCards } from "../components/playerdata/KpiCards";
import { SagaTab } from "../components/playerdata/SagaTab";
import { AchievementsModal, AchievementsTab, useAchievementProgress } from "../components/playerdata/Achievements";
import { STAT_BLOCKS, blockOf, cheatState, useAchievementDefs, useEnemies } from "../lib/playerStats";

// ── Guardian power display names ───────────────────────────
const GUARDIAN_NAMES: Record<string, string> = {
  GP_Eikthyr: "Eikthyr",
  GP_TheElder: "The Elder",
  GP_Bonemass: "Bonemass",
  GP_Moder: "Moder",
  GP_Yagluth: "Yagluth",
  GP_Queen: "The Queen",
  GP_Fader: "Fader",
};

// ── Equipment slot definitions (no equipment panel mod) ─────
const EQUIP_SLOTS = [
  { key: "helmet", label: "Head", types: ["Armor"], subcats: ["Helmet"] },
  { key: "chest", label: "Chest", types: ["Armor"], subcats: ["Chest"] },
  { key: "legs", label: "Legs", types: ["Armor"], subcats: ["Legs"] },
  { key: "cape", label: "Cape", types: ["Armor"], subcats: ["Cape", "Shoulder"] },
  { key: "utility", label: "Utility", types: ["Armor", "Tool"], subcats: ["Utility"] },
  { key: "weapon", label: "Weapon", types: ["Weapon"], subcats: [] },
  { key: "shield", label: "Shield", types: ["Armor"], subcats: ["Shield"] },
  { key: "ammo", label: "Ammo", types: ["Ammo"], subcats: [] },
];

const SKILL_COLORS: Record<string, string> = {
  Swords: "text-red-400", Knives: "text-rose-300", Clubs: "text-orange-400", Polearms: "text-amber-400",
  Spears: "text-yellow-400", Blocking: "text-blue-400", Axes: "text-emerald-400", Bows: "text-lime-400",
  "Elemental Magic": "text-cyan-400", "Blood Magic": "text-red-500", Unarmed: "text-zinc-300", Pickaxes: "text-stone-400",
  "Wood Cutting": "text-green-500", Crossbows: "text-violet-400", Jump: "text-sky-400", Sneak: "text-purple-400",
  Run: "text-teal-400", Swim: "text-blue-300", Fishing: "text-cyan-300", Ride: "text-amber-300",
};

const BIOME_COLORS: Record<string, string> = {
  Meadows: "bg-lime-500/20 text-lime-400",
  "Black Forest": "bg-teal-500/20 text-teal-400",
  Swamp: "bg-green-600/20 text-green-400",
  Mountain: "bg-slate-400/20 text-slate-300",
  Plains: "bg-yellow-500/20 text-yellow-400",
  Ocean: "bg-blue-500/20 text-blue-400",
  Mistlands: "bg-purple-500/20 text-purple-400",
  Ashlands: "bg-red-500/20 text-red-400",
  "Deep North": "bg-cyan-500/20 text-cyan-300",
};

const TABS = [["saga", "Saga"], ["achievements", "Achievements"], ["skills", "Skills"], ["knowledge", "Knowledge"]] as const;
type Tab = (typeof TABS)[number][0];

function getItem(prefabId: string): ValheimItem | undefined {
  return itemMap.get(prefabId);
}
function getItemName(prefabId: string): string {
  return itemMap.get(prefabId)?.name ?? prefabId;
}

function ItemIcon({ id, size = 32, className = "" }: { id: string; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Package className={cn("text-zinc-500", className)} style={{ width: size * 0.6, height: size * 0.6 }} />;
  return <img src={`/icons/${id}.png`} alt="" width={size} height={size} className={cn("object-contain", className)} onError={() => setFailed(true)} loading="lazy" />;
}

// ── Main Page ──────────────────────────────────────────────
export function PlayerData() {
  const navigate = useNavigate();
  const setSelectedItem = useValheimDataStore((s) => s.setSelectedItem);
  const setActiveBiome = useValheimDataStore((s) => s.setActiveBiome);
  const setReturnPath = useValheimDataStore((s) => s.setReturnPath);
  const clearNavHistory = useValheimDataStore((s) => s.clearNavHistory);
  const addToast = useToastStore((s) => s.addToast);
  const { characters, selectedPath, character, loading, error, fetchCharacters, selectCharacter, refreshSelected } = usePlayerDataStore();

  const defs = useAchievementDefs();
  const enemies = useEnemies();

  const goToItem = (prefabId: string) => {
    const item = itemMap.get(prefabId);
    if (item) {
      setReturnPath("/player-data");
      clearNavHistory();
      setSelectedItem(item);
      navigate("/valheim-data");
    }
  };

  const openBiome = (biome: string) => {
    setReturnPath("/player-data");
    clearNavHistory();
    setSelectedItem(null);
    setActiveBiome(biome);
    navigate("/valheim-data");
  };

  const copyItemName = (item: ValheimItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    e?.preventDefault();
    navigator.clipboard.writeText(item.name).then(
      () => addToast({ type: "success", title: "Copied", message: item.name, duration: 1500 }),
      () => addToast({ type: "warning", title: "Copy failed", duration: 2000 })
    );
  };

  const [showDropdown, setShowDropdown] = useState(false);
  const [tab, setTab] = useState<Tab>("saga");
  const [blockId, setBlockId] = useState(0);
  const [showAchievements, setShowAchievements] = useState(false);
  const [showGear, setShowGear] = useState(true);
  const [knowledgeTab, setKnowledgeTab] = useState<"discovered" | "undiscovered" | "all">("discovered");
  const [knowledgeSearch, setKnowledgeSearch] = useState("");
  const [knowledgeFilter, setKnowledgeFilter] = useState<string>("all");
  const [knowledgeTypeFilter, setKnowledgeTypeFilter] = useState<string>("all");
  const [syncing, setSyncing] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const syncEnabled = useSyncStore((s) => s.enabled);

  useEffect(() => {
    fetchCharacters();
  }, [fetchCharacters]);

  // File watcher: live-update when .fch files change (game saves, cloud sync, etc.)
  useEffect(() => {
    startPlayerDataWatcher().catch((e) => console.warn("[MegaLoad]", e));
    const unlistenPromise = listen("player-data-changed", () => {
      refreshSelected();
    });
    return () => {
      stopPlayerDataWatcher().catch((e) => console.warn("[MegaLoad]", e));
      unlistenPromise.then((fn) => fn());
    };
  }, [refreshSelected]);

  // Nothing picked yet: start on the character you play (last chosen in Valheim), not the newest file.
  useEffect(() => {
    if (characters.length === 0 || selectedPath) return;
    let live = true;
    pickHeroPath(characters).then((p) => { if (live && p) selectCharacter(p); });
    return () => { live = false; };
  }, [characters, selectedPath, selectCharacter]);

  const selectedName = characters.find((c) => c.path === selectedPath)?.name ?? "Select Character";
  const blockLabel = STAT_BLOCKS.find((b) => b.id === blockId)?.label ?? "Lifetime";
  const block = useMemo(() => blockOf(character, blockId), [character, blockId]);
  const achievements = useAchievementProgress(defs, block);

  // ── Knowledge data ─────────────────────────────────────
  const knownPrefabSet = useMemo(() => {
    const set = new Set<string>();
    if (!character) return set;
    for (const token of [...character.known_materials, ...character.known_recipes]) {
      if (itemMap.has(token)) set.add(token);
      else {
        const item = tokenMap.get(token.toLowerCase());
        if (item) set.add(item.id);
      }
    }
    return set;
  }, [character]);

  const knowledgeData = useMemo(() => {
    if (!character) return { discovered: [], undiscovered: [], all: [] };
    // Cut items count only once this character has actually had one.
    const all = VALHEIM_ITEMS.filter((i) => i.type !== "Creature" && (!i.devOnly || knownPrefabSet.has(i.id)));
    return { discovered: all.filter((i) => knownPrefabSet.has(i.id)), undiscovered: all.filter((i) => !knownPrefabSet.has(i.id)), all };
  }, [character, knownPrefabSet]);

  const filteredKnowledge = useMemo(() => {
    let filtered = knowledgeTab === "discovered" ? knowledgeData.discovered : knowledgeTab === "undiscovered" ? knowledgeData.undiscovered : knowledgeData.all;
    if (knowledgeFilter !== "all") filtered = filtered.filter((i) => i.biomes.includes(knowledgeFilter));
    if (knowledgeTypeFilter !== "all") filtered = filtered.filter((i) => i.type === knowledgeTypeFilter);
    if (knowledgeSearch) {
      const q = knowledgeSearch.toLowerCase();
      filtered = filtered.filter((i) => i.name.toLowerCase().includes(q) || i.id.toLowerCase().includes(q) || i.type.toLowerCase().includes(q) || i.subcategory.toLowerCase().includes(q));
    }
    return filtered;
  }, [knowledgeTab, knowledgeData, knowledgeSearch, knowledgeFilter, knowledgeTypeFilter]);

  // ── Equipped items (no-panel fallback) ─────────────────
  const equippedItems = useMemo(() => (character ? character.inventory.filter((i) => i.equipped && i.name) : []), [character]);
  const getEquippedForSlot = (slot: (typeof EQUIP_SLOTS)[number]): InventoryItem | undefined =>
    equippedItems.find((inv) => {
      const item = getItem(inv.name);
      if (!item || !slot.types.includes(item.type)) return false;
      return slot.subcats.length === 0 || slot.subcats.some((sc) => item.subcategory.toLowerCase().includes(sc.toLowerCase()));
    });

  if (loading && !character) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
      </div>
    );
  }

  if (error && !character) {
    return (
      <div className="flex items-center justify-center h-full gap-3 text-red-400">
        <AlertCircle className="w-6 h-6" />
        <span>{error}</span>
      </div>
    );
  }

  const panelMode = character ? usesEquipPanel(character) : false;
  const cheats = character ? cheatState(character) : null;
  const created = character?.date_created ? new Date(character.date_created * 1000).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : null;
  const guardianName = character ? GUARDIAN_NAMES[character.guardian_power] ?? character.guardian_power : "";

  return (
    <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {syncToast && (
        <div className="fixed top-14 right-6 z-50 px-4 py-2.5 rounded-lg bg-cyan-500/90 text-zinc-950 text-sm font-medium shadow-xl animate-in slide-in-from-top-2 duration-300">
          {syncToast}
        </div>
      )}

      {/* ── Header + Character Selector ─────────────────── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-norse font-bold text-4xl text-zinc-100 tracking-wide">Player Data</h1>
          <p className="text-sm text-zinc-500 mt-1">
            {character && panelMode ? "Equipment panel, bag, saga & achievements" : "Character stats, equipment, inventory & knowledge"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {syncEnabled && (
            <button
              onClick={async () => {
                setSyncing(true);
                try {
                  const r = await syncReconcilePlayerData();
                  if (r.pulled === 0 && r.pushed === 0) {
                    setSyncToast("Already up to date");
                  } else {
                    const parts: string[] = [];
                    if (r.pulled > 0) parts.push(`pulled ${r.pulled}`);
                    if (r.pushed > 0) parts.push(`pushed ${r.pushed}`);
                    setSyncToast(`Sync — ${parts.join(" · ")}`);
                  }
                  if (r.pulled > 0) {
                    await usePlayerDataStore.getState().fetchCharacters();
                    await usePlayerDataStore.getState().refreshSelected();
                  }
                } catch (e) {
                  setSyncToast(`Sync failed: ${e}`);
                } finally {
                  setSyncing(false);
                  setTimeout(() => setSyncToast(null), 3000);
                }
              }}
              disabled={syncing}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20 transition-colors disabled:opacity-40"
              title="Sync this character — latest save wins"
            >
              {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cloud className="w-3.5 h-3.5" />}
              Sync
            </button>
          )}

          {/* Delete-from-cloud — manual-only propagation rule for character
              deletions (see ticket 20260425-022017-3390a591). */}
          {syncEnabled && character && (
            <button
              onClick={async () => {
                const charName = character.name;
                if (!confirm(
                  `Delete "${charName}" from the cloud?\n\n` +
                  `The local character file stays on this PC. Other devices will stop receiving cloud updates for this character.\n\n` +
                  `This cannot be undone.`
                )) return;
                setSyncing(true);
                try {
                  await syncDeletePlayerData(charName);
                  setSyncToast(`Removed "${charName}" from cloud`);
                } catch (e) {
                  setSyncToast(`Cloud delete failed: ${e}`);
                } finally {
                  setSyncing(false);
                  setTimeout(() => setSyncToast(null), 3000);
                }
              }}
              disabled={syncing}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors disabled:opacity-40"
              title="Delete this character's cloud copy. Local file stays."
            >
              <CloudOff className="w-3.5 h-3.5" />
              Delete cloud
            </button>
          )}

          <div className="relative">
            <button
              onClick={() => setShowDropdown(!showDropdown)}
              className="flex items-center gap-3 px-4 py-2.5 glass rounded-xl hover:border-brand-500/30 transition-all min-w-[200px]"
            >
              <User className="w-4.5 h-4.5 text-brand-400" />
              <span className="font-medium text-zinc-200">{selectedName}</span>
              <ChevronDown className={cn("w-4 h-4 text-zinc-500 ml-auto transition-transform", showDropdown && "rotate-180")} />
            </button>
            {showDropdown && (
              <div className="absolute right-0 top-full mt-2 w-72 glass rounded-xl border border-zinc-700/50 shadow-2xl z-50 overflow-hidden max-h-[60vh] overflow-y-auto">
                {characters.map((c) => (
                  <button
                    key={c.path}
                    onClick={() => {
                      selectCharacter(c.path);
                      setShowDropdown(false);
                    }}
                    className={cn("w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-zinc-800/60 transition-colors", c.path === selectedPath && "bg-brand-500/10 border-l-2 border-brand-400")}
                  >
                    <User className="w-4 h-4 text-zinc-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-zinc-200 truncate">{c.name}</div>
                      <div className="text-xs text-zinc-500">{(c.size / 1024).toFixed(0)} KB</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {character && (
        <>
          <KpiCards character={character} enemies={enemies} />

          <div className="flex flex-wrap gap-5 items-start">
            {/* ── LEFT: equipment panel (or vanilla slots) + bag ── */}
            <div className="flex flex-col gap-3" style={{ flex: panelMode ? "0 0 561px" : "0 0 400px" }}>
              {panelMode ? (
                <EquipPanel character={character} s={48} onItemClick={goToItem} />
              ) : (
                <EquipmentPanel getEquippedForSlot={getEquippedForSlot} onItemClick={goToItem} />
              )}
              <GameBag character={character} panelMode={panelMode} onItemClick={goToItem} />
              <div className="flex gap-3">
                <section className="glass rounded-xl p-4 flex-1 min-w-0">
                  <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 flex items-center gap-2"><Utensils className="w-3.5 h-3.5" /> Active foods</h3>
                  {character.active_foods.length === 0 ? <p className="text-xs text-zinc-500">Nothing eaten right now.</p> : (
                    <div className="flex gap-2">
                      {character.active_foods.map((food, i) => (
                        <button key={i} type="button" onClick={() => goToItem(food.name)} title={getItemName(food.name)}
                          className="flex-1 min-w-0 rounded-xl bg-zinc-950/55 border border-zinc-700/60 py-2 px-1 flex flex-col items-center gap-1 text-center hover:border-brand-500/40">
                          <ItemIcon id={food.name} size={36} />
                          <div className="text-[11px] leading-tight truncate max-w-full">{getItemName(food.name)}</div>
                          <div className="text-[10px] text-zinc-500">{Math.round(food.time / 60)} min left</div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
                <section className="glass rounded-xl p-4 flex-1 min-w-0">
                  <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5" /> Biomes
                    <span className="ml-auto text-[10px] text-zinc-600 font-normal normal-case">
                      {character.known_biomes.filter((b) => BIOME_ORDER.includes(b as any)).length} / {BIOME_ORDER.length}
                    </span>
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {character.known_biomes.filter((b) => BIOME_ORDER.includes(b as any)).map((biome) => (
                      <button key={biome} type="button" onClick={() => openBiome(biome)} title={`Filter Valheim Data to ${biome}`}
                        className={cn("px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all hover:brightness-125", BIOME_COLORS[biome] ?? "bg-zinc-700/50 text-zinc-400")}>
                        {biome}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            </div>

            {/* ── RIGHT: hero + tabs ───────────────────────── */}
            <div className="flex-1 min-w-[420px] flex flex-col">
              <section className="rounded-2xl border border-zinc-700/60 overflow-hidden flex flex-wrap" style={{ background: "linear-gradient(180deg, rgba(30,39,64,.55), rgba(19,26,44,.6))" }}>
                <div className="relative w-60 h-60 flex-none">
                  <PlayerAvatar
                    model={character.model} hair={character.hair} beard={character.beard}
                    skinColor={character.skin_color} hairColor={character.hair_color}
                    framing="bust" className="w-60 h-60" equipment={showGear ? wornItems(character) : []}
                    label={`${character.name}, drawn from the game's own models`}
                  />
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-0.5 bg-zinc-950/70 backdrop-blur rounded-lg p-0.5">
                    {([[true, "Gear"], [false, "Appearance"]] as const).map(([v, label]) => (
                      <button key={label} type="button" onClick={() => setShowGear(v)} aria-pressed={showGear === v}
                        className={cn("px-2.5 py-1 rounded-md text-[11px] font-semibold", showGear === v ? "bg-zinc-800 text-brand-300" : "text-zinc-400 hover:text-zinc-200")}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex-1 min-w-[220px] p-[18px] flex flex-col gap-2.5">
                  <div className="font-norse font-bold text-[40px] leading-none text-zinc-50">{character.name}</div>
                  <div className="text-xs text-zinc-300">
                    {[created ? `Since ${created}` : null, guardianName ? `Forsaken power: ${guardianName}` : null].filter(Boolean).join(" · ") || " "}
                  </div>
                  {cheats && (cheats.clean ? (
                    <span className="self-start text-[11px] font-semibold text-green-400 border border-green-400/40 bg-green-400/10 rounded-full px-2.5 py-1">✓ No cheats on this character</span>
                  ) : (
                    <span className="self-start text-[11px] font-semibold text-amber-300 border border-amber-400/40 bg-amber-400/10 rounded-full px-2.5 py-1">
                      ⚠ {character.used_cheats ? "Cheat commands used" : ""}{character.used_cheats && cheats.cheatedItems ? " · " : ""}{cheats.cheatedItems ? `${cheats.cheatedItems} cheated item${cheats.cheatedItems === 1 ? "" : "s"}` : ""}
                    </span>
                  ))}
                  <div className="space-y-1.5">
                    <VitalBar current={character.hp} max={character.max_hp} color="bg-red-500" icon={Heart} iconColor="text-red-400" />
                    <VitalBar current={character.stamina} max={character.stamina} color="bg-yellow-500" icon={Zap} iconColor="text-yellow-400" />
                    {character.max_eitr > 0 && <VitalBar current={character.max_eitr} max={character.max_eitr} color="bg-cyan-500" icon={Flame} iconColor="text-cyan-400" />}
                  </div>
                  <button type="button" onClick={() => setShowAchievements(true)}
                    className="self-start flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold text-brand-300 border border-brand-500/50 bg-brand-500/10 hover:bg-brand-500/20">
                    <Trophy className="w-4 h-4" /> Achievements
                    <span className="rounded-full bg-brand-500/25 px-2 py-0.5 text-[11px]">{achievements.earned} / {achievements.total || 53}</span>
                  </button>
                </div>
              </section>

              <nav className="flex flex-wrap items-center gap-0.5 border-b border-zinc-700/60 my-3.5" aria-label="Player data sections">
                {TABS.map(([id, label]) => (
                  <button key={id} type="button" onClick={() => setTab(id)}
                    className={cn("px-3.5 py-3 text-[13px] font-semibold border-b-2 -mb-px", tab === id ? "text-brand-300 border-brand-400" : "text-zinc-400 border-transparent hover:text-zinc-200")}>
                    {label}
                  </button>
                ))}
                {(tab === "saga" || tab === "achievements") && (
                  <span className="ml-auto flex gap-0.5 bg-zinc-900 rounded-[9px] p-[3px]">
                    {STAT_BLOCKS.map((b) => (
                      <button key={b.id} type="button" onClick={() => setBlockId(b.id)}
                        className={cn("px-2.5 py-2 rounded-[7px] text-[11px] font-semibold", blockId === b.id ? "bg-zinc-800 text-brand-300" : "text-zinc-400 hover:text-zinc-200")}>
                        {b.label}
                      </button>
                    ))}
                  </span>
                )}
              </nav>

              {tab === "saga" && <SagaTab block={block} blockLabel={blockLabel} defs={defs} enemies={enemies} onItemClick={goToItem} />}
              {tab === "achievements" && <AchievementsTab defs={defs} block={block} enemies={enemies} onOpenAll={() => setShowAchievements(true)} />}
              {tab === "skills" && (
                <section className="glass rounded-xl p-4">
                  <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                    {character.skills.filter((s) => s.level > 0).sort((a, b) => b.level - a.level).map((skill) => <SkillBar key={skill.id} skill={skill} />)}
                  </div>
                </section>
              )}
              {tab === "knowledge" && (
                <section className="glass rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
                    <div className="flex bg-zinc-800/60 rounded-lg p-0.5">
                      {([["discovered", `Discovered (${knowledgeData.discovered.length})`], ["undiscovered", `Undiscovered (${knowledgeData.undiscovered.length})`], ["all", `All (${knowledgeData.all.length})`]] as const).map(([id, label]) => (
                        <button key={id} onClick={() => setKnowledgeTab(id)}
                          className={cn("px-3 py-1.5 rounded-md text-xs font-medium transition-all", knowledgeTab === id ? "bg-brand-500/20 text-brand-400" : "text-zinc-400 hover:text-zinc-200")}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
                        <input value={knowledgeSearch} onChange={(e) => setKnowledgeSearch(e.target.value)} placeholder="Search items..." aria-label="Search items"
                          className="w-40 pl-9 pr-3 py-1.5 bg-zinc-800/60 border border-zinc-700/50 rounded-lg text-sm text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-brand-500/50" />
                      </div>
                      <select value={knowledgeFilter} onChange={(e) => setKnowledgeFilter(e.target.value)} aria-label="Biome"
                        className="px-2 py-1.5 bg-zinc-800/60 border border-zinc-700/50 rounded-lg text-sm text-zinc-200 focus:outline-none focus:border-brand-500/50">
                        <option value="all">All Biomes</option>
                        {BIOME_ORDER.map((b) => <option key={b} value={b}>{b}</option>)}
                      </select>
                      <select value={knowledgeTypeFilter} onChange={(e) => setKnowledgeTypeFilter(e.target.value)} aria-label="Type"
                        className="px-2 py-1.5 bg-zinc-800/60 border border-zinc-700/50 rounded-lg text-sm text-zinc-200 focus:outline-none focus:border-brand-500/50">
                        <option value="all">All Types</option>
                        {["Material", "Weapon", "Armor", "Food", "Potion", "Tool", "Ammo", "BuildPiece", "WorldObject", "Misc"].map((t) => (
                          <option key={t} value={t}>{t === "BuildPiece" ? "Build Piece" : t === "WorldObject" ? "World Object" : t}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="max-h-[560px] overflow-y-auto">
                    <table className="w-full">
                      <thead className="sticky top-0 bg-zinc-900/95 backdrop-blur z-10">
                        <tr className="text-left text-xs text-zinc-500 uppercase tracking-wider">
                          <th className="py-2 px-2 w-10"></th>
                          <th className="py-2 px-2">Item</th>
                          <th className="py-2 px-2">Type</th>
                          <th className="py-2 px-2">Biome</th>
                          {knowledgeTab === "all" && <th className="py-2 px-2 w-16 text-center">Status</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredKnowledge.map((item) => {
                          const isKnown = knownPrefabSet.has(item.id);
                          return (
                            <tr key={item.id} onClick={() => goToItem(item.id)} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 40px" }}
                              className={cn("border-t border-zinc-800/30 hover:bg-zinc-800/30 transition-colors cursor-pointer", knowledgeTab === "all" && !isKnown && "opacity-50")}>
                              <td className="py-1.5 px-2"><ItemIcon id={item.id} size={28} /></td>
                              <td className="py-1.5 px-2">
                                <span className="text-sm text-zinc-200 font-medium mr-1.5">{item.name}</span>
                                <button type="button" onClick={(e) => copyItemName(item, e)} title={`Copy "${item.name}"`}
                                  className="inline-flex p-1 rounded text-zinc-600 hover:text-brand-400 hover:bg-zinc-800/60 transition-colors align-middle">
                                  <Copy className="w-3 h-3" />
                                </button>
                              </td>
                              <td className="py-1.5 px-2"><span className="text-xs text-zinc-400">{item.subcategory || item.type}</span></td>
                              <td className="py-1.5 px-2">
                                <div className="flex flex-wrap gap-1">
                                  {item.biomes.slice(0, 2).map((b) => (
                                    <span key={b} className={cn("px-1.5 py-0.5 rounded text-[10px] font-medium", BIOME_COLORS[b] ?? "bg-zinc-700/50 text-zinc-400")}>{b}</span>
                                  ))}
                                </div>
                              </td>
                              {knowledgeTab === "all" && (
                                <td className="py-1.5 px-2 text-center">
                                  {isKnown ? <Eye className="w-4 h-4 text-brand-400 mx-auto" /> : <EyeOff className="w-4 h-4 text-zinc-600 mx-auto" />}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {filteredKnowledge.length === 0 && <div className="text-center text-xs text-zinc-500 py-6">Nothing matches.</div>}
                  </div>
                </section>
              )}
            </div>
          </div>

          {showAchievements && (
            <AchievementsModal name={character.name} defs={defs} block={block} blockLabel={blockLabel} enemies={enemies} onClose={() => setShowAchievements(false)} />
          )}
        </>
      )}
    </div>
  );
}

// ── Equipment list (no equipment panel mod) ────────────────
function EquipmentPanel({
  getEquippedForSlot,
  onItemClick,
}: {
  getEquippedForSlot: (slot: (typeof EQUIP_SLOTS)[number]) => InventoryItem | undefined;
  onItemClick: (prefabId: string) => void;
}) {
  return (
    <div className="glass rounded-xl p-4">
      <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 flex items-center gap-2">
        <Shield className="w-3.5 h-3.5" /> Equipment
      </h3>
      <div className="grid grid-cols-2 gap-1.5">
        {EQUIP_SLOTS.map((slot) => {
          const inv = getEquippedForSlot(slot);
          const item = inv ? getItem(inv.name) : undefined;
          return (
            <div key={slot.key} onClick={() => inv && onItemClick(inv.name)}
              className={cn("flex items-center gap-2 px-2 py-1.5 rounded-lg border transition-colors", inv ? "border-brand-500/20 bg-brand-500/5 cursor-pointer hover:border-brand-500/40" : "border-zinc-800/50 bg-zinc-900/40")}>
              {inv ? <ItemIcon id={inv.name} size={24} /> : <div className="w-6 h-6 rounded bg-zinc-800/60 flex items-center justify-center"><div className="w-3 h-3 border border-zinc-700 rounded-sm" /></div>}
              <div className="flex-1 min-w-0">
                <div className="text-[10px] text-zinc-500 uppercase">{slot.label}</div>
                <div className="text-xs text-zinc-300 truncate">{item ? item.name : "—"}</div>
              </div>
              {inv && inv.quality > 1 && <span className="text-[10px] text-brand-400 font-medium">★{inv.quality}</span>}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] text-zinc-500 flex items-center gap-1.5"><Crown className="w-3 h-3" /> Install MegaQoL or MiniQoL's equipment panel to see every slot here.</p>
    </div>
  );
}

function VitalBar({ current, max, color, icon: Icon, iconColor }: { current: number; max: number; color: string; icon: typeof Heart; iconColor: string }) {
  const pct = max > 0 ? (current / max) * 100 : 0;
  return (
    <div className="flex items-center gap-2">
      <Icon className={cn("w-3.5 h-3.5 shrink-0", iconColor)} />
      <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
        <div className={cn("h-full rounded-full transition-all duration-500", color)} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[11px] text-zinc-400 w-14 text-right shrink-0">{Math.round(current)}/{Math.round(max)}</span>
    </div>
  );
}

function SkillBar({ skill }: { skill: SkillData }) {
  const pct = Math.min(100, skill.level);
  const color = SKILL_COLORS[skill.name] ?? "text-zinc-300";
  return (
    <div className="flex items-center gap-3">
      <span className={cn("text-sm font-medium w-28 truncate", color)}>{skill.name}</span>
      <div className="flex-1 h-2 bg-[rgba(212,160,58,.18)] rounded-full overflow-hidden">
        <div className="h-full bg-gradient-to-r from-brand-500/80 to-brand-400 rounded-full transition-all duration-700" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-sm font-bold text-zinc-300 w-10 text-right">{Math.floor(skill.level)}</span>
    </div>
  );
}

