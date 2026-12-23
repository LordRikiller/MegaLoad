/**
 * Player Data derivations over the Valheim 1.0 stat blocks (see StatBlock in tauri-api.ts) plus the
 * achievement and creature tables exported from the game by tools/unitypy/achievements_export.py.
 */
import { useEffect, useState } from "react";
import type { CharacterData, InventoryItem, StatBlock } from "./tauri-api";
import { BOSS_TROPHY_IDS } from "./forsaken";
import { itemMap, tokenMap, VALHEIM_ITEMS, type ValheimItem } from "../data/valheim-items";
import { BIOME_ORDER } from "../stores/valheimDataStore";
import { TROPHY_RARITY } from "../data/trophy-rarity";

/** Indices into the 1.0 PlayerStatType array (ApiDump of assembly_valheim, Count = 205). */
export const STAT = {
  Deaths: 0, CraftsOrUpgrades: 1, Builds: 2, Jumps: 3, EnemyKills: 6, ItemsPickedUp: 12, Crafts: 13, Upgrades: 14,
  DistanceTraveled: 16, DistanceWalk: 17, DistanceRun: 18, DistanceSail: 19, DistanceAir: 20, FoodEaten: 49,
  SkeletonSummons: 50, ArrowsShot: 51, PortalDungeonIn: 83, BossKills: 85, CraftFood: 109, HarvestCrop: 123,
  ConsecutiveDaysSurvivedMax: 129, MaxBuildingHeight: 130, MaxBuildingHeightWorld: 131, MaxComfort: 132,
  TreasureBuriedFound: 133, TreasureDungeonFound: 134, TreasureLocationFound: 135, FishCaught: 160,
  BuiltPieces: 168, BuiltPiecesNoDebt: 169,
} as const;

/** DeathBy* stats -> readable cause. */
export const DEATH_CAUSES: [number, string][] = [
  [56, "Enemies"], [57, "Other players"], [58, "Falling"], [59, "Drowning"], [60, "Burning"], [61, "Freezing"],
  [62, "Poison"], [63, "Smoke"], [64, "Water"], [65, "Edge of the world"], [66, "Impact"], [67, "Carts"],
  [68, "Trees"], [69, "Self-inflicted"], [70, "Collapsing builds"], [71, "Turrets"], [72, "Boats"], [73, "Stalactites"],
  [105, "Catapults"], [106, "Cinder fire"], [107, "Ashlands ocean"], [108, "The Obliterator"], [203, "Drawbridges"], [204, "Lava"],
];

/** Stat-block selector: label -> DifficultyRequirement index. */
export const STAT_BLOCKS: { id: number; label: string }[] = [
  { id: 0, label: "Lifetime" }, { id: 6, label: "Normal" }, { id: 7, label: "Hard" }, { id: 9, label: "Hardcore" },
];

export const EMPTY_BLOCK: StatBlock = { stats: [], kills: {}, item_pickups: {}, item_crafts: {}, pickables: {}, foods_eaten: {}, pieces_placed: {}, known_worlds: {} };

export function blockOf(c: CharacterData | null, index: number): StatBlock {
  return c?.stat_blocks?.[index] ?? (index === 0 ? EMPTY_BLOCK : EMPTY_BLOCK);
}

export function blockHasData(b: StatBlock): boolean {
  return b.stats.some((v) => v > 0) || Object.keys(b.kills).length > 0 || Object.keys(b.pieces_placed).length > 0;
}

export const stat = (b: StatBlock, i: number) => b.stats[i] ?? 0;

// ── exported game tables ───────────────────────────────────────────────

export interface AchievementDef {
  id: string; name: string; desc: string; difficulty: number; secret: boolean; dynamic: boolean;
  icon?: string; iconLocked?: string;
  stats: [number, number][]; enemies: [string, number, number][];
  crafts: [string, number][]; pickups: [string, number][]; foods: [string, number][];
  pickables: [string, number][]; pieces: [string, number][]; worlds: [string, number][];
  others: (string | null)[];
}
export interface EnemyInfo { name: string; prefab?: string; trophy?: string | null; chance?: number | null }

let achPromise: Promise<AchievementDef[]> | null = null;
let enemyPromise: Promise<Record<string, EnemyInfo>> | null = null;
const getJson = <T,>(url: string) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${url} ${r.status}`); return r.json() as Promise<T>; });

export function useAchievementDefs(): AchievementDef[] {
  const [v, setV] = useState<AchievementDef[]>([]);
  useEffect(() => {
    achPromise ??= getJson<AchievementDef[]>("/achievements/achievements.json");
    achPromise.then(setV).catch((e) => { achPromise = null; console.warn("[MegaLoad] achievements", e); });
  }, []);
  return v;
}

export function useEnemies(): Record<string, EnemyInfo> {
  const [v, setV] = useState<Record<string, EnemyInfo>>({});
  useEffect(() => {
    enemyPromise ??= getJson<Record<string, EnemyInfo>>("/achievements/enemies.json");
    enemyPromise.then(setV).catch((e) => { enemyPromise = null; console.warn("[MegaLoad] enemies", e); });
  }, []);
  return v;
}

export const achievementIcon = (a: AchievementDef, earned: boolean) => {
  const f = earned ? a.icon : (a.iconLocked ?? a.icon);
  return f ? `/achievements/icons/${f}` : undefined;
};

// ── achievement evaluation ─────────────────────────────────────────────

export interface AchievementProgress {
  def: AchievementDef;
  earned: boolean;
  /** 0..1 */
  progress: number;
  /** Readable "current / target". */
  label: string;
}

const fmt = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString() : Number.isInteger(n) ? String(n) : n.toFixed(1));

export function evaluateAchievements(defs: AchievementDef[], b: StatBlock): AchievementProgress[] {
  const memo = new Map<string, AchievementProgress>();
  const byId = new Map(defs.map((d) => [d.id, d]));
  const evalOne = (d: AchievementDef, depth = 0): AchievementProgress => {
    const hit = memo.get(d.id);
    if (hit) return hit;
    const parts: { met: number; total: number; frac: number }[] = [];
    let single: string | null = null;
    if (d.stats.length) {
      let met = 0, frac = 0;
      for (const [i, amt] of d.stats) { const v = stat(b, i); if (v >= amt) met++; frac += Math.min(1, amt > 0 ? v / amt : 0); }
      parts.push({ met, total: d.stats.length, frac });
      if (d.stats.length === 1) {
        const [i, amt] = d.stats[0];
        const v = stat(b, i);
        single = (i === 150 || i === 19) ? `${fmt(v / 1000)} / ${fmt(amt / 1000)} km` : `${fmt(v)} / ${fmt(amt)}`;
      }
    }
    const dict = (list: [string, number][] | [string, number, number][], src: Record<string, number>) => {
      if (!list.length) return;
      let met = 0;
      for (const t of list) if ((src[t[0]] ?? 0) >= t[1]) met++;
      parts.push({ met, total: list.length, frac: met });
    };
    dict(d.enemies.filter((e) => (e[2] ?? 0) === 0), b.kills);
    dict(d.crafts, b.item_crafts);
    dict(d.pickups, b.item_pickups);
    dict(d.foods, b.foods_eaten);
    dict(d.pickables, b.pickables);
    dict(d.pieces, b.pieces_placed);
    dict(d.worlds, b.known_worlds);
    if (d.others.length && depth < 4) {
      let met = 0;
      for (const id of d.others) { const o = id ? byId.get(id) : undefined; if (o && evalOne(o, depth + 1).earned) met++; }
      parts.push({ met, total: d.others.length, frac: met });
    }
    const total = parts.reduce((s, p) => s + p.total, 0);
    const met = parts.reduce((s, p) => s + p.met, 0);
    const frac = total ? parts.reduce((s, p) => s + p.frac, 0) / total : 0;
    const earned = total > 0 && met === total;
    const label = single && parts.length === 1 ? single : `${met} / ${total}`;
    const r = { def: d, earned, progress: earned ? 1 : Math.min(0.999, frac), label };
    memo.set(d.id, r);
    return r;
  };
  return defs.map((d) => evalOne(d));
}

// ── card derivations ───────────────────────────────────────────────────

const icon = (id: string) => `/icons/${id}.png`;
const topEntries = (rec: Record<string, number>, n: number) =>
  Object.entries(rec).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, n);

export interface Ranked { token: string; name: string; count: number; icon?: string; itemId?: string }

/** Most-slain creatures, with each one's trophy for the picture. */
export function topKills(b: StatBlock, enemies: Record<string, EnemyInfo>, n = 6): Ranked[] {
  return topEntries(b.kills, n).map(([token, count]) => {
    const e = enemies[token];
    return { token, count, name: e?.name ?? token.replace(/^\$enemy_/, ""), icon: e?.trophy ? icon(e.trophy) : undefined, itemId: e?.trophy ?? undefined };
  });
}

/** A token's item (pickables, pieces, crafts) for name + icon. */
export function tokenItem(token: string): ValheimItem | undefined {
  // Most dictionaries use localisation tokens; the pickables one uses prefab names.
  return tokenMap.get(token.toLowerCase()) ?? itemMap.get(token);
}

export function topTokens(rec: Record<string, number>, enemies: Record<string, EnemyInfo>, n = 6): Ranked[] {
  return topEntries(rec, n).map(([token, count]) => {
    const it = tokenItem(token);
    return { token, count, name: it?.name ?? enemies[token]?.name ?? token.replace(/^\$[a-z]+_/, ""), icon: it ? icon(it.id) : undefined, itemId: it?.id };
  });
}

// Hoe and cultivator work counts as "pieces placed" in the save, but isn't building: levelling,
// raising, paving, paths, cultivating and replanting (Milord, 2026-12-12: "only show actual build
// pieces rather than terrain modifications"). Crops and saplings aren't build pieces at all.
const TERRAIN = /levelground|level_ground|raise|pavedroad|paved|_path|pathen|cultivat|replant|dig/i;

/** A real build piece (in the build-piece data, and not a terrain tool's work). */
export function isBuildPiece(token: string): boolean {
  if (TERRAIN.test(token)) return false;
  const it = tokenItem(token);
  return !!it && it.type === "BuildPiece" && !TERRAIN.test(it.id);
}

/** Only the real build pieces of a pieces-placed record. */
export function buildPiecesOnly(rec: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec)) if (isBuildPiece(k)) out[k] = v;
  return out;
}

/** The build piece placed most (for the Builds card), or null. */
export function mostBuiltPiece(c: CharacterData): Ranked | null {
  const top = topTokens(buildPiecesOnly(blockOf(c, 0).pieces_placed), {}, 1);
  return top.length > 0 ? top[0] : null;
}

/** Boss order and the kill token / trophy for each (the 8th, Kall, has no trophy). */
export const BOSSES: { token: string; name: string; trophy?: string; achievement: string }[] = [
  { token: "$enemy_eikthyr", name: "Eikthyr", trophy: "TrophyEikthyr", achievement: "Boss1Eikthyr" },
  { token: "$enemy_gdking", name: "The Elder", trophy: "TrophyTheElder", achievement: "Boss2Elder" },
  { token: "$enemy_bonemass", name: "Bonemass", trophy: "TrophyBonemass", achievement: "Boss3Bonemass" },
  { token: "$enemy_dragon", name: "Moder", trophy: "TrophyDragonQueen", achievement: "Boss4Moder" },
  { token: "$enemy_goblinking", name: "Yagluth", trophy: "TrophyGoblinKing", achievement: "Boss5Yagluth" },
  { token: "$enemy_seekerqueen", name: "The Queen", trophy: "TrophySeekerQueen", achievement: "Boss6Queen" },
  { token: "$enemy_fader", name: "Fader", trophy: "TrophyFader", achievement: "Boss7Fader" },
  { token: "$enemy_frozenking_p3", name: "Kall Fimbulbringer", achievement: "Boss8FrozenKing" },
];

/** Which bosses this character has beaten: a lifetime kill, or the boss's trophy in their collection. */
export function bossesBeaten(c: CharacterData): boolean[] {
  const life = blockOf(c, 0);
  const trophies = new Set(c.trophies);
  const kall = (c.known_texts ?? []).some((t) => /sacrificialblood|frozenking/i.test(t.key) || /sacrificialblood|frozenking/i.test(t.value))
    || c.inventory.some((i) => i.name === "FrozenKingDrop" || i.name === "CrownJewel");
  return BOSSES.map((bs, i) => (life.kills[bs.token] ?? 0) > 0 || (!!bs.trophy && trophies.has(bs.trophy)) || (i === 7 && kall));
}

/** The furthest-along boss beaten (Moder beaten but not Bonemass -> Moder). */
export function latestBoss(c: CharacterData): (typeof BOSSES)[number] | undefined {
  const beaten = bossesBeaten(c);
  for (let i = BOSSES.length - 1; i >= 0; i--) if (beaten[i]) return BOSSES[i];
  return undefined;
}

const WEAPON_TYPES = new Set(["Weapon"]);
/** The weapon in hand (or on the panel's Main hand / Ranged), else the equipped tool. */
export function currentWeapon(c: CharacterData): InventoryItem | undefined {
  const eq = c.inventory.filter((i) => i.equipped);
  const typed = (inv: InventoryItem) => itemMap.get(inv.name);
  return eq.find((i) => WEAPON_TYPES.has(typed(i)?.type ?? "") && typed(i)?.subcategory !== "Shield")
    ?? eq.find((i) => typed(i)?.type === "Tool")
    // Equip-panel weapon cells (Main hand = slot 8, Ranged = slot 10) hold the weapon even when sheathed.
    ?? c.inventory.find((i) => i.grid_y === 7 && (i.grid_x === 0 || i.grid_x === 2) && WEAPON_TYPES.has(typed(i)?.type ?? ""));
}

/** Trophy drop chance by trophy prefab, from the creature table (lowest chance across creatures). */
export function trophyChances(enemies: Record<string, EnemyInfo>): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of Object.values(enemies)) {
    if (!e.trophy || e.chance == null) continue;
    const cur = m.get(e.trophy);
    if (cur === undefined || e.chance < cur) m.set(e.trophy, e.chance);
  }
  return m;
}

/**
 * The rarest trophy owned: expected kills to see it drop (1 / drop chance) x how rarely the creature
 * turns up at all (TROPHY_RARITY, from the wiki's spawn notes), latest biome breaking ties. Boss and
 * miniboss trophies are guaranteed drops, so they never count as rare.
 */
export function trophyRarity(id: string, chances: Map<string, number>): { score: number; chance?: number; note?: string } {
  const r = TROPHY_RARITY[id];
  const chance = chances.get(id) ?? r?.chance;
  if (chance == null || chance >= 1) return { score: 0, chance };
  return { score: (1 / chance) * (r?.encounter ?? 1), chance, note: r?.note };
}

export function rarestTrophy(c: CharacterData, enemies: Record<string, EnemyInfo>): { id: string; name: string; chance?: number; note?: string } | undefined {
  const chances = trophyChances(enemies);
  const biomeRank = (it?: ValheimItem) => Math.max(-1, ...(it?.biomes ?? []).map((b) => BIOME_ORDER.indexOf(b as (typeof BIOME_ORDER)[number])));
  const scored = c.trophies.filter((t) => !BOSS_TROPHY_IDS.has(t))
    .map((id) => ({ id, it: itemMap.get(id), ...trophyRarity(id, chances) }))
    .filter((t) => t.score > 0)
    .sort((a, b) => b.score - a.score || biomeRank(b.it) - biomeRank(a.it) || a.id.localeCompare(b.id));
  const top = scored[0];
  return top ? { id: top.id, name: top.it?.name ?? top.id, chance: top.chance, note: top.note } : undefined;
}

/** World played longest (knownWorlds values are seconds played). */
export function topWorld(b: StatBlock): string | undefined {
  return topEntries(b.known_worlds, 1)[0]?.[0];
}

export function topDeathCause(b: StatBlock): { name: string; count: number } | undefined {
  let best: { name: string; count: number } | undefined;
  for (const [i, name] of DEATH_CAUSES) {
    const v = stat(b, i);
    if (v > 0 && (!best || v > best.count)) best = { name, count: v };
  }
  return best;
}

/** Cheat state for the badge: the character's own flag plus any cheated item carried. */
export function cheatState(c: CharacterData): { clean: boolean; cheatedItems: number } {
  const cheatedItems = c.inventory.filter((i) => i.cheated).length;
  return { clean: !c.used_cheats && cheatedItems === 0, cheatedItems };
}

export const TOTAL_TROPHY_COUNT = VALHEIM_ITEMS.filter((i) => !i.devOnly && i.subcategory === "Trophy").length;

// ── achievement checklists ─────────────────────────────────────────────

/** Readable names for the stats achievements check one-by-one (1.0 PlayerStatType). */
const STAT_LABELS: Record<number, string> = {
  ...Object.fromEntries(DEATH_CAUSES),
  0: "Deaths", 138: "Explore far north", 139: "Explore far south", 140: "Explore far east", 141: "Explore far west",
  142: "Far north, no map", 143: "Far south, no map", 144: "Far east, no map", 145: "Far west, no map",
  171: "Misc pieces", 172: "Crafting stations", 173: "Building pieces", 174: "Floors", 175: "Walls", 176: "Roofs",
  177: "Architecture", 178: "Furniture", 179: "Lighting", 180: "Decor", 181: "Storage", 182: "Transport", 183: "Food pieces",
  184: "Mead pieces", 185: "Feast pieces", 186: "Defences", 187: "Stacks", 188: "Stairs", 189: "Doors", 190: "Seasonal",
  193: "Fir", 194: "Oak", 195: "Pine", 196: "Ashlands tree", 197: "Yggdrasil shoot", 198: "Swamp tree", 199: "Beech",
  200: "Birch", 201: "Snowy fir", 202: "Snowy pine",
};

export interface Requirement {
  key: string;
  name: string;
  icon?: string;
  itemId?: string;
  have: number;
  need: number;
  met: boolean;
}

/** Every trigger of an achievement as a checklist entry (what's done, what's missing). */
export function achievementRequirements(
  d: AchievementDef, b: StatBlock, enemies: Record<string, EnemyInfo>, progress: Map<string, AchievementProgress>,
): Requirement[] {
  const out: Requirement[] = [];
  for (const [i, need] of d.stats) {
    const have = stat(b, i);
    out.push({ key: `s${i}`, name: STAT_LABELS[i] ?? `Stat ${i}`, have, need, met: have >= need });
  }
  for (const [tok, need, mod] of d.enemies) {
    if ((mod ?? 0) !== 0) continue;
    const e = enemies[tok];
    const have = b.kills[tok] ?? 0;
    out.push({ key: tok, name: e?.name ?? tok.replace(/^\$enemy_/, ""), icon: e?.trophy ? icon(e.trophy) : undefined, itemId: e?.trophy ?? undefined, have, need, met: have >= need });
  }
  const dict = (list: [string, number][], src: Record<string, number>) => {
    for (const [tok, need] of list) {
      const it = tokenItem(tok);
      const have = src[tok] ?? 0;
      out.push({ key: tok, name: it?.name ?? enemies[tok]?.name ?? tok.replace(/^\$[a-z]+_/, ""), icon: it ? icon(it.id) : undefined, itemId: it?.id, have, need, met: have >= need });
    }
  };
  dict(d.crafts, b.item_crafts);
  dict(d.pickups, b.item_pickups);
  dict(d.foods, b.foods_eaten);
  dict(d.pickables, b.pickables);
  dict(d.pieces, b.pieces_placed);
  dict(d.worlds, b.known_worlds);
  for (const id of d.others) {
    const p = id ? progress.get(id) : undefined;
    if (!p) continue;
    out.push({ key: `a${id}`, name: p.def.name, icon: achievementIcon(p.def, p.earned), have: p.earned ? 1 : 0, need: 1, met: p.earned });
  }
  return out;
}
