import { create } from "zustand";
import { VALHEIM_ITEMS, type ValheimItem } from "../data/valheim-items";
import { replaceValheimItems } from "../data/valheimItemsRuntime";
import { getValheimMeta, replaceValheimMeta, facetValuesOf, type Facet, type ValheimMeta } from "../data/valheimMeta";

export type SortOption = "name-asc" | "name-desc" | "tier-asc" | "tier-desc" | "biome-grouped";
export type ViewMode = "grid" | "table";
// `field:<name>` sorts by a live-meta facet column (Comfort → "field:comfort").
export type TableSortKey = "name" | "type" | "subcategory" | "biome" | "from" | "found" | `field:${string}`;
export type TableSortDir = "asc" | "desc";

// ── Vendor Data ──────────────────────────────────────────────
export interface VendorItem {
  id: string;       // item prefab id
  price: number;    // cost in coins or specific currency
  currency: string; // "Coins", "Coins + ForsakenKill", etc.
  requirement?: string; // e.g. "Defeat Eikthyr" unlock condition
  stack?: number;   // how many the price buys (Fishing Bait = 20)
}

export interface VendorBuyback {
  id: string;
  sellPrice: number;
}

export interface Vendor {
  name: string;
  description: string;
  biome: string;
  location: string;
  sells: VendorItem[];
  buys: VendorBuyback[];
}

// Hand-kept stock, pre-1.0 - kept only as the fallback for sellsFor() below.
const LEGACY_VENDORS: Record<string, Vendor> = {
  Haldor: {
    name: "Haldor",
    description: "A Dvergr merchant found in the Black Forest. He sells useful tools and cosmetics for coins, with additional items unlocking as the world progresses.",
    biome: "Black Forest",
    location: "Random spawn in Black Forest (one per world seed)",
    sells: [
      { id: "HelmetYule", price: 100, currency: "Coins" },
      { id: "HelmetDverger", price: 620, currency: "Coins" },
      { id: "BeltStrength", price: 950, currency: "Coins" },
      { id: "YmirRemains", price: 120, currency: "Coins", requirement: "Defeat The Elder" },
      { id: "FishingRod", price: 350, currency: "Coins" },
      { id: "FishingBait", price: 10, currency: "Coins" },
      { id: "Thunderstone", price: 50, currency: "Coins", requirement: "Defeat The Elder" },
      { id: "ChickenEgg", price: 1500, currency: "Coins", requirement: "Defeat Yagluth" },
      { id: "BarrelRings", price: 100, currency: "Coins" },
    ],
    buys: [
      { id: "Amber", sellPrice: 5 },
      { id: "AmberPearl", sellPrice: 10 },
      { id: "Ruby", sellPrice: 20 },
      { id: "SilverNecklace", sellPrice: 30 },
    ],
  },
  Hildir: {
    name: "Hildir",
    description: "A spirited Dvergr adventurer found in the Meadows. She sells unique cosmetic armour, accessories and novelties. Her finest wares unlock after returning her stolen chests from dungeon quests.",
    biome: "Meadows",
    location: "Random spawn in Meadows (one per world seed)",
    sells: [
      // Always available
      { id: "ArmorDress10", price: 250, currency: "Coins" },
      { id: "ArmorTunic10", price: 250, currency: "Coins" },
      { id: "HelmetHat5", price: 150, currency: "Coins" },
      { id: "HelmetHat10", price: 150, currency: "Coins" },
      { id: "HelmetSweatBand", price: 175, currency: "Coins" },
      { id: "Sparkler", price: 150, currency: "Coins" },
      { id: "Ironpit", price: 75, currency: "Coins" },
      { id: "BarberKit", price: 600, currency: "Coins" },
      // Brass chest (Black Forest dungeon)
      { id: "ArmorDress1", price: 350, currency: "Coins", requirement: "Return Brass Chest" },
      { id: "ArmorDress4", price: 350, currency: "Coins", requirement: "Return Brass Chest" },
      { id: "ArmorDress7", price: 350, currency: "Coins", requirement: "Return Brass Chest" },
      { id: "ArmorTunic1", price: 350, currency: "Coins", requirement: "Return Brass Chest" },
      { id: "ArmorTunic4", price: 350, currency: "Coins", requirement: "Return Brass Chest" },
      { id: "ArmorTunic7", price: 350, currency: "Coins", requirement: "Return Brass Chest" },
      { id: "HelmetHat1", price: 200, currency: "Coins", requirement: "Return Brass Chest" },
      { id: "HelmetHat3", price: 200, currency: "Coins", requirement: "Return Brass Chest" },
      { id: "HelmetStrawHat", price: 300, currency: "Coins", requirement: "Return Brass Chest" },
      { id: "ArmorHarvester1", price: 550, currency: "Coins", requirement: "Return Brass Chest" },
      { id: "ArmorHarvester2", price: 550, currency: "Coins", requirement: "Return Brass Chest" },
      // Silver chest (Mountain dungeon)
      { id: "ArmorDress2", price: 450, currency: "Coins", requirement: "Return Silver Chest" },
      { id: "ArmorDress5", price: 450, currency: "Coins", requirement: "Return Silver Chest" },
      { id: "ArmorDress8", price: 450, currency: "Coins", requirement: "Return Silver Chest" },
      { id: "ArmorTunic2", price: 450, currency: "Coins", requirement: "Return Silver Chest" },
      { id: "ArmorTunic5", price: 450, currency: "Coins", requirement: "Return Silver Chest" },
      { id: "ArmorTunic8", price: 450, currency: "Coins", requirement: "Return Silver Chest" },
      { id: "HelmetHat2", price: 250, currency: "Coins", requirement: "Return Silver Chest" },
      { id: "HelmetHat4", price: 250, currency: "Coins", requirement: "Return Silver Chest" },
      { id: "HelmetHat6", price: 250, currency: "Coins", requirement: "Return Silver Chest" },
      // Bronze chest (Plains dungeon)
      { id: "ArmorDress3", price: 550, currency: "Coins", requirement: "Return Bronze Chest" },
      { id: "ArmorDress6", price: 550, currency: "Coins", requirement: "Return Bronze Chest" },
      { id: "ArmorDress9", price: 550, currency: "Coins", requirement: "Return Bronze Chest" },
      { id: "ArmorTunic3", price: 550, currency: "Coins", requirement: "Return Bronze Chest" },
      { id: "ArmorTunic6", price: 550, currency: "Coins", requirement: "Return Bronze Chest" },
      { id: "ArmorTunic9", price: 550, currency: "Coins", requirement: "Return Bronze Chest" },
      { id: "HelmetHat7", price: 300, currency: "Coins", requirement: "Return Bronze Chest" },
      { id: "HelmetHat8", price: 300, currency: "Coins", requirement: "Return Bronze Chest" },
      { id: "HelmetHat9", price: 300, currency: "Coins", requirement: "Return Bronze Chest" },
      { id: "FireworksRocket_White", price: 50, currency: "Coins", requirement: "Return Bronze Chest" },
    ],
    buys: [
      { id: "Amber", sellPrice: 5 },
      { id: "AmberPearl", sellPrice: 10 },
      { id: "Ruby", sellPrice: 20 },
      { id: "SilverNecklace", sellPrice: 30 },
    ],
  },
  "Bog Witch": {
    name: "Bog Witch",
    description: "A mysterious Greydwarf crone dwelling in the Swamp. She sells unique crafting ingredients and spices for coins, with additional items unlocking as the world progresses.",
    biome: "Swamp",
    location: "Random spawn in Swamp (one per world seed)",
    sells: [
      { id: "CandleWick", price: 100, currency: "Coins" },
      { id: "FreshSeaweed", price: 75, currency: "Coins" },
      { id: "CuredSquirrelHamstring", price: 80, currency: "Coins" },
      { id: "PowderedDragonEgg", price: 120, currency: "Coins" },
      { id: "PungentPebbles", price: 125, currency: "Coins" },
      // These must be prefab IDs, not display names — VendorDetailView resolves
      // them with getItemById() and there is no alias map, so a display name
      // renders as a dead row and hides the vendor on the item's own page.
      { id: "MeadTrollPheromones", price: 110, currency: "Coins" },  // Love Potion
      { id: "VineGreenSeeds", price: 65, currency: "Coins" },        // Ivy Seeds
      { id: "Feaster", price: 140, currency: "Coins" },
      { id: "BlobVial", price: 150, currency: "Coins", requirement: "Defeat The Elder" },
      { id: "SpiceForests", price: 120, currency: "Coins", requirement: "Defeat The Elder" },
      { id: "SpiceOceans", price: 130, currency: "Coins", requirement: "Kill a Serpent" },  // Seafarer's Herbs
      { id: "MushroomBzerker", price: 85, currency: "Coins", requirement: "Defeat Moder" },
      { id: "FragrantBundle", price: 140, currency: "Coins", requirement: "Defeat Moder" },
      { id: "ScytheHandle", price: 200, currency: "Coins", requirement: "Defeat Moder" },
      { id: "SpiceMountains", price: 140, currency: "Coins", requirement: "Defeat Moder" },
      { id: "SpicePlains", price: 160, currency: "Coins", requirement: "Defeat Yagluth" },
      { id: "SpiceMistlands", price: 180, currency: "Coins", requirement: "Defeat The Queen" },
      { id: "SpiceAshlands", price: 200, currency: "Coins", requirement: "Defeat Fader" },
    ],
    buys: [
      { id: "Amber", sellPrice: 5 },
      { id: "AmberPearl", sellPrice: 10 },
      { id: "Ruby", sellPrice: 20 },
      { id: "SilverNecklace", sellPrice: 30 },
    ],
  },
};

/**
 * Vendor stock comes from the game data: convert-dump.cjs reads each NPC's Trader
 * component into the items' `vendors` entries (MegaDataExtractor 1.13.0+), so a
 * trader's sells list is derived from VALHEIM_ITEMS at access time - it follows the
 * hot-swapped dataset, and 1.0's Wider/Deeper Pockets, Seasoning of the Gourd and
 * Crown of Roots appear without anyone retyping a list. The hand-kept lists above
 * are only the fallback for a dataset that predates the `vendors` field.
 * MegaBug 20260920-173906-47d3c70b.
 */
function sellsFor(vendorName: string, legacy: VendorItem[]): VendorItem[] {
  const out: VendorItem[] = [];
  for (const item of VALHEIM_ITEMS) {
    for (const offer of item.vendors ?? []) {
      if (offer.vendor !== vendorName) continue;
      out.push({
        id: item.id,
        price: offer.price,
        currency: "Coins",
        stack: offer.stack,
        ...(offer.requirement ? { requirement: offer.requirement } : {}),
      });
    }
  }
  return out.length ? out : legacy;
}

export const VENDORS: Record<string, Vendor> = Object.fromEntries(
  Object.entries(LEGACY_VENDORS).map(([key, v]) => {
    const { sells: legacy, ...rest } = v;
    const vendor: Vendor = { ...rest, get sells() { return sellsFor(v.name, legacy); } };
    return [key, vendor];
  }),
);

// ── Armor Sets ───────────────────────────────────────────────
export interface ArmorSetBonus {
  name: string;
  tooltip: string;
}

export interface ArmorSet {
  setId: string;
  setName: string;
  pieces: ValheimItem[];
  setSize: number;
  bonus?: ArmorSetBonus;
  /**
   * Human-readable mechanical breakdown of the set's status effect.
   * One line per modifier, e.g. "+25 Sneak skill" or "Run stamina cost -5%".
   * Empty when MegaDataExtractor hasn't dumped a `setEffect` yet for this set.
   */
  bonusLines: string[];
}

// Set bonus name + tooltip strings, sourced from Valheim's localization
// (`se_<setId>seteffect_name` / `_tooltip` keys in the data dump). The dump
// doesn't link these to items directly — `equipEffect` is empty on individual
// pieces — so we map setId → bonus here. Update this table when the game
// adds a new full-set effect.
const SET_BONUSES: Record<string, ArmorSetBonus> = {
  AshlandsMediumArmor: {
    name: "Ask's Endurance",
    tooltip: "A lighter armour lets you move more freely, every move requiring less energy.",
  },
  berserker_armor: {
    name: "Berserk",
    tooltip: "Increases damage and regeneration, but weakens you against physical damage.",
  },
  berserker_armor_undead: {
    name: "Vilebone Wrath",
    tooltip: "Increases damage and regeneration, but weakens you against physical damage.",
  },
  fenring_armor: {
    name: "Fenris blessing",
    tooltip:
      "The Fenris armour makes you quick on your feet so you can pass through fire, and your fists feel the power of the beast.",
  },
  harvester: {
    name: "Harvester",
    tooltip: "Wearing the right clothes makes the chores easier.",
  },
  root_armor: {
    name: "Improved archery",
    tooltip: "The ancient roots help you focus your bow skill.",
  },
  troll: {
    name: "Sneaky",
    tooltip: "Makes you more sneaky.",
  },
};

export function getArmorSetBonus(setId: string): ArmorSetBonus | undefined {
  return SET_BONUSES[setId];
}

export function getArmorSet(item: ValheimItem): ArmorSet | null {
  const setStat = item.stats.find((s) => s.label === "Set");
  if (!setStat) return null;
  // Parse "AshlandsMediumArmor (3pc)" → setId + setSize
  const match = setStat.value.match(/^(.+?)\s+\((\d+)pc\)$/);
  if (!match) return null;
  const setId = match[1];
  const setSize = parseInt(match[2], 10);
  const pieces = VALHEIM_ITEMS.filter((i) =>
    i.stats.some((s) => s.label === "Set" && s.value.startsWith(setId))
  );
  // Set effect mechanics live on the chest piece; find whichever piece carries it.
  const setEffect = pieces.find((p) => p.setEffect)?.setEffect ?? null;
  return {
    setId,
    setName: formatSetName(setId),
    pieces,
    setSize,
    bonus: SET_BONUSES[setId],
    bonusLines: setEffect ? formatSetEffectModifiers(setEffect.modifiers) : [],
  };
}

// Human label + suffix for known SE_Stats modifier fields. Pair-bound fields
// (skillLevel/skillType, modifyAttackSkill/modifyAttackSkillAmount) are handled
// separately in `formatSetEffectModifiers`. Anything not in this map but with
// a non-zero numeric value falls back to a humanised key + raw value.
// Modifier fields whose default value is 1.0 (multipliers). Skip them when they
// equal 1.0 so the bullet list isn't padded with "Eitr regen +0%" lines.
const MULTIPLIER_FIELDS = new Set([
  "healthRegenMultiplier",
  "staminaRegenMultiplier",
  "eitrRegenMultiplier",
  "damageModifier",
  "pheromoneLevelUpMultiplier",
]);

// Always-skip noise from the dump: Unity defaults, internal flags, or fields
// whose user-facing meaning is opaque without game context.
const ALWAYS_SKIP_FIELDS = new Set([
  "hitType",
  "isNew",
  "pheromoneLevelUpMultiplier",
]);

const MODIFIER_LABELS: Record<string, { label: string; format: "percent-cost" | "percent-bonus" | "percent-multiplier" | "additive" | "raw" }> = {
  runStaminaUseModifier:    { label: "Run stamina cost",    format: "percent-cost" },
  runStaminaDrainModifier:  { label: "Run stamina drain",   format: "percent-cost" },
  jumpStaminaUseModifier:   { label: "Jump stamina cost",   format: "percent-cost" },
  swimStaminaUseModifier:   { label: "Swim stamina cost",   format: "percent-cost" },
  attackStaminaUseModifier: { label: "Attack stamina cost", format: "percent-cost" },
  blockStaminaUseModifier:  { label: "Block stamina cost",  format: "percent-cost" },
  dodgeStaminaUseModifier:  { label: "Dodge stamina cost",  format: "percent-cost" },
  sneakStaminaUseModifier:  { label: "Sneak stamina cost",  format: "percent-cost" },
  speedModifier:            { label: "Run speed",           format: "percent-bonus" },
  jumpModifier:             { label: "Jump height",         format: "percent-bonus" },
  noiseModifier:            { label: "Noise",               format: "percent-bonus" },
  stealthModifier:          { label: "Stealth",             format: "percent-bonus" },
  fallDamageModifier:       { label: "Fall damage",         format: "percent-bonus" },
  meleeDamageModifier:      { label: "Melee damage",        format: "percent-bonus" },
  damageModifier:           { label: "Damage dealt",        format: "percent-multiplier" },
  eitrRegenMultiplier:      { label: "Eitr regen",          format: "percent-multiplier" },
  healthRegenMultiplier:    { label: "Health regen",        format: "percent-multiplier" },
  staminaRegenMultiplier:   { label: "Stamina regen",       format: "percent-multiplier" },
  addMaxCarryWeight:        { label: "Max carry weight",    format: "additive" },
  pierceArmor:              { label: "Pierce armour",       format: "additive" },
  armorModifier:            { label: "Armour",              format: "percent-bonus" },
};

const SKILL_NAME_OVERRIDES: Record<string, string> = {
  Bows: "Bow",
  BloodMagic: "Blood Magic",
  ElementalMagic: "Elemental Magic",
  Crossbows: "Crossbow",
};

function humaniseSkillName(skill: string): string {
  return SKILL_NAME_OVERRIDES[skill] ?? skill;
}

function formatSignedPercent(value: number): string {
  const pct = Math.round(value * 100);
  if (pct === 0) return "0%";
  return pct > 0 ? `+${pct}%` : `${pct}%`;
}

/**
 * Convert a raw SE_Stats modifier object (as dumped by MegaDataExtractor) into
 * a list of human-readable bullet strings for the UI. Order is stable but not
 * meaningful — sets are tiny so a flat alphabetical-ish render is fine.
 */
export function formatSetEffectModifiers(
  modifiers: Record<string, string | number | boolean | Record<string, string>>
): string[] {
  const lines: string[] = [];

  // Skill bonus pair as dumped by Valheim's SE_Stats:
  //   skillLevel = SkillType enum (string, e.g. "Sneak")
  //   skillLevelModifier = float amount (e.g. 15)
  // Renders as "+15 Sneak skill".
  const skillType = modifiers.skillLevel;
  const skillAmount = modifiers.skillLevelModifier;
  if (typeof skillType === "string" && typeof skillAmount === "number" && skillAmount !== 0) {
    const sign = skillAmount > 0 ? "+" : "";
    lines.push(`${sign}${skillAmount} ${humaniseSkillName(skillType)} skill`);
  }

  // Standalone "attacks scale with this skill" effect — Fenris ("Bows" makes
  // unarmed punches scale with your bow skill) and Root use this.
  const modAttackSkill = modifiers.modifyAttackSkill;
  if (typeof modAttackSkill === "string" && modAttackSkill !== "None") {
    lines.push(`Attack damage scales with ${humaniseSkillName(modAttackSkill)} skill`);
  }

  // Per-type damage resistances (DamageModifiers struct, dumped as a sub-object).
  // Not present in any current vanilla set effect, but supported for forward-compat.
  const mods = modifiers.mods;
  if (mods && typeof mods === "object" && !Array.isArray(mods)) {
    for (const [dmgType, level] of Object.entries(mods as Record<string, string>)) {
      const human = dmgType.charAt(0).toUpperCase() + dmgType.slice(1);
      lines.push(`${human}: ${level}`);
    }
  }

  // Walk the rest using the label map
  const handledKeys = new Set([
    "skillLevel", "skillLevelModifier", "modifyAttackSkill", "mods",
  ]);
  for (const [key, raw] of Object.entries(modifiers)) {
    if (handledKeys.has(key)) continue;
    if (ALWAYS_SKIP_FIELDS.has(key)) continue;
    if (typeof raw !== "number" || raw === 0) continue;
    // Skip default-1.0 multipliers (no actual effect)
    if (MULTIPLIER_FIELDS.has(key) && Math.abs(raw - 1) < 0.0001) continue;

    const meta = MODIFIER_LABELS[key];
    if (!meta) {
      // Fallback: humanise camelCase key, render as raw signed value
      const human = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
      const sign = raw > 0 ? "+" : "";
      lines.push(`${human} ${sign}${raw}`);
      continue;
    }
    switch (meta.format) {
      case "percent-cost": {
        // Negative = reduction, render as `-N%`. Positive = penalty, render `+N%`.
        const pct = Math.round(raw * 100);
        const display = pct > 0 ? `+${pct}%` : `${pct}%`;
        lines.push(`${meta.label} ${display}`);
        break;
      }
      case "percent-bonus": {
        lines.push(`${meta.label} ${formatSignedPercent(raw)}`);
        break;
      }
      case "percent-multiplier": {
        // Multiplier of 1.05 = +5%. Multiplier of 0.95 = -5%.
        lines.push(`${meta.label} ${formatSignedPercent(raw - 1)}`);
        break;
      }
      case "additive": {
        const sign = raw > 0 ? "+" : "";
        lines.push(`${meta.label} ${sign}${raw}`);
        break;
      }
      case "raw": {
        lines.push(`${meta.label}: ${raw}`);
        break;
      }
    }
  }

  return lines;
}

// Lightweight helper for list views — just returns the display name, no piece lookup.
// Used by ValheimData card/table rows; getArmorSet() is for the detail page.
export function getArmorSetName(item: ValheimItem): string | null {
  const setStat = item.stats.find((s) => s.label === "Set");
  if (!setStat) return null;
  const match = setStat.value.match(/^(.+?)\s+\((\d+)pc\)$/);
  if (!match) return null;
  return formatSetName(match[1]);
}

function formatSetName(setId: string): string {
  // Convert "AshlandsMediumArmor" → "Ashlands Medium Armor"
  return setId.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
}

// ── Vendor lookup ────────────────────────────────────────────
export function getVendorForItem(itemId: string): { vendor: Vendor; entry: VendorItem } | null {
  for (const v of Object.values(VENDORS)) {
    const entry = v.sells.find((s) => s.id === itemId);
    if (entry) return { vendor: v, entry };
  }
  return null;
}

export function getVendorBuyPrice(itemId: string): { vendor: Vendor; sellPrice: number } | null {
  for (const v of Object.values(VENDORS)) {
    const entry = v.buys.find((b) => b.id === itemId);
    if (entry) return { vendor: v, sellPrice: entry.sellPrice };
  }
  return null;
}

// Valheim biome progression order — maps directly to gear quality tiers
export const BIOME_ORDER = [
  "Meadows",
  "Black Forest",
  "Ocean",
  "Swamp",
  "Mountain",
  "Plains",
  "Mistlands",
  "Ashlands",
  "Deep North",
] as const;

export type BiomeName = (typeof BIOME_ORDER)[number];

const BIOME_TIER: Record<string, number> = {};
BIOME_ORDER.forEach((b, i) => (BIOME_TIER[b] = i));
// Items with no biome go last in ascending, first in descending
const NO_BIOME_TIER = BIOME_ORDER.length;

export const STATION_LIST = [
  "Workbench",
  "Cooking Station",
  "Iron Cooking Station",
  "Stone Oven",
  "Forge",
  "Cauldron",
  "Mead Ketill",
  "Fermenter",
  "Stonecutter",
  "Artisan Table",
  "Black Forge",
  "Galdr Table",
  "Food Preparation Table",
] as const;

// ── Station icon lookup ──────────────────────────────────────
export const STATION_ICONS: Record<string, string> = {
  "Workbench": "piece_workbench",
  "Forge": "forge",
  "Cauldron": "piece_cauldron",
  "Stonecutter": "piece_stonecutter",
  "Artisan Table": "piece_artisanstation",
  "Black Forge": "blackforge",
  "Galdr Table": "piece_magetable",
  "Mead Ketill": "piece_MeadCauldron",
  "Fermenter": "fermenter",
  "Food Preparation Table": "piece_preptable",
  "Cooking Station": "piece_cookingstation",
  "Iron Cooking Station": "piece_cookingstation_iron",
  "Stone Oven": "piece_oven",
};

// ── Processing Stations (Factories) ──────────────────────────
// These stations convert raw materials into refined products (smelting, grinding,
// casting). The table is live data — see PROCESSING_STATIONS below.

export interface ProcessingConversion {
  inputId: string;
  inputName: string;
  outputId: string;
  outputName: string;
  inputAmount?: number;  // default 1
  outputAmount?: number; // default 1
}

export interface ProcessingStation {
  name: string;
  prefab: string;        // build piece prefab ID (for icon + build recipe lookup)
  description: string;
  biome: string;
  fuels?: Array<{ name: string; id: string }>;
  conversions: ProcessingConversion[];
}

// Built from the live meta (scripts/processing-stations.json + the dump's own
// station conversions) and rebuilt IN PLACE when a fresh meta arrives, so the
// factory pages and rollups pick up a corrected table without an app release.
export const PROCESSING_STATIONS: Record<string, ProcessingStation> = {};
export const PROCESSING_STATION_LIST: string[] = [];
export const PROCESSING_STATION_ICONS: Record<string, string> = {};

function loadProcessingStations(meta: ValheimMeta): void {
  for (const k of Object.keys(PROCESSING_STATIONS)) delete PROCESSING_STATIONS[k];
  for (const k of Object.keys(PROCESSING_STATION_ICONS)) delete PROCESSING_STATION_ICONS[k];
  PROCESSING_STATION_LIST.length = 0;
  for (const ps of meta.processingStations) {
    PROCESSING_STATIONS[ps.name] = {
      name: ps.name, prefab: ps.prefab, description: ps.description, biome: ps.biome,
      ...(ps.fuels && ps.fuels.length ? { fuels: ps.fuels } : {}),
      conversions: ps.conversions,
    };
    PROCESSING_STATION_LIST.push(ps.name);
    PROCESSING_STATION_ICONS[ps.name] = ps.icon || ps.prefab;
  }
}
loadProcessingStations(getValheimMeta());

/** Check if a station name is a processing station (factory) */
export function isProcessingStation(name: string): boolean {
  return name in PROCESSING_STATIONS;
}

/** Get the processing station that produces a given item (by output ID) */
export function getProcessingStationForOutput(outputId: string): { station: ProcessingStation; conversion: ProcessingConversion } | null {
  for (const ps of Object.values(PROCESSING_STATIONS)) {
    const conv = ps.conversions.find((c) => c.outputId === outputId);
    if (conv) return { station: ps, conversion: conv };
  }
  return null;
}

/** The processing station whose build piece this is (Smelter piece → Smelter). */
export function getProcessingStationForPiece(pieceId: string): ProcessingStation | null {
  for (const ps of Object.values(PROCESSING_STATIONS)) if (ps.prefab === pieceId) return ps;
  return null;
}

/** Stations that burn this item as fuel (Coal → Smelter + Blast Furnace, Liquid Frost → Frost Foundry). */
export function getStationsFuelledBy(itemId: string): ProcessingStation[] {
  return Object.values(PROCESSING_STATIONS).filter((ps) => ps.fuels?.some((f) => f.id === itemId));
}

/** Every station conversion that takes this item IN (Copper Ore → Smelter → Copper,
 *  Cast: Nord Sword → Frost Foundry → Nord Sword). Ammo stations (input = output) excluded. */
export function getProcessedInto(itemId: string): { station: ProcessingStation; conversion: ProcessingConversion }[] {
  const out: { station: ProcessingStation; conversion: ProcessingConversion }[] = [];
  for (const ps of Object.values(PROCESSING_STATIONS)) {
    for (const c of ps.conversions) {
      if (c.inputId === itemId && c.outputId !== itemId) out.push({ station: ps, conversion: c });
    }
  }
  return out;
}

/** Get all output item IDs for a processing station */
export function getProcessingStationOutputIds(stationName: string): Set<string> {
  const ps = PROCESSING_STATIONS[stationName];
  if (!ps) return new Set();
  return new Set(ps.conversions.map((c) => c.outputId));
}

/** Get all input + output item IDs for a processing station (for filtering) */
export function getProcessingStationItemIds(stationName: string): Set<string> {
  const ps = PROCESSING_STATIONS[stationName];
  if (!ps) return new Set();
  const ids = new Set<string>();
  if (ps.fuels) for (const f of ps.fuels) ids.add(f.id);
  for (const c of ps.conversions) {
    ids.add(c.inputId);
    ids.add(c.outputId);
  }
  return ids;
}

// ── Creature trophy icon fallback ────────────────────────────
// Creatures without direct icons use their trophy drop icon instead
const CREATURE_TROPHY_OVERRIDE: Record<string, string> = {
  "Asksvin_hatchling": "TrophyAsksvin",
  "Charred_Archer_Fader": "TrophyCharredArcher",
  "Charred_Twitcher": "TrophyCharredMelee",
  "BlobFrost": "TrophyBlob",
  // Hens drop no trophy, so the trophy fallback finds nothing and the lucide
  // skull glyph shows instead. The egg reads as poultry at a glance.
  "Hen": "ChickenEgg",

  "Greyling": "TrophyGreydwarf",
  "BlobLava": "TrophySurtling",
  "SeekerBrood": "TrophySeeker",
  "GoblinBrute_Hildir": "TrophyGoblinBrute",

  // ── Valheim 1.0 / Deep North ──
  // The seven Aspects are spectral echoes of the Forsaken and drop nothing at
  // all, so the trophy fallback found nothing and every one of them rendered as
  // the generic skull. Point each at the boss it echoes.
  "Aspect_Eikthyr": "TrophyEikthyr",
  "Aspect_Elder": "TrophyTheElder",
  "Aspect_Bonemass": "TrophyBonemass",
  "Aspect_Moder": "TrophyDragonQueen",
  "Aspect_Yagluth": "TrophyGoblinKing",
  "Aspect_SeekerQueen": "TrophySeekerQueen",
  "Aspect_Fader": "TrophyFader",

  // Kall Fimbulbringer is the one Forsaken who drops no trophy — Sacrificial
  // Blood is what he leaves behind, so that stands in for him. Both phases.
  "FrozenKing": "FrozenKingDrop",
  "FrozenKing_p3": "FrozenKingDrop",

  "FrostWisp": "Wisp",
  "Frysling": "FrostCore",
  "Seal_Pup": "TrophySeal",
  "GoblinDeepNorth": "TrophyGoblin",

  // ── Trophy-less elsewhere ──
  // Fallen Warrior drops no trophy despite looking like it should; the orbs are
  // what it actually gives up.
  "FallenWarrior": "OrbFrostFire",
  "TrollFrost": "TrophyFrostTroll",
  "Ghost_old": "TrophyGhost",
  "Ghost_Void": "TrophyGhost",
  "BlobMorkMini": "TrophyBlob_Morkhalla",

  // Deliberately NOT mapped: Bat, Bat_Swamp and ShadowPerson. Nothing in the
  // icon set resembles them, and a wrong icon in a reference tool is worse than
  // an honest generic skull.
};

/** Get the icon ID for a creature (trophy fallback if no direct icon) */
export function getCreatureIconId(creature: ValheimItem): string {
  // Check hardcoded overrides first
  if (CREATURE_TROPHY_OVERRIDE[creature.id]) return CREATURE_TROPHY_OVERRIDE[creature.id];
  // Use trophy from drops if available
  const trophyDrop = creature.drops.find((d) => d.id.startsWith("Trophy"));
  if (trophyDrop) return trophyDrop.id;
  return creature.id;
}

// ── Vendor filter list ───────────────────────────────────────
export const VENDOR_LIST = ["Haldor", "Hildir", "Bog Witch"] as const;

// ── Creature filter sources ─────────────────────────────────
/** Combat damage types the game exposes — used for creature filters. */
export const DAMAGE_TYPES = [
  "Blunt",
  "Slash",
  "Pierce",
  "Fire",
  "Frost",
  "Lightning",
  "Poison",
  "Spirit",
] as const;

/** All distinct factions present on current creature data, alphabetical. */
export const FACTION_LIST: string[] = (() => {
  const set = new Set<string>();
  for (const i of VALHEIM_ITEMS) if (i.type === "Creature" && i.faction) set.add(i.faction);
  return Array.from(set).sort();
})();

// ── Pre-computed totals (for Dashboard / PlayerData "out of" stats) ──
/** All obtainable trophies in the game database. */
export const TOTAL_TROPHIES = VALHEIM_ITEMS.filter((i) => !i.devOnly && i.subcategory === "Trophy").length;
/**
 * Every recipe a character can know, as localisation tokens.
 *
 * A save stores known recipes as TOKENS (`$item_axe_stone`, `$piece_workbench`) —
 * build pieces included — so the denominator has to be distinct tokens, not item
 * rows. Counting rows double-counted the 29 items that share a token with another,
 * and compared a token count against a row count, which is two different units.
 */
export const RECIPE_TOKENS = new Set(
  VALHEIM_ITEMS.filter((i) => !i.devOnly && i.recipe && i.recipe.length > 0 && i.token).map((i) => i.token),
);
/** All craftable things a character can learn. */
export const TOTAL_RECIPES = RECIPE_TOKENS.size;

/**
 * How many of a character's known recipes correspond to something craftable.
 *
 * A save's known-recipe list also carries entries that are not recipes at all:
 * the hammer and hoe build MODES (`$piece_repair`, `$piece_path`,
 * `$piece_levelground`, `$piece_cultivate`, `$piece_replant`), and a handful of
 * foraged plants stored by English display name rather than token. Counting the
 * raw list against the recipe total inflated the numerator with things that can
 * never appear in the denominator.
 */
export function countKnownRecipes(knownRecipes: string[]): number {
  return knownRecipes.filter((t) => RECIPE_TOKENS.has(t)).length;
}
/** Everything the player can realistically "discover" — all items that aren't creatures. */
export const TOTAL_DISCOVERABLE = VALHEIM_ITEMS.filter((i) => !i.devOnly && i.type !== "Creature").length;

/** Get all item IDs a vendor SELLS (excludes items they buy) */
export function getVendorItemIds(vendorName: string): Set<string> {
  const vendor = VENDORS[vendorName];
  if (!vendor) return new Set();
  const ids = new Set<string>();
  for (const s of vendor.sells) ids.add(s.id);
  return ids;
}

/** Iron Cooking Station is a superset of Cooking Station — anything grilled
 *  on the basic rack can also be grilled on the iron one, so item lists and
 *  craft-mat rollups for Iron Cooking Station include Cooking Station too. */
function expandStationSupersets(stationNames: string[]): string[] {
  if (!stationNames.includes("Iron Cooking Station")) return stationNames;
  if (stationNames.includes("Cooking Station")) return stationNames;
  return [...stationNames, "Cooking Station"];
}

/** Get items for a station detail view */
export function getStationItems(stationName: string): ValheimItem[] {
  const names = expandStationSupersets([stationName]);
  return VALHEIM_ITEMS.filter((i) => !i.devOnly && names.includes(i.station));
}

// ── Raw / crafted material rollups ───────────────────────────
// Rollups count RAW materials only — what a player gathers, mines, kills,
// fishes or buys. Anything made (Bread, Bronze, Linen Thread, Uncooked Stuffed
// Mushroom, a Berserkir Axe feeding its Bleeding upgrade) is expanded into its
// own inputs, and listed separately as a CRAFTED intermediate so the player
// still sees what they'll make along the way.

export interface MaterialRollup {
  raw: CartMaterial[];      // gathered from the world
  crafted: CartMaterial[];  // made on the way (units needed, not crafts)
}

// "Any one of N" recipes (Raw Fish = any fish) come from the live meta
// (rollup.oneOfRecipes). Summing the list would ask for every fish, so they
// stop the expansion and count as the raw need.
// Saplings show up as ingredients in some mods' Hammer pieces; never a mat.
const NEVER_MAT_TYPES = new Set(["Plantable"]);

/** How one craft of `it` is made, or null when it's gathered as itself. */
function getMakeRecipe(it: ValheimItem): { inputs: { id: string; name: string; amount: number }[]; yields: number } | null {
  if (getValheimMeta().rollup.oneOfRecipes.includes(it.id)) return null;
  const pick = it.recipe && it.recipe.length > 0
    ? { inputs: it.recipe, yields: it.craftAmount || 1 }
    : it.producedBy
      ? { inputs: it.producedBy.inputs, yields: it.producedBy.output || 1 }
      : null;
  // A self-referencing recipe (RottenMeat piece) can't be expanded.
  if (!pick || pick.inputs.some((i) => i.id === it.id)) return null;
  return pick;
}

/** Tagged items (baits) stay out of rollups unless their tag is switched on
 *  in a facet — the Food Preparation Table's mats are food, not bait. */
function rolledUp(item: ValheimItem, includeTags: string[]): boolean {
  const tags = item.tags;
  if (!tags || tags.length === 0) return true;
  const excluded = getValheimMeta().rollup.excludeTags;
  return !tags.some((t) => excluded.includes(t) && !includeTags.includes(t));
}

function addNeed(need: Map<string, CartMaterial>, id: string, name: string, amount: number): void {
  if (!(amount > 0)) return;
  const prev = need.get(id);
  need.set(id, { ...prev, id, name: prev?.name || getItemById(id)?.name || name, amount: (prev?.amount || 0) + amount });
}

/** Expand a set of direct needs into raw + crafted totals. Crafted items are
 *  settled only after everything that consumes them (reverse DFS post-order),
 *  so a shared intermediate is rounded up to whole crafts once — 30 Bread
 *  Dough is 15 crafts of 10 Barley Flour, not 30. */
export function planMaterials(direct: Map<string, CartMaterial>): MaterialRollup {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const it = getItemById(id);
    const mk = it && getMakeRecipe(it);
    if (mk) for (const ing of mk.inputs) visit(ing.id);
    order.push(id);
  };
  for (const id of direct.keys()) visit(id);
  order.reverse();

  const need = new Map<string, CartMaterial>();
  for (const m of direct.values()) addNeed(need, m.id, m.name, m.amount);
  const raw: CartMaterial[] = [];
  const crafted: CartMaterial[] = [];
  for (const id of order) {
    const m = need.get(id);
    if (!m) continue;
    const it = getItemById(id);
    const mk = it && getMakeRecipe(it);
    if (!mk) {
      if (!it || !NEVER_MAT_TYPES.has(it.type)) raw.push(m);
      continue;
    }
    crafted.push(m);
    const crafts = Math.ceil(m.amount / mk.yields);
    for (const ing of mk.inputs) addNeed(need, ing.id, ing.name, crafts * ing.amount);
  }
  const byName = (a: CartMaterial, b: CartMaterial) => a.name.localeCompare(b.name);
  return { raw: raw.sort(byName), crafted: crafted.sort(byName) };
}

/** Raw + crafted materials needed to craft/build everything at the given stations */
export function getStationMaterials(stationNames: string[], mode: "craft" | "build", includeTags: string[] = []): MaterialRollup {
  const expanded = expandStationSupersets(stationNames);
  const totals = new Map<string, CartMaterial>();
  for (const name of expanded) {
    // Upgrade-only gear (Nord weapons: cast at the Frost Foundry, upgraded at
    // the Black Forge) has an empty recipe, so only its upgrades land here.
    for (const item of VALHEIM_ITEMS.filter((i) => !i.devOnly && (i.station === name || i.upgradeStation === name))) {
      // Split: "craft" = non-BuildPiece items, "build" = BuildPiece items.
      // Siege engines (Catapult, Battering Ram) and Vehicles (Cart, boats) are
      // BuildPiece by game model but are crafted assemblies, not construction —
      // group their mats with Craft so they sit alongside their payloads / each
      // other instead of inflating wall-and-floor totals.
      const isAssembly = item.subcategory === "Siege" || item.subcategory === "Vehicle";
      if (mode === "craft" && item.type === "BuildPiece" && !isAssembly) continue;
      if (mode === "build" && (item.type !== "BuildPiece" || isAssembly)) continue;
      if (!rolledUp(item, includeTags)) continue;
      for (const ing of item.recipe) addNeed(totals, ing.id, ing.name, ing.amount);
      for (const uc of item.upgradeCosts) {
        for (const r of uc.resources) addNeed(totals, r.id, r.name, r.amount);
      }
    }
  }
  return planMaterials(totals);
}


/** "Player-obtainable" check used to weed out decoration-only BuildPieces.
 *  An ingredient counts as obtainable if it has any of: a recipe (craftable),
 *  drops (creature loot), worldSources (located in the world), or a source
 *  tag indicating a player-direct route (Pickup, Tree, Mining, Looting,
 *  Pickable, Crafting, Foraging, Fishing, Creature Drop, Chest Loot, Vendor).
 *  Pot_Shard_Red / CharcoalResin / etc. fail this — Ashlands ruin pots are
 *  decoration spawns, not Hammer-buildable. */
const PLAYER_OBTAINABLE_SOURCES = new Set([
  "Pickup", "Tree", "Mining", "Looting", "Pickable", "Crafting",
  "Foraging", "Fishing", "Creature Drop", "Chest Loot", "Vendor",
  // Destructibles drop materials when broken — Charcoal Resin (charred trees,
  // Ashlands), Pot Shards (ruin pots), Asksvin carrion bones, Dvergr Extractor
  // (Mistlands devices). Required for the Green Pot Furniture pieces to show
  // their CharcoalResin + Pot_Shard_Green ingredients in the build-mats rollup.
  "Destructible",
]);

const _bpItemMap = new Map(VALHEIM_ITEMS.map(i => [i.id, i]));

function isMaterialObtainable(itemId: string): boolean {
  const it = _bpItemMap.get(itemId);
  if (!it) return false;
  if ((it.recipe || []).length > 0) return true;
  if ((it.drops || []).length > 0) return true;
  if ((it.worldSources || []).length > 0) return true;
  return (it.source || []).some(s => PLAYER_OBTAINABLE_SOURCES.has(s));
}

/** A BuildPiece is "really player-buildable" when either its station is set
 *  (Hammer / Workbench / etc.) or all its recipe ingredients are obtainable.
 *  Catches the 9 Ashlands ruin pot pieces (empty station + un-obtainable
 *  Pot_Shard / CharcoalResin ingredients) without false-flagging legit Hammer
 *  pieces like Cooking Station / Campfire (empty station but Wood/Stone ings). */
function isPlayerBuildable(piece: ValheimItem): boolean {
  if (piece.station) return true;
  return (piece.recipe || []).every(ing => isMaterialObtainable(ing.id));
}

// Item types that have crafting recipes the player can use directly
// (Weapons/Armour at Forge, Food at Cauldron, etc.). Plantables/Materials/
// Creatures/WorldObjects/Misc don't get a Materials filter — saplings are
// planted not crafted, materials are the inputs, the rest aren't crafted.
export const CRAFTABLE_TYPES: ReadonlyArray<string> = [
  "Weapon", "Armor", "Clothing", "Food", "Potion", "Tool", "Ammo", "BuildPiece",
];

/** Raw + crafted materials needed to craft every item in `items` that has a
 *  recipe, once each with every upgrade. Works across any pre-filtered set
 *  (typically the output of getFilteredItems). Skips decoration-only
 *  BuildPieces via isPlayerBuildable. */
export function getCraftableMaterials(items: ValheimItem[], includeTags: string[] = []): MaterialRollup {
  const totals = new Map<string, CartMaterial>();
  for (const item of items) {
    if (!CRAFTABLE_TYPES.includes(item.type)) continue;
    if (item.type === "BuildPiece" && !isPlayerBuildable(item)) continue;
    if (!rolledUp(item, includeTags)) continue;
    if ((!item.recipe || item.recipe.length === 0) && (!item.upgradeCosts || item.upgradeCosts.length === 0)) continue;
    for (const ing of item.recipe || []) addNeed(totals, ing.id, ing.name, ing.amount);
    for (const uc of item.upgradeCosts || []) {
      for (const r of uc.resources) addNeed(totals, r.id, r.name, r.amount);
    }
  }
  return planMaterials(totals);
}

/** Count of items in `items` that contribute to getCraftableMaterials (have a
 *  recipe / upgrades and pass the BuildPiece player-buildable gate). */
export function getCraftableItemCount(items: ValheimItem[]): number {
  let n = 0;
  for (const item of items) {
    if (!CRAFTABLE_TYPES.includes(item.type)) continue;
    if (item.type === "BuildPiece" && !isPlayerBuildable(item)) continue;
    if ((!item.recipe || item.recipe.length === 0) && (!item.upgradeCosts || item.upgradeCosts.length === 0)) continue;
    n++;
  }
  return n;
}

/** Restrict a materials rollup to ingredients that come from the given biomes.
 *  A material is kept when ANY of its biomes is in `activeBiomes`, mirroring the
 *  item-level biome filter in getFilteredItems (`.some`). Empty `activeBiomes`
 *  is a no-op. Uses getItemById (live) so it stays correct after a remote
 *  hot-swap, unlike the module-level _bpItemMap. Without this the station
 *  craft/build-mat rollups list every ingredient regardless of biome — e.g.
 *  Anglerfish (Mistlands) / Black Metal (Plains) still show with only
 *  Meadows/Black Forest/Ocean/Swamp ticked. */
export function filterMaterialsByBiome(
  mats: CartMaterial[],
  activeBiomes: string[],
): CartMaterial[] {
  if (!activeBiomes || activeBiomes.length === 0) return mats;
  return mats.filter((m) => {
    const it = getItemById(m.id);
    return !!it && it.biomes.some((b) => activeBiomes.includes(b));
  });
}

/** Get items grouped by station level */
export function getStationItemsByLevel(stationName: string): Map<number, ValheimItem[]> {
  const items = getStationItems(stationName);
  const byLevel = new Map<number, ValheimItem[]>();
  for (const item of items) {
    const lvl = item.stationLevel || 1;
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    byLevel.get(lvl)!.push(item);
  }
  return byLevel;
}

// ── Station upgrade pieces ───────────────────────────────────
// Maps each station to its upgrade piece prefab IDs (in upgrade order)
export const STATION_UPGRADES: Record<string, string[]> = {
  "Workbench": ["piece_workbench_ext1", "piece_workbench_ext2", "piece_workbench_ext3", "piece_workbench_ext4"],
  "Forge": ["forge_ext1", "forge_ext2", "forge_ext3", "forge_ext4", "forge_ext5", "forge_ext6"],
  "Cauldron": ["cauldron_ext1_spice", "cauldron_ext3_butchertable", "cauldron_ext4_pots", "cauldron_ext5_mortarandpestle", "cauldron_ext6_rollingpins"],
  "Black Forge": ["blackforge_ext1", "blackforge_ext2_vise", "blackforge_ext3_metalcutter", "blackforge_ext4_gemcutter"],
  "Galdr Table": ["piece_magetable_ext", "piece_magetable_ext2", "piece_magetable_ext3"],
  "Artisan Table": ["artisan_ext1"],
};

/** Get upgrade pieces for a station as full item entries */
export function getStationUpgrades(stationName: string): ValheimItem[] {
  const upgradeIds = STATION_UPGRADES[stationName];
  if (!upgradeIds) return [];
  return upgradeIds
    .map((id) => VALHEIM_ITEMS.find((i) => i.id === id))
    .filter((i): i is ValheimItem => i != null);
}

/** Where the currently-loaded VALHEIM_ITEMS came from. */
export type DataSource = "bundled" | "cache" | "remote";

interface ValheimDataState {
  /** Monotonic counter — components subscribe via useValheimDataStore((s) => s.dataVersion)
   *  to re-render after a hot-swap from the MegaWorker. Bumped by applyRemoteData. */
  dataVersion: number;
  /** Origin of the dataset currently mounted in VALHEIM_ITEMS. */
  dataSource: DataSource;
  /** Remote-data version string from the Worker (YYYY-MM-DD-NNN), empty if bundled. */
  dataVersionLabel: string;
  /** Replace the bundled dataset with a remote payload and bump dataVersion so
   *  subscribers re-render. Used by lib/valheimDataLoader.ts on launch + poll. */
  applyRemoteData: (items: ValheimItem[], version: string, source?: DataSource) => void;
  /** Swap in a fetched meta (facets, rollup rules, factory tables). Ignored —
   *  returns false — when its schema is newer than this build understands. */
  applyRemoteMeta: (meta: unknown, version: string) => boolean;
  metaVersionLabel: string;
  query: string;
  activeTypes: string[];
  activeSubcategories: string[];
  activeBiomes: string[];
  activeStations: string[];
  activeFactories: string[];
  activeVendors: string[];
  onlyContainers: boolean;
  onlyTameable: boolean;
  /** Show the entries only a dev command can produce, instead of hiding them. */
  onlyDevItems: boolean;
  /** With Creature ticked: list what the matching creatures drop, not the creatures. */
  creatureDropsMode: boolean;
  activeFacets: Record<string, string[]>; // facet id → selected values (facets come from the live meta)
  activeFactions: string[];
  activeDealsDamage: string[];
  activeWeakTo: string[];
  sortBy: SortOption;
  selectedItem: ValheimItem | null;
  selectedStation: string | null;
  selectedFactory: string | null;
  selectedVendor: string | null;
  // View mode
  viewMode: ViewMode;
  tableSortKey: TableSortKey;
  tableSortDir: TableSortDir;
  setQuery: (q: string) => void;
  // Set single value (for detail view navigation)
  setActiveType: (t: string) => void;
  setActiveSubcategory: (s: string) => void;
  setActiveBiome: (b: string) => void;
  setActiveStation: (s: string) => void;
  setActiveFactory: (f: string) => void;
  setActiveVendor: (v: string) => void;
  // Toggle in/out of array (for sidebar checkboxes)
  toggleType: (t: string) => void;
  toggleSubcategory: (s: string) => void;
  toggleBiome: (b: string) => void;
  toggleStation: (s: string) => void;
  toggleFactory: (f: string) => void;
  toggleVendor: (v: string) => void;
  setOnlyTameable: (v: boolean) => void;
  setOnlyContainers: (v: boolean) => void;
  toggleOnlyContainers: () => void;
  toggleFacet: (facetId: string, value: string) => void;
  toggleOnlyTameable: () => void;
  setOnlyDevItems: (v: boolean) => void;
  setCreatureDropsMode: (v: boolean) => void;
  toggleFaction: (f: string) => void;
  toggleDealsDamage: (d: string) => void;
  toggleWeakTo: (d: string) => void;
  setSortBy: (s: SortOption) => void;
  setSelectedItem: (item: ValheimItem | null) => void;
  setSelectedStation: (station: string | null) => void;
  setSelectedFactory: (factory: string | null) => void;
  setSelectedVendor: (vendor: string | null) => void;
  // Browser-style nav history for detail-view chains. Each entry is the
  // selection snapshot you'd return to when pressing Back. `pushSelection`
  // captures the current snapshot before applying the new one.
  navHistory: NavSnapshot[];
  pushSelection: (next: NavSnapshot) => void;
  popSelection: () => NavSnapshot | null;
  clearNavHistory: () => void;
  setViewMode: (mode: ViewMode) => void;
  setTableSort: (key: TableSortKey) => void;
  // Station materials mode: false = show items, "craft" = craft materials, "build" = build materials
  stationMaterialsMode: false | "craft" | "build";
  setStationMaterialsMode: (mode: false | "craft" | "build") => void;
  // Item materials mode: false = show items, "materials" = aggregated raw mats
  // for all currently-filtered craftable items (Weapons / Armour / Food /
  // Potions / Tools / Ammo / BuildPieces). Same UX as the old build-piece-only
  // toggle, just applied to any craftable scope.
  itemMaterialsMode: false | "materials";
  setItemMaterialsMode: (mode: false | "materials") => void;
  // Return path — when set, the Back button on item/station/vendor detail
  // navigates to this route instead of clearing selection in place.
  // Set by cross-page links (e.g. PlayerData inventory click → item detail).
  returnPath: string | null;
  setReturnPath: (path: string | null) => void;
  // Cart
  cartItems: CartEntry[];
  cartOpen: boolean;
  /** Adds one craft's worth at level 1 unless told otherwise. */
  addToCart: (id: string, targetLevel?: number) => void;
  /** 0 or less removes the entry. */
  setCartQuantity: (id: string, quantity: number) => void;
  removeFromCart: (id: string) => void;
  updateCartLevel: (id: string, targetLevel: number) => void;
  clearCart: () => void;
  setCartOpen: (open: boolean) => void;
}

export interface CartEntry {
  id: string;
  targetLevel: number; // past maxQuality = refined at the Forge of Potential
  quantity: number;    // items wanted, not crafts (one arrow craft makes 20)
}

export interface NavSnapshot {
  item: ValheimItem | null;
  station: string | null;
  factory: string | null;
  vendor: string | null;
}

const savedViewMode = (typeof localStorage !== "undefined" ? localStorage.getItem("valheim-view-mode") : null) as ViewMode | null;

export const useValheimDataStore = create<ValheimDataState>((set, get) => ({
  dataVersion: 0,
  dataSource: "bundled",
  dataVersionLabel: "",
  applyRemoteData: (items, version, source = "remote") => {
    replaceValheimItems(items);
    set((s) => ({
      dataVersion: s.dataVersion + 1,
      dataSource: source,
      dataVersionLabel: version,
    }));
  },
  metaVersionLabel: "",
  applyRemoteMeta: (meta, version) => {
    if (!replaceValheimMeta(meta)) return false;
    loadProcessingStations(getValheimMeta());
    // Drop selections for facets the new meta no longer defines.
    const known = new Set(getValheimMeta().facets.map((f) => f.id));
    set((s) => ({
      dataVersion: s.dataVersion + 1,
      metaVersionLabel: version,
      activeFacets: Object.fromEntries(Object.entries(s.activeFacets).filter(([id]) => known.has(id))),
    }));
    return true;
  },
  query: "",
  activeTypes: [],
  activeSubcategories: [],
  activeBiomes: [],
  activeStations: [],
  activeFactories: [],
  activeVendors: [],
  onlyContainers: false,
  onlyTameable: false,
  onlyDevItems: false,
  creatureDropsMode: false,
  activeFacets: {},
  activeFactions: [],
  activeDealsDamage: [],
  activeWeakTo: [],
  sortBy: "name-asc",
  selectedItem: null,
  selectedStation: null,
  selectedFactory: null,
  selectedVendor: null,
  viewMode: savedViewMode === "table" ? "table" : "grid",
  tableSortKey: "name",
  tableSortDir: "asc",
  stationMaterialsMode: false,
  setStationMaterialsMode: (on) => set((s) => ({
    stationMaterialsMode: on,
    itemMaterialsMode: on ? false : s.itemMaterialsMode,
  })),
  itemMaterialsMode: false,
  setItemMaterialsMode: (on) => set((s) => ({
    itemMaterialsMode: on,
    // Toggling on item-mats forces off station-mats so the two views never
    // fight for precedence in the render switch.
    stationMaterialsMode: on ? false : s.stationMaterialsMode,
  })),
  returnPath: null,
  setReturnPath: (returnPath) => set({ returnPath }),
  cartItems: [],
  cartOpen: false,
  setQuery: (query) => set({ query }),
  // Set single value (for detail view navigation)
  setActiveType: (t) => set((s) => ({
    activeTypes: t ? [t] : [],
    creatureDropsMode: false,
    activeSubcategories: [],
    itemMaterialsMode: t && CRAFTABLE_TYPES.includes(t) ? s.itemMaterialsMode : false,
  })),
  setActiveSubcategory: (s) => set({ activeSubcategories: s ? [s] : [] }),
  setActiveBiome: (b) => set({ activeBiomes: b ? [b] : [] }),
  setActiveStation: (s) => set({ activeStations: s ? [s] : [] }),
  setActiveFactory: (f) => set({ activeFactories: f ? [f] : [] }),
  setActiveVendor: (v) => set({ activeVendors: v ? [v] : [] }),
  // Toggle in/out of array (for sidebar checkboxes)
  toggleType: (t) => set((s) => {
    const nextTypes = s.activeTypes.includes(t) ? s.activeTypes.filter(x => x !== t) : [...s.activeTypes, t];
    const stillCraftable = nextTypes.some((x) => CRAFTABLE_TYPES.includes(x));
    return {
      activeTypes: nextTypes,
      creatureDropsMode: nextTypes.includes("Creature") && s.creatureDropsMode,
      activeSubcategories: [],
      itemMaterialsMode: stillCraftable ? s.itemMaterialsMode : false,
    };
  }),
  toggleSubcategory: (sub) => set((s) => ({
    activeSubcategories: s.activeSubcategories.includes(sub) ? s.activeSubcategories.filter(x => x !== sub) : [...s.activeSubcategories, sub],
  })),
  toggleBiome: (b) => set((s) => ({
    activeBiomes: s.activeBiomes.includes(b) ? s.activeBiomes.filter(x => x !== b) : [...s.activeBiomes, b],
  })),
  toggleStation: (st) => set((s) => {
    const next = s.activeStations.includes(st) ? s.activeStations.filter(x => x !== st) : [...s.activeStations, st];
    return { activeStations: next, stationMaterialsMode: next.length === 0 ? false : s.stationMaterialsMode };
  }),
  toggleFactory: (f) => set((s) => ({
    activeFactories: s.activeFactories.includes(f) ? s.activeFactories.filter(x => x !== f) : [...s.activeFactories, f],
  })),
  toggleVendor: (v) => set((s) => ({
    activeVendors: s.activeVendors.includes(v) ? s.activeVendors.filter(x => x !== v) : [...s.activeVendors, v],
  })),
  setOnlyTameable: (v) => set({ onlyTameable: v }),
  toggleOnlyTameable: () => set((s) => ({ onlyTameable: !s.onlyTameable })),
  setOnlyDevItems: (onlyDevItems) => set({ onlyDevItems }),
  setCreatureDropsMode: (creatureDropsMode) => set({ creatureDropsMode }),
  setOnlyContainers: (v) => set({ onlyContainers: v }),
  toggleOnlyContainers: () => set((s) => ({ onlyContainers: !s.onlyContainers })),
  toggleFacet: (facetId, value) => set((s) => {
    const cur = s.activeFacets[facetId] || [];
    const next = cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value];
    const activeFacets = { ...s.activeFacets };
    if (next.length > 0) activeFacets[facetId] = next; else delete activeFacets[facetId];
    return { activeFacets };
  }),
  toggleFaction: (f) => set((s) => ({
    activeFactions: s.activeFactions.includes(f) ? s.activeFactions.filter((x) => x !== f) : [...s.activeFactions, f],
  })),
  toggleDealsDamage: (d) => set((s) => ({
    activeDealsDamage: s.activeDealsDamage.includes(d) ? s.activeDealsDamage.filter((x) => x !== d) : [...s.activeDealsDamage, d],
  })),
  toggleWeakTo: (d) => set((s) => ({
    activeWeakTo: s.activeWeakTo.includes(d) ? s.activeWeakTo.filter((x) => x !== d) : [...s.activeWeakTo, d],
  })),
  setSortBy: (sortBy) => set({ sortBy }),
  setSelectedItem: (selectedItem) => set({ selectedItem }),
  setSelectedStation: (selectedStation) => set({ selectedStation }),
  setSelectedFactory: (selectedFactory) => set({ selectedFactory }),
  setSelectedVendor: (selectedVendor) => set({ selectedVendor }),
  navHistory: [],
  pushSelection: (next) =>
    set((s) => ({
      navHistory: [
        ...s.navHistory,
        {
          item: s.selectedItem,
          station: s.selectedStation,
          factory: s.selectedFactory,
          vendor: s.selectedVendor,
        },
      ],
      selectedItem: next.item,
      selectedStation: next.station,
      selectedFactory: next.factory,
      selectedVendor: next.vendor,
    })),
  popSelection: (): NavSnapshot | null => {
    const s = get();
    if (s.navHistory.length === 0) return null;
    const prev = s.navHistory[s.navHistory.length - 1];
    set({
      navHistory: s.navHistory.slice(0, -1),
      selectedItem: prev.item,
      selectedStation: prev.station,
      selectedFactory: prev.factory,
      selectedVendor: prev.vendor,
    });
    return prev;
  },
  clearNavHistory: () => set({ navHistory: [] }),
  setViewMode: (viewMode) => {
    localStorage.setItem("valheim-view-mode", viewMode);
    set({ viewMode });
  },
  setTableSort: (key) =>
    set((s) => ({
      tableSortKey: key,
      tableSortDir: s.tableSortKey === key && s.tableSortDir === "asc" ? "desc" : "asc",
    })),
  addToCart: (id, targetLevel = 1) =>
    set((s) => {
      const item = getItemById(id);
      if (!item || s.cartItems.some((c) => c.id === id)) return s;
      return { cartItems: [...s.cartItems, { id, targetLevel, quantity: cartStep(item) }] };
    }),
  setCartQuantity: (id, quantity) =>
    set((s) => ({
      cartItems: quantity > 0
        ? s.cartItems.map((c) => (c.id === id ? { ...c, quantity } : c))
        : s.cartItems.filter((c) => c.id !== id),
    })),
  removeFromCart: (id) =>
    set((s) => ({ cartItems: s.cartItems.filter((c) => c.id !== id) })),
  updateCartLevel: (id, targetLevel) =>
    set((s) => ({
      cartItems: s.cartItems.map((c) => (c.id === id ? { ...c, targetLevel } : c)),
    })),
  clearCart: () => set({ cartItems: [] }),
  setCartOpen: (cartOpen) => set({ cartOpen }),
}));

function sortItems(items: ValheimItem[], sortBy: SortOption): ValheimItem[] {
  const sorted = [...items];
  switch (sortBy) {
    case "name-asc":
      return sorted.sort((a, b) => a.name.localeCompare(b.name));
    case "name-desc":
      return sorted.sort((a, b) => b.name.localeCompare(a.name));
    case "tier-asc":
      return sorted.sort((a, b) => {
        const ta = Math.min(...(a.biomes.length ? a.biomes.map((b) => BIOME_TIER[b] ?? NO_BIOME_TIER) : [NO_BIOME_TIER]));
        const tb = Math.min(...(b.biomes.length ? b.biomes.map((b) => BIOME_TIER[b] ?? NO_BIOME_TIER) : [NO_BIOME_TIER]));
        return ta !== tb ? ta - tb : a.name.localeCompare(b.name);
      });
    case "tier-desc":
      return sorted.sort((a, b) => {
        const ta = Math.min(...(a.biomes.length ? a.biomes.map((b) => BIOME_TIER[b] ?? NO_BIOME_TIER) : [NO_BIOME_TIER]));
        const tb = Math.min(...(b.biomes.length ? b.biomes.map((b) => BIOME_TIER[b] ?? NO_BIOME_TIER) : [NO_BIOME_TIER]));
        return ta !== tb ? tb - ta : a.name.localeCompare(b.name);
      });
    case "biome-grouped":
      return sorted.sort((a, b) => {
        const ta = Math.min(...(a.biomes.length ? a.biomes.map((b) => BIOME_TIER[b] ?? NO_BIOME_TIER) : [NO_BIOME_TIER]));
        const tb = Math.min(...(b.biomes.length ? b.biomes.map((b) => BIOME_TIER[b] ?? NO_BIOME_TIER) : [NO_BIOME_TIER]));
        return ta !== tb ? ta - tb : a.name.localeCompare(b.name);
      });
  }
}

export function getFilteredItems(
  query: string,
  activeTypes: string[],
  activeBiomes: string[] = [],
  activeStations: string[] = [],
  activeVendors: string[] = [],
  sortBy: SortOption = "name-asc",
  activeSubcategories: string[] = [],
  activeFactories: string[] = [],
  onlyTameable: boolean = false,
  activeFactions: string[] = [],
  activeDealsDamage: string[] = [],
  activeWeakTo: string[] = [],
  onlyContainers: boolean = false,
  activeFacets: Record<string, string[]> = {},
  onlyDevItems: boolean = useValheimDataStore.getState().onlyDevItems
): ValheimItem[] {
  // Dev-command-only entries never mix with the real ones: hidden, or on their own.
  let items = VALHEIM_ITEMS.filter((i) => !!i.devOnly === onlyDevItems);
  // Live-meta facets (Class, Used For, Activity...): any selected value within
  // a facet, every facet with a selection.
  for (const f of getValheimMeta().facets) {
    const sel = activeFacets[f.id];
    if (!sel || sel.length === 0) continue;
    items = items.filter((i) => facetValuesOf(i, f.field).some((v) => sel.includes(v)));
  }
  if (onlyTameable) {
    items = items.filter((i) => i.tameable === true);
  }
  // Anything that holds items — chests and barrels, the cart, every boat, and the
  // world's loot chests. Capacity only exists once the data has been regenerated
  // from a dump that carries container sizes, so this filter is simply empty
  // until then rather than wrong.
  if (onlyContainers) {
    items = items.filter((i) => typeof i.storageSlots === "number" && i.storageSlots > 0);
  }
  if (activeFactions.length > 0) {
    items = items.filter((i) => i.faction && activeFactions.includes(i.faction));
  }
  if (activeDealsDamage.length > 0) {
    items = items.filter((i) => i.dealsDamage && activeDealsDamage.every((d) => i.dealsDamage!.includes(d)));
  }
  if (activeWeakTo.length > 0) {
    items = items.filter((i) => i.weakTo && activeWeakTo.every((d) => i.weakTo!.includes(d)));
  }
  if (activeTypes.length > 0) {
    // An item matches its own type or any Item Type it ALSO belongs to
    // (typeAlso): raw meat / Barley / berries under Food, seeds under Plantable.
    items = items.filter((i) =>
      activeTypes.includes(i.type) || typeAlsoOf(i).some((t) => activeTypes.includes(t))
    );
  }
  if (activeSubcategories.length > 0) {
    items = items.filter((i) => activeSubcategories.includes(i.subcategory));
  }
  if (activeBiomes.length > 0) {
    items = items.filter((i) => i.biomes.some(b => activeBiomes.includes(b)));
  }
  if (activeStations.length > 0) {
    // Iron Cooking Station is a superset of Cooking Station — anything grilled on
    // the basic rack also grills on the iron one, so include both when Iron is selected.
    const stationMatch = activeStations.includes("Iron Cooking Station")
      ? new Set([...activeStations, "Cooking Station"])
      : new Set(activeStations);
    items = items.filter((i) => i.station != null && stationMatch.has(i.station));
  }
  if (activeFactories.length > 0) {
    const factoryIds = new Set<string>();
    for (const f of activeFactories) {
      for (const id of getProcessingStationItemIds(f)) factoryIds.add(id);
    }
    items = items.filter((i) => factoryIds.has(i.id));
  }
  if (activeVendors.length > 0) {
    const vendorIds = new Set<string>();
    for (const v of activeVendors) {
      for (const id of getVendorItemIds(v)) vendorIds.add(id);
    }
    items = items.filter((i) => vendorIds.has(i.id));
  }
  if (query) {
    const q = query.toLowerCase();
    items = items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.id.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        i.subcategory.toLowerCase().includes(q) ||
        i.biomes.some((b) => b.toLowerCase().includes(q)) ||
        i.source.some((s) => s.toLowerCase().includes(q))
    );
  }
  return sortItems(items, sortBy);
}

/** Dev-only entries stay out of cross-links, except on a dev-only entry's own page. */
function linkable(fromId: string): (i: ValheimItem) => boolean {
  const fromDev = !!getItemById(fromId)?.devOnly;
  return (i) => fromDev || !i.devOnly;
}

/** What the matching creatures drop, with each drop's sources ("Boar 50%").
 *  Creature filters pick the creatures; facets narrow the drops; the search
 *  matches either side, so "boar" and "leather" both work. */
export function getCreatureDrops(
  query: string,
  creatures: ValheimItem[],
  activeFacets: Record<string, string[]>,
  sortBy: SortOption,
): { items: ValheimItem[]; sources: Map<string, string[]> } {
  const facets = getValheimMeta().facets.filter((f) => activeFacets[f.id]?.length);
  const q = query.trim().toLowerCase();
  const matches = (i: ValheimItem) => i.name.toLowerCase().includes(q) || i.id.toLowerCase().includes(q);
  const found = new Map<string, ValheimItem>();
  const sources = new Map<string, string[]>();
  for (const creature of creatures) {
    const creatureMatches = !q || matches(creature);
    for (const drop of creature.drops) {
      const item = getItemById(drop.id);
      // A few "drops" are more creatures (an Oozer splits into Blobs).
      if (!item || item.type === "Creature" || (item.devOnly && !creature.devOnly)) continue;
      if (!creatureMatches && !matches(item)) continue;
      if (!facets.every((f) => facetValuesOf(item, f.field).some((v) => activeFacets[f.id].includes(v)))) continue;
      found.set(item.id, item);
      const label = drop.chance < 1 ? `${creature.name} ${+(drop.chance * 100).toFixed(1)}%` : creature.name;
      const list = sources.get(item.id);
      if (list) list.push(label);
      else sources.set(item.id, [label]);
    }
  }
  return { items: sortItems([...found.values()], sortBy), sources };
}

export function getUsedIn(itemId: string): ValheimItem[] {
  return VALHEIM_ITEMS.filter(linkable(itemId)).filter((item) =>
    item.recipe?.some((r) => r.id === itemId)
  );
}

export function getDroppedBy(itemId: string): ValheimItem[] {
  return VALHEIM_ITEMS.filter(linkable(itemId)).filter((item) =>
    item.drops?.some((d) => d.id === itemId)
  );
}

// ── Precomputed "dropped by" index for O(1) lookups in table view ──
const _droppedByIndex = new Map<string, string[]>();
for (const item of VALHEIM_ITEMS) {
  if (item.devOnly) continue;
  for (const drop of item.drops || []) {
    const arr = _droppedByIndex.get(drop.id);
    if (arr) arr.push(item.name);
    else _droppedByIndex.set(drop.id, [item.name]);
  }
}

/** Returns a short "From" label for the table column — station, vendor, creature, or source */
export function getItemSource(item: ValheimItem): string {
  // Crafting station takes priority for craftable items
  if (item.station) return item.station;
  // Processing station (e.g. Smelter, Fermenter)
  const ps = getProcessingStationForOutput(item.id);
  if (ps) return ps.station.name;
  // Vendor
  const vendor = getVendorForItem(item.id);
  if (vendor) return vendor.vendor.name;
  // Creature drops
  const creatures = _droppedByIndex.get(item.id);
  if (creatures?.length) return creatures.length <= 2 ? creatures.join(", ") : `${creatures[0]} +${creatures.length - 1}`;
  // World sources (trees, rocks, chests, pickups)
  if (item.worldSources?.length) return item.worldSources[0].source + (item.worldSources.length > 1 ? ` +${item.worldSources.length - 1}` : "");
  // Fallback to source array
  if (item.source?.length) return item.source.join(", ");
  return "";
}

export function getItemById(id: string): ValheimItem | undefined {
  return VALHEIM_ITEMS.find((i) => i.id === id);
}

export function getWikiUrl(item: ValheimItem): string {
  return item.wikiUrl || "";
}

export function getRelatedItems(item: ValheimItem): ValheimItem[] {
  if (!item.wikiGroup) return [];
  return VALHEIM_ITEMS.filter(linkable(item.id)).filter(
    (i) => i.wikiGroup === item.wikiGroup && i.id !== item.id
  );
}

/** Item Types an item ALSO belongs to beyond its own `type`, from the data
 *  (`typeAlso`, written by convert-dump.cjs): raw meat, Barley and edible
 *  berries also count as Food; seeds and crops also count as Plantable. Falls
 *  back to the old eatable / plantable flags for an older dataset. */
export function typeAlsoOf(i: ValheimItem): string[] {
  if (i.typeAlso) return i.typeAlso;
  const also: string[] = [];
  if (i.eatable === true && i.type !== "Food") also.push("Food");
  if (i.plantable === true && i.type !== "Plantable") also.push("Plantable");
  return also;
}

export function getTypeCounts(
  query: string,
  activeBiomes: string[] = [],
  activeStations: string[] = []
): Record<string, number> {
  const base = getFilteredItems(query, [], activeBiomes, activeStations);
  const counts: Record<string, number> = {};
  for (const item of base) {
    counts[item.type] = (counts[item.type] || 0) + 1;
    // An item also counts under each extra Item Type it belongs to (typeAlso),
    // so the totals match what the filter shows.
    for (const t of typeAlsoOf(item)) {
      if (t !== item.type) counts[t] = (counts[t] || 0) + 1;
    }
  }
  return counts;
}

export function getBiomeCounts(
  query: string,
  activeTypes: string[] = [],
  activeStations: string[] = []
): Record<string, number> {
  const base = getFilteredItems(query, activeTypes, [], activeStations);
  const counts: Record<string, number> = {};
  for (const item of base) {
    for (const b of item.biomes) {
      counts[b] = (counts[b] || 0) + 1;
    }
  }
  return counts;
}

export function getStationCounts(
  query: string,
  activeTypes: string[] = [],
  activeBiomes: string[] = []
): Record<string, number> {
  const base = getFilteredItems(query, activeTypes, activeBiomes);
  const counts: Record<string, number> = {};
  for (const item of base) {
    if (item.station) counts[item.station] = (counts[item.station] || 0) + 1;
  }
  return counts;
}

export function getVendorCounts(
  query: string,
  activeTypes: string[] = [],
  activeBiomes: string[] = [],
  activeStations: string[] = []
): Record<string, number> {
  const base = getFilteredItems(query, activeTypes, activeBiomes, activeStations);
  const baseIds = new Set(base.map((i) => i.id));
  const counts: Record<string, number> = {};
  for (const [name, vendor] of Object.entries(VENDORS)) {
    let count = 0;
    for (const s of vendor.sells) if (baseIds.has(s.id)) count++;
    counts[name] = count;
  }
  return counts;
}

export function getFactoryCounts(
  query: string,
  activeTypes: string[] = [],
  activeBiomes: string[] = [],
  activeStations: string[] = []
): Record<string, number> {
  const base = getFilteredItems(query, activeTypes, activeBiomes, activeStations);
  const baseIds = new Set(base.map((i) => i.id));
  const counts: Record<string, number> = {};
  for (const [name, ps] of Object.entries(PROCESSING_STATIONS)) {
    const seen = new Set<string>();
    if (ps.fuels) for (const f of ps.fuels) if (baseIds.has(f.id)) seen.add(f.id);
    for (const c of ps.conversions) {
      if (baseIds.has(c.inputId)) seen.add(c.inputId);
      if (baseIds.has(c.outputId)) seen.add(c.outputId);
    }
    counts[name] = seen.size;
  }
  return counts;
}

export function getSubcategoryCounts(
  query: string,
  activeTypes: string[],
  activeBiomes: string[] = [],
  activeStations: string[] = []
): Record<string, number> {
  if (activeTypes.length === 0) return {};
  const base = getFilteredItems(query, activeTypes, activeBiomes, activeStations);
  const counts: Record<string, number> = {};
  for (const item of base) {
    if (item.subcategory) counts[item.subcategory] = (counts[item.subcategory] || 0) + 1;
  }
  return counts;
}

/** The facets the live meta defines (Class, Used For, Activity...). */
export function getFacets(): Facet[] {
  return getValheimMeta().facets;
}

/** Per-facet value counts within the current type/biome/station scope. */
export function getFacetCounts(
  query: string,
  activeTypes: string[],
  activeBiomes: string[],
  activeStations: string[],
): Record<string, Record<string, number>> {
  const base = getFilteredItems(query, activeTypes, activeBiomes, activeStations);
  const out: Record<string, Record<string, number>> = {};
  for (const f of getValheimMeta().facets) {
    const counts: Record<string, number> = {};
    for (const item of base) for (const v of facetValuesOf(item, f.field)) counts[v] = (counts[v] || 0) + 1;
    out[f.id] = counts;
  }
  return out;
}

/** Tags switched on through a facet over the `tags` field — these let tagged
 *  items (baits) back into the materials rollups. */
export function activeFacetTags(activeFacets: Record<string, string[]>): string[] {
  const tags: string[] = [];
  for (const f of getValheimMeta().facets) {
    if (f.field === "tags") tags.push(...(activeFacets[f.id] || []));
  }
  return tags;
}

// ── Cart material aggregation ────────────────────────────────
export interface CartMaterial {
  id: string;
  name: string;
  amount: number;
  idol?: boolean; // Forge of Potential Idol: a gamble, and the count assumes every attempt lands
}

/** Creatures and world objects are looked up, not made or gathered. */
export function isCartable(item: ValheimItem): boolean {
  return item.type !== "Creature" && item.type !== "WorldObject";
}

/** How many one craft makes; the cart counts up in these. */
export function cartStep(item: ValheimItem): number {
  return item.recipe.length > 0 ? item.craftAmount || 1 : 1;
}

/** The game has no level cap at the Forge of Potential; this only bounds the box. */
const MAX_REFINED_LEVEL = 99;

/** Highest level the cart offers. The Forge only lists items that upgrade at all. */
export function cartMaxLevel(item: ValheimItem): number {
  if (item.maxQuality > 1 && item.refinement) return MAX_REFINED_LEVEL;
  return item.upgradeCosts.length > 0 ? item.maxQuality : 1;
}

/** Forge of Potential attempts needed to reach `level`, if every one succeeds. */
export function refineSteps(item: ValheimItem, level: number): number {
  return item.refinement && item.maxQuality > 1 ? Math.max(0, level - item.maxQuality) : 0;
}

/** What one level-1 copy costs for the cart: the recipe, or for upgrade-only
 *  gear (no base craft: a Nord Sword is cast at the Frost Foundry) the Cast's
 *  own recipe. null = gathered/bought as itself. */
function cartBaseCost(item: ValheimItem): { id: string; name: string; amount: number }[] | null {
  if (item.recipe.length > 0) return item.recipe;
  if (!item.upgradeStation || !item.producedBy) return null;
  const out: { id: string; name: string; amount: number }[] = [];
  for (const inp of item.producedBy.inputs) {
    const cast = getItemById(inp.id);
    if (cast && cast.recipe.length > 0) {
      for (const r of cast.recipe) out.push({ id: r.id, name: r.name, amount: r.amount * inp.amount });
    } else {
      out.push(inp);
    }
  }
  return out;
}

/** Everything the cart needs, scaled by quantity. Levels up to the station's max
 *  cost upgrade materials; every level past it costs one Idol per copy. */
export function getCartMaterials(cartItems: CartEntry[]): CartMaterial[] {
  const totals = new Map<string, CartMaterial>();
  for (const { id, targetLevel, quantity } of cartItems) {
    const item = getItemById(id);
    if (!item) continue;
    const base = cartBaseCost(item);
    if (!base) {
      // Non-craftable item — gathered/dropped/bought as itself.
      addNeed(totals, item.id, item.name, quantity);
    } else {
      const crafts = Math.ceil(quantity / cartStep(item));
      for (const ing of base) addNeed(totals, ing.id, ing.name, ing.amount * crafts);
    }
    for (const uc of item.upgradeCosts) {
      if (uc.level > targetLevel) break;
      for (const r of uc.resources) addNeed(totals, r.id, r.name, r.amount * quantity);
    }
    const idols = refineSteps(item, targetLevel) * quantity;
    if (idols > 0 && item.refinement) {
      addNeed(totals, item.refinement.id, item.refinement.name, idols);
      totals.get(item.refinement.id)!.idol = true;
    }
  }
  return [...totals.values()].sort((a, b) => a.name.localeCompare(b.name));
}
