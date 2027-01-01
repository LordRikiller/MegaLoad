/**
 * Converts valheim_data_dump.json (from MegaDataExtractor BepInEx plugin)
 * into the TypeScript data file used by MegaLoad's Valheim Data page.
 * 
 * Usage: node convert-dump.cjs
 * Output: src/data/valheim-items.ts
 */

const fs = require("fs");
const path = require("path");

// MegaDataExtractor 1.4.3+ writes to %APPDATA%\MegaLoad\. Fall back to the
// legacy workspace-root location for old dumps captured before the migration.
const APPDATA_DUMP = process.env.APPDATA
  ? path.join(process.env.APPDATA, "MegaLoad", "valheim_data_dump.json")
  : null;
const LEGACY_DUMP = path.join(__dirname, "..", "..", "valheim_data_dump.json");
const DUMP_PATH = APPDATA_DUMP && fs.existsSync(APPDATA_DUMP) ? APPDATA_DUMP : LEGACY_DUMP;
const OUTPUT_PATH = path.join(__dirname, "..", "src", "data", "valheim-items.ts");
const WIKI_MAP_PATH = path.join(__dirname, "wiki-map.json");

// Wiki map: prefab ID → [url] or [url, groupName]
const WIKI_MAP = fs.existsSync(WIKI_MAP_PATH) ? JSON.parse(fs.readFileSync(WIKI_MAP_PATH, "utf-8")) : {};

let rawText = fs.readFileSync(DUMP_PATH, "utf-8");
// Strip BOM if present (C# UTF8 encoding adds it)
if (rawText.charCodeAt(0) === 0xFEFF) rawText = rawText.substring(1);
const raw = JSON.parse(rawText);
const { items, recipes, creatureDrops, pieces, localization } = raw;

// Cut content the game never localised; named here so the dev-command filter can show it.
if (!localization.item_trophy_deer_white) localization.item_trophy_deer_white = "White Deer Trophy";

// ── Dev-command-only prefabs + Idol odds, read from the shipped bundles ──
// tools/unitypy/dump_prefab_refs.py + dump_dev_only.py walk everything the game
// really spawns, drops, sells or lets you build. "cut" = never appears without a
// dev command; "scenery" = placed in ruins but missing from every build menu.
// Re-run both after a game patch.
const readSidecar = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, f), "utf-8"));
const DEV_ONLY = readSidecar("dev-only.json");
const IDOL_ODDS = readSidecar("idol-odds.json");

// ── 1.0 Idols: refinement requirement, not a crafting cost ──────────────
// Valheim 1.0 appends the Forge of Potential refinement Idol to 271 recipes as a
// Piece.Requirement with m_upgraderResource = true (amount 1, recover false). The
// game never charges it on the normal craft; it is what the Forge consumes when you
// "Attempt Refinement". Pull those out of the resource lists BEFORE anything reads
// them (ingredients, upgrade costs, biome-tier inference, craft-material rollups)
// and remember which Idol refines which item so the entry can show it separately.
// MegaDataExtractor 1.12.0+ emits `upgraderResource`; older dumps are recognised by
// the prefab + recover:false shape every one of the 271 shares.
const IDOL_PREFAB = /^Upgrader(\d+)(Armor|Weapon)$/;
const REFINEMENT_BY_ITEM = {};
function isRefinementResource(r) {
  if (!r || !r.item) return false;
  if (r.upgraderResource === true) return true;
  return IDOL_PREFAB.test(r.item) && r.recover === false;
}
let refinementSplits = 0;
for (const r of recipes || []) {
  if (!Array.isArray(r.resources)) continue;
  const kept = [];
  for (const res of r.resources) {
    if (isRefinementResource(res)) {
      if (r.item && !REFINEMENT_BY_ITEM[r.item]) REFINEMENT_BY_ITEM[r.item] = res.item;
      refinementSplits++;
    } else kept.push(res);
  }
  r.resources = kept;
}
for (const p of pieces || []) {
  if (!Array.isArray(p.resources)) continue;
  p.resources = p.resources.filter(res => !isRefinementResource(res));
}

// ── Plantable taxonomy ─────────────────────────────────────
// Plantables are items the player places via the Cultivator (or seeds/produce
// that loop back into a Cultivator placement). The 17 sapling BuildPieces are
// re-typed to "Plantable" so they don't pollute the BuildPiece list (saplings
// inflate the build-mat rollups with seed recipes that have nothing to do with
// structures). Seeds, crops, and plantable mushrooms keep their primary type
// (Material/Food) so they stay in those category filters, but get plantable=true
// so the Plantable filter still surfaces them.

// Sapling BuildPieces — re-typed to Plantable + sub="Sapling". Read from the
// game: MegaDataExtractor 1.14.0+ writes a `plant` block on every piece that
// carries a Plant component (a hand list had missed 1.0's Kale, Seed Kale, Oat
// and Poteitr, which then counted as Building). Older dumps fall back to the
// game's naming — every Cultivator crop, tree and vine is `sapling_*` or
// `*_Sapling` — which matched the Plant component exactly when checked.
const PLANT_PIECES = new Set((raw.pieces || []).filter((p) => p.plant).map((p) => p.prefab));
const isPlantablePrefab = (prefab) => PLANT_PIECES.size > 0
  ? PLANT_PIECES.has(prefab)
  : /^sapling_|_sapling$/i.test(prefab || "");

// Seeds + plantable produce — flagged plantable=true while keeping their
// primary type for the Material/Food filters.
const PLANTABLE_FLAG = new Set([
  // Crop seeds
  "CarrotSeeds", "OnionSeeds", "TurnipSeeds",
  // Tree seeds (Acorn = oak)
  "BeechSeeds", "BirchSeeds", "Acorn", "FirCone", "PineCone",
  // Vine seeds (VineGreen = ivy)
  "VineberrySeeds", "VineGreenSeeds",
  // Plantable produce / grains
  "Carrot", "Onion", "Turnip", "Barley", "Flax",
  // Plantable mushrooms (used as their own seed)
  "MushroomJotunPuffs", "MushroomMagecap",
]);


// Foraged + farmed plants/mushrooms/berries typed Material despite the game
// dump tagging them Consumable. Matches the wiki Materials → Nature nav. See
// mapItemType + mapSubcategory for the type/subcategory overrides driven by
// this list. Cooked foods are not in here — they stay type=Food.
const FORAGED_AS_MATERIAL = new Set([
  // Gathering — wild forageable plants/mushrooms/berries
  "Mushroom", "MushroomYellow",
  // MushroomBlue is stripped via ITEM_REMOVE (console-only / cut content)
  "Blueberries", "Raspberry", "Cloudberry",
  "RoyalJelly", "Fiddleheadfern",
  "MushroomJotunPuffs", "MushroomMagecap", "MushroomSmokePuff",
  "MushroomBzerker", // Toadstool — Bog Witch vendor, ingredient for Berserkir mead
  // Farming — crops + raw produce that double as recipe ingredients
  "Honey", "Carrot", "Onion", "Vineberry",
  // Valheim 1.0 — Lingonberries (Deep North Fulings), the three new crops and
  // the Luminous Larva (Hooded Lantern fuel). Typed Consumable like the rest.
  "Lingonberry", "Kale", "Poteitr", "Oat", "GlowWorm",
  // Note: Dandelion, Thistle, Turnip, Flax, Barley already type=Material in
  // upstream dumps; included here is unnecessary but no harm.
]);

// Gathered things the game types Misc or as a weapon that recipes consume, so
// they belong on the Material filter: boss drops (Hard Antler, Majestic
// Carapace, Kindled Ribs are already Material), Kall's summoner, Hildir's
// vendor parts, and the Snowball (Ice → Snowball → Snow Lantern).
const MISC_AS_MATERIAL = new Set([
  "DragonTear", "YagluthDrop", "HatefulBlood",
  "ScytheHandle", "BarrelRings", "BarberKit",
  "Snowball",
]);
// Re-typed throwables still show under Weapon as well (typeAlso).
const THROWABLE_MATERIALS = new Set(["Snowball"]);

// ── Localization resolver ──
function loc(token) {
  if (!token) return "";
  let text = token;
  if (token.includes("$")) {
    // Valheim's Localization.Localize replaces EVERY $key inside a string, not just a
    // whole-string token. 1.0's Idols are named
    //   "$item_upgrader_tier0 $item_upgrader_armor $item_upgrader_name"  -> "Wooden Protection Idol"
    // A whole-string lookup missed, the raw token survived, and the item was dropped
    // downstream as "localisation failed" - all 16 Idols vanished from Valheim Data and
    // every 1.0 recipe listed its refinement Idol as a raw $-string. Keys are [A-Za-z0-9_].
    text = token.replace(/\$([A-Za-z0-9_]+)/g, (m, key) => (localization[key] != null ? localization[key] : m));
  }
  return stripRichText(text);
}

// ── Trinkets (Valheim 1.0) ──
// A trinket's power is NOT its equip effect: it is m_fullAdrenalineSE, fired when the
// adrenaline bar (m_maxAdrenaline) fills from combat. MegaDataExtractor 1.15.0+ dumps
// it as `adrenalineEffect` with the game's own tooltip text (numbers included). Older
// dumps fall back to the localised summary under the se_<trinket> keys, which share
// the item's token stem ($item_trinketx -> se_trinketx, typos and all).
function buildTrinket(item) {
  const se = item.adrenalineEffect || null;
  if (item.itemType !== "Trinket" && !se) return null;
  const seKey = (item.name || "").replace(/^\$item_/, "se_");
  const effectName = (se && loc(se.displayName)) || stripRichText(localization[seKey] || "");
  const description = (se && loc(se.tooltip)) || stripRichText(localization[seKey + "_description"] || "");
  let effectLines = [];
  if (se && se.tooltipText) {
    effectLines = se.tooltipText.split(/\r?\n/).map((l) => stripRichText(l).trim()).filter(Boolean);
    // GetTooltipString leads with the SE's own tooltip — already shown as description.
    if (effectLines.length && description && effectLines[0] === description) effectLines.shift();
  }
  const duration = se && se.modifiers && typeof se.modifiers.ttl === "number" ? se.modifiers.ttl : undefined;
  if (!effectName && !description && !effectLines.length) return null;
  const num = (v) => (typeof v === "number" && v > 0 ? v : undefined);
  return {
    effectName,
    description,
    effectLines,
    ...(duration ? { duration } : {}),
    ...(num(item.maxAdrenaline) ? { maxAdrenaline: item.maxAdrenaline } : {}),
    ...(num(item.blockAdrenaline) ? { blockAdrenaline: item.blockAdrenaline } : {}),
    ...(num(item.perfectBlockAdrenaline) ? { perfectBlockAdrenaline: item.perfectBlockAdrenaline } : {}),
  };
}

// Strip Unity rich text tags from names/descriptions
function stripRichText(text) {
  if (!text) return "";
  return text
    .replace(/<\/?color[^>]*>/gi, "")
    .replace(/<\/?b>/gi, "")
    .replace(/<\/?i>/gi, "")
    .replace(/<\/?size[^>]*>/gi, "")
    .trim();
}

// ── Filter out creature/NPC attacks and internal items ──

// Prefab patterns that are ALWAYS creature/NPC attacks
const CREATURE_ATTACK_PATTERNS = [
  /_attack/i, /_bite$/i, /_ram$/i, /_spit$/i, /_punch$/i, /_stomp$/i,
  /_slam$/i, /_taunt$/i, /_scream$/i, /_screech$/i, /_claws$/i, /_heal$/i,
  /_throw$/i, /_shoot$/i, /_groundslam$/i, /BiteAttack/i, /_swipe/i,
  /_combo$/i, /_melee$/i, /_aoe$/i, /_breath$/i, /_spin$/i, /_swoopattack$/i,
  /_wingspin$/i, /_rootspawn$/i,
  /^bat_/, /^bjorn_/, /^blob_/, /^boar_/, /^charred_/i,
  /^deer_/, /^draugr_/, /^drake_/, /^fenring_/i, /^ghost_/, /^goblin(?!Totem)/i,
  /^greydwarf_/, /^greyling_/, /^hatchling_/, /^leech_/, /^lox_/,
  /^neck_/, /^seeker_/, /^skeleton_/, /^stonegolem_/, /^troll_/,
  /^ulv_/, /^valkyrie_/, /^wolf_/, /^wraith_/,
  /^Dverger/i, /^asksvin_/i, /^morgen_/i, /^volture_/i,
  /^fader_/i, /^eikthyr_/i, /^bonemass_/i, /^dragon_/i,
  /^gdking_/i, /^gd_king_/i, /^seekerqueen_/i, /^goblinking/i, /^chicken_/i,
  /^serpent_/i, /^deathsquito_/i, /^imp_/i, /^stone_golem_/i,
  /^fallenvalkyrie_/i, /^fallen_valkyrie/i, /^tick_/i, /^gjall_/i, /^surtling_/i,
  /^babyseeker/i, /^unbjorn/i, /^hildingfall/i, /^geirrhafa/i,
  /^frostresist_ragdoll/i, /^tentaroot/i, /^dvergr_/i,
  /^blobtar_/i, /^abomination_/i, /^thungur/i,
  /^BonemawSerpent_/i, /^SeekerBrute_/i, /^TrainingDummy/i,

  // ─── Valheim 1.0 / Deep North ───
  // Boss "aspect" summons and the Frozen King's attack set. These are attack
  // definitions, not items, but they carry real display names ("dragon breath",
  // "Fader Roar") so the name-based internal check never caught them.
  /^aspect_/i, /^FrozenKing_/i,
  // Deep North creature attacks.
  /^Barka_/i, /^moose_/i, /^spiritmoose_/i, /^trollsnow_/i, /^Frysling_/i,
  /^Writhan_/i, /^Elaking_/i, /^Seal_attack/i, /^JotunWitch_/i,
  // Jotun NPC weapons - all localise to "Club", none are obtainable.
  /^Axe1h_JotunWarrior/i, /^Axe2h_JotunWarrior/i, /^Sword2h_JotunWarrior/i,
  /^JotunWarriorSword2h/i, /^JotunWarrior_/i,
  // Jotun hair prefabs are typed as Armor and localise to "Iron plate armor".
  /^JotunHair/i,
  // The existing /^greydwarf_/ has no `i` flag, so the capitalised 1.0 variant
  // slipped past it.
  /^Greydwarf_throw/i,

  // NPC loadout duplicates. Every FW_/SP_ prefab mirrors a real item (FW_SwordBlackmetal
  // -> SwordBlackmetal) and none of them have a recipe - verified against the dump, all
  // 53 strip to an existing prefab. They are equipment handed to world NPCs, and they
  // showed up as duplicate "Black Metal Sword" / "Bronze Axe" rows.
  /^FW_/, /^SP_/,
];

// Specific prefabs to blacklist (NPC weapons, duplicates, world objects)
const BLACKLISTED_PREFABS = new Set([
  "Greydwarf_shaman_heal_frozen", // Creature attack ("heal")
  "GoblinSword",         // NPC fuling weapon
  "SwordIronFire",       // Duplicate Dyrnwyn (quest version, no recipe)
  "Charred_Melee_Dyrnwyn", // NPC creature variant
  "Charred_Melee_Fader",   // NPC creature variant
  "Charred_Melee",         // NPC creature variant
  "SledgeCheat",         // Debug cheat weapon
  "SwordCheat",          // Debug cheat weapon
  // NOT blacklisted any more (2026-09-19, tickets 20260817-190211-e99de789 + 20260912-073235-dea27a8a):
  //   StoneRock      - "Rock", the pickable pet-rock stone you carry to place the Mysterious Rock piece
  //   Tankard_dvergr - Dvergr Tankard, a Mistlands pickup (Dvergr towers/lighthouses, Infested Mine chests)
  "Mistile_kamikaze",    // Creature kamikaze attack
  "PlayerUnarmed",       // Internal bare-hands weapon
  "RottenMeat",          // Decay product — not obtainable from a biome, zero food stats

  // Deprecated/removed items — not obtainable in current game
  "Flametal",            // Old "Ancient Metal" — replaced by FlametalNew in Ashlands update
  "FlametalOre",         // Old "Glowing Metal Ore" — replaced by FlametalOreNew
  "BonemawSerpentScale", // Bonemaw Scale — not a player-obtainable item
  "TrophyForestTroll",   // Deprecated — replaced by TrophyFrostTroll

  // Debug/test/unused items
  "CapeTest",           // Cape test item — not available in game
  "ShieldKnight",       // Knight Shield UNUSED — not available in game
  "PickaxeStone",       // Stone Pickaxe — recipe exists in prefab data but disabled in-game (m_enabled=false, not surfaced by dumper)

  // Boss altar upgrade pickups — not player-usable items
  "HealthUpgrade_Bonemass",
  "HealthUpgrade_GDKing",
  "StaminaUpgrade_Greydwarf",
  "StaminaUpgrade_Troll",
  "StaminaUpgrade_Wraith",

  // Duplicate structure prefabs (player uses piece_shieldgenerator / piece_turret)
  "charred_shieldgenerator", // NPC charred variant of Shield Generator
  "fuling_turret",           // NPC fuling Ballista variant
]);

function isCreatureAttack(prefab) {
  return CREATURE_ATTACK_PATTERNS.some(pat => pat.test(prefab));
}

function isInternalItem(item) {
  const n = item.name;
  if (!n || n === "") return true;
  if (isCreatureAttack(item.prefab)) return true;
  if (BLACKLISTED_PREFABS.has(item.prefab)) return true;
  if (item.itemType === "Customization") return true;  // Hairstyles and beards
  // Items named with just the prefab (no $ token, likely internal)
  if (n === item.prefab && item.maxQuality <= 1 && item.value === 0) return true;
  return false;
}

// Filter for build pieces — skip world-spawned containers, NPC pieces, and deprecated pieces
function isWorldPiece(prefab) {
  if (/^TreasureChest_/i.test(prefab)) return true;
  // Every loot_* prefab is a world-placed container that reuses a real piece's
  // Piece component, so it inherits that piece's name and showed up as a
  // duplicate — loot_deepNorth_TimberHall and loot_deepNorth_Granary both
  // rendered as a second and third "Barrel". Broadened from loot_chest_ so new
  // ones don't have to be caught by hand.
  if (/^loot_/i.test(prefab)) return true;
  // Placeable_HardRock is NOT world geometry: it is the placed Mysterious Rock (pet rock), built for
  // 1 Rock (StoneRock) + 1 Coal - same shape as Placeable_Stone. Ticket 20260912-073235-dea27a8a.
  if (/^OLD_/i.test(prefab)) return true;               // Deprecated building pieces
  if (/^Ashlands_Arch/i.test(prefab)) return true;      // Ashlands ruin geometry (wrong name)
  if (/^Ashlands_WallBlock/i.test(prefab)) return true;  // Ashlands ruin geometry (wrong name)
  if (/^blackmarble_creep_/i.test(prefab)) return true;  // Vine-covered Dvergr ruin variants
  if (WORLD_PIECE_PREFABS.has(prefab)) return true;
  return false;
}

// Specific build pieces that exist in game data but aren't player-buildable
const WORLD_PIECE_PREFABS = new Set([
  "fire_pit_haldor",       // NPC campfire at Haldor
  "fire_pit_hildir",       // NPC campfire at Hildir
  "BogWitch_Fire_Pit",     // NPC campfire at Bog Witch
  "Candle_resin_bogwitch", // Bog Witch decoration
  "sign_notext",           // World-placed sign variant
  // A second prefab rendering as "Longship". Unlike VikingShip it has no
  // localisation token (its name is the literal string "Longship") and an empty
  // description, which is the signature of an internal prefab — the real ship is
  // VikingShip ($ship_longship), and the Drakkar is VikingShip_Ashlands.
  "Trailership",
]);

// ── Vendor-only items: these have fake recipes in the dump but can only be bought ──
// Hildir's cosmetic armor — not craftable, only purchasable from Hildir
const VENDOR_ONLY_PREFABS = new Set([
  ...Array.from({length: 10}, (_, i) => `ArmorDress${i + 1}`),
  ...Array.from({length: 10}, (_, i) => `ArmorTunic${i + 1}`),
  ...Array.from({length: 10}, (_, i) => `HelmetHat${i + 1}`),
]);

// ── Build recipe lookup: prefab -> recipe ──
const recipeMap = {};  // item prefab -> recipe object
for (const r of recipes) {
  if (VENDOR_ONLY_PREFABS.has(r.item)) continue;  // Skip vendor-only fake recipes
  recipeMap[r.item] = r;
}

// ── Upgrade-only recipes (Recipe.m_noCraftOnlyUpgrade) ──
// 1.0's Frost Foundry gear (Nord weapons and shields, the Protector / Vanguard /
// Caller armour, Spirit Caller and the other Deep North staves) keeps a Recipe at
// the Black Forge / Galdr Table, but it is flagged m_noCraftOnlyUpgrade:
// InventoryGui.UpdateRecipeList skips it in the Craft tab, so it only UPGRADES.
// The item itself is cast at the Frost Foundry from a "Cast:" item. Showing that
// recipe as a craft charged the Cast's materials twice and filed the gear under
// the forge instead of the Foundry. Ticket 20261212-114000-8bc2306d.
// MegaDataExtractor 1.16.0+ dumps the flag; older dumps fall back to the shape it
// always has: the recipe's item is a station conversion OUTPUT whose INPUT has a
// recipe of its own (the Cast). Bronze (a Forge recipe AND Scrap Bronze at the
// Smelter) fails that test, as it should: Scrap Bronze is found, not crafted.
// The 1.0.7 bundles were checked against this: 28 flagged recipes, all matched.
const DUMP_HAS_UPGRADE_FLAG = recipes.some((r) => "noCraftOnlyUpgrade" in r);
const UPGRADE_ONLY_ITEMS = new Set();
{
  const recipeItems = new Set(recipes.map((r) => r.item));
  const castRoutes = new Set();
  for (const st of raw.stations || []) {
    for (const c of st.conversions || []) {
      if (c.from && c.to && c.from !== c.to && recipeItems.has(c.from)) castRoutes.add(c.to);
    }
  }
  for (const r of recipes) {
    if (DUMP_HAS_UPGRADE_FLAG ? r.noCraftOnlyUpgrade : castRoutes.has(r.item)) UPGRADE_ONLY_ITEMS.add(r.item);
  }
}
// ── Link mead final products to their base recipes ──
// Final meads (MeadBugRepellent) have no recipe; only MeadBase* items do.
// Map each final product → its base's recipe so it shows station + ingredients.
const MEAD_BASE_MAP = {};
// Fix casing mismatches between base and final mead prefabs
const MEAD_BASE_CASING_FIX = {
  "MeadLightFoot": "MeadLightfoot",  // MeadBaseLightFoot → MeadLightfoot (lowercase f)
};
for (const r of recipes) {
  if (r.item.startsWith("MeadBase")) {
    let finalId = r.item.replace("MeadBase", "Mead");
    if (MEAD_BASE_CASING_FIX[finalId]) finalId = MEAD_BASE_CASING_FIX[finalId];
    MEAD_BASE_MAP[finalId] = r;
  } else if (r.item === "BarleyWineBase") {
    MEAD_BASE_MAP["BarleyWine"] = r;
  }
}
for (const [finalId, baseRecipe] of Object.entries(MEAD_BASE_MAP)) {
  // Vestigial Recipe_PotionHealthMinor / Recipe_PotionStaminaMinor entries
  // exist on the final meads but have no craftingStation — they shadow the
  // Mead Base → Fermenter chain and leave those meads with station="".
  // Overwrite when the existing recipe is missing a station.
  const existing = recipeMap[finalId];
  if (!existing || !existing.craftingStation) {
    recipeMap[finalId] = baseRecipe;
  }
}
// The Thungr you fight is GoblinBruteBros (4200 HP, Zil on his back, always drops the trophy).
// GoblinBrute_Hildir is an unused 800 HP stand-in, but it is the id the apps list, so it takes
// the real one's numbers. Zil "drops" from him as a creature: he has his own entry.
{
  const listed = creatureDrops.find(c => c.creature === "GoblinBrute_Hildir");
  const real = creatureDrops.find(c => c.creature === "GoblinBruteBros");
  if (listed && real) {
    Object.assign(listed, real, { creature: listed.creature, drops: real.drops.filter(d => d.prefab !== "GoblinShaman_Hildir") });
  }
}
// ── Build creature drop lookup: item prefab -> [{creature, chance, min, max}] ──
const dropLookup = {};  // item prefab -> [{creaturePrefab, creature, chance, min, max, biome?}]
// creature prefab -> game faction (e.g. "DeepNorth"), read by guessCreatureBiome.
const CREATURE_FACTION = Object.fromEntries(creatureDrops.filter(cd => cd.faction).map(cd => [cd.creature, cd.faction]));
for (const cd of creatureDrops) {
  const creatureName = loc(findCreatureName(cd.creature));
  for (const d of cd.drops) {
    if (!dropLookup[d.prefab]) dropLookup[d.prefab] = [];
    dropLookup[d.prefab].push({
      creaturePrefab: cd.creature,
      creature: creatureName || cd.creature,
      chance: d.chance,
      min: d.min,
      max: d.max,
      health: cd.health,
    });
  }
}

// ── Build item biomes from creature + world drops ──
// If creatures/world sources from multiple biomes drop this item, it belongs to multiple biomes.
function getBiomesFromDrops(prefab) {
  const itemDrops = dropLookup[prefab];
  if (!itemDrops || itemDrops.length === 0) return [];
  const biomes = new Set();
  for (const d of itemDrops) {
    // World drops have .biome set directly; creature drops use guessCreatureBiome
    if (d.biome) {
      biomes.add(d.biome);
    } else if (d.creaturePrefab) {
      const b = guessCreatureBiome(d.creaturePrefab);
      if (b) biomes.add(b);
    }
  }
  return [...biomes];
}

function findCreatureName(prefab) {
  // Names that must WIN over localisation, rather than fill in where it has no
  // answer. Only for prefabs the game deliberately gives a shared name. Declared
  // in here, not at module scope: findCreatureName runs during module setup and a
  // top-level const would still be in its temporal dead zone.
  const CREATURE_NAME_FORCE = {
    // Both of Kall Fimbulbringer's prefabs localise to "Kall Fimbulbringer", so
    // the creature list carried two identical rows with different health. The
    // base prefab is phases 1-2 (10,000 HP); _p3 is the final phase (30,000 HP).
    "FrozenKing_p3": "Kall Fimbulbringer (Final Phase)",
  };
  if (CREATURE_NAME_FORCE[prefab]) return CREATURE_NAME_FORCE[prefab];

  // Try common localization patterns
  const patterns = [
    `enemy_${prefab.toLowerCase()}`,
    `enemy_${prefab}`,
    prefab.toLowerCase(),
  ];
  for (const p of patterns) {
    if (localization[p]) return localization[p];
  }

  // Explicit overrides for prefabs that don't match localization keys
  const CREATURE_NAME_OVERRIDES = {
    "BogWitchKvastur": "Kvastur",
    "Charred_Archer_Fader": "Summoned Charred Marksman",
    "Charred_Melee_Dyrnwyn": "Lord Reto",
    "Charred_Melee_Fader": "Summoned Charred Warrior",
    "Draugr_Elite": "Draugr Elite",
    "Draugr_Ranged": "Draugr Archer",
    // Not one Dvergr prefab has a localisation key, so these names come entirely
    // from here. Distinguish them: four different mages all reading "Dvergr Mage"
    // told you nothing about which one throws fire at you.
    "Dverger": "Dvergr Rogue (Mistlands)",
    "DvergerAshlands": "Dvergr Rogue (Ashlands)",
    "DvergerDeepNorth": "Dvergr Rogue (Deep North)",  // 1.0, 1500 HP
    "Deer_White": "White Deer",
    "DvergerMage": "Dvergr Mage",
    "DvergerMageFire": "Dvergr Mage (Fire)",
    "DvergerMageIce": "Dvergr Mage (Frost)",
    "DvergerMageSupport": "Dvergr Mage (Support)",
    "Fenring_Cultist": "Cultist",
    "Fenring_Cultist_Hildir": "Geirrhafa",
    "gd_king": "The Elder",

    "GoblinArcher": "Fuling Archer",
    "GoblinBruteBros": "Zil & Thungr",
    "GoblinShaman_Hildir": "Goblin Shaman",
    "Greydwarf_Elite": "Greydwarf Brute",
    "Greydwarf_Shaman": "Greydwarf Shaman",
    "Hatchling": "Drake",
    "Hive": "The Hive",
    "TheHive": "The Hive",
    "Leech_cave": "Cave Leech",
    "SeekerBrood": "Seeker Brood",
    "Skeleton_Hildir": "Brenna",
    "Skeleton_Poison": "Rancid Remains",
    "Skeleton_NoArcher": "Skeleton",
  };
  if (CREATURE_NAME_OVERRIDES[prefab]) return CREATURE_NAME_OVERRIDES[prefab];

  // Clean up the prefab name as fallback
  return prefab
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
}

// ── Map game ItemType to our ItemType ──
function mapItemType(gameType, prefab, shared) {
  // Special cases
  if (prefab === "FishingRod") return "Tool";
  if ((prefab.startsWith("Feast") && prefab !== "Feaster") || prefab === "MeatPlatter") return "Food";

  // Mead Bases — crafted at the Mead Ketill (not raw materials despite the
  // game tagging them gameType=Material). Surface them as Potion so they sit
  // alongside their fermented siblings on the Mead Ketill / Potion filters.
  if (prefab.startsWith("MeadBase")) return "Potion";

  // Fireworks rockets — decorative novelty items (Hildir vendor), not raw mats.
  if (prefab.startsWith("FireworksRocket")) return "Misc";

  // Bukeperries — game dump tags as Consumable, but it gives no Health/Stamina
  // buff. It's a debuff-clearing collectable you forage off Greydwarf/Fuling
  // shamans, sitting better next to other dropped materials than under Food.
  if (prefab === "Pukeberries") return "Material";

  // Boss summoners — game dump tags Misc, but per wiki Materials → Bosses →
  // Summoning all of these are Materials (they're also crafting ingredients:
  // AncientSeed → Heart of the Forest trinket; DragonEgg → Wolf Armor;
  // GoblinTotem → Fuling cape, etc.). WitheredBone + BellFragment already
  // land here via dump gameType; force the rest to match.
  if (prefab === "AncientSeed" || prefab === "DragonEgg" || prefab === "GoblinTotem") {
    return "Material";
  }

  // Animal husbandry eggs — game dump tags Misc, but they're recipe ingredients
  // (ChickenEgg → Sweetbread / Cooked Egg / Mushroom Omelette; VoltureEgg →
  // Roasted Crust Pie) and/or hatchable taming items (AsksvinEgg). All three
  // also give a Health/Stamina buff when eaten raw — paired with eatable=true
  // they surface under BOTH the Material filter (primary, wiki Animal
  // Husbandry) AND the Food filter.
  if (prefab === "ChickenEgg" || prefab === "VoltureEgg" || prefab === "AsksvinEgg") {
    return "Material";
  }

  // Foraged + farmed raw plants/mushrooms/berries — game dump tags them
  // Consumable (because you can eat them raw), but the wiki Materials nav
  // groups them under "Nature → Gathering / Farming". They're primarily
  // recipe ingredients used at the Cauldron / Mead Ketill / Stone Oven, with
  // direct-eat as a bonus survival option. Surface them as Material so the
  // Material biome filter rolls them up alongside Wood/Stone/Ore/etc.
  if (FORAGED_AS_MATERIAL.has(prefab)) return "Material";
  if (MISC_AS_MATERIAL.has(prefab)) return "Material";

  // Drinking items — not weapons, decorative/celebratory
  if (prefab === "Tankard" || prefab === "TankardAnniversary" || prefab === "TankardOdin" || prefab === "Tankard_dvergr") return "Misc";

  // Hildir cosmetic clothing + Midsummer Crown — appearance only, no armour stats
  if (/^ArmorDress\d+$/.test(prefab) || /^ArmorTunic\d+$/.test(prefab) ||
      /^HelmetHat\d+$/.test(prefab) || prefab === "HelmetMidsummerCrown") return "Clothing";
  
  switch (gameType) {
    case "Material": return "Material";
    case "Consumable":
      if (shared.food > 0) return "Food";
      if (shared.name && (shared.name.includes("mead") || shared.name.includes("Mead"))) return "Potion";
      const resolvedName = loc(shared.name).toLowerCase();
      if (resolvedName.includes("mead") || resolvedName.includes("potion") || resolvedName.includes("barley wine")) return "Potion";
      if (shared.food > 0 || shared.foodStamina > 0 || shared.foodEitr > 0) return "Food";
      return "Food"; // Most consumables are food
    case "OneHandedWeapon":
    case "TwoHandedWeapon":
    case "TwoHandedWeaponLeft":
    case "Bow": return "Weapon";
    case "Shield": return "Armor";
    case "Helmet":
    case "Chest":
    case "Legs":
    case "Shoulder":
    case "Utility":
    case "Trinket": return "Armor";
    case "Ammo":
    case "AmmoNonEquipable": return "Ammo";
    case "Torch": return "Tool";
    case "Tool": return "Tool";
    case "Trophy": return "Misc";
    case "Customization": return "Misc";
    case "Misc": return "Misc";
    case "Fish": return "Material"; // Fish are materials (can be cooked)
    default: return "Misc";
  }
}

// ── Subcategory overrides (prefab → subcategory) ──
const SUBCATEGORY_OVERRIDE = {
  Acorn:               "Seed",
  AncientSeed:         "Boss Caller",
  WitheredBone:        "Boss Caller",
  DragonEgg:           "Boss Caller",
  GoblinTotem:         "Boss Caller",
  DvergrKey:           "Boss Caller",
  DvergrKeyFragment:   "Boss Caller",
  Bell:                "Boss Caller",
  BellFragment:        "Boss Caller",
  HatefulBlood:        "Boss Caller",   // Malicious Blood — summons Kall
  LeatherScraps:       "Hide",          // not Ore, despite the "Scrap" in the prefab
  ChickenEgg:          "Egg",
  VoltureEgg:          "Egg",
  AsksvinEgg:          "Egg",
};

// ── Map game ItemType to subcategory ──
function mapSubcategory(gameType, prefab, shared) {
  if (SUBCATEGORY_OVERRIDE[prefab]) return SUBCATEGORY_OVERRIDE[prefab];

  // Special cases
  if (prefab === "FishingRod") return "Fishing Rod";
  // Meat Platter is NOT a feast, despite the placeable MeatPlatter piece in the
  // dump: it stacks to 10, has its own description and is baked at the Stone
  // Oven like Misthare Supreme. The nine real feasts are Feast*, stack 1.
  if (prefab.startsWith("Feast") && prefab !== "Feaster") return "Feast";

  // Mead Bases — Potion-typed but distinct from finished meads so they stay
  // separable on the detail UI ("Mead Base: Minor Health" → Mead Base, not Consumable).
  if (prefab.startsWith("MeadBase")) return "Mead Base";

  // Fireworks rockets sit in Misc with their own subcategory so they group together.
  if (prefab.startsWith("FireworksRocket")) return "Fireworks";

  // 1.0 Idols (Upgrader<tier>Armor / Upgrader<tier>Weapon) - Forge of Potential refinement
  // materials. Game-typed Material; give them their own subcategory so the 16 group together.
  if (IDOL_PREFAB.test(prefab)) return "Idol";

  // Bukeperries — typed Material per mapItemType override; keep its subcategory
  // consistent with other foraged/dropped materials so it groups with them on
  // the Material filter.
  if (prefab === "Pukeberries") return "Material";

  // Foraged + farmed Material override — keep their subcategory aligned with
  // their re-typed primary category. Mushroom-prefix entries get "Mushroom"
  // for a cleaner grouping; berries get "Berry"; rest fall back to Material.
  if (FORAGED_AS_MATERIAL.has(prefab)) {
    if (prefab.startsWith("Mushroom")) return "Mushroom";
    if (["Blueberries","Raspberry","Cloudberry","Vineberry","Lingonberry"].includes(prefab)) return "Berry";
    return "Material";
  }
  if (MISC_AS_MATERIAL.has(prefab)) return "Material";

  // Drinking items — decorative
  if (prefab === "Tankard" || prefab === "TankardAnniversary" || prefab === "TankardOdin" || prefab === "Tankard_dvergr") return "Misc";

  // Hildir cosmetic clothing + Midsummer Crown
  if (/^ArmorDress\d+$/.test(prefab) || /^ArmorTunic\d+$/.test(prefab)) return "Dress";
  if (/^HelmetHat\d+$/.test(prefab)) return "Hat";
  if (prefab === "HelmetMidsummerCrown") return "Crown";
  
  const skill = shared.skillType;
  
  switch (gameType) {
    case "OneHandedWeapon":
    case "TwoHandedWeapon":
    case "TwoHandedWeaponLeft":
      if (skill === "Swords") return "Sword";
      if (skill === "Axes") return "Axe";
      if (skill === "Clubs") return "Mace";
      if (skill === "Polearms") return "Polearm";
      if (skill === "Spears") return "Spear";
      if (skill === "Knives") return "Knife";
      if (skill === "Unarmed") return "Fist";
      if (skill === "Crossbows") return "Crossbow";
      if (skill === "ElementalMagic") return "Staff";
      if (skill === "BloodMagic") return "Staff";
      if (skill === "WoodCutting") return "Axe";
      if (skill === "Pickaxes") return "Pickaxe";
      return "Weapon";
    case "Bow": return "Bow";
    case "Shield": return "Shield";
    case "Helmet": return "Helmet";
    case "Chest": return "Chest";
    case "Legs": return "Legs";
    case "Shoulder": return "Cape";
    case "Utility": return "Utility";
    case "Trinket": return "Trinket";
    case "Ammo":
    case "AmmoNonEquipable":
      if (shared.ammoType === "$ammo_arrows" || prefab.startsWith("Arrow")) return "Arrow";
      if (shared.ammoType === "$ammo_bolts" || prefab.startsWith("Bolt")) return "Bolt";
      if (prefab.includes("Bomb") || prefab.includes("bomb")) return "Bomb";
      if (prefab.includes("Missile")) return "Missile";
      return "Ammo";
    case "Material":
      if (prefab.includes("Ore") || prefab.includes("Scrap")) return "Ore";
      if (prefab.includes("Ingot") || prefab === "Copper" || prefab === "Tin" || prefab === "Bronze" || prefab === "Iron" || prefab === "Silver" || prefab === "BlackMetal" || prefab === "FlametalNew") return "Ingot";
      if (prefab.includes("Trophy")) return "Trophy";
      if (prefab.includes("Wood") || prefab === "RoundLog" || prefab === "FineWood" || prefab === "ElderBark" || prefab === "YggdrasilWood") return "Wood";
      if (prefab.includes("Hide") || prefab.includes("Leather") || prefab.includes("Pelt") || prefab.includes("Scale")) return "Hide";
      if (prefab.includes("Seed")) return "Seed";
      if (prefab.includes("Gem") || prefab.includes("Ruby") || prefab.includes("Amber") || prefab.includes("Pearl")) return "Gem";
      return "Material";
    case "Consumable":
      if (shared.food > 0) return "Food";
      return "Consumable";
    case "Fish": return "Fish";
    case "Trophy": return "Trophy";
    case "Torch": return "Torch";
    case "Tool":
      if (skill === "Pickaxes") return "Pickaxe";
      if (skill === "WoodCutting") return "Axe";
      return "Tool";
    case "Customization": return "Customization";
    case "Misc": return "Misc";
    default: return gameType;
  }
}

// ── Compute biome from highest-tier ingredient + crafting station ──
// Each item's biome = the highest biome tier among its ingredients and station.
// For raw materials, we define their "first found" biome explicitly.
// For crafted items, we recurse into their ingredients.

const BIOME_PROGRESSION = [
  "Meadows", "Black Forest", "Ocean", "Swamp", "Mountain", "Plains", "Mistlands", "Ashlands", "Deep North",
];
const BIOME_TIER = {};
BIOME_PROGRESSION.forEach((b, i) => BIOME_TIER[b] = i);

// Crafting station → minimum biome tier to access it
const STATION_BIOME = {
  "$piece_workbench": "Meadows",
  "$piece_cauldron": "Black Forest",       // 10 Tin (BF), built at Forge
  "$piece_meadcauldron": "Black Forest",   // 4 Tin + 6 Copper (BF), built at Forge
  "$piece_preptable": "Swamp",             // 5 Iron (Swamp), built at Workbench
  "$piece_forge": "Black Forest",
  "$piece_stonecutter": "Swamp",           // 2 Iron (Swamp), built at Workbench
  "$piece_artisanstation": "Mountain",     // 2 DragonTear (Mountain), placed freely
  "$piece_blackforge": "Mistlands",
  "$piece_magetable": "Mistlands",
};

// Raw material/item → its FIRST available biome (lowest tier where you can get it)
const RAW_MATERIAL_BIOME = {
  // ─── Meadows (tier 0) ───
  "Wood": "Meadows",
  "Stone": "Meadows",
  "StoneRock": "Meadows",   // pet-rock "Rock" — earliest biome it spawns in
  "Resin": "Meadows",
  "Flint": "Meadows",
  "LeatherScraps": "Meadows",
  "DeerHide": "Meadows",
  "RawMeat": "Meadows",
  "BoarMeat": "Meadows",
  "NeckTail": "Meadows",
  "Feathers": "Meadows",
  "Dandelion": "Meadows",
  "Mushroom": "Meadows",
  "Raspberry": "Meadows",
  "Honey": "Meadows",
  "QueenBee": "Meadows",
  "Acorn": "Meadows",
  "BeechSeeds": "Meadows",
  "HardAntler": "Meadows",
  "Coal": "Meadows",
  "ChickenEgg": "Plains",
  "ChickenMeat": "Plains",
  "BarleyFlour": "Plains",        // Milled from Barley (Plains) at the Windmill — windmill conversions aren't recipes
  // Cooked meats used as recipe ingredients (tier = source creature biome)
  "CookedMeat": "Meadows",
  "CookedDeerMeat": "Meadows",
  "FishCooked": "Meadows",

  // ─── Black Forest (tier 1) ───
  "RoundLog": "Black Forest",
  "FineWood": "Black Forest",
  "Copper": "Black Forest",
  "CopperOre": "Black Forest",
  "Tin": "Black Forest",
  "TinOre": "Black Forest",
  "Bronze": "Black Forest",
  "GreydwarfEye": "Black Forest",
  "BoneFragments": "Black Forest",
  "TrollHide": "Black Forest",
  "Blueberries": "Black Forest",
  "MushroomBlue": "Black Forest",
  "Thistle": "Black Forest",
  "CarrotSeeds": "Black Forest",
  "Carrot": "Black Forest",
  "PineCone": "Black Forest",
  "FirCone": "Black Forest",
  "SurtlingCore": "Black Forest",
  "ElderBark": "Black Forest",
  "YmirRemains": "Black Forest",
  "CryptKey": "Black Forest",
  "FishingRod": "Black Forest",           // Haldor vendor (BF)
  "FishingBait": "Black Forest",          // Haldor vendor (BF)
  "BarrelRings": "Black Forest",          // Haldor vendor (BF)
  "HelmetDverger": "Black Forest",        // Haldor vendor (BF)
  "BeltStrength": "Black Forest",         // Haldor vendor (BF)
  "HelmetSweatBand": "Meadows",           // Hildir vendor (Meadows)
  "Thunderstone": "Black Forest",         // Haldor vendor (BF) — after Elder
  "AncientSeed": "Black Forest",
  "BarberKit": "Meadows",                 // Hildir vendor (Meadows)
  "FireworksRocket_White": "Meadows",     // Hildir vendor (Meadows) — after Bronze Chest
  "CandleWick": "Swamp",                  // Bog Witch vendor (Swamp) — moved in Bog Witch update
  "Ironpit": "Meadows",                   // Hildir vendor (Meadows) — also decorative in Ashlands
  // Amber, AmberPearl, Ruby, SilverNecklace, Coins moved to BIOME_OVERRIDE (multi-biome loot)
  "BirchSeeds": "Meadows",

  // ─── Ocean (tier 2) ───
  // NB: FreshSeaweed + SpiceOceans used to live here on thematic grounds. Both are
  // Bog Witch stock and are never harvested from the sea — see the Swamp block below.
  "Chitin": "Ocean",
  "SerpentMeat": "Ocean",
  "SerpentScale": "Ocean",
  "SerpentMeatCooked": "Ocean",

  // ─── Swamp (tier 3) ───
  "Iron": "Swamp",
  "IronScrap": "Swamp",
  "Guck": "Swamp",
  "Bloodbag": "Swamp",
  "TurnipSeeds": "Swamp",
  "Turnip": "Swamp",
  "Entrails": "Swamp",
  "Ooze": "Swamp",
  "Root": "Swamp",
  "WrithanRoots": "Swamp",            // Writhan spawns in the Swamp only (_SpawnList_base, 2-8 km from the centre)
  "ElderBark": "Swamp",
  // ── Bog Witch stock, ungated or gated below Swamp ──
  // The witch lives in the Swamp, so Swamp is the floor for everything she sells
  // (Rule 6). A gate only matters when its boss sits ABOVE tier 3 — the Elder is
  // Black Forest (1) and a Serpent is Ocean (2), so neither lifts these.
  // All vendor-exclusive: none of them are found in the world. Ticket 20260804-101500-3f2ab8d1.
  "BlobVial": "Swamp",                // Elder-gated — blob bomb ingredient
  "SpiceForests": "Swamp",            // Elder-gated — Woodland Herb Blend
  "SpiceOceans": "Swamp",             // Serpent-gated — Seafarer's Herbs (NOT Ocean)
  "FreshSeaweed": "Swamp",            // ungated (NOT Ocean — never harvested from the sea)
  "CuredSquirrelHamstring": "Swamp",  // ungated (NOT Mistlands — no Mistlands source)
  "PowderedDragonEgg": "Swamp",       // ungated (NOT Mountain — not looted from Drake nests)
  "PungentPebbles": "Swamp",          // ungated (NOT Ashlands)

  // ─── Mountain (tier 4) ───
  "Silver": "Mountain",
  "SilverOre": "Mountain",
  "Obsidian": "Mountain",
  "WolfMeat": "Mountain",
  "WolfPelt": "Mountain",
  "WolfFang": "Mountain",
  "WolfClaw": "Mountain",
  "DragonTear": "Mountain",
  "Crystal": "Mountain",
  "FreezeGland": "Mountain",
  "OnionSeeds": "Mountain",
  "Onion": "Mountain",
  // ── Bog Witch stock gated behind Moder ──
  // Moder is the Mountain boss (tier 4), which outranks the witch's own Swamp
  // floor (3), so the unlock biome wins. Ticket 20260804-101500-3f2ab8d1.
  "MushroomBzerker": "Mountain",   // Toadstool — vendor-only, not foraged
  "FragrantBundle": "Mountain",
  "ScytheHandle": "Mountain",
  "SpiceMountains": "Mountain",    // Mountain Peak Pepper Powder

  // ─── Plains (tier 5) ───
  "BlackMetal": "Plains",
  "BlackMetalScrap": "Plains",
  "Cloudberry": "Plains",
  "Barley": "Plains",
  "Flax": "Plains",
  "LinenThread": "Plains",
  "NeedleOld": "Plains",
  "LoxMeat": "Plains",
  "LoxPelt": "Plains",
  "LoxBone": "Plains",
  "Tar": "Plains",
  "BlobTar": "Plains",
  "GoblinTotem": "Plains",
  "SpicePlains": "Plains",   // Bog Witch — Grasslands Herbalist Harvest, after Yagluth

  // ─── Mistlands (tier 6) ───
  "Carapace": "Mistlands",
  "Eitr": "Mistlands",
  "Sap": "Mistlands",
  "YggdrasilWood": "Mistlands",
  "MushroomJotunPuffs": "Mistlands",
  "MushroomMagecap": "Mistlands",
  "BugMeat": "Mistlands",
  "CookedBugMeat": "Mistlands",
  "RoyalJelly": "Mistlands",
  "GiantBloodSack": "Mistlands",
  "MushroomSmokePuff": "Ashlands",   // Wiki: Ashlands forage, NOT Mistlands
  "Softtissue": "Mistlands",
  "Wisp": "Mistlands",
  "BlackMarble": "Mistlands",
  "JuteBlue": "Mistlands",
  "JuteGreen": "Mistlands",
  "JuteRed": "Mistlands",
  "HareMeat": "Mistlands",
  "ScaleHide": "Mistlands",
  "SpiceMistlands": "Mistlands",   // Bog Witch — Herbs of the Hidden Hills, after The Queen

  // ─── Ashlands (tier 7) ───
  // ─── Deep North (tier 9, Valheim 1.0) ───
  // Only materials with real evidence: frost-named 1.0 additions, Frigid Kiln /
  // Frost Foundry products, and anything explicitly named DeepNorth. Ambiguous new
  // items (Hook) are deliberately left unassigned rather than guessed at — a wrong
  // biome is worse than a blank one.
  "FaderEmber": "Ashlands",           // Fader is the Ashlands final boss
  // 1.0 crops + forage (Milord-confirmed 2026-10-30). The dump has no world source
  // for them; seeds carry the biome on to their saplings.
  "Kale": "Deep North",
  "Poteitr": "Deep North",
  "Oat": "Deep North",
  "Lingonberry": "Deep North",          // LingonberryBush is only in the Deep North's vegetation list
  "GlowWorm": "Deep North",             // Luminous Larva
  "KaleSeeds": "Deep North",
  "OatSeeds": "Deep North",
  "PoteitrSeeds": "Deep North",
  "OatFlour": "Deep North",             // Windmill product, no recipe to recurse through
  "CookedMooseMeat": "Deep North",
  "CookedSealBlubber": "Deep North",
  "MooseMeat": "Deep North",
  "Ice": "Deep North",
  "Frostwood": "Deep North",            // "Timberwood"
  "FirConeFrost": "Deep North",         // "Timberwood Cone"
  "FrostCore": "Deep North",
  "FrozenFuel": "Deep North",           // "Liquid Frost" — Frigid Kiln product
  "GoldOre": "Deep North",              // "Petrified Tissue"
  "Gold": "Deep North",                 // "Bloodgold"
  "SpiceDeepNorth": "Deep North",
  "BarkaBranch": "Deep North",
  "MooseHide": "Deep North",
  "MooseSinew": "Deep North",
  "SealHide": "Deep North",
  "SealBlubber": "Deep North",
  "NornThread": "Deep North",
  "HatefulBlood": "Deep North",
  "CrownJewel": "Deep North",

  "FlametalNew": "Ashlands",
  "Blackwood": "Ashlands",
  "SulfurStone": "Ashlands",
  "GemstoneBlue": "Ashlands",
  "GemstoneGreen": "Ashlands",
  "GemstoneRed": "Ashlands",
  "CharcoalResin": "Ashlands",
  "CeramicPlate": "Mistlands",  // Crafted from BlackMarble (Mistlands) at Artisan Station
  "VineberrySeeds": "Ashlands",
  "Fiddleheadfern": "Ashlands",
  "SpiceAshlands": "Ashlands",   // Bog Witch — Fiery Spice Powder, after Fader
  "AsksvinCarrionNeck": "Ashlands",
  "AsksvinCarrionPelvic": "Ashlands",
  "AsksvinCarrionRibcage": "Ashlands",
  "AsksvinCarrionSkull": "Ashlands",
  "AsksvinMeat": "Ashlands",
  "CookedAsksvinMeat": "Ashlands",
  // BjornMeat: drops from Bear (Black Forest) AND Vile (Plains)
  // Multi-source display handled by BIOME_OVERRIDE; RAW needs single string for tier calc
  "BjornMeat": "Black Forest",
  "VoltureMeat": "Ashlands",
  "MorgenSinew": "Ashlands",
  "VineBerry": "Ashlands",
  "Vineberry": "Ashlands",
  "Pot_Shard_Green": "Ashlands",
  "Pot_Shard_Red": "Ashlands",
  "BellFragment": "Ashlands",
  "VineGreenSeeds": "Swamp",  // Bog Witch vendor — moved from Haldor in Bog Witch update
  "Proustitite": "Ashlands",
  "Grausten": "Ashlands",
  "BoneMawSerpentMeat": "Ashlands",
  "BonemawSerpentTooth": "Ashlands",
  "CharredBone": "Ashlands",

  // ─── Deep North (tier 8) ───
  "FishingBaitDeepNorth": "Deep North",
};

// Items that should keep multi-biome or specific override lists (fish, vendor items, etc.)
const BIOME_OVERRIDE = {
  // Fish — biome is where they're caught, not crafted
  "Fish1": ["Meadows", "Black Forest"],   // Perch — fishable in both Meadows + BF lakes; passive creature in BF (per BF wiki)
  "Fish2": ["Meadows", "Black Forest"],   // Pike — fishable in Meadows AND Black Forest lakes per wiki
  "Fish3": ["Ocean"],             // Tuna
  "Fish4_cave": ["Mountain"],     // Tetra
  "Fish5": ["Black Forest"],      // Trollfish
  "Fish6": ["Swamp"],             // Giant Herring
  "Fish7": ["Plains"],             // Grouper
  "Fish8": ["Ocean"],             // Coral Cod
  "Fish9": ["Mistlands"],         // Anglerfish
  "Fish10": ["Deep North"],       // Northern Salmon
  "Fish11": ["Ashlands"],         // Magmafish
  "Fish12": ["Mistlands"],          // Pufferfish — caught offshore Mistlands
  "FishRaw": ["Swamp"],   // Requires Food Preparation Table (Swamp tier — needs Iron)
  "FishAnglerRaw": ["Mistlands"],
  // Cooked meats — biome from the raw meat source, not the cooking recipe
  "CookedMeat": ["Meadows"],
  "NeckTailGrilled": ["Meadows"],
  "CookedChickenMeat": ["Plains"],
  "CookedEgg": ["Plains"],
  "FishCooked": ["Meadows"],
  "CookedDeerMeat": ["Meadows"],
  "CookedWolfMeat": ["Mountain"],
  "CookedLoxMeat": ["Plains"],
  "CookedBugMeat": ["Mistlands"],
  "CookedHareMeat": ["Mistlands"],
  "CookedBjornMeat": ["Black Forest", "Plains"],
  "BjornMeat": ["Black Forest", "Plains"],        // Rule 8: multi-source display (RAW has "BF" for tier calc)
  "CookedAsksvinMeat": ["Ashlands"],
  "CookedVoltureMeat": ["Ashlands"],
  "CookedBoneMawSerpentMeat": ["Ashlands"],
  // Meads — biome = max(vendor_gate, max(ingredient_tiers))
  // Bog Witch meads have Swamp (tier 3) as minimum since recipe is purchased from Bog Witch
  // Regular meads use max ingredient tier only
  // ── Regular Cauldron meads ──
  "MeadHealthMinor": ["Black Forest"],    // Blueberries=BF
  "MeadStaminaMinor": ["Black Forest"],   // YellowMush=BF
  "MeadTasty": ["Black Forest"],          // Blueberries=BF
  "MeadPoisonResist": ["Black Forest"],   // Thistle=BF (first found in BF)
  "MeadHealthMedium": ["Swamp"],          // Bloodbag=Swamp
  "MeadStaminaMedium": ["Plains"],        // Cloudberry=Plains
  "MeadFrostResist": ["Swamp"],           // Bloodbag=Swamp highest ingredient
  "MeadHealthMajor": ["Mistlands"],       // GiantBloodSack=Mistlands, RoyalJelly=Mistlands
  "MeadBugRepellent": ["Plains"],         // Cloudberry+Fish7(Grouper)=Plains(5) > FragrantBundle=Mountain(4)
  "MeadEitrMinor": ["Mistlands"],         // Sap/Magecap=Mistlands
  "MeadHealthLingering": ["Ashlands"],    // Vineberry=Ashlands
  "MeadStaminaLingering": ["Mistlands"],  // Sap/JotunPuffs=Mistlands
  "MeadEitrLingering": ["Ashlands"],      // Vineberry=Ashlands
  "BarleyWine": ["Plains"],               // Barley/Cloudberry=Plains
  // ── Bog Witch meads (Swamp vendor gate, tier 3 minimum) ──
  // These are only a fallback: recomputeCookedBiomes() re-derives finished meads
  // from their cloned MeadBase recipe and wins over anything written here. Keep
  // them honest anyway so the file doesn't lie about the expected result.
  "MeadBzerker": ["Mountain"],           // MushroomBzerker=Mountain (Bog Witch, after Moder)
  "MeadLightfoot": ["Mistlands"],        // ScaleHide=Mistlands(6), Magecap=Mistlands(6) > Swamp(3)
  "MeadSwimmer": ["Swamp"],              // FreshSeaweed=Swamp (Bog Witch, ungated)
  "MeadTamer": ["Mountain"],             // Onion=Mountain(4) > PungentPebbles=Swamp(3)
  "MeadStrength": ["Swamp"],             // PowderedDragonEgg=Swamp (Bog Witch, ungated)
  "MeadHasty": ["Swamp"],                // CuredSquirrelHamstring=Swamp (Bog Witch, ungated)
  "MeadTrollPheromones": ["Swamp"],      // BogWitch=Swamp(3) > TrollHide=BF(1)
  // Regional spices are all Bog Witch stock — see the Bog Witch block below.
  // Hildir quest keys
  "HildirKey_forestcrypt": ["Black Forest"],
  "HildirKey_plainsfortress": ["Plains"],
  "HildirKey_mountaincave": ["Mountain"],
  // Creatures
  "Bat": ["Mountain"],
  "Greyling": ["Meadows"],
  "SeekerBrood": ["Mistlands"],
  "BlobFrost": ["Mountain"],
  "BlobLava": ["Ashlands"],
  // Special
  "HelmetFishingHat": ["Meadows"],
  "DeerStew": ["Black Forest"],       // CookedDeerMeat=Meadows, Blueberries=BF(1), Carrot=BF(1)

  // ─── Wooden weapons (loot-only, scattered across biomes — see LOCATION_LOOT) ───
  // SwordWood is the only craftable wooden weapon (Workbench, Black Forest tier — keeps default).
  // The other 8 are world-loot only; recipes exist for repair but biomes come from POI placement per wiki.
  "AxeWood":       ["Meadows"],
  "KnifeWood":     ["Meadows"],
  "MaceWood":      ["Meadows"],
  "SpearWood":     ["Black Forest", "Swamp"],
  "SledgeWood":    ["Swamp"],
  "BattleaxeWood": ["Mountain"],
  "AtgeirWood":    ["Plains"],
  "THSwordWood":   ["Mistlands"],

  // ─── Multi-biome loot (found in chests/dungeons across many biomes) ───
  "Amber": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains"],
  "AmberPearl": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains"],
  "Ruby": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains", "Mistlands"],   // +Meadows (Buried Chests yield Ruby per Meadows wiki)
  "SilverNecklace": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains"],
  "Coins": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains", "Mistlands", "Ashlands"],

  // ─── Vendor-only items (biome = vendor location) ───
  // Hildir — Meadows
  ...Object.fromEntries([
    ...Array.from({length: 10}, (_, i) => [`ArmorDress${i + 1}`, ["Meadows"]]),
    ...Array.from({length: 10}, (_, i) => [`ArmorTunic${i + 1}`, ["Meadows"]]),
    ...Array.from({length: 10}, (_, i) => [`HelmetHat${i + 1}`, ["Meadows"]]),
  ]),

  // ─── Cooked/processed foods (no recipe, source=Pickup from cooking station) ───
  // Biome = max(ingredient_tiers) of the uncooked recipe
  "Sausages": ["Swamp"],             // Entrails=Swamp(3), BoarMeat=Meadows — found pre-made in Mistlands chests but craftable from Swamp
  "Bread": ["Plains"],               // BarleyFlour=Plains(5)
  "SerpentMeatCooked": ["Ocean"],     // SerpentMeat=Ocean(2)
  "HoneyGlazedChicken": ["Mistlands"],// ChickenMeat=Plains, Honey=Meadows, JotunPuffs=Mistlands(6)
  "MeatPlatter": ["Mistlands"],       // BugMeat=Mistlands(6), LoxMeat=Plains, HareMeat=Mistlands
  "FishAndBread": ["Mistlands"],      // Fish9(Anglerfish)=Mistlands(6), BreadDough=Plains
  "MisthareSupreme": ["Mistlands"],   // HareMeat=Mistlands(6), JotunPuffs=Mistlands, Carrot=BF
  "MagicallyStuffedShroom": ["Mistlands"], // Magecap=Mistlands(6), GiantBloodSack=Mistlands, Turnip=Swamp
  "PiquantPie": ["Ashlands"],         // Vineberry=Ashlands(7), AsksvinMeat=Ashlands, BarleyFlour=Plains
  "RoastedCrustPie": ["Ashlands"],    // Vineberry=Ashlands(7), VoltureEgg=Ashlands, BarleyFlour=Plains
  "VikingCupcake": ["Plains"],        // Cloudberry=Plains(5), ChickenEgg=Plains, BarleyFlour=Plains, Honey=Meadows
  "LoxPie": ["Plains"],               // Cloudberry=Plains(5), LoxMeat=Plains, BarleyFlour=Plains

  // ─── Feast table items (biome in the name) ───
  "FeastMeadows": ["Meadows"],
  "FeastBlackforest": ["Black Forest"],
  "FeastSwamps": ["Swamp"],
  "FeastMountains": ["Mountain"],
  "FeastOceans": ["Ocean"],
  "FeastPlains": ["Plains"],
  "FeastMistlands": ["Mistlands"],
  "FeastAshlands": ["Ashlands"],

  // ─── Mushrooms & foraged items (multi-biome foraging) ───
  "MushroomYellow": ["Black Forest", "Swamp"],
  // MushroomBzerker (Toadstool) is NOT foraged — Bog Witch stock, see block below.
  "MushroomSmokePuff": ["Ashlands"],   // Wiki Ashlands forage — re-tagged from Mistlands
  "Carrot": ["Black Forest"],
  "Turnip": ["Swamp"],
  "Onion": ["Mountain"],
  "BarleyFlour": ["Plains"],

  // ─── Ores & mining materials ───
  "IronOre": ["Swamp"],
  "FlametalOreNew": ["Ashlands"],
  "CopperScrap": ["Mistlands"],  // Mistlands only — Dvergr lanterns/barrels + Ancient sword/armor mounds (BF copper deposits drop CopperOre, not scrap)
  "BronzeScrap": ["Ashlands"],
  "Bronze": ["Black Forest", "Mountain", "Ashlands"],
  "BlackCore": ["Mistlands"],
  "MoltenCore": ["Ashlands"],

  // ─── Multi-biome foraged/dropped materials ───
  "SurtlingCore": ["Black Forest", "Swamp"],
  "BoneFragments": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains", "Ashlands"],
  "Thistle": ["Black Forest", "Swamp"],
  "Acorn": ["Meadows"],
  "SerpentMeat": ["Ocean"],
  "SerpentScale": ["Ocean"],

  // ─── Multi-biome tree/rock/forage materials ───
  "Wood": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains"],
  "FineWood": ["Meadows", "Black Forest", "Swamp", "Plains"],   // +BF/Swamp (Shipwrecks dot the shores of BF, Swamp and Plains — drop Finewood when destroyed)
  "RoundLog": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains"],   // +Swamp (Pine trees grow at Swamp/Black Forest borders)
  "Stone": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains", "Ashlands"],
  "StoneRock": ["Meadows", "Black Forest", "Swamp", "Mountain"],   // "Rock" (pet rock) — large pickable stone, >=1000 m from centre at 5-20 m altitude (wiki Mysterious_Rock)
  "DeerHide": ["Meadows", "Black Forest", "Plains"],
  "DeerMeat": ["Meadows", "Black Forest"],   // Deer creature spawns in both Meadows and BF, drops meat in both
  "Flint": ["Meadows", "Black Forest"],
  "Resin": ["Meadows", "Black Forest", "Swamp", "Mountain"],                  // +Swamp/Mountain (Fir trees grow there — Mountain is Fir-only per wiki)
  "FirCone": ["Black Forest", "Swamp", "Mountain"],                           // +Swamp/Mountain (Fir trees grow there — Mountain is Fir-only per wiki)
  "Mushroom": ["Meadows", "Black Forest", "Swamp"],                            // +Swamp (verified on Mushroom wiki page)
  "Feathers": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains", "Ashlands"],  // +Swamp (Sunken Crypt chests — confirmed in-game)
  "Coal": ["Meadows", "Black Forest", "Swamp"],
  "Honey": ["Meadows", "Black Forest"],          // Beehives sit on Abandoned Houses (Meadows) AND on BF abandoned buildings
  "QueenBee": ["Meadows", "Black Forest"],       // Same beehive source as Honey
  "LeatherScraps": ["Meadows", "Black Forest", "Swamp", "Mountain"],  // +Swamp (Sunken Crypts), +Mountain (Bat drops)
  "BirchSeeds": ["Meadows", "Plains"],
  "PineCone": ["Black Forest"],
  "IronScrap": ["Swamp", "Mountain", "Mistlands"],  // +Mistlands (Ancient Armor/Sword mounds)

  // ─── Swamp materials ───
  "WitheredBone": ["Swamp"],

  // ─── Mountain materials ───
  "DragonEgg": ["Mountain"],
  "WolfHairBundle": ["Mountain"],

  // ─── Mistlands materials ───
  "DvergrKeyFragment": ["Mistlands"],
  "DvergrNeedle": ["Mistlands"],
  "DyrnwynBladeFragment": ["Mistlands"],
  "DyrnwynTipFragment": ["Mistlands"],

  // ─── Ashlands materials ───
  "CharredCogwheel": ["Ashlands"],
  "Charredskull": ["Ashlands"],
  "AsksvinEgg": ["Ashlands"],

  // ─── Vendor items (biome of the vendor) ───
  "FireworksRocket_White": ["Meadows"],   // Hildir vendor (after Bronze Chest)
  "Ironpit": ["Meadows"],                 // Hildir vendor (also decorative in Ashlands)
  "BarberKit": ["Meadows"],               // Hildir vendor
  "HelmetSweatBand": ["Meadows"],         // Hildir vendor (Headband)

  // ─── Bog Witch stock — biome = max(vendor's Swamp, unlock boss's biome) ───
  // Every one of these is vendor-exclusive. The witch spawns in the Swamp, so
  // Swamp is the floor; a boss gate only lifts it when that boss sits above
  // tier 3. Mirror any change here in RAW_MATERIAL_BIOME or the meads that use
  // these as ingredients will drift. Ticket 20260804-101500-3f2ab8d1.
  "CandleWick": ["Swamp"],                // ungated (moved from Haldor)
  "VineGreenSeeds": ["Swamp"],            // ungated — Ivy Seeds (moved from Haldor)
  "FreshSeaweed": ["Swamp"],              // ungated — was wrongly Ocean
  "CuredSquirrelHamstring": ["Swamp"],    // ungated — was wrongly Mistlands
  "PowderedDragonEgg": ["Swamp"],         // ungated — was wrongly Mountain
  "PungentPebbles": ["Swamp"],            // ungated — was wrongly Ashlands
  "BlobVial": ["Swamp"],                  // after The Elder (BF tier 1 < Swamp)
  "SpiceForests": ["Swamp"],              // after The Elder — moved from Haldor
  "SpiceOceans": ["Swamp"],               // after a Serpent (Ocean tier 2 < Swamp) — was wrongly Ocean
  "MushroomBzerker": ["Mountain"],        // after Moder — Toadstool, was wrongly Swamp + tagged Foraging
  "FragrantBundle": ["Mountain"],         // after Moder — was wrongly Mistlands
  "ScytheHandle": ["Mountain"],           // after Moder — was wrongly Mistlands
  "SpiceMountains": ["Mountain"],         // after Moder
  "SpicePlains": ["Plains"],              // after Yagluth
  "SpiceMistlands": ["Mistlands"],        // after The Queen
  "SpiceAshlands": ["Ashlands"],          // after Fader
  // Serving Tray (Feaster) is deliberately NOT here — the witch sells it, but it
  // is also Workbench-craftable from 6 Deer Hide, so Meadows is correct (Rule 8).
  "TankardOdin": [],                      // DLC-only beta supporter item — no biome
  "Tankard_dvergr": ["Mistlands"],        // Dvergr Tankard — pickup in Dvergr towers/lighthouses + Infested Mine chests; never craftable
  "AxeHead1": ["Meadows"],                // Found in Abandoned House ruins (variant 6) in Meadows

  // ─── Trophies (biome of the creature) ───
  "TrophyDraugr": ["Meadows", "Swamp", "Mountain"],
  "TrophyDraugrFem": ["Meadows", "Swamp", "Mountain"],
  "TrophyDraugrElite": ["Meadows", "Swamp"],   // Draugr villages + Swamp; no Mountain spawner in the game
  "TrophySkeleton": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains", "Deep North"],  // +Plains (post-Bonemass night spawns), +Deep North (Skeleton_DeepNorth)
  "TrophySkeletonPoison": ["Black Forest"],
  "TrophyDeer": ["Meadows", "Black Forest"],
  "TrophySeekerQueen": ["Mistlands"],
  "TrophyHatchling": ["Mountain"],
  "TrophyTheElder": ["Black Forest"],
  "TrophyKvastur": ["Swamp"],

  // ─── Creatures missing biomes ───
  "gd_king": ["Black Forest"],    // The Elder — the only Forsaken guessCreatureBiome can't place; without a biome the Best Weapon examples went uncapped (Deep North gear for a Black Forest boss)
  "Deer": ["Meadows", "Black Forest"],
  "Draugr": ["Meadows", "Swamp", "Mountain"],
  "Draugr_Ranged": ["Meadows", "Swamp", "Mountain"],
  "Draugr_Elite": ["Meadows", "Swamp"],
  "Skeleton": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains"],          // +Plains (post-Bonemass night spawns)
  "Skeleton_NoArcher": ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains"], // +Plains
  "Skeleton_Poison": ["Black Forest"],
  "Hatchling": ["Mountain"],
  "Hive": ["Mistlands"],          // Seeker Hive (10000 HP, drops TrophySeekerQueen + QueenDrop)
  "TheHive": ["Mountain"],        // Mislabelled "The Hive" in the dump — actually Drake Nest loot (TrophyHatchling + FreezeGland)
  "BogWitchKvastur": ["Swamp"],

  // ─── Boss/event rewards ───
  "HealthUpgrade_Bonemass": ["Swamp"],
  "HealthUpgrade_GDKing": ["Black Forest"],
  "StaminaUpgrade_Greydwarf": ["Black Forest"],
  "StaminaUpgrade_Troll": ["Black Forest"],
  "StaminaUpgrade_Wraith": ["Swamp"],
  "VegvisirShard_Bonemass": ["Swamp"],
  // AxeHead1 moved to Vendor section above (Meadows)
  "AxeHead2": ["Meadows"],                 // Found in Abandoned House ruins (variant 2) in Meadows — NOT Swamp

  // ─── Miscellaneous ───
  "HelmetYule": ["Black Forest"],
  "Sparkler": ["Meadows"],

  // ─── Black Forest deep-audit additions (2026-05-22) ───
  // Dandelion: Greydwarf Brute drop in BF.
  // ArrowFire / ArrowFlint: Burial Chamber chest loot (BF) — chest already
  // lists them but top-level biomes only had Meadows.
  "Dandelion": ["Meadows", "Black Forest"],
  "ArrowFire": ["Meadows", "Black Forest"],
  "ArrowFlint": ["Meadows", "Black Forest"],

  // ─── Biome-by-biome audit (2026-05-23) ───
  // JuteRed: drops from Cultists in Frost Caves (Mountain) AND Dvergr loot (Mistlands)
  // SharpeningStone: found in Swamp Sunken Crypts AND Plains Fuling structures
  "JuteRed": ["Mountain", "Mistlands"],
  "SharpeningStone": ["Swamp", "Plains"],

  // ─── Build pieces ───
  "blackmarble_head01": ["Mistlands"],
  "blackmarble_head02": ["Mistlands"],
  "rug_deer": ["Meadows"],
  "rug_wolf": ["Mountain"],
  "rug_fur": ["Plains"],
  "skull_pile": ["Swamp"],
  "sapling_seedcarrot": ["Black Forest"],
  "sapling_seedonion": ["Mountain"],
  "sapling_seedturnip": ["Swamp"],
};

// ── World drops: items obtained from trees, rocks, destructibles, etc. ──
// These are NOT creature drops — they come from environment objects.
// Format: { item_prefab: [{source, biome, type}] }
// Types: "Tree", "Rock", "Pickup", "Crafting", "Destructible", "Chest"
const WORLD_DROPS = {
  // ─── Trees ───
  "Wood": [
    {source: "Beech Tree", biome: "Meadows", type: "Tree"},
    {source: "Birch Tree", biome: "Meadows", type: "Tree"},
    {source: "Birch Tree", biome: "Plains", type: "Tree"},
    {source: "Oak Tree", biome: "Meadows", type: "Tree"},
    {source: "Oak Tree", biome: "Plains", type: "Tree"},
    {source: "Pine Tree", biome: "Black Forest", type: "Tree"},
    {source: "Pine Tree", biome: "Swamp", type: "Tree"},
    {source: "Pine Tree", biome: "Mountain", type: "Tree"},
    {source: "Fir Tree", biome: "Black Forest", type: "Tree"},
    {source: "Fir Tree", biome: "Swamp", type: "Tree"},
    {source: "Fir Tree", biome: "Mountain", type: "Tree"},     // Mountain is Fir-only per wiki
    {source: "Ancient Tree", biome: "Swamp", type: "Tree"},
  ],
  "FineWood": [
    {source: "Birch Tree", biome: "Meadows", type: "Tree"},
    {source: "Birch Tree", biome: "Plains", type: "Tree"},
    {source: "Oak Tree", biome: "Meadows", type: "Tree"},
    {source: "Oak Tree", biome: "Plains", type: "Tree"},
    // Shipwrecks sit on the shores of Black Forest, Swamp and Plains (NOT Ocean per wiki).
    // Each destructible part drops 3-15 Finewood when smashed.
    {source: "Shipwreck", biome: "Black Forest", type: "Destructible"},
    {source: "Shipwreck", biome: "Swamp", type: "Destructible"},
    {source: "Shipwreck", biome: "Plains", type: "Destructible"},
  ],
  "RoundLog": [
    {source: "Pine Tree", biome: "Black Forest", type: "Tree"},
    {source: "Pine Tree", biome: "Swamp", type: "Tree"},
    {source: "Pine Tree", biome: "Mountain", type: "Tree"},
    {source: "Destroyed Structure", biome: "Meadows", type: "Destructible"},
    {source: "Destroyed Structure", biome: "Plains", type: "Destructible"},
  ],
  "ElderBark": [
    {source: "Ancient Tree", biome: "Swamp", type: "Tree"},
  ],
  "YggdrasilWood": [
    {source: "Yggdrasil Shoot", biome: "Mistlands", type: "Tree"},
  ],
  "Blackwood": [
    {source: "Blackwood Tree", biome: "Ashlands", type: "Tree"},
  ],
  "Resin": [
    {source: "Beech Tree", biome: "Meadows", type: "Tree"},
    {source: "Fir Tree", biome: "Black Forest", type: "Tree"},
    {source: "Fir Tree", biome: "Swamp", type: "Tree"},
    {source: "Fir Tree", biome: "Mountain", type: "Tree"},
  ],
  // ─── Seeds from trees ───
  "BeechSeeds": [
    {source: "Beech Tree", biome: "Meadows", type: "Tree"},
  ],
  "BirchSeeds": [
    {source: "Birch Tree", biome: "Meadows", type: "Tree"},
    {source: "Birch Tree", biome: "Plains", type: "Tree"},
  ],
  "PineCone": [
    {source: "Pine Tree", biome: "Black Forest", type: "Tree"},
  ],
  "FirCone": [
    {source: "Fir Tree", biome: "Black Forest", type: "Tree"},
    {source: "Fir Tree", biome: "Swamp", type: "Tree"},
    {source: "Fir Tree", biome: "Mountain", type: "Tree"},
  ],
  "Acorn": [
    {source: "Oak Tree", biome: "Meadows", type: "Tree"},
  ],
  // ─── Rocks & mining ───
  "Stone": [
    {source: "Rock", biome: "Meadows", type: "Rock"},
    {source: "Rock", biome: "Black Forest", type: "Rock"},
    {source: "Rock", biome: "Swamp", type: "Rock"},
    {source: "Rock", biome: "Mountain", type: "Rock"},
    {source: "Rock", biome: "Plains", type: "Rock"},
    {source: "Rock", biome: "Mistlands", type: "Rock"},
    {source: "Rock", biome: "Ashlands", type: "Rock"},
    {source: "Copper Deposit", biome: "Black Forest", type: "Rock"},
    {source: "Silver Vein", biome: "Mountain", type: "Rock"},
  ],
  "Flint": [
    {source: "Flint Node", biome: "Meadows", type: "Rock"},
    {source: "Flint Node", biome: "Black Forest", type: "Rock"},
  ],
  "CopperOre": [
    {source: "Copper Deposit", biome: "Black Forest", type: "Rock"},
  ],
  "TinOre": [
    {source: "Tin Deposit", biome: "Black Forest", type: "Rock"},
  ],
  "IronScrap": [
    {source: "Muddy Scrap Pile", biome: "Swamp", type: "Rock"},
    {source: "Frozen Body", biome: "Mountain", type: "Destructible"},
  ],
  "SilverOre": [
    {source: "Silver Vein", biome: "Mountain", type: "Rock"},
  ],
  "Obsidian": [
    {source: "Obsidian Deposit", biome: "Mountain", type: "Rock"},
  ],
  "FlametalOre": [
    {source: "Flametal Deposit", biome: "Ashlands", type: "Rock"},
  ],
  "FlametalOreNew": [
    {source: "Flametal Deposit", biome: "Ashlands", type: "Rock"},
  ],
  "Crystal": [
    {source: "Crystal Formation", biome: "Mountain", type: "Rock"},
  ],
  "Chitin": [
    {source: "Leviathan", biome: "Ocean", type: "Rock"},
  ],
  "Grausten": [
    {source: "Rock", biome: "Ashlands", type: "Rock"},
  ],
  "BlackMarble": [
    {source: "Rock", biome: "Mistlands", type: "Rock"},
  ],
  "WitheredBone": [
    {source: "Muddy Scrap Pile", biome: "Swamp", type: "Rock"},
  ],
  // ─── Forageables & ground pickups ───
  "Mushroom": [
    {source: "Ground Spawn", biome: "Meadows", type: "Pickup"},
    {source: "Ground Spawn", biome: "Black Forest", type: "Pickup"},
    {source: "Ground Spawn", biome: "Swamp", type: "Pickup"},
  ],
  "MushroomYellow": [
    {source: "Ground Spawn", biome: "Black Forest", type: "Pickup"},
    {source: "Dungeon Floor", biome: "Swamp", type: "Pickup"},   // Sunken Crypt loose loot (NOT Plains — was extraction bug)
  ],
  "MushroomBlue": [
    {source: "Dungeon Floor", biome: "Black Forest", type: "Pickup"},
    {source: "Dungeon Floor", biome: "Swamp", type: "Pickup"},
    {source: "Dungeon Floor", biome: "Mountain", type: "Pickup"},
  ],
  "MushroomJotunPuffs": [
    {source: "Ground Spawn", biome: "Mistlands", type: "Pickup"},
  ],
  "MushroomMagecap": [
    {source: "Ground Spawn", biome: "Mistlands", type: "Pickup"},
  ],
  "MushroomSmokePuff": [
    {source: "Ground Spawn", biome: "Mistlands", type: "Pickup"},
  ],
  "Thistle": [
    {source: "Ground Spawn", biome: "Black Forest", type: "Pickup"},
    {source: "Ground Spawn", biome: "Swamp", type: "Pickup"},
  ],
  "Dandelion": [
    {source: "Ground Spawn", biome: "Meadows", type: "Pickup"},
  ],
  "Raspberry": [
    {source: "Raspberry Bush", biome: "Meadows", type: "Pickup"},
  ],
  "Blueberries": [
    {source: "Blueberry Bush", biome: "Black Forest", type: "Pickup"},
  ],
  "Cloudberry": [
    {source: "Cloudberry Bush", biome: "Plains", type: "Pickup"},
  ],
  "Barley": [
    {source: "Fuling Farm", biome: "Plains", type: "Pickup"},
  ],
  "Flax": [
    {source: "Fuling Farm", biome: "Plains", type: "Pickup"},
  ],
  "CarrotSeeds": [
    {source: "Ground Spawn", biome: "Black Forest", type: "Pickup"},
  ],
  "TurnipSeeds": [
    {source: "Ground Spawn", biome: "Swamp", type: "Pickup"},
  ],
  "Lingonberry": [
    {source: "Lingonberry Bush", biome: "Deep North", type: "Pickup"},
  ],
  "Vineberry": [
    {source: "Ground Spawn", biome: "Ashlands", type: "Pickup"},
  ],
  "Fiddleheadfern": [
    {source: "Ground Spawn", biome: "Ashlands", type: "Pickup"},
  ],
  "Sap": [
    {source: "Yggdrasil Root", biome: "Mistlands", type: "Pickup"},
  ],
  "Guck": [
    {source: "Guck Sack", biome: "Swamp", type: "Pickup"},
  ],
  "Tar": [
    {source: "Tar Pit", biome: "Plains", type: "Pickup"},
  ],
  "DragonEgg": [
    {source: "Mountain Nest", biome: "Mountain", type: "Pickup"},
  ],
  "Wisp": [
    {source: "Night Spawn", biome: "Mistlands", type: "Pickup"},
  ],
  "FreshSeaweed": [
    {source: "Shoreline", biome: "Ocean", type: "Pickup"},
    {source: "Shoreline", biome: "Meadows", type: "Pickup"},
  ],
  "Turnip": [
    {source: "Farming", biome: "Swamp", type: "Pickup"},
  ],
  "Carrot": [
    {source: "Farming", biome: "Black Forest", type: "Pickup"},
  ],
  "Onion": [
    {source: "Farming", biome: "Mountain", type: "Pickup"},
  ],
  // ─── Spices ───
  // All spices are sold by Bog Witch (after defeating the corresponding boss/serpent).
  // No world pickup source — removed obsolete "Herb Node" entries.
  "VineberrySeeds": [
    {source: "Ground Spawn", biome: "Ashlands", type: "Pickup"},
  ],
  // ─── Fish (Fishing) ───
  "Fish1": [
    {source: "Fishing", biome: "Meadows", type: "Pickup"},
    {source: "Fishing", biome: "Black Forest", type: "Pickup"},
  ],
  "Fish2": [
    {source: "Fishing", biome: "Meadows", type: "Pickup"},
    {source: "Fishing", biome: "Black Forest", type: "Pickup"},
  ],
  "Fish3": [
    {source: "Fishing", biome: "Ocean", type: "Pickup"},
  ],
  // Fish worldSources — biomes match top-level fish biomes (was off-by-one shifted).
  "Fish4_cave": [
    {source: "Fishing", biome: "Mountain", type: "Pickup"},   // Tetra (Mountain caves)
  ],
  "Fish5": [
    {source: "Fishing", biome: "Black Forest", type: "Pickup"},  // Trollfish
  ],
  "Fish6": [
    {source: "Fishing", biome: "Swamp", type: "Pickup"},          // Giant Herring
  ],
  "Fish7": [
    {source: "Fishing", biome: "Plains", type: "Pickup"},         // Grouper
  ],
  "Fish8": [
    {source: "Fishing", biome: "Ocean", type: "Pickup"},          // Coral Cod
  ],
  "Fish9": [
    {source: "Fishing", biome: "Mistlands", type: "Pickup"},      // Anglerfish
  ],
  "Fish10": [
    {source: "Fishing", biome: "Deep North", type: "Pickup"},     // Northern Salmon
  ],
  "Fish11": [
    {source: "Fishing", biome: "Ashlands", type: "Pickup"},       // Magmafish
  ],
  "Fish12": [
    {source: "Fishing", biome: "Mistlands", type: "Pickup"},      // Pufferfish (Mistlands offshore)
  ],
  "FishAnglerRaw": [
    {source: "Fishing", biome: "Mistlands", type: "Pickup"},
  ],
  // ─── Destructibles & special ───
  "Feathers": [
    {source: "Birds", biome: "Meadows", type: "Destructible"},
    {source: "Birds", biome: "Black Forest", type: "Destructible"},
    {source: "Birds", biome: "Mountain", type: "Destructible"},
    {source: "Birds", biome: "Plains", type: "Destructible"},
    {source: "Birds", biome: "Ashlands", type: "Destructible"},
  ],
  "Honey": [
    {source: "Beehive", biome: "Meadows", type: "Destructible"},
    {source: "Beehive", biome: "Black Forest", type: "Destructible"},
  ],
  "QueenBee": [
    {source: "Beehive", biome: "Meadows", type: "Destructible"},
    {source: "Beehive", biome: "Black Forest", type: "Destructible"},
  ],
  "Coal": [
    {source: "Charcoal Kiln", biome: "Meadows", type: "Crafting"},
    {source: "Smelter Byproduct", biome: "Meadows", type: "Crafting"},
    {source: "Dungeon Barrel", biome: "Black Forest", type: "Destructible"},
  ],
  "LeatherScraps": [
    {source: "Shipwreck", biome: "Ocean", type: "Destructible"},
    {source: "Dungeon Furniture", biome: "Black Forest", type: "Destructible"},
  ],
  "SurtlingCore": [
    {source: "Burial Chamber Pylon", biome: "Black Forest", type: "Destructible"},
    {source: "Fire Geyser", biome: "Swamp", type: "Destructible"},
  ],
  "DeerHide": [
    {source: "Destroyed Structure", biome: "Plains", type: "Destructible"},
  ],
  "BoneFragments": [
    {source: "Bone Pile", biome: "Meadows", type: "Destructible"},
    {source: "Bone Pile", biome: "Black Forest", type: "Destructible"},
    {source: "Bone Pile", biome: "Swamp", type: "Destructible"},
    {source: "Bone Pile", biome: "Mountain", type: "Destructible"},
    {source: "Bone Pile", biome: "Plains", type: "Destructible"},
    {source: "Bone Pile", biome: "Ashlands", type: "Destructible"},
  ],
  // Dvergr Lantern — pickable from Dvergr settlements/towers/outposts/tunnels in Mistlands.
  "Lantern": [
    {source: "Dvergr Structure", biome: "Mistlands", type: "Pickup"},
  ],
  // Dvergr Tankard — sits on tables in Dvergr Guard Towers / Lighthouses (rare); also Infested Mine chests via CHEST_LOOT.
  "Tankard_dvergr": [
    {source: "Dvergr Structure", biome: "Mistlands", type: "Pickup"},
  ],
  // "Rock" (pet rock) — large pickable stone, >=1000 m from world centre at 5-20 m altitude; 22 of them at the Big Rock Clearing.
  "StoneRock": [
    {source: "Ground Spawn", biome: "Meadows", type: "Pickup"},
    {source: "Ground Spawn", biome: "Black Forest", type: "Pickup"},
    {source: "Ground Spawn", biome: "Swamp", type: "Pickup"},
    {source: "Ground Spawn", biome: "Mountain", type: "Pickup"},
  ],
};

// ── Chest Loot Tables ──
// Maps chest type → { biome, items[] }. Auto-injected into WORLD_DROPS below.
// Maintained manually — game dump does not include Container loot tables.
const CHEST_LOOT = {
  "Meadows Chest": {
    biome: "Meadows",
    // Verified: Meadows treasure chests / viking graveyard / abandoned house ruins
    items: ["Coins", "Amber", "AmberPearl", "Ruby", "SilverNecklace", "Feathers", "Flint", "ArrowFlint", "ArrowFire", "Torch"],
  },
  "Burial Chamber Chest": {
    biome: "Black Forest",
    // Verified: Burial Chamber chests. LeatherScraps removed (not confirmed - confused with Troll Cave / floor loot).
    items: ["Coins", "Amber", "AmberPearl", "Ruby", "SurtlingCore", "BoneFragments",
            "Feathers", "ArrowFlint", "ArrowFire"],
  },
  "Troll Cave Chest": {
    biome: "Black Forest",
    // Verified: Troll Cave chests. TrollHide removed (mob drop only). Amber/AmberPearl reported by guides.
    items: ["Coins", "Amber", "AmberPearl", "Ruby", "BoneFragments", "DeerHide", "LeatherScraps"],
  },
  "Sunken Crypt Chest": {
    biome: "Swamp",
    // Verified in-game by Milord 2026-05-22: Sunken Crypt chests DO contain Feathers
    // (re-added — previously stripped on a wiki cross-check but the wiki was wrong).
    items: ["Coins", "Amber", "AmberPearl", "Ruby", "IronScrap", "Chain",
            "WitheredBone", "ElderBark", "Entrails", "Ooze", "ArrowPoison", "ArrowIron",
            "Feathers"],
  },
  "Frost Cave Chest": {
    biome: "Mountain",
    // Verified: Frost Cave chests contain coins, valuables, obsidian. Fenris Hair/Claw, Frost Arrows, OnionSeeds REMOVED.
    // (Fenris Hair/Claw drop from altars/wall hangings inside caves, not chests. Onion Seeds are in surface ruined towers.)
    items: ["Coins", "Obsidian", "Ruby", "SilverNecklace"],
  },
  "Fuling Village Chest": {
    biome: "Plains",
    items: ["Coins", "BlackMetalScrap", "Barley", "Flax", "Needle", "GoblinTotem"],
  },
  "Dvergr Chest": {
    biome: "Mistlands",
    // Verified: Infested Mine treasure-room chests contain coins, sausages, minor meads, jute, soft tissue.
    // BlackCore REMOVED (found on stands/poles in mines, not chests).
    // DvergrNeedle REMOVED (only from Dvergr Component Crates in surface settlements).
    // Tankard_dvergr ADDED (rare Infested Mine chest loot per wiki Dvergr_Tankard). Ticket 20260817-190211-e99de789.
    items: ["Coins", "Softtissue", "JuteRed", "Sausages", "MeadHealthMinor", "MeadStaminaMinor", "MeadTasty", "Tankard_dvergr"],
  },
  "Charred Fortress Chest": {
    biome: "Ashlands",
    items: ["Coins", "FlametalNew", "GemstoneBlue", "GemstoneGreen", "GemstoneRed",
            "CeramicPlate", "BronzeScrap", "CharredBone", "CharredCogwheel", "MoltenCore",
            "Charredskull", "CelestialFeather"],
  },
};

// Auto-generate WORLD_DROPS entries from CHEST_LOOT
for (const [chestName, data] of Object.entries(CHEST_LOOT)) {
  for (const itemPrefab of data.items) {
    if (!WORLD_DROPS[itemPrefab]) WORLD_DROPS[itemPrefab] = [];
    WORLD_DROPS[itemPrefab].push({source: chestName, biome: data.biome, type: "Chest"});
  }
}

// ── Location Loot ──
// Items found inside chests at specific Points-of-Interest (POIs).
// Differs from CHEST_LOOT: the source is the POI/location name, not a generic chest type.
// Used for one-off placed items (e.g. wooden weapons in Combat Ruins, Viking Graveyards).
// Sourced from valheim.fandom.com per-location pages.
const LOCATION_LOOT = {
  "Viking Graveyard":      { biome: "Meadows",      items: ["AxeWood", "KnifeWood"],   wikiUrl: "https://valheim.fandom.com/wiki/Viking_Graveyard" },
  "Combat Ruin":           { biome: "Meadows",      items: ["MaceWood"],               wikiUrl: "https://valheim.fandom.com/wiki/Combat_Ruin" },
  "Draugr Village":        { biome: "Meadows",      items: ["MaceWood"],               wikiUrl: "https://valheim.fandom.com/wiki/Draugr_Village" },
  "Abandoned Outpost":     { biome: "Black Forest", items: ["SpearWood"],              wikiUrl: "https://valheim.fandom.com/wiki/Abandoned_Outpost" },
  "Abandoned Hut":         { biome: "Swamp",        items: ["SpearWood"],              wikiUrl: "https://valheim.fandom.com/wiki/Abandoned_Hut" },
  "Swamp Runestone Tower": { biome: "Swamp",        items: ["SledgeWood"],             wikiUrl: "https://valheim.fandom.com/wiki/Swamp_Runestone_Tower" },
  "Swamp Grave":           { biome: "Swamp",        items: ["SledgeWood"],             wikiUrl: "https://valheim.fandom.com/wiki/Swamp_Grave" },
  "Mountain Chest":              { biome: "Mountain",  items: ["BattleaxeWood"], wikiUrl: "https://valheim.fandom.com/wiki/Loot_chest#Mountain_Chest" },
  "Plains Chest":                { biome: "Plains",    items: ["AtgeirWood"],    wikiUrl: "https://valheim.fandom.com/wiki/Loot_chest#Plains_Chest" },
  "Infested Mine Treasure Chest":{ biome: "Mistlands", items: ["THSwordWood"],   wikiUrl: "https://valheim.fandom.com/wiki/Loot_chest#Infested_Mine_Treasure_Chest" },
};

// Auto-generate WORLD_DROPS entries from LOCATION_LOOT
for (const [locationName, data] of Object.entries(LOCATION_LOOT)) {
  for (const itemPrefab of data.items) {
    if (!WORLD_DROPS[itemPrefab]) WORLD_DROPS[itemPrefab] = [];
    WORLD_DROPS[itemPrefab].push({source: locationName, biome: data.biome, type: "Chest"});
  }
}

// ── Spawner Drops ──
// Items dropped when creature spawners are destroyed. Manually maintained.
// See: https://valheim.fandom.com/wiki/Category:Creature_spawner
const SPAWNER_DROPS = {
  "Greydwarf Nest": {
    biome: "Black Forest",
    items: ["AncientSeed"],
  },
  "Evil Bone Pile": {
    biome: "Black Forest",
    items: ["BoneFragments"],
  },
};

// ── Creature Spawner Definitions ──
// What creatures each spawner produces + metadata for WorldObject entries.
const SPAWNER_DEFS = {
  "Greydwarf Nest": {
    prefabId: "Spawner_GreydwarfNest",
    biomes: ["Black Forest"],
    health: 100,
    wikiUrl: "https://valheim.fandom.com/wiki/Greydwarf_nest",
    creatures: [
      { id: "Greydwarf", chance: 0.72 },
      { id: "Greydwarf_Shaman", chance: 0.14 },
      { id: "Greydwarf_Elite", chance: 0.14 },
    ],
  },
  "Evil Bone Pile": {
    prefabId: "BonePileSpawner",
    biomes: ["Black Forest", "Swamp", "Mountain"],
    health: 50,
    wikiUrl: "https://valheim.fandom.com/wiki/Evil_bone_pile",
    creatures: [
      { id: "Skeleton", chance: 0.80 },
      { id: "Skeleton_NoArcher", chance: 0.20 },
    ],
  },
  "Body Pile": {
    prefabId: "Spawner_DraugrPile",
    biomes: ["Meadows", "Swamp", "Mountain"],
    health: 100,
    wikiUrl: "https://valheim.fandom.com/wiki/Body_pile",
    creatures: [
      { id: "Draugr", chance: 0.43 },
      { id: "Draugr_Ranged", chance: 0.43 },
      { id: "Draugr_Elite", chance: 0.14 },
    ],
  },
  "Monument of Torment": {
    prefabId: "CharredTwitcherSpawner",
    biomes: ["Ashlands"],
    health: 200,
    wikiUrl: "https://valheim.fandom.com/wiki/Monument_of_Torment",
    creatures: [
      { id: "Charred_Twitcher", chance: 1.0 },
    ],
  },
  "Effigy of Malice": {
    prefabId: "CharredSpawnerCross",
    biomes: ["Ashlands"],
    health: 200,
    wikiUrl: "https://valheim.fandom.com/wiki/Effigy_of_Malice",
    creatures: [
      { id: "Charred_Melee", chance: 0.50 },
      { id: "Charred_Archer", chance: 0.50 },
    ],
  },
};

// ── Loot Chest Wiki URLs ──
const CHEST_WIKI = "https://valheim.fandom.com/wiki/Loot_chest";

// Auto-generate WORLD_DROPS entries from SPAWNER_DROPS
for (const [spawnerName, data] of Object.entries(SPAWNER_DROPS)) {
  for (const itemPrefab of data.items) {
    if (!WORLD_DROPS[itemPrefab]) WORLD_DROPS[itemPrefab] = [];
    WORLD_DROPS[itemPrefab].push({source: spawnerName, biome: data.biome, type: "Spawner"});
  }
}

// ── Inject WORLD_DROPS (trees, rocks, destructibles, chests, spawners) into dropLookup ──
for (const [itemPrefab, sources] of Object.entries(WORLD_DROPS)) {
  if (!dropLookup[itemPrefab]) dropLookup[itemPrefab] = [];
  for (const wd of sources) {
    dropLookup[itemPrefab].push({
      creaturePrefab: null,       // Not a creature
      creature: wd.source,        // Display name (e.g. "Birch Tree")
      chance: 1,
      min: 1,
      max: 1,
      health: 0,
      biome: wd.biome,            // Direct biome (no guessCreatureBiome needed)
      worldDropType: wd.type,     // "Tree", "Rock", "Destructible", "Pickup"
    });
  }
}

// Cache for computed biome tiers
const _biomeTierCache = {};
const _RESOLVING = Symbol("resolving"); // cycle detection

// Get the biome tier of a single material/item by looking up RAW_MATERIAL_BIOME,
// creature drops, or recursing into its recipe ingredients.
function getItemBiomeTier(prefab) {
  if (_biomeTierCache[prefab] !== undefined) {
    return _biomeTierCache[prefab] === _RESOLVING ? -1 : _biomeTierCache[prefab];
  }

  // Mark as resolving (cycle detection)
  _biomeTierCache[prefab] = _RESOLVING;

  // 1a. Frost Foundry casting moulds (Valheim 1.0). Every Mold* prefab is a pattern
  //     for Nord/Deep North gear cast at the Frost Foundry, so they are Deep North
  //     regardless of how they are obtained. The armour moulds drop from Jotun and
  //     resolve via creature drops anyway; the weapon ones are world pickups with no
  //     drop entry, which is why a rule beats listing them.
  if (/^Mold/i.test(prefab)) {
    const tier = BIOME_TIER["Deep North"] ?? -1;
    _biomeTierCache[prefab] = tier;
    return tier;
  }

  // 1b. Prefabs that name the biome themselves (ArmorDeepNorth*, HelmetDN*, Lantern_DN).
  //     These are Frost Foundry outputs cast from moulds rather than crafted from a
  //     recipe, so nothing upstream resolves a tier for them.
  if (/DeepNorth/i.test(prefab) || /^(Helmet|Armor)DN/i.test(prefab) || /_DN$/i.test(prefab)) {
    const tier = BIOME_TIER["Deep North"] ?? -1;
    _biomeTierCache[prefab] = tier;
    return tier;
  }

  // 1. Check raw material map
  if (RAW_MATERIAL_BIOME[prefab]) {
    const tier = BIOME_TIER[RAW_MATERIAL_BIOME[prefab]] ?? -1;
    _biomeTierCache[prefab] = tier;
    return tier;
  }

  // 2. Check creature drops (lowest biome the creature is found in)
  const drops = getBiomesFromDrops(prefab);
  if (drops.length > 0) {
    let minTier = 999;
    for (const b of drops) {
      const t = BIOME_TIER[b] ?? 999;
      if (t < minTier) minTier = t;
    }
    if (minTier < 999) {
      _biomeTierCache[prefab] = minTier;
      return minTier;
    }
  }

  // 3. If it has a recipe, recurse: max(station_tier, max(ingredient_tiers))
  const recipe = recipeMap[prefab];
  if (recipe) {
    let maxTier = -1;

    // Station tier
    if (recipe.craftingStation && STATION_BIOME[recipe.craftingStation]) {
      const stationTier = BIOME_TIER[STATION_BIOME[recipe.craftingStation]] ?? -1;
      if (stationTier > maxTier) maxTier = stationTier;
    }

    // Ingredient tiers (only base recipe ingredients, not upgrade-only ones)
    for (const r of recipe.resources) {
      if (!r.item || r.amount === 0) continue;
      const ingTier = getItemBiomeTier(r.item);
      if (ingTier > maxTier) maxTier = ingTier;
    }

    _biomeTierCache[prefab] = maxTier;
    return maxTier;
  }

  // 4. Unknown — no biome info
  _biomeTierCache[prefab] = -1;
  return -1;
}

// Compute the biome(s) for an item for display.
// Returns a single-element array with the computed biome, or the override list.
// 1.0 Idols: chest loot, one tier per biome (game8 Idols reference / in-game tier names
// Wooden, Bronze, Iron, Silver, Black Metal, Black Marble, Flametal, Bloodgold).
const IDOL_TIER_BIOME = ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains", "Mistlands", "Ashlands", "Deep North"];
IDOL_TIER_BIOME.forEach((biome, tier) => {
  BIOME_OVERRIDE[`Upgrader${tier}Armor`] = [biome];
  BIOME_OVERRIDE[`Upgrader${tier}Weapon`] = [biome];
});

function guessBiomes(prefab, recipePrefab) {
  // Hard overrides (fish, meads, cooked meats, etc.)
  if (BIOME_OVERRIDE[prefab]) {
    return [...BIOME_OVERRIDE[prefab]];
  }

  // Compute from recipe ingredients + station
  const tier = getItemBiomeTier(prefab);
  if (tier >= 0 && tier < BIOME_PROGRESSION.length) {
    return [BIOME_PROGRESSION[tier]];
  }

  // Fallback: creature drops
  const dropBiomes = getBiomesFromDrops(prefab);
  if (dropBiomes.length > 0) return dropBiomes;

  return [];
}

// ── Items cooked on fire/cooking station (no recipe in dump, source should be "Cooking") ──
// Basic Cooking Station handles smaller/faster-cooking meats.
// CookedEgg is NOT here — it's crafted at the Cauldron, not grilled on a rack.
const COOKING_STATION_ITEMS = new Set([
  "CookedMeat", "NeckTailGrilled", "CookedDeerMeat", "FishCooked",
  "CookedChickenMeat", "CookedWolfMeat", "CookedBjornMeat",
]);
// Iron Cooking Station adds the tougher high-tier meats the basic rack can't handle.
const IRON_COOKING_STATION_ITEMS = new Set([
  "CookedLoxMeat", "SerpentMeatCooked", "CookedBugMeat", "CookedHareMeat",
  "CookedBoneMawSerpentMeat", "CookedAsksvinMeat", "CookedVoltureMeat",
]);
// Stone Oven bakes dough/uncooked items into bread, pies and high-tier dishes.
const STONE_OVEN_ITEMS = new Set([
  "Bread", "LoxPie", "FishAndBread", "MeatPlatter", "HoneyGlazedChicken",
  "MisthareSupreme", "MagicallyStuffedShroom", "PiquantPie",
  "RoastedCrustPie", "VikingCupcake",
]);
// Top the hand-kept sets up from the dump's own station conversions, so a
// new cooked/baked item (1.0 added Cooked Moose Meat, Cooked Seal Blubber,
// Kale Chips, Oven Pancake, Baked Poteitr) gets a station + recipe instead
// of dead-ending as "Raw Food, source Pickup". COOKING_CONVERSIONS below is
// topped up the same way once it's declared.
const DUMP_STATIONS = raw.stations || [];
const COOKING_STATION_PREFABS = {
  piece_cookingstation: COOKING_STATION_ITEMS,
  piece_cookingstation_iron: IRON_COOKING_STATION_ITEMS,
  piece_oven: STONE_OVEN_ITEMS,
};
for (const st of DUMP_STATIONS) {
  const set = COOKING_STATION_PREFABS[st.prefab];
  if (!set) continue;
  for (const c of st.conversions || []) {
    // A meat both racks cook stays on the basic Cooking Station.
    if (set === IRON_COOKING_STATION_ITEMS && COOKING_STATION_ITEMS.has(c.to)) continue;
    set.add(c.to);
  }
}
const FIRE_COOKED_ITEMS = new Set([...COOKING_STATION_ITEMS, ...IRON_COOKING_STATION_ITEMS]);

// Raw/uncooked → cooked mappings (1:1). The game stores these as Smelter
// conversions, not standard Recipes, so the dump extractor misses them —
// we inject a synthetic single-ingredient recipe downstream so Craft
// Materials mode on the Cooking Stations + Stone Oven surfaces the inputs
// the player actually needs to gather.
const COOKING_CONVERSIONS = {
  // Cooking Station
  CookedMeat:                 "RawMeat",
  NeckTailGrilled:            "NeckTail",
  CookedDeerMeat:             "DeerMeat",
  FishCooked:                 "FishRaw",
  CookedChickenMeat:          "ChickenMeat",
  CookedWolfMeat:             "WolfMeat",
  CookedBjornMeat:            "BjornMeat",
  // Iron Cooking Station
  CookedLoxMeat:              "LoxMeat",
  SerpentMeatCooked:          "SerpentMeat",
  CookedBugMeat:              "BugMeat",
  CookedHareMeat:             "HareMeat",
  CookedBoneMawSerpentMeat:   "BoneMawSerpentMeat",
  CookedAsksvinMeat:          "AsksvinMeat",
  CookedVoltureMeat:          "VoltureMeat",
  // Stone Oven
  Bread:                      "BreadDough",
  LoxPie:                     "LoxPieUncooked",
  FishAndBread:               "FishAndBreadUncooked",
  MeatPlatter:                "MeatPlatterUncooked",
  HoneyGlazedChicken:         "HoneyGlazedChickenUncooked",
  MisthareSupreme:            "MisthareSupremeUncooked",
  MagicallyStuffedShroom:     "MagicallyStuffedShroomUncooked",
  PiquantPie:                 "PiquantPieUncooked",
  RoastedCrustPie:            "RoastedCrustPieUncooked",
  VikingCupcake:              "VikingCupcakeUncooked",
};
for (const st of DUMP_STATIONS) {
  if (!COOKING_STATION_PREFABS[st.prefab]) continue;
  for (const c of st.conversions || []) {
    if (!COOKING_CONVERSIONS[c.to]) COOKING_CONVERSIONS[c.to] = c.from;
  }
}

// ── Determine source (how to obtain) ──
function getSource(prefab, recipe, itemDrops) {
  const sources = [];
  // DLC-gated items — recipes exist but require Steam DLC ownership
  if (prefab === "CapeOdin" || prefab === "HelmetOdin" || prefab === "TankardOdin") {
    return ["DLC (Unobtainable)"];
  }
  if (VENDOR_ONLY_PREFABS.has(prefab)) {
    sources.push("Vendor");
    return sources;
  }
  // Items sold by vendors (may also be craftable)
  if (prefab === "FishingRod" || prefab === "Sparkler" || prefab === "BarberKit") {
    sources.push("Vendor");
  }
  if (FIRE_COOKED_ITEMS.has(prefab)) {
    sources.push("Cooking");
    return sources;
  }
  if (recipe) sources.push("Crafting");

  // Separate creature drops from world drops
  const creatureDrops = (itemDrops || []).filter(d => d.creaturePrefab !== null && !d.worldDropType);
  const worldDrops = (itemDrops || []).filter(d => d.worldDropType);

  if (creatureDrops.length > 0) sources.push("Creature Drop");

  // Add world-drop source types
  const worldTypes = new Set(worldDrops.map(d => d.worldDropType));
  if (worldTypes.has("Tree")) sources.push("Tree");
  if (worldTypes.has("Rock")) sources.push("Mining");
  if (worldTypes.has("Destructible")) sources.push("Destructible");
  if (worldTypes.has("Pickup")) sources.push("Pickup");
  if (worldTypes.has("Chest")) sources.push("Chest Loot");
  // Idols have no recipe and no drop table in the dump - they are chest loot only.
  if (IDOL_PREFAB.test(prefab) && !sources.includes("Chest Loot")) sources.push("Chest Loot");

  const p = prefab.toLowerCase();
  if ((p.includes("ore") || (p.includes("scrap") && !p.includes("leather"))) && !sources.includes("Mining")) sources.push("Mining");
  if (p.includes("trophy") && !sources.includes("Creature Drop")) sources.push("Creature Drop");
  if (p.includes("seed") && !sources.includes("Pickup")) sources.push("Pickup");
  if ((p.includes("mushroom") || p.includes("thistle") || p.includes("carrot") ||
      p.includes("turnip") || p.includes("onion") || p.includes("barley") ||
      p.includes("flax")) && !sources.includes("Foraging")) sources.push("Foraging");

  if (sources.length === 0) sources.push("Pickup");
  return [...new Set(sources)];
}

// ── Map crafting station tokens to display names ──
function mapStation(stationToken) {
  if (!stationToken) return "";
  const resolved = loc(stationToken);
  // Common mapping
  const map = {
    "$piece_workbench": "Workbench",
    "$piece_forge": "Forge",
    "$piece_cauldron": "Cauldron",
    "$piece_stonecutter": "Stonecutter",
    "$piece_artisanstation": "Artisan Table",
    "$piece_blackforge": "Black Forge",
    "$piece_magetable": "Galdr Table",
    "$piece_runeforge": "Rune Forge",
    "$piece_meadcauldron": "Mead Ketill",
    "$piece_preptable": "Food Preparation Table",
  };
  return map[stationToken] || resolved || stationToken;
}

// ── Build stats array for an item ──
function buildStats(item) {
  const stats = [];
  // Staves and bombs carry no damage on the item — it lives on the projectile
  // their attack fires. Valheim 1.0's Orb of Ahri, Frost Orbs, Spirit Caller and
  // Dynamite all read as "no damage" off the item alone. Older staves (Fireball,
  // Ice Shards) happen to duplicate the numbers onto the item, which is why this
  // never showed up before. Prefer the item's own damage; fall back to the
  // projectile's. Needs MegaDataExtractor 1.8.0+ — absent on older dumps.
  const itemDamage = item.damages;
  const itemHasDamage = itemDamage && Object.keys(itemDamage).some(
    (k) => k !== "pickaxe" && k !== "chop" && itemDamage[k] > 0
  );
  const usingProjectile = !itemHasDamage && !!item.projectileDamage;
  // Damage that comes from an Aoe is an explosion, not a hit — say so, and give
  // the radius, because "140 blunt" means something different over 3 metres.
  const isBlast = usingProjectile && item.projectileDamageFrom === "Aoe";
  const d = usingProjectile ? item.projectileDamage : itemDamage;
  // A projectile has no per-level table of its own; upgrades scale it elsewhere.
  const dpl = usingProjectile
    ? { damage: 0, blunt: 0, slash: 0, pierce: 0, fire: 0, frost: 0, lightning: 0, poison: 0, spirit: 0 }
    : item.damagesPerLevel;
  const isWeapon = ["OneHandedWeapon", "TwoHandedWeapon", "TwoHandedWeaponLeft", "Bow", "Torch"].includes(item.itemType);
  const isArmor = ["Chest", "Legs", "Helmet", "Shoulder", "Shield", "Trinket", "Utility"].includes(item.itemType);
  const isShield = item.itemType === "Shield";
  const hasSkill = item.skillType && item.skillType !== "None";
  // Valheim's ItemDrop prefab ships a placeholder 10-point hit that Iron Gate
  // never zeroed on things you hold but don't swing: 71 of 72 trophies, 25
  // helmets, 16 shields and all 114 beards/hairstyles. It is leftover template
  // data, not balance —
  //   · flat 10 whether it's a Bronze Helmet or the Crown of Valheim, a Banded
  //     Shield or a Flametal Tower Shield;
  //   · parked in `blunt` on some prefabs and the generic `damage` on others;
  //   · absent on 32 helmets, 7 shields and TrophyKvastur, which behave no
  //     differently from their stat-carrying twins.
  // Publishing it as "Blunt 10" told players a trophy is a weapon. Suppress a
  // lone 10 on anything that has no attack of its own; a real value (Torch 4
  // blunt + 15 fire, Fishing Rod 5, the 80/85 on Jotun gear) still comes
  // through, and weapon types are never touched.
  const DAMAGE_FIELDS = ["damage", "blunt", "slash", "pierce", "fire", "frost",
    "lightning", "poison", "spirit"];
  const damageTotal = DAMAGE_FIELDS.reduce((sum, k) => sum + (d[k] || 0), 0);
  const placeholderDamage = !isWeapon && !usingProjectile && damageTotal === 10 &&
    (d.blunt === 10 || d.damage === 10) && !(d.chop > 0) && !(d.pickaxe > 0);
  const hasDamage = !placeholderDamage && (d.slash > 0 || d.pierce > 0 || d.blunt > 0 ||
    d.fire > 0 || d.frost > 0 || d.lightning > 0 || d.poison > 0 || d.spirit > 0 || d.damage > 0);
  
  // A per-level bonus is meaningless on an item that cannot be upgraded. The
  // Crown of Valheim ships with armorPerLevel = 2 but maxQuality = 1, so it read
  // "50 (+2/lvl)" for an upgrade that can never happen. Trust maxQuality, not the
  // per-level field.
  const upgradable = (item.maxQuality || 1) > 1;
  const perLvl = (v) => (upgradable && v > 0 ? ` (+${v}/lvl)` : "");

  // Damage stats — only for weapons/tools with actual damage
  if (isWeapon || hasDamage) {
    if (d.slash > 0) stats.push({ label: "Slash", value: `${d.slash}` + perLvl(dpl.slash) });
    if (d.pierce > 0) stats.push({ label: "Pierce", value: `${d.pierce}` + perLvl(dpl.pierce) });
    if (d.blunt > 0) stats.push({ label: "Blunt", value: `${d.blunt}` + perLvl(dpl.blunt) });
    if (d.fire > 0) stats.push({ label: "Fire", value: `${d.fire}` + perLvl(dpl.fire) });
    if (d.frost > 0) stats.push({ label: "Frost", value: `${d.frost}` + perLvl(dpl.frost) });
    if (d.lightning > 0) stats.push({ label: "Lightning", value: `${d.lightning}` + perLvl(dpl.lightning) });
    if (d.poison > 0) stats.push({ label: "Poison", value: `${d.poison}` + perLvl(dpl.poison) });
    if (d.spirit > 0) stats.push({ label: "Spirit", value: `${d.spirit}` + perLvl(dpl.spirit) });
    if (d.damage > 0) stats.push({ label: "Damage", value: `${d.damage}` + perLvl(dpl.damage) });
  }

  // Chop/pickaxe (for tools)
  if (d.chop > 0) stats.push({ label: "Chop", value: `${d.chop}` });
  if (d.pickaxe > 0) stats.push({ label: "Pickaxe", value: `${d.pickaxe}` });

  // Armor — only for armor/shield/utility items
  if (isBlast && item.projectileDamageRadius > 0) {
    stats.push({ label: "Blast Radius", value: `${item.projectileDamageRadius}m` });
  }
  if (isArmor && item.armor > 0) stats.push({ label: "Armor", value: `${item.armor}` + perLvl(item.armorPerLevel) });

  // Block — shields always block; weapons only when they're a real melee weapon
  // (the hasDamage test is what keeps bombs and throwables out). Gating shields
  // on damage too meant the six that carry no placeholder 10 — Wood, Roots,
  // Iron Square and the bronze/iron/gold bucklers — published no Block or Parry
  // at all, hiding the 2.5x parry that is the whole point of a buckler.
  const canBlock = isShield || (isWeapon && hasSkill && hasDamage);
  if (canBlock && hasSkill && item.blockPower > 0) {
    stats.push({ label: "Block", value: `${item.blockPower}` + perLvl(item.blockPowerPerLevel) });
  }
  if (canBlock && hasSkill && item.timedBlockBonus > 1) {
    stats.push({ label: "Parry Bonus", value: `${item.timedBlockBonus}x` });
  }

  // Backstab — only for weapons with a real skill type and actual damage
  if (isWeapon && hasSkill && item.backstabBonus > 1 && hasDamage) {
    stats.push({ label: "Backstab", value: `${item.backstabBonus}x` });
  }

  // Knockback — only for weapons with a real skill type and actual damage
  if (isWeapon && hasSkill && item.attackForce > 0 && hasDamage) {
    stats.push({ label: "Knockback", value: `${item.attackForce}` });
  }

  // Movement penalty
  if (item.movementModifier < 0) stats.push({ label: "Movement", value: `${(item.movementModifier * 100).toFixed(0)}%` });

  // Food stats
  if (item.food > 0) stats.push({ label: "Health", value: `${item.food}` });
  if (item.foodStamina > 0) stats.push({ label: "Stamina", value: `${item.foodStamina}` });
  if (item.foodEitr > 0) stats.push({ label: "Eitr", value: `${item.foodEitr}` });
  if (item.foodBurnTime > 0) stats.push({ label: "Duration", value: `${Math.round(item.foodBurnTime / 60)}m` });
  if (item.foodRegen > 0) stats.push({ label: "Regen", value: `${item.foodRegen}/tick` });

  // Quality
  if (item.maxQuality > 1) stats.push({ label: "Max Quality", value: `${item.maxQuality}` });

  // Set bonus
  if (item.setName) stats.push({ label: "Set", value: `${item.setName} (${item.setSize}pc)` });

  return stats;
}

// ══════════════════════════════════════════════════════════════
//  MAIN CONVERSION
// ══════════════════════════════════════════════════════════════

console.log("Processing dump...");
console.log(`  Items: ${items.length}`);
console.log(`  Recipes: ${recipes.length}`);
console.log(`  Creatures: ${creatureDrops.length}`);
console.log(`  Pieces: ${pieces.length}`);
console.log(`  Localization: ${Object.keys(localization).length}`);

const converted = [];
const seenIds = new Set();

// Pre-pass: collect feast material recipe data for merging into base feast entries
// Feast*_Material items are craft intermediates with the same display name as the base feast.
// We skip them as standalone entries and merge their recipe/station/description into the base.
const feastMaterialMap = {};
for (const item of items) {
  if (item.prefab.endsWith("_Material") && item.prefab.startsWith("Feast")) {
    const basePrefab = item.prefab.replace("_Material", "");
    feastMaterialMap[basePrefab] = {
      recipe: recipeMap[item.prefab],
      description: item.description,
      stack: item.maxStackSize,
    };
  }
}
// Note: Oven food intermediates (BreadDough, LoxPieUncooked, etc.) are NO LONGER merged
// into cooked products. They exist as standalone Food Prep Table items, and the cooked
// products come from the Stone Oven (a processing station).

// Process items
for (const item of items) {
  if (isInternalItem(item)) continue;
  if (seenIds.has(item.prefab)) continue;
  
  // Skip DvergerArbalest_shoot variants (these are attack actions, not the actual crossbow)
  if (item.prefab.includes("_shoot")) continue;

  // Skip feast material variants (merged into base entries above)
  if (item.prefab.endsWith("_Material") && item.prefab.startsWith("Feast")) continue;
  
  const name = loc(item.name);
  if (!name || name.startsWith("$")) continue; // Skip if localization failed

  // For feast items, use the material variant's recipe/station/description
  const feastMat = feastMaterialMap[item.prefab];
  const recipe = feastMat ? feastMat.recipe : recipeMap[item.prefab];
  const itemDrops = dropLookup[item.prefab];
  const biomes = guessBiomes(item.prefab, recipe);
  
  // Upgrade-only (see UPGRADE_ONLY_ITEMS): no base craft, no crafting station;
  // the recipe still drives upgradeCosts, at upgradeStation.
  const upgradeOnly = !!recipe && UPGRADE_ONLY_ITEMS.has(item.prefab);
  const recipeIngredients = recipe && !upgradeOnly ? recipe.resources
    .filter(r => r.item && r.amount > 0)
    .map(r => ({
      id: r.item,
      name: loc(findItemName(r.item)),
      amount: r.amount,
    })) : [];

  // Cooking Station outputs use Smelter conversions, not standard Recipes —
  // inject a synthetic 1:1 ingredient so Craft Materials mode surfaces the
  // raw meats.
  if (recipeIngredients.length === 0 && COOKING_CONVERSIONS[item.prefab]) {
    const rawId = COOKING_CONVERSIONS[item.prefab];
    recipeIngredients.push({
      id: rawId,
      name: loc(findItemName(rawId)),
      amount: 1,
    });
  }

  // Build upgrade costs (level 2+). Mirrors the 1.0 IL exactly:
  //   Piece.Requirement.GetAmount(q) = floor(mult * amountPerLevel), where
  //     mult = q < 4 ? q - 1 : 4 + (q - 4) / 2   (float divide: Q5 = 4.5x)
  //   (+ m_amount for an upgraderResource, which we skip: Idols are a
  //   refinement flag, not a cost).
  //   Recipe.GetRequiredStationLevel(q) = max(1, minStationLevel) + (q - 1)
  // Writing amountPerLevel flat and stationLevel = q under-priced Q3+ (Bronze
  // Sword Q3 showed 4 Bronze, really 8) and under-gated late stations (Black
  // Metal Sword Q2 needs Forge 5, not 2).
  const upgradeCosts = [];
  if (item.maxQuality > 1 && recipe) {
    const baseStationLevel = Math.max(1, recipe.minStationLevel || 1);
    for (let lvl = 2; lvl <= item.maxQuality; lvl++) {
      const mult = lvl < 4 ? lvl - 1 : 4 + (lvl - 4) / 2;
      const resources = recipe.resources
        .filter(r => r.item && r.amountPerLevel > 0 && !r.upgraderResource)
        .map(r => ({
          id: r.item,
          name: loc(findItemName(r.item)),
          amount: Math.floor(mult * r.amountPerLevel),
        }))
        .filter(r => r.amount > 0);
      if (resources.length > 0) {
        upgradeCosts.push({
          level: lvl,
          stationLevel: baseStationLevel + (lvl - 1),
          resources,
        });
      }
    }
  }
  
  const drops = [];  // Items don't have drops — creatures do

  // Build worldSources from WORLD_DROPS (grouped by source name)
  const worldSources = [];
  const wdEntries = WORLD_DROPS[item.prefab];
  if (wdEntries) {
    const grouped = {};
    for (const wd of wdEntries) {
      if (!grouped[wd.source]) grouped[wd.source] = { source: wd.source, type: wd.type, biomes: [] };
      if (!grouped[wd.source].biomes.includes(wd.biome)) grouped[wd.source].biomes.push(wd.biome);
    }
    worldSources.push(...Object.values(grouped));
  }

  const resolvedType = mapItemType(item.itemType, item.prefab, item);
  const isClothing = resolvedType === "Clothing";
  
  // For clothing items, strip per-level stats and Max Quality (they don't upgrade)
  let stats = buildStats(item);
  if (isClothing) {
    stats = stats
      .filter(s => s.label !== "Max Quality")
      .map(s => s.value.includes("/lvl") ? { label: s.label, value: `${parseInt(s.value)}` } : s);
  }

  const entry = {
    id: item.prefab,
    token: item.name || "",
    name: name,
    type: resolvedType,
    subcategory: mapSubcategory(item.itemType, item.prefab, item),
    description: loc(item.description) || (feastMat ? loc(feastMat.description) : ""),
    biomes: biomes,
    source: getSource(item.prefab, recipe, itemDrops),
    station: COOKING_STATION_ITEMS.has(item.prefab) ? "Cooking Station"
           : IRON_COOKING_STATION_ITEMS.has(item.prefab) ? "Iron Cooking Station"
           : STONE_OVEN_ITEMS.has(item.prefab) ? "Stone Oven"
           : upgradeOnly ? ""
           : (recipe
               // Final meads inherit a MeadBase's Mead-Ketill recipe but are
               // produced at the Fermenter. MeadBase items themselves stay at
               // Mead Ketill (their actual crafting station).
               ? (resolvedType === "Potion"
                   && mapStation(recipe.craftingStation) === "Mead Ketill"
                   && !item.prefab.startsWith("MeadBase")
                   ? "Fermenter"
                   : mapStation(recipe.craftingStation))
               : ""),
    stationLevel: recipe && !upgradeOnly ? recipe.minStationLevel : 0,
    ...(upgradeOnly ? { upgradeStation: mapStation(recipe.craftingStation) } : {}),
    maxQuality: isClothing ? 1 : item.maxQuality,
    stack: feastMat ? feastMat.stack : item.maxStackSize,
    weight: item.weight,
    value: item.value,
    recipe: recipeIngredients,
    upgradeCosts: upgradeCosts,
    drops: drops,
    worldSources: worldSources,
    stats: stats,
    // Summon staves — Dead Raiser, Spirit Caller, Frost Orbs — carry no damage
    // anywhere, because the thing they call up does the hitting. Naming the
    // summon is the useful answer; an empty stat block is not.
    ...(item.summons && item.summons.length
      ? {
          summons: item.summons.map((p) => {
            // These are variant prefabs of real creatures — Bjorn_spiritcaller,
            // Skeleton_Friendly, Troll_Summoned — and none are localised, so the
            // raw name leaks through as "Bjorn spiritcaller". Resolve the base
            // creature and mark it as summoned.
            const base = p.replace(/_(spiritcaller|Friendly|Summoned)$/i, "");
            const resolved = loc(findCreatureName(base)) || findCreatureName(base) || base;
            return { id: p, name: base === p ? resolved : `${resolved} (summoned)` };
          }),
        }
      : {}),
    wikiUrl: WIKI_MAP[item.prefab] ? WIKI_MAP[item.prefab][0] : "",
    wikiGroup: WIKI_MAP[item.prefab] && WIKI_MAP[item.prefab][1] ? WIKI_MAP[item.prefab][1] : "",
    // Set effect mechanics — only present on the chest piece of each set,
    // populated by MegaDataExtractor v1.5.0+. `null` for non-chest pieces and
    // for non-armor items. Frontend looks it up by walking the set on demand.
    setEffect: item.setEffect || null,
    ...(buildTrinket(item) ? { trinket: buildTrinket(item) } : {}),
    refinement: REFINEMENT_BY_ITEM[item.prefab]
      ? { id: REFINEMENT_BY_ITEM[item.prefab], name: loc(findItemName(REFINEMENT_BY_ITEM[item.prefab])) }
      : null,
  };
  
  converted.push(entry);
  seenIds.add(item.prefab);
}

// Process creatures (as their own entries with drops)
// Blacklist creature prefabs that are internal/variant/not real enemies
const CREATURE_BLACKLIST = new Set([
  "Charred_Melee_Dyrnwyn", "Charred_Melee_Fader",
  "TrainingDummy", "DvergerTest", "Lox_Calf", "Boar_piggy",
  // Chicken is the juvenile (chick) form — hidden like other juveniles
  // (Lox_Calf/Boar_piggy/Wolf_cub). The adult Hen is surfaced as the tameable.
  "Wolf_cub", "Chicken",
  // NOT "gd_king" — that reads like a greydwarf variant ("gd_") but it is The
  // Elder's prefab name, and blacklisting it left him as the only Forsaken
  // missing from the creature list. enemy_gdking localises to "The Elder".
  "Goblin_Gem",  // Destructible gemstone node, not a creature
]);
const CREATURE_SKIP_PATTERNS = [
  /_nochest$/i, /_Summoned$/i, /Test$/i, /_NonSleeping$/i,
  /Hildir_nochest$/i, /BruteBros/i,
];

// Subcategory overrides for special creatures (minibosses etc)
const CREATURE_SUBCATEGORY_OVERRIDE = {
  "GoblinShaman_Hildir": "Miniboss",
  "GoblinBrute_Hildir": "Miniboss",
  "Skeleton_Hildir": "Miniboss",
  "Cultist_Hildir": "Miniboss",
};

// Creatures that can be tamed (fed their preferred food until friendly).
//
// This is the FALLBACK only. MegaDataExtractor 1.7.0+ reads `tameable` and
// `tameFoods` straight off each prefab (Tameable + MonsterAI.m_consumeItems), and
// the dump wins wherever it has an answer. Hand-maintaining this list is how
// Valheim 1.0's tameable Moose came to be missing — a new tameable creature
// should need no code change at all now.
const TAMEABLE_CREATURES = new Set([
  "Boar",
  "Wolf",
  "Lox",
  "Asksvin",
  "Chicken",
  "Hen",
  "Moose", // Deep North, Valheim 1.0
]);

// Foods each tameable creature accepts (prefab IDs, in display order).
// Sourced from valheim.fandom.com/wiki/Taming + per-creature wiki pages.
const TAMEABLE_CREATURE_FOODS = {
  Boar:    ["Raspberry", "Blueberries", "Carrot", "Turnip", "Mushroom", "Onion"],
  Wolf:    ["RawMeat", "DeerMeat", "NeckTail", "LoxMeat", "FishRaw", "SerpentMeat", "Sausages"],
  Lox:     ["Barley", "Cloudberry", "Flax"],
  Asksvin: ["MushroomSmokePuff", "Vineberry", "Fiddleheadfern"],
  // Chicken (chick form) tames as it eats and grows; Hen eats the same to breed.
  // Eats seeds + Barley + Dandelion — NOT Barley flour, and cannot eat Fir cones.
  Chicken: ["Dandelion", "Barley", "BeechSeeds", "BirchSeeds", "CarrotSeeds", "OnionSeeds", "TurnipSeeds"],
  Hen:     ["Dandelion", "Barley", "BeechSeeds", "BirchSeeds", "CarrotSeeds", "OnionSeeds", "TurnipSeeds"],
};

for (const cd of creatureDrops) {
  if (seenIds.has(cd.creature)) continue;
  if (CREATURE_BLACKLIST.has(cd.creature)) continue;
  if (CREATURE_SKIP_PATTERNS.some(p => p.test(cd.creature))) continue;
  
  const name = findCreatureName(cd.creature);
  if (!name) continue;
  
  // Strip any remaining Unity rich text from creature names
  const cleanName = stripRichText(name);
  
  const drops = cd.drops
    .filter(d => d.prefab)
    .map(d => ({
      id: d.prefab,
      name: loc(findItemName(d.prefab)),
      chance: d.chance,
      min: d.min,
      max: d.max,
    }));
  
  const creatureBiomes = BIOME_OVERRIDE[cd.creature] || [];
  const biome = creatureBiomes.length > 0 ? creatureBiomes[0] : guessCreatureBiome(cd.creature);
  const biomeList = creatureBiomes.length > 0 ? creatureBiomes : (biome ? [biome] : []);
  
  const isBoss = cd.boss === true || cd.health >= 5000;
  const hp = cd.health;

  // ── Stats array ──
  const stats = [];

  // Health — bosses get flat value, regular creatures get /lvl for star tabs
  if (isBoss) {
    stats.push({ label: "Health", value: `${hp}` });
  } else {
    // Stars: 1★=2x HP, 2★=3x HP → perLevel = base
    stats.push({ label: "Health", value: `${hp}/${hp}lvl` });
  }

  // ── Attack damage (from new extractor fields) ──
  if (cd.attacks && cd.attacks.length > 0) {
    // Deduplicate: group by resolved name, keep highest total damage per name
    const atkMap = new Map(); // name → {atk, totalDmg}
    for (const atk of cd.attacks) {
      const totalDmg = (atk.damage || 0) + (atk.blunt || 0) + (atk.slash || 0) + (atk.pierce || 0) +
        (atk.fire || 0) + (atk.frost || 0) + (atk.lightning || 0) + (atk.poison || 0) + (atk.spirit || 0);
      if (totalDmg <= 0) continue;
      const atkName = loc(atk.name) || "Attack";
      if (!atkMap.has(atkName) || totalDmg > atkMap.get(atkName).totalDmg) {
        atkMap.set(atkName, { atk, totalDmg });
      }
    }

    for (const [atkName, { atk, totalDmg }] of atkMap) {
      // Star damage scaling: 1★=1.5x, 2★=2x → perLevel = base * 0.5
      if (isBoss) {
        stats.push({ label: atkName, value: `${totalDmg}` });
      } else {
        const perLvl = Math.round(totalDmg * 0.5);
        stats.push({ label: atkName, value: `${totalDmg}/${perLvl}lvl` });
      }

      // Per-type breakdown
      const dmgTypes = [];
      if (atk.blunt > 0) dmgTypes.push(`Blunt ${atk.blunt}`);
      if (atk.slash > 0) dmgTypes.push(`Slash ${atk.slash}`);
      if (atk.pierce > 0) dmgTypes.push(`Pierce ${atk.pierce}`);
      if (atk.fire > 0) dmgTypes.push(`Fire ${atk.fire}`);
      if (atk.frost > 0) dmgTypes.push(`Frost ${atk.frost}`);
      if (atk.lightning > 0) dmgTypes.push(`Lightning ${atk.lightning}`);
      if (atk.poison > 0) dmgTypes.push(`Poison ${atk.poison}`);
      if (atk.spirit > 0) dmgTypes.push(`Spirit ${atk.spirit}`);
      if (atk.damage > 0) dmgTypes.push(`Physical ${atk.damage}`);
      if (dmgTypes.length > 0 && dmgTypes.length < 5) {
        // Only show type breakdown if it's interesting (not too many types)
        stats.push({ label: `${atkName} Types`, value: dmgTypes.join(", ") });
      }
    }
  }

  // ── Attack damage types the creature deals ──
  const dealsDamage = new Set();
  if (cd.attacks) {
    for (const atk of cd.attacks) {
      if (atk.blunt > 0) dealsDamage.add("Blunt");
      if (atk.slash > 0) dealsDamage.add("Slash");
      if (atk.pierce > 0) dealsDamage.add("Pierce");
      if (atk.fire > 0) dealsDamage.add("Fire");
      if (atk.frost > 0) dealsDamage.add("Frost");
      if (atk.lightning > 0) dealsDamage.add("Lightning");
      if (atk.poison > 0) dealsDamage.add("Poison");
      if (atk.spirit > 0) dealsDamage.add("Spirit");
    }
  }

  // ── Damage resistances / weaknesses (structured on creatureInfo, not stats) ──
  const resist = [];
  const weak = [];
  const immune = [];
  const neutral = [];
  const veryWeak = [];
  const veryResist = [];
  if (cd.damageModifiers) {
    const dm = cd.damageModifiers;
    // All damage types including tool damage (chop / pickaxe)
    const combatTypes = ["blunt", "slash", "pierce", "chop", "pickaxe", "fire", "frost", "lightning", "poison", "spirit"];

    for (const t of combatTypes) {
      const mod = dm[t];
      const label = t.charAt(0).toUpperCase() + t.slice(1);
      if (!mod || mod === "Normal") { neutral.push(label); continue; }
      // "Ignore" = creature takes no damage from this type = effectively Immune
      if (mod === "Immune" || mod === "Ignore") immune.push(label);
      else if (mod === "Resistant" || mod === "VeryResistant") resist.push(label);
      else if (mod === "Weak" || mod === "VeryWeak") weak.push(label);
      // Valheim grades these in two tiers and flattening them lost real
      // information — The Elder is VERY weak to fire where a Skeleton is merely
      // weak, and Bonemass is VERY resistant to pierce. These parallel lists keep
      // weakTo/resistantTo intact (the damage-type filters read those) while
      // letting the UI mark the stronger tier.
      if (mod === "VeryWeak") veryWeak.push(label);
      else if (mod === "VeryResistant") veryResist.push(label);
    }
  }

  // ── Faction (pretty-print: strip trailing "Monsters") ──
  const factionPretty = cd.faction
    ? cd.faction.replace(/Monsters$/, "")
    : "";

  const entry = {
    id: cd.creature,
    token: "",
    name: cleanName,
    type: "Creature",
    subcategory: isBoss ? "Boss" : (CREATURE_SUBCATEGORY_OVERRIDE[cd.creature] || "Creature"),
    description: "",
    biomes: biomeList,
    source: biomeList.length > 0 ? [...biomeList] : ["World"],
    station: "",
    stationLevel: 0,
    maxQuality: isBoss ? 1 : 3,
    stack: 1,
    weight: 0,
    value: 0,
    recipe: [],
    upgradeCosts: [],
    drops: drops,
    worldSources: [],
    stats: stats,
    // The dump is authoritative when it carries taming data; the hardcoded sets
    // only cover dumps predating MegaDataExtractor 1.7.0.
    ...((typeof cd.tameable === "boolean" ? cd.tameable : TAMEABLE_CREATURES.has(cd.creature))
      ? { tameable: true }
      : {}),
    ...(() => {
      const foods = (cd.tameFoods && cd.tameFoods.length ? cd.tameFoods : null)
        ?? TAMEABLE_CREATURE_FOODS[cd.creature]
        ?? null;
      return foods ? { tameFoods: foods } : {};
    })(),
    ...(factionPretty ? { faction: factionPretty } : {}),
    ...(typeof cd.staggerDamageFactor === "number"
      ? { staggerLimit: `${Math.round(cd.staggerDamageFactor * 100)}%` }
      : {}),
    ...(dealsDamage.size > 0 ? { dealsDamage: Array.from(dealsDamage) } : {}),
    ...(immune.length > 0 ? { immuneTo: immune } : {}),
    ...(resist.length > 0 ? { resistantTo: resist } : {}),
    ...(weak.length > 0 ? { weakTo: weak } : {}),
    ...(veryWeak.length > 0 ? { veryWeakTo: veryWeak } : {}),
    ...(veryResist.length > 0 ? { veryResistantTo: veryResist } : {}),
    ...(neutral.length > 0 ? { neutralTo: neutral } : {}),
    wikiUrl: WIKI_MAP[cd.creature] ? WIKI_MAP[cd.creature][0] : "",
    wikiGroup: WIKI_MAP[cd.creature] && WIKI_MAP[cd.creature][1] ? WIKI_MAP[cd.creature][1] : "",
  };
  
  converted.push(entry);
  seenIds.add(cd.creature);
}

/**
 * Stats for a build piece: what it adds to Rested, and whether it keeps monsters
 * out.
 *
 * Comfort alone is misleading without the GROUP. Valheim only counts the best
 * piece in each comfort group, so five chairs is still one chair's worth — the
 * group is the part that decides whether placing another one does anything.
 * Pieces with no group (Maypole, Yule tree) stack freely with everything else.
 */
function buildPieceStats(p) {
  const stats = [];
  if (p.comfort > 0) {
    stats.push({ label: "Comfort", value: `${p.comfort}` });
    const group = p.comfortGroup && p.comfortGroup !== "None" ? p.comfortGroup : null;
    stats.push({
      label: "Comfort Group",
      value: group ? group : "Ungrouped (always counts)",
    });
  }
  // Spawn suppression. SpawnSystem.IsSpawnPointGood rejects any spawn point
  // inside a PlayerBase area outright, so this is a hard exclusion zone rather
  // than a reduced spawn rate. Needs MegaDataExtractor 1.9.0+.
  const area = p.effectArea;
  if (area && area.radius > 0) {
    const blocks = (area.type || "").split(",").map((t) => t.trim());
    if (blocks.includes("PlayerBase") || blocks.includes("NoMonsters")) {
      stats.push({ label: "No-Spawn Radius", value: `${area.radius}m` });
      stats.push({
        label: "No-Spawn Shape",
        value:
          area.shape === "Sphere"
            ? "Spherical"
            : area.shape === "Capsule"
              ? `Cylindrical${area.height > 0 ? ` (${area.height}m tall)` : ""}`
              : "Box",
      });
    }
  }
  return stats;
}

// Process build pieces
for (const p of pieces) {
  if (seenIds.has(p.prefab)) continue;
  if (isWorldPiece(p.prefab)) continue;
  
  // A few pieces share one localisation token across differently sized variants,
  // so they all render with the same name. The pots get Small/Medium/Large from
  // the game; the Yuleklapps don't, so size them the same way by hand.
  const PIECE_NAME_FORCE = {
    piece_gift1: "Small Yuleklapp",   // 1 slot
    piece_gift2: "Medium Yuleklapp",  // 2 slots
    piece_gift3: "Large Yuleklapp",   // 3 slots
  };
  const name = PIECE_NAME_FORCE[p.prefab] || loc(p.name);
  if (!name || name.startsWith("$")) continue;
  if (name === "yourare dead") continue; // Internal
  
  const recipeIngredients = (p.resources || [])
    .filter(r => r.item)
    .map(r => ({
      id: r.item,
      name: loc(findItemName(r.item)),
      amount: r.amount,
    }));
  
  // Skip pieces with no recipe (internal/debug)
  if (recipeIngredients.length === 0) continue;
  
  const isPlantablePiece = isPlantablePrefab(p.prefab);
  const entry = {
    id: p.prefab,
    token: p.name || "",
    name: name,
    type: isPlantablePiece ? "Plantable" : "BuildPiece",
    subcategory: isPlantablePiece ? "Sapling" : mapPieceCategory(p.category),
    description: loc(p.description),
    biomes: guessBiomes(p.prefab, { resources: p.resources || [] }),
    source: isPlantablePiece ? ["Planting"] : ["Building"],
    station: p.craftingStation ? mapStation(p.craftingStation) : "",
    stationLevel: 0,
    maxQuality: 1,
    stack: 1,
    weight: 0,
    value: 0,
    recipe: recipeIngredients,
    upgradeCosts: [],
    drops: [],
    worldSources: [],
    stats: buildPieceStats(p),
    wikiUrl: WIKI_MAP[p.prefab] ? WIKI_MAP[p.prefab][0] : "",
    wikiGroup: WIKI_MAP[p.prefab] && WIKI_MAP[p.prefab][1] ? WIKI_MAP[p.prefab][1] : "",
    ...(isPlantablePiece ? { plantable: true } : {}),
  };

  converted.push(entry);
  seenIds.add(p.prefab);
}

// ── Generate WorldObject entries for Loot Chests ──
for (const [chestName, data] of Object.entries(CHEST_LOOT)) {
  const chestId = "LootChest_" + chestName.replace(/\s+/g, "");
  if (seenIds.has(chestId)) continue;
  const drops = data.items.map(id => ({
    id,
    name: loc(findItemName(id)) || id,
    chance: 1,
    min: 1,
    max: 1,
  }));
  converted.push({
    id: chestId,
    token: "",
    name: chestName,
    type: "WorldObject",
    subcategory: "Loot Chest",
    description: `A loot chest found in the ${data.biome} biome.`,
    biomes: [data.biome],
    source: ["World"],
    station: "",
    stationLevel: 0,
    maxQuality: 1,
    stack: 1,
    weight: 0,
    value: 0,
    recipe: [],
    upgradeCosts: [],
    drops: drops,
    worldSources: [],
    stats: [],
    wikiUrl: CHEST_WIKI,
    wikiGroup: "Loot chests",
  });
  seenIds.add(chestId);
}

// ── Generate WorldObject entries for Creature Spawners ──
for (const [spawnerName, def] of Object.entries(SPAWNER_DEFS)) {
  if (seenIds.has(def.prefabId)) continue;
  const drops = def.creatures.map(c => {
    const cName = findCreatureName(c.id);
    return {
      id: c.id,
      name: loc(cName) || cName || c.id,
      chance: c.chance,
      min: 1,
      max: 1,
    };
  });
  converted.push({
    id: def.prefabId,
    token: "",
    name: spawnerName,
    type: "WorldObject",
    subcategory: "Creature Spawner",
    description: "",
    biomes: def.biomes,
    source: ["World"],
    station: "",
    stationLevel: 0,
    maxQuality: 1,
    stack: 1,
    weight: 0,
    value: 0,
    recipe: [],
    upgradeCosts: [],
    drops: drops,
    worldSources: [],
    stats: [{ label: "Health", value: `${def.health}` }],
    wikiUrl: def.wikiUrl,
    wikiGroup: "",
  });
  seenIds.add(def.prefabId);
}

function findItemName(prefab) {
  const item = items.find(i => i.prefab === prefab);
  if (item) return item.name;
  // Try pieces
  const piece = pieces.find(p => p.prefab === prefab);
  if (piece) return piece.name;
  // Fallback: clean up prefab name
  return prefab.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function guessCreatureBiome(prefab) {
  // Check BIOME_OVERRIDE first (authoritative for edge cases)
  if (BIOME_OVERRIDE[prefab]) return BIOME_OVERRIDE[prefab][0];
  // The game's own faction beats any name pattern: Greydwarf_Frozen, GoblinDeepNorth,
  // TrollFrost (Gammeltroll), Skeleton_DeepNorth and the Mórkhalla Pulps are all
  // DeepNorth-faction, but "greydwarf"/"goblin"/"troll"/"blob" filed them lower down.
  if (CREATURE_FACTION[prefab] === "DeepNorth") return "Deep North";
  // GoblinDeepNorth keeps the Plains faction but only spawns in Mórkhalla.
  if (/deepnorth$/i.test(prefab)) return "Deep North";

  const p = prefab.toLowerCase();
  // Biome-suffixed variants (Skeleton_Meadows, Skeleton_Swamps_noarcher, Bat_Swamp).
  const suffix = p.match(/_(meadows|swamps?|mountains?)(_noarcher)?$/);
  if (suffix) return { meadows: "Meadows", swamp: "Swamp", swamps: "Swamp", mountain: "Mountain", mountains: "Mountain" }[suffix[1]];
  // ── Deep North (Valheim 1.0). MUST come before the generic patterns: "trollsnow"
  //    contains "troll" and would otherwise be filed under Black Forest. ──
  if (p.includes("trollsnow")) return "Deep North";   // Snow Troll, not a BF troll
  if (p.includes("jotun") || p.includes("moose") || p.includes("elaking") ||
      p.includes("seal") || p.includes("frozenking") ||
      p.includes("barka") || p.includes("frysling") || p.includes("frostwisp") ||
      p.startsWith("aspect_")) return "Deep North";
  if (p === "hen") return "Meadows";                  // Chicken's adult form

  // ── Specific overrides BEFORE generic patterns (order matters!) ──
  if (p.includes("unbjorn")) return "Plains";        // Vile — Plains, not Ashlands
  if (p === "bjorn" || p === "bjorn_sleeping") return "Black Forest"; // Bear — Black Forest, not Ashlands
  if (p === "blobfrost") return "Mountain";            // Frost Blob — Mountain, not Swamp
  if (p === "bloblava") return "Ashlands";             // Lava Blob — Ashlands, not Swamp
  if (p === "blobtar") return "Plains";                // Growth — Plains, not Swamp
  if (p === "skeleton_poison") return "Swamp";         // Rancid Remains — Swamp crypts
  if (p === "dvergerashlands") return "Ashlands";      // Ashlands-specific Dvergr
  if (p === "dvergerdeepnorth") return "Deep North";   // 1.0 Deep North Dvergr
  // Base Dvergr (rogues + mages) are Mistlands
  if (p.startsWith("dverger") || p.startsWith("dvergr")) return "Mistlands";
  
  // ── Generic biome patterns ──
  if (p.includes("charred") || p.includes("morgen") || p.includes("asksvin") || p.includes("volture") ||
      p.includes("fader") || p.includes("bjorn") || p.includes("fallen") ||
      p.includes("lavaman") || p.includes("bonemaw")) return "Ashlands";
  if (p.includes("seeker") || p.includes("gjall") || p.includes("tick") || p === "seekerqueen" || 
      p.includes("hare")) return "Mistlands";
  if (p.includes("goblin") || p.includes("deathsquito") || p.includes("lox") || p.includes("growth")) return "Plains";
  if (p.includes("fenring") || p.includes("wolf") || p.includes("drake") || p.includes("dragon") ||
      p.includes("hatchling") || p.includes("ulv") || p.includes("bat") || p.includes("stonegolem")) return "Mountain";
  if (p.includes("draugr") || p.includes("blob") || p.includes("wraith") || p.includes("leech") ||
      p.includes("surtling") || p.includes("bonemass") || p.includes("abomination") ||
      p.includes("bogwitch") || p.includes("kvastur") || p.includes("writhan")) return "Swamp";
  if (p.includes("troll") || p.includes("greydwarf") || p.includes("skeleton") || p.includes("gdking") ||
      p.includes("ghost")) return "Black Forest";
  if (p.includes("boar") || p.includes("deer") || p.includes("neck") || p.includes("greyling") ||
      p.includes("eikthyr") || p.includes("chicken")) return "Meadows";
  if (p.includes("serpent") || p.includes("leviathan")) return "Ocean";
  return "";
}

function mapPieceCategory(cat) {
  // Match the in-game hammer-menu category labels so the Workbench detail page
  // groups read like the player's build wheel. Ticket 20260425-081018-0c66abac.
  switch (cat) {
    case "BuildingWorkbench": return "Building";
    case "BuildingStonecutter": return "Heavy Build";
    case "Furniture": return "Furniture";
    case "Crafting": return "Crafting";
    case "Food": return "Food Station";
    case "Meads": return "Fermenter";
    case "Misc": return "Miscellaneous";
    case "Feasts": return "Feast";
    case "All": return "Miscellaneous";
    default: return cat;
  }
}

// ── Plantable flag on seeds / crops / mushrooms ──────────────
// These keep their primary type (Material/Food) so they remain in those
// category filters, but get plantable=true so the Plantable filter picks
// them up alongside the sapling pieces.
// Anything a Plantable piece is planted FROM is plantable too (seeds, Barley,
// Flax, the mushrooms), so 1.0's Kale Seeds / Oat Seeds / Seed Poteitr are
// covered without editing PLANTABLE_FLAG.
const plantedFrom = new Set();
for (const entry of converted) {
  if (entry.type === "Plantable") for (const r of entry.recipe || []) plantedFrom.add(r.id);
}
for (const entry of converted) {
  if (PLANTABLE_FLAG.has(entry.id) || plantedFrom.has(entry.id)) {
    entry.plantable = true;
  }
}

// ── Eatable flag on raw foraged plants / berries / mushrooms ──
// Material-typed items you can eat straight from the inventory (berries,
// mushrooms, Honey, Carrot...). Stamped eatable=true so they also surface
// under the Food filter. Read from the game, not a hand list: the item must
// be itemType "Consumable" AND give Health, Stamina or Eitr. That rules out
// the eggs (itemType Misc — the Asksvin Egg hatches, the others get cooked),
// Turnip (Material), and Bukeperries / Toadstool (Consumable, zero food).
const dumpItemByPrefab = Object.fromEntries(items.map((i) => [i.prefab, i]));
const givesFood = (d) => !!d && d.itemType === "Consumable"
  && ((d.food || 0) + (d.foodStamina || 0) + (d.foodEitr || 0)) > 0;
for (const entry of converted) {
  if (entry.type === "Material" && givesFood(dumpItemByPrefab[entry.id])) {
    entry.eatable = true;
  }
}

// ── Build piece biome resolution ─────────────────────────────
// Build pieces aren't in recipeMap, so getItemBiomeTier can't resolve them.
// Use max-tier of ingredients (same logic as crafted items). Plantable
// saplings follow the same rule — their tier is the seed/produce tier.
for (const entry of converted) {
  if (entry.type !== "BuildPiece" && entry.type !== "Plantable") continue;
  if (entry.biomes.length > 0 && entry.biomes.length === 1) continue; // Already set by override
  if (entry.recipe.length === 0) continue;
  
  let maxTier = -1;
  // Check piece crafting station
  const piece = pieces.find(p => p.prefab === entry.id);
  if (piece && piece.craftingStation && STATION_BIOME[piece.craftingStation]) {
    const stationTier = BIOME_TIER[STATION_BIOME[piece.craftingStation]] ?? -1;
    if (stationTier > maxTier) maxTier = stationTier;
  }
  // Check ingredient tiers
  for (const ing of entry.recipe) {
    const ingTier = getItemBiomeTier(ing.id);
    if (ingTier > maxTier) maxTier = ingTier;
  }
  if (maxTier >= 0 && maxTier < BIOME_PROGRESSION.length) {
    entry.biomes = [BIOME_PROGRESSION[maxTier]];
  }
}

// ── Biome inheritance pass ──────────────────────────────────
// For items with no biome that have a recipe, inherit the max-tier biome from ingredients
const convertedMap = {};
for (const e of converted) convertedMap[e.id] = e;

let inherited = 0;
for (const entry of converted) {
  if (entry.biomes.length > 0) continue;
  if (entry.recipe.length === 0) continue;
  // Use max-tier logic (consistent with crafted items) instead of union
  let maxTier = -1;
  for (const ing of entry.recipe) {
    const ingTier = getItemBiomeTier(ing.id);
    if (ingTier > maxTier) maxTier = ingTier;
  }
  if (maxTier >= 0 && maxTier < BIOME_PROGRESSION.length) {
    entry.biomes = [BIOME_PROGRESSION[maxTier]];
    inherited++;
  }
}
console.log(`Inherited biomes for ${inherited} items from their ingredients`);

// ── Cooked-food biome station-and-gating pass ─────────────────
// Cooked foods + crafted potions/meads inherit biomes from BOTH their gating
// ingredients AND their crafting station (incl. station-upgrade tier from
// minStationLevel). Milord's rule: the recipe is only available once you can
// build the station AND obtain every ingredient.
//
// Algorithm per item:
//   1. Station tier from STATION_TIER_INFO[station] + STATION_LEVEL_GATE
//      bump for minStationLevel (e.g. Cauldron Lv 3 needs Silver → Mountain).
//   2. For each ingredient, earliest biome tier (min of biomes).
//   3. Effective tier = max(station_tier, max(ingredient_tier)).
//   4. Compute biomes:
//      - If station gates alone (station_tier strictly greatest):
//          biomes = [station_biome] — you craft AT the station, so the dish
//          lives where the station is first accessible. (You carry lower-tier
//          ingredients with you to the station.)
//      - If ingredient gates alone (some ingredient_tier > station_tier):
//          biomes = INTERSECTION of biome lists of ingredients at effective
//          tier, fallback to UNION if intersection empty.
//      - If tied (station_tier == max ingredient_tier):
//          INTERSECT ingredient biomes with "biomes >= station_tier" filter,
//          since the station can exist anywhere from station_tier onward.
//
// Pass runs multiple times so dependency chains (DeerStew uses CookedDeerMeat)
// converge after their dependencies have been updated.
// Stations relevant to food/potion recipes — name → {tier, biome (first biome)}.
// The biome is where the station is FIRST buildable; the station can be re-built
// in any biome ≥ that tier, so the gating logic treats `biome at station_tier`
// as the floor.
const STATION_TIER_INFO = {
  "Cooking Station":          { tier: 0, biome: "Meadows" },        // wood only
  "Iron Cooking Station":     { tier: 3, biome: "Swamp" },          // Iron (Swamp)
  "Stone Oven":               { tier: 3, biome: "Swamp" },          // Iron + Stone + SurtlingCore
  "Cauldron":                 { tier: 1, biome: "Black Forest" },   // Tin (BF)
  "Mead Ketill":              { tier: 1, biome: "Black Forest" },   // Tin + Copper (BF)
  "Fermenter":                { tier: 1, biome: "Black Forest" },   // FineWood + Bronze + Resin
  "Food Preparation Table":   { tier: 3, biome: "Swamp" },          // Iron
};

// Station-upgrade tiers — recipes with minStationLevel > 1 require the upgrade
// at that level, which itself has biome-tier ingredients. Format: station name
// → array indexed by level (level 1 = base, level 2 = ext1, etc.) of biome tier.
const STATION_LEVEL_GATE = {
  "Cauldron": [
    1, // Lv 1 base (BF)
    3, // Lv 2 spice rack — Turnip (Swamp) is highest
    4, // Lv 3 butcher table — Silver (Mountain)
    5, // Lv 4 pots — Black Metal (Plains)
    6, // Lv 5 mortar — Black Marble (Mistlands)
    7, // Lv 6 rolling pins — Flametal + Ashwood (Ashlands)
  ],
  "Forge": [
    1, // Lv 1 base (BF)
    1, // Lv 2 anvils — Bronze (BF)
    3, // Lv 3 sharpening stone — SharpeningStone (Swamp)
    3, // Lv 4 — Iron (Swamp)
    1, // Lv 5 — Copper (BF)
    3, // Lv 6 — Iron (Swamp)
  ],
  "Workbench": [
    0, // Lv 1 base (Meadows)
    0, // Lv 2 chopping block (Meadows)
    0, // Lv 3 tanning rack (Meadows — Leather Scraps)
    1, // Lv 4 adze (BF — Finewood + Bronze)
    4, // Lv 5 toolshelf (Mountain — Iron + Obsidian)
  ],
  "Black Forge": [
    6, // Lv 1 base (Mistlands)
    6, // Lv 2 vise — Mechanical Spring (Mistlands)
    7, // Lv 3 metalcutter — Flametal (Ashlands)
    7, // Lv 4 gemcutter — Flametal (Ashlands)
  ],
};

function getStationGate(stationName, minLevel) {
  const info = STATION_TIER_INFO[stationName];
  if (!info) return null;
  let tier = info.tier;
  const levels = STATION_LEVEL_GATE[stationName];
  if (levels && minLevel >= 1 && minLevel <= levels.length) {
    const lvlTier = levels[minLevel - 1];
    if (lvlTier > tier) tier = lvlTier;
  }
  // Biome at the gated tier (where the station-with-upgrades first works).
  const biome = tier < BIOME_PROGRESSION.length ? BIOME_PROGRESSION[tier] : info.biome;
  return { tier, biome };
}

const COOKED_FOOD_STATIONS = new Set([
  "Cooking Station", "Iron Cooking Station", "Stone Oven", "Cauldron",
  "Mead Ketill", "Fermenter", "Food Preparation Table",
]);
// Recipes whose ingredient list is "pick 1 of N alternatives", not "use all N".
// The default AND-gating rule (max ingredient tier) wrongly picks the highest-
// tier alternative; for OR recipes we use MIN tier (the cheapest works).
const OR_RECIPE_ALTERNATIVES = new Set([
  "FishRaw", // 12 fish alternatives, any one yields Raw Fish at the Prep Table
]);
function ingredientEarliestTier(ingEntry) {
  let earliest = 999;
  for (const b of ingEntry.biomes || []) {
    const t = BIOME_TIER[b];
    if (typeof t === "number" && t < earliest) earliest = t;
  }
  return earliest;
}
function recomputeCookedBiomes(entry) {
  // Foods + Potions (incl. Mead Bases) + Materials crafted at a recognised
  // food/potion station (covers FishRaw, BreadDough, uncooked intermediates).
  if (entry.type !== "Food" && entry.type !== "Potion" && entry.type !== "Material") return false;
  if (!COOKED_FOOD_STATIONS.has(entry.station)) return false;
  if (!entry.recipe || entry.recipe.length === 0) return false;

  const stationGate = getStationGate(entry.station, entry.stationLevel || 1);
  const stationTier = stationGate ? stationGate.tier : -1;

  // Ingredient earliest tiers
  let ingGatingTier;
  const ingTiers = [];
  for (const ing of entry.recipe) {
    const ingEntry = convertedMap[ing.id];
    if (!ingEntry) { ingTiers.push(null); continue; }
    const t = ingredientEarliestTier(ingEntry);
    ingTiers.push({ ent: ingEntry, tier: t });
  }
  if (OR_RECIPE_ALTERNATIVES.has(entry.id)) {
    // OR recipe — gating is the CHEAPEST alternative (lowest tier).
    let minTier = 999;
    for (const it of ingTiers) {
      if (!it) continue;
      if (it.tier < minTier) minTier = it.tier;
    }
    ingGatingTier = minTier < 999 ? minTier : -1;
  } else {
    // AND recipe — gating is the highest-tier ingredient.
    let maxTier = -1;
    for (const it of ingTiers) {
      if (!it) continue;
      if (it.tier < 999 && it.tier > maxTier) maxTier = it.tier;
    }
    ingGatingTier = maxTier;
  }
  const effectiveTier = Math.max(stationTier, ingGatingTier);
  if (effectiveTier < 0) return false;

  let result;
  if (stationTier > ingGatingTier && stationGate) {
    // Station gates alone — dish lives where the station + upgrades first work.
    result = new Set([stationGate.biome]);
  } else {
    // Ingredient(s) gate (possibly tied with station). Intersect biome lists of
    // ingredients at effective tier. If station is tied (stationTier ==
    // effectiveTier), filter the intersection to biomes >= stationTier (the
    // station's accessibility floor).
    const sets = [];
    for (const it of ingTiers) {
      if (!it) continue;
      if (it.tier !== effectiveTier) continue;
      sets.push(new Set(it.ent.biomes || []));
    }
    if (sets.length === 0) return false;
    result = new Set(sets[0]);
    for (let i = 1; i < sets.length; i++) {
      for (const b of [...result]) if (!sets[i].has(b)) result.delete(b);
    }
    if (result.size === 0) {
      // Union fallback
      result = new Set();
      for (const s of sets) for (const b of s) result.add(b);
    }
    if (stationTier === effectiveTier) {
      // Drop biomes below the station tier (station can't be built there).
      for (const b of [...result]) {
        const t = BIOME_TIER[b];
        if (typeof t === "number" && t < stationTier) result.delete(b);
      }
      if (result.size === 0 && stationGate) result.add(stationGate.biome);
    }
  }

  const sorted = BIOME_PROGRESSION.filter((b) => result.has(b));
  if (sorted.length === entry.biomes.length && sorted.every((b, i) => b === entry.biomes[i])) {
    return false; // no-op
  }
  entry.biomes = sorted;
  return true;
}

// Iterate until stable (max 5 passes — recipe nesting is shallow).
let totalRetiered = 0;
for (let pass = 0; pass < 5; pass++) {
  let n = 0;
  for (const entry of converted) {
    if (recomputeCookedBiomes(entry)) n++;
  }
  totalRetiered += n;
  if (n === 0) break;
}
console.log(`Cooked-food station+gating pass corrected ${totalRetiered} entries`);

// ── Post-processing fixups (corrections verified against wiki / in-game) ──
// These fix extraction pipeline bugs and item data errors that can't be solved
// by BIOME_OVERRIDE alone (source changes, stat cleanup, missing items, etc.)
const ITEM_FIXUPS = {
  // Ashlands source corrections (extraction misclassifies Destructible as Pickup)
  "SurtlingCore":     { biomes: ["Black Forest", "Swamp"] },
  "CharcoalResin":    { source: ["Destructible"] },
  "BellFragment":     { source: ["Destructible"] },
  "Charredskull":     { source: ["Destructible", "Chest Loot"] },
  "Pot_Shard_Green":  { source: ["Destructible"] },
  "AsksvinCarrionNeck":    { source: ["Destructible"] },
  "AsksvinCarrionPelvic":  { source: ["Destructible"] },
  "AsksvinCarrionRibcage": { source: ["Destructible"] },
  "AsksvinCarrionSkull":   { source: ["Destructible"] },
  "SulfurStone":      { source: ["Mining", "Creature Drop"] },
  "CelestialFeather": { source: ["Creature Drop", "Chest Loot"] },
  "ProustitePowder":  { source: ["Creature Drop", "Destructible"] },
  "MoltenCore":       { source: ["Pickup", "Chest Loot"] },
  "VoltureEgg":       { source: ["Creature Drop", "Pickup"] },
  "Fish11":           { source: ["Fishing"] },  // Magmafish
  "Ironpit":          { biomes: ["Meadows"], source: ["Vendor"] },  // Hildir vendor (decorative in Ashlands but not pickable there)
  // Mistlands materials wrongly tagged as chest loot
  "BlackCore":        { source: ["Pickup", "Creature Drop"] },  // Stand pickup in Infested Mines + Seeker Soldier drops
  "DvergrNeedle":     { source: ["Destructible"] },              // Dvergr Component Crates (surface settlements)
  "JuteRed":          { source: ["Chest Loot", "Destructible"] }, // Dvergr Chests + Dvergr curtains/banners
  // Vendor-source overrides (items moved to vendors / fix from extraction)
  // ── Bog Witch: every item below is vendor-exclusive. The extractor guesses
  // "Pickup"/"Foraging" for anything with no recipe, so the source needs stating
  // outright. Biomes come from BIOME_OVERRIDE (vendor floor vs unlock gate) —
  // don't restate them here or the two copies drift. Ticket 20260804-101500-3f2ab8d1.
  "CandleWick":              { source: ["Vendor"] },
  "VineGreenSeeds":          { source: ["Vendor"] },   // Ivy Seeds
  "SpiceForests":            { source: ["Vendor"] },   // Woodland Herb Blend
  "SpiceOceans":             { source: ["Vendor"] },   // Seafarer's Herbs
  "SpiceMountains":          { source: ["Vendor"] },   // Mountain Peak Pepper Powder
  "SpicePlains":             { source: ["Vendor"] },   // Grasslands Herbalist Harvest
  "SpiceMistlands":          { source: ["Vendor"] },   // Herbs of the Hidden Hills
  "SpiceAshlands":           { source: ["Vendor"] },   // Fiery Spice Powder
  "FreshSeaweed":            { source: ["Vendor"] },
  "CuredSquirrelHamstring":  { source: ["Vendor"] },
  "PowderedDragonEgg":       { source: ["Vendor"] },
  "PungentPebbles":          { source: ["Vendor"] },
  "FragrantBundle":          { source: ["Vendor"] },
  "ScytheHandle":            { source: ["Vendor"] },
  "MushroomBzerker":         { source: ["Vendor"] },   // Toadstool — not foraged
  "BlobVial":                { source: ["Vendor"] },   // Corked Vial
  "MeadTrollPheromones":     { source: ["Vendor"] },   // Love Potion — sold ready-made
  "FireworksRocket_White":   { biomes: ["Meadows"], source: ["Vendor"] },     // Hildir
  "BarberKit":               { biomes: ["Meadows"], source: ["Vendor"] },     // Hildir
  "HelmetSweatBand":         { biomes: ["Meadows"], source: ["Vendor"] },     // Hildir
  "Sparkler":                { biomes: ["Meadows"], source: ["Vendor"] },     // Hildir
  "AxeHead1":                { biomes: ["Meadows"], source: ["Pickup"] },     // Abandoned House ruins (variant 6)
  "AxeHead2":                { biomes: ["Meadows"], source: ["Pickup"] },     // Abandoned House ruins (variant 2) — was incorrectly tagged Swamp
  "TankardOdin":             { biomes: [],          source: ["DLC (Unobtainable)"] },  // Beta supporter DLC only
  "Tankard":                 { source: ["Crafting"] },                         // Workbench-crafted only
  "BogWitchKvastur":         { biomes: ["Swamp"] },
  "CeramicPlate":     { biomes: ["Ashlands"], source: ["Chest Loot","Destructible"] },  // Charred Fortress chests + ruin pot shards
  "ShieldCore":       { biomes: ["Ashlands"], source: ["Creature Drop"] },              // Morgen miniboss drop in Ashlands
  "BoneFragments":    { biomes: ["Meadows", "Black Forest", "Swamp", "Mountain", "Plains"] },
  // Audit: missing biomes
  "Chain":            { biomes: ["Swamp", "Plains", "Mistlands"] },  // +Plains (Sealed Tower chests), +Mistlands (Dvergr structures)
  "Pukeberries":      { biomes: ["Black Forest", "Plains"] },        // Greydwarf Shaman (BF) AND Fuling Shaman (Plains) drops
  // Section 1 fish bait corrections (prefab IDs do NOT match natural names — verify before changing)
  "FishingBaitMistlands":  { biomes: ["Mistlands"] },                       // Misty Fishing Bait — for Mistlands (Anglerfish)
  "FishingBaitForest":     { biomes: ["Black Forest"], source: ["Crafting"] }, // Mossy Fishing Bait — for Black Forest (Trollfish)
  "FishingBaitOcean":      { biomes: ["Ocean"] },                           // Heavy Fishing Bait — for Ocean (Coral Cod)
  "FishingBaitSwamp":      { biomes: ["Swamp"] },                           // Sticky Fishing Bait — for Swamp (Giant Herring)
  "FishingBaitPlains":     { biomes: ["Plains"] },                          // Stingy Fishing Bait — for Plains (Grouper)
  "FishingBaitCave":       { biomes: ["Mountain"] },                        // Cold Fishing Bait — for Mountain (Tetra cave)
  // Source-only fixes
  "BarleyWineBase":   { source: ["Crafting"] },                       // Pure crafting, no foraging
  // Flametal is smelted at Blast Furnace, not chest loot
  "FlametalNew":      { source: ["Crafting"], station: "Blast Furnace" },
  // Dyrnwyn fragments are Ashlands, not Mistlands
  "DyrnwynBladeFragment": { biomes: ["Ashlands"] },
  "DyrnwynTipFragment":   { biomes: ["Ashlands"] },
  // Creature renames / subcategory fixes
  "GoblinShaman_Hildir": { name: "Zil", subcategory: "Miniboss" },
  "GoblinBrute_Hildir":  { name: "Thungr", subcategory: "Miniboss" },
  // ── Siege engines + payloads ──
  // Surfaced via the synthetic "Siege" bucket on the Workbench detail page so the
  // hammer-menu "Others" engines + their ammo sit together. See ticket
  // 20260423-190000-siege.
  "Catapult": {
    subcategory: "Siege",
    description: "A wheeled siege engine that lobs Grausten or Explosive Payloads in a high arc. Built at the Workbench and wheeled into position.",
    wikiGroup: "Catapult",
  },
  "BatteringRam": {
    subcategory: "Siege",
    description: "A wheeled siege engine that smashes through walls and gates with a swinging head. Built at the Workbench and shoved up to the target.",
    wikiGroup: "Catapult",
  },
  "Catapult_ammo": {
    subcategory: "Siege Ammo",
    wikiGroup: "Catapult",
  },
  "BombSiege": {
    subcategory: "Siege Ammo",
    wikiGroup: "Catapult",
  },
  // ── Vehicles (Cart + boats) ──
  // Surfaced via the synthetic "Vehicle" bucket on the Workbench detail page,
  // mirroring the Siege treatment so vehicle BuildPieces don't get lost in Misc.
  // Ticket 20260425-081018-0c66abac.
  "Cart": {
    subcategory: "Vehicle",
    description: "A wheeled handcart for hauling stacks of resources back to base. Built at the Workbench, hitched to the player and shoved or dragged.",
    wikiGroup: "Cart",
  },
  "Raft": {
    subcategory: "Vehicle",
    description: "A simple wooden raft. Slow and fragile, but enough to cross a river or hop a coastal stretch before you can build a Karve.",
    wikiGroup: "Raft",
  },
  "Karve": {
    subcategory: "Vehicle",
    description: "A small single-mast sailing ship — faster than the Raft and lighter than the Longship, with a modest cargo hold.",
    wikiGroup: "Karve",
  },
  "VikingShip": {
    subcategory: "Vehicle",
    description: "A long, lean sail-and-oar warship for crossing the open ocean with cargo and crew.",
    wikiGroup: "Longship",
  },
  "Trailership": {
    subcategory: "Vehicle",
    description: "A long, lean sail-and-oar warship for crossing the open ocean with cargo and crew.",
    wikiGroup: "Longship",
  },
  "VikingShip_Ashlands": {
    subcategory: "Vehicle",
    description: "The Drakkar — the largest sail-and-oar warship, hardened to punch through the Ashlands surf where weaker hulls scuttle.",
    wikiGroup: "Drakkar",
  },
  // Stone Oven outputs — these have no recipe in the game data, they're baked from uncooked items
  "Bread":                    { source: ["Cooking"] },
  "FishAndBread":             { source: ["Cooking"] },
  "HoneyGlazedChicken":      { source: ["Cooking"] },
  "LoxPie":                   { source: ["Cooking"] },
  "MagicallyStuffedShroom":   { source: ["Cooking"] },
  "MeatPlatter":              { source: ["Cooking"] },
  "MisthareSupreme":          { source: ["Cooking"] },
  "PiquantPie":               { source: ["Cooking"] },
  "RoastedCrustPie":          { source: ["Cooking"] },
  "VikingCupcake":            { source: ["Cooking"] },
};

// Items to remove entirely (internal duplicates / bogus entries)
const ITEM_REMOVE = new Set([
  "Leech_cave",         // Duplicate of Leech (internal cave spawner variant)
  "Skeleton_NoArcher",  // Duplicate of Skeleton (melee-only variant)
  "TheHive",            // Bogus entry (Drake nest data on a Mistlands "boss")
  "Hive",               // Redundant with SeekerQueen (The Queen)
  // Ashlands ruin pots that aren't currently in-game — Iron Gate ships the
  // prefabs in the data dump but only the Green variants are placeable from
  // the Cultivator/Hammer. Strip the Red and Cracked-clay variants so they
  // don't pollute Furniture or the build-mats rollup.
  "piece_pot1_red", "piece_pot2_red", "piece_pot3_red",
  "piece_pot1_cracked", "piece_pot2_cracked", "piece_pot3_cracked",
  // Blue Mushroom is console-only / cut content — the prefab ships in the
  // dump and the wiki marks it unobtainable. Strip it so the Material/Food
  // rollups don't show a ghost item the player can never legitimately get.
  "MushroomBlue",
]);

// Items to add (missing from extraction)
const ITEM_ADDITIONS = [
  // Bee Nest — world destructible that hangs off abandoned houses and Black Forest
  // contested towers. Drops a Queen Bee + Honey when broken; stings the player for
  // 10 poison in a 4m radius every 4 seconds while they're close.
  {id:"BeeNest",token:"",name:"Bee Nest",type:"WorldObject",subcategory:"Destructible",description:"A wild hive clinging to rafters and ruins. Break it for Queen Bee and Honey — mind the sting.",biomes:["Meadows","Black Forest"],source:["World"],station:"",stationLevel:0,maxQuality:1,stack:1,weight:0,value:0,recipe:[],upgradeCosts:[],drops:[{id:"QueenBee",name:"Queen Bee",chance:1,min:1,max:1},{id:"Honey",name:"Honey",chance:1,min:1,max:3}],worldSources:[],stats:[{label:"Health",value:"30"},{label:"Poison attack",value:"10"},{label:"Attack radius",value:"4m"},{label:"Attack rate",value:"every 4s"}],wikiUrl:"https://valheim.fandom.com/wiki/Bee_Nest",wikiGroup:""},
  // Rotten Meat — pickable from mounds of flesh inside Ashlands Putrid
  // Holes, and dropped by Vile. The extractor dump misses the ObjectDB
  // entry, so we seed it here. Eating it gives the "Feeling sick" status
  // the same as Bukeperries — best left as sacrificial fodder.
  {id:"RottenMeat",token:"$item_rottenmeat",name:"Rotten Meat",type:"Material",subcategory:"Material",description:"Foul, festering flesh harvested from mounds of meat in Ashlands Putrid Holes. Eating it will make you feel sick.",biomes:["Plains","Ashlands"],source:["Creature Drop","Destructible"],station:"",stationLevel:0,maxQuality:1,stack:50,weight:1,value:0,recipe:[],upgradeCosts:[],drops:[],worldSources:[{source:"Mound of Flesh",type:"Destructible",biomes:["Ashlands"]}],stats:[],wikiUrl:"https://valheim.fandom.com/wiki/Rotten_meat",wikiGroup:""},
];

// Remove blacklisted items
// Filter in-place (converted is const but array contents are mutable)
for (let i = converted.length - 1; i >= 0; i--) {
  if (ITEM_REMOVE.has(converted[i].id)) converted.splice(i, 1);
}

// Apply fixups
for (const e of converted) {
  const fix = ITEM_FIXUPS[e.id];
  if (!fix) continue;
  for (const [k, v] of Object.entries(fix)) {
    e[k] = v;
  }
}

// Add missing items. An addition also beats a build piece holding its id: 1.0
// ships a Feast-table piece with prefab RottenMeat, and the piece loop claimed
// the id after ITEM_REMOVE dropped the dump's item — Rotten Meat vanished from
// Materials and showed up as a Feast build piece instead.
for (const add of ITEM_ADDITIONS) {
  const at = converted.findIndex(e => e.id === add.id);
  if (at < 0) converted.push(add);
  else if (converted[at].type === "BuildPiece") converted[at] = add;
}

// Fix recipe references that use raw tokens instead of display names
for (const e of converted) {
  for (const r of e.recipe || []) {
    if (r.name && r.name.startsWith("$")) {
      r.name = loc(r.name) || r.name;
    }
  }
}

// Remove MoltenCore's bogus food stats (vestigial game data, food=0)
const mc = converted.find(e => e.id === "MoltenCore");
if (mc) mc.stats = mc.stats.filter(s => s.label !== "Duration" && s.label !== "Regen");

// ── Reclassify Food subcategories: Raw Food / Cooked Food / Prepared Food ──
for (const e of converted) {
  if (e.type !== "Food") continue;
  if (e.subcategory === "Feast") continue; // Already classified
  if (e.station === "Cooking Station" || e.source.includes("Cooking")) {
    e.subcategory = "Cooked Food";
  } else if (e.station === "Cauldron" || e.station === "Food Preparation Table") {
    e.subcategory = "Prepared Food";
  } else {
    e.subcategory = "Raw Food";
  }
}

let fixupCount = Object.keys(ITEM_FIXUPS).length + ITEM_REMOVE.size + ITEM_ADDITIONS.length;
console.log(`Applied ${fixupCount} post-processing fixups`);

// ── Sort: Materials, Weapons, Armor, Food, Potions, Tools, Ammo, Creatures, BuildPieces, Misc
const TYPE_ORDER = ["Material", "Weapon", "Armor", "Food", "Potion", "Tool", "Ammo", "Creature", "WorldObject", "BuildPiece", "Plantable", "Misc"];
converted.sort((a, b) => {
  const ta = TYPE_ORDER.indexOf(a.type);
  const tb = TYPE_ORDER.indexOf(b.type);
  if (ta !== tb) return ta - tb;
  return a.name.localeCompare(b.name);
});

// ── Bait ↔ Fish (MegaBug 20260621-133714-0a3b7ee5) ──────────
// Which bait catches which fish, both directions. Sourced from the wiki Bait
// page (https://valheim.fandom.com/wiki/Bait) — each bait variant attracts a
// fixed set of fish; fish prefab IDs per the BIOME_OVERRIDE comments above.
// Wired post-build so display names resolve from the finished entry list.
const BAIT_FISH = {
  FishingBait:          ["Fish1", "Fish2"],       // Fishing Bait → Perch, Pike
  FishingBaitCave:      ["Fish2", "Fish4_cave"],  // Cold Fishing Bait → Pike, Tetra
  FishingBaitForest:    ["Fish5"],                // Mossy Fishing Bait → Trollfish
  FishingBaitSwamp:     ["Fish6"],                // Sticky Fishing Bait → Giant Herring
  FishingBaitPlains:    ["Fish7"],                // Stingy Fishing Bait → Grouper
  FishingBaitOcean:     ["Fish3", "Fish8"],       // Heavy Fishing Bait → Tuna, Coral Cod
  FishingBaitMistlands: ["Fish9", "Fish12"],      // Misty Fishing Bait → Anglerfish, Pufferfish
  FishingBaitAshlands:  ["Fish11"],               // Hot Fishing Bait → Magmafish
  FishingBaitDeepNorth: ["Fish10"],               // Frosty Fishing Bait → Northern Salmon
};
// Reverse index: fish prefab → baits that catch it.
const FISH_BAIT = {};
for (const [bait, fishes] of Object.entries(BAIT_FISH)) {
  for (const f of fishes) (FISH_BAIT[f] = FISH_BAIT[f] || []).push(bait);
}
const baitFishNameById = new Map(converted.map((e) => [e.id, e.name]));
const linkBaitFish = (ids) =>
  ids.filter((id) => baitFishNameById.has(id)).map((id) => ({ id, name: baitFishNameById.get(id) }));
for (const e of converted) {
  if (BAIT_FISH[e.id]) e.catches = linkBaitFish(BAIT_FISH[e.id]);
  if (FISH_BAIT[e.id]) e.baits = linkBaitFish(FISH_BAIT[e.id]);
}
// Loud check: every mapped prefab should resolve to a real entry, else a chip dead-links.
{
  const missing = [...new Set([...Object.keys(BAIT_FISH), ...Object.values(BAIT_FISH).flat()])]
    .filter((id) => !baitFishNameById.has(id));
  if (missing.length) console.warn(`⚠ bait/fish prefabs not found in data: ${missing.join(", ")}`);
}

// ── Generate TypeScript ──
console.log(`\nConverted ${converted.length} entries`);
const typeCounts = {};
for (const e of converted) {
  typeCounts[e.type] = (typeCounts[e.type] || 0) + 1;
}
console.log("Type breakdown:", typeCounts);

// ── Storage capacity ────────────────────────────────────────────────────────
// A container's slot count lives on its Container component as a width x height
// grid and appears nowhere in the piece or item data, so it comes from the
// dump's own `containers` section (MegaDataExtractor 1.6.0+). Without a fresh
// dump these fields are simply absent and the UI shows nothing, which is the
// same as before.
{
  const containers = raw.containers ?? [];
  const byPrefab = new Map();
  for (const c of containers) {
    if (!c || !c.prefab || !c.slots) continue;
    byPrefab.set(c.prefab, c);
  }

  // The loot-chest rows are synthesised from CHEST_LOOT and keyed by display
  // name, so they carry no prefab to match on. Each maps to a representative
  // TreasureChest_* prefab — the variants within a biome all share a size, so
  // one representative is enough. Verified against the dump rather than
  // guessed; anything not listed here simply shows no capacity.
  const LOOT_CHEST_PREFAB = {
    LootChest_MeadowsChest: "TreasureChest_meadows",
    LootChest_BurialChamberChest: "TreasureChest_fCrypt",
    LootChest_TrollCaveChest: "TreasureChest_trollcave",
    LootChest_SunkenCryptChest: "TreasureChest_sunkencrypt",
    LootChest_FrostCaveChest: "TreasureChest_mountaincave",
    LootChest_FulingVillageChest: "TreasureChest_heath",
    LootChest_DvergrChest: "TreasureChest_dvergrtown",
    LootChest_CharredFortressChest: "TreasureChest_charredfortress",
    LootChest_VikingGraveyard: "TreasureChest_meadows_buried",
    LootChest_CombatRuin: "TreasureChest_meadows_combat",
    LootChest_DraugrVillage: "TreasureChest_swamp",
    LootChest_AbandonedOutpost: "TreasureChest_blackforest",
    LootChest_AbandonedHut: "TreasureChest_meadows_01",
    LootChest_SwampRunestoneTower: "TreasureChest_swamp",
  };

  let tagged = 0;
  const unresolvedAliases = [];
  for (const e of converted) {
    const alias = LOOT_CHEST_PREFAB[e.id];
    if (alias && !byPrefab.has(alias)) unresolvedAliases.push(`${e.id} -> ${alias}`);
    const c = byPrefab.get(e.id) ?? (alias ? byPrefab.get(alias) : undefined);
    if (!c) continue;
    e.storageSlots = c.slots;
    e.storageGrid = `${c.width}x${c.height}`;
    tagged++;
  }
  if (unresolvedAliases.length) {
    console.log(`  Loot-chest aliases with no container in the dump: ${unresolvedAliases.join(", ")}`);
  }
  console.log(
    containers.length
      ? `Storage: ${tagged} entries tagged with capacity (from ${containers.length} containers)`
      : "Storage: dump has no `containers` section — re-run MegaDataExtractor 1.6.0+ in-game"
  );
}

// ── Boss Callers ────────────────────────────────────────────────────────────
// What each Forsaken wants brought to its altar lives on the altar's
// OfferingBowl, not on the boss: m_bossItem x m_bossItems, plus whether the
// offering is used at the bowl or placed on the altar's item stands (Moder,
// Yagluth). MegaDataExtractor 1.13.0+ dumps that as the `altars` section; a
// hand-kept list had nothing for Valheim 1.0's Kall Fimbulbringer, which is why
// this reads the game instead. Each boss gets a `bossCaller`, and the caller
// item gets the boss in `summons` so the link works both ways (the Summons
// panel already exists for staves). MegaBug 20260920-065816-54ed6c16.
{
  // Two sources, same shape. The extractor sees what the game has in memory at
  // the main menu (Kall's piece-based bowl, keyed dungeon doors). The six
  // classic altars sit inside location prefabs that 1.0 soft-references and
  // never loads at the menu, so tools/unitypy/dump_altars.py reads those
  // straight out of the asset bundles into a sidecar next to the dump. Merge,
  // extractor first, deduped on kind+prefab+boss+item.
  const SIDECAR_PATH = process.env.APPDATA
    ? path.join(process.env.APPDATA, "MegaLoad", "valheim_altars_bundles.json")
    : "";
  const sidecar = SIDECAR_PATH && fs.existsSync(SIDECAR_PATH)
    ? (JSON.parse(fs.readFileSync(SIDECAR_PATH, "utf-8").replace(/^﻿/, "")).altars ?? [])
    : [];
  const altarKey = (a) => `${a.kind}|${a.prefab}|${a.boss ?? ""}|${a.item}`;
  const seenAltars = new Set();
  const altars = [];
  for (const a of [...(raw.altars ?? []), ...sidecar]) {
    if (!a || !a.item) continue;
    const k = altarKey(a);
    if (seenAltars.has(k)) continue;
    seenAltars.add(k);
    altars.push(a);
  }
  if (!sidecar.length) {
    console.log("  No altar sidecar (tools/unitypy/dump_altars.py) — the six classic Forsaken altars will have no Boss Caller");
  }
  const byId = new Map(converted.map((e) => [e.id, e]));
  // Keyed doors carry no boss reference, so the one boss gated by a door is
  // mapped by hand: the Sealbreaker (DvergrKey) opens the Infested Citadel and
  // that is The Queen's fight. Other keyed doors (crypts, Hildir's) are not
  // boss gates and are skipped.
  const KEY_DOOR_BOSS = { DvergrKey: "SeekerQueen" };
  // Kall Fimbulbringer has TWO bowls: one at the boss-room gate whose "boss" is
  // the gate-destroying VFX prefab, and the real one inside. The gate bowl is a
  // step on the way in, not the summon, so it is filed as the gate.
  const GATE_BOWL_BOSS = { vfx_LastBossGate_destroyed: "FrozenKing" };
  const isGate = (a) => a.kind === "door" || GATE_BOWL_BOSS[a.boss] !== undefined;
  const bossOf = (a) => (a.kind === "door" ? KEY_DOOR_BOSS[a.item] : (GATE_BOWL_BOSS[a.boss] ?? a.boss));
  // Summoning bowls first, gates second, so a gate can never overwrite a caller
  // (the Queen has both: three Seeker Soldier trophies in the bowl, the
  // Sealbreaker on the door).
  const ordered = [...altars.filter((a) => !isGate(a)), ...altars.filter(isGate)];
  let tagged = 0;
  const unmatched = [];
  for (const a of ordered) {
    if (!a || !a.item) continue;
    const bossId = bossOf(a);
    if (!bossId) continue;
    const boss = byId.get(bossId);
    if (!boss) { unmatched.push(`${a.prefab} -> ${bossId}`); continue; }
    const caller = byId.get(a.item);
    const callerName = caller ? caller.name : loc(findItemName(a.item));
    const amount = a.amount > 0 ? a.amount : 1;
    const altarName = loc(a.name) || (a.kind === "door" ? "Gate" : "Altar");
    if (isGate(a)) {
      // A gate BOWL shares its name with the real one ("Strange Bowl" twice for
      // Kall), so name the step by what it opens instead.
      const gateName = a.kind === "door" ? altarName : "boss-room gate";
      if (boss.bossCaller) {
        if (!boss.bossCaller.gate) boss.bossCaller.gate = { id: a.item, name: callerName, amount, altar: gateName };
      } else {
        boss.bossCaller = { id: a.item, name: callerName, amount, method: "key", altar: gateName, location: a.location || "" };
        tagged++;
      }
      continue;
    }
    if (boss.bossCaller && boss.bossCaller.method !== "key") continue; // first summoning bowl wins
    boss.bossCaller = {
      id: a.item,
      name: callerName,
      amount,
      method: a.useItemStands ? "stands" : "offer",
      altar: altarName,
      location: a.location || "",
    };
    if (caller) {
      const existing = caller.summons ?? [];
      if (!existing.some((s) => s.id === boss.id)) {
        caller.summons = [...existing, { id: boss.id, name: boss.name, amount }];
      }
    }
    tagged++;
  }
  if (unmatched.length) {
    console.log(`  Altars naming a boss that is not in the creature list: ${unmatched.join(", ")}`);
  }
  console.log(
    altars.length
      ? `Boss Callers: ${tagged} bosses tagged from ${altars.length} altars/doors`
      : "Boss Callers: dump has no `altars` section — re-run MegaDataExtractor 1.13.0+ in-game"
  );
}

// ── Vendor stock ────────────────────────────────────────────────────────────
// What each trader sells lives on the NPC prefab's Trader component, dumped by
// MegaDataExtractor 1.13.0+ as `traders`. Every sold item gets a `vendors` entry
// (vendor, price, stack, unlock) and "Vendor" in its sources, and the stores
// derive each vendor's sells list from that instead of a hand-typed list — which
// is how 1.0's Wider/Deeper Pockets, Seasoning of the Gourd and the Crown of
// Roots went missing. A TradeItem with no prefab is a key purchase (the Pockets:
// buying sets a unique player key and bumps `invrows`); those become synthetic
// entries so they show in the list and on the vendor page.
// Biome follows the vendor rule: max(vendor's biome, unlock gate's biome) for
// anything vendor-exclusive. MegaBug 20260920-173906-47d3c70b.
{
  const traders = raw.traders ?? [];
  const byId = new Map(converted.map((e) => [e.id, e]));
  const TRADER_VENDOR = { Haldor: "Haldor", Hildir: "Hildir", BogWitch: "Bog Witch" };
  const VENDOR_BIOME = { Haldor: "Black Forest", Hildir: "Meadows", "Bog Witch": "Swamp" };
  const TIER = ["Meadows", "Black Forest", "Ocean", "Swamp", "Mountain", "Plains", "Mistlands", "Ashlands", "Deep North"];
  const tierOf = (b) => TIER.indexOf(b);
  const higher = (...bs) => bs.filter((b) => b && tierOf(b) >= 0).sort((a, b) => tierOf(b) - tierOf(a))[0] ?? null;

  // Global keys → what the player has to do. `defeated_<x>` names a creature
  // prefab (lowercased, underscores dropped); Hildir1..3 are her returned chests.
  const creatureByKey = new Map();
  for (const e of converted) {
    if (e.type === "Creature") creatureByKey.set(e.id.toLowerCase().replace(/_/g, ""), e);
  }
  // Keys that don't spell the prefab: the Queen's key predates her rename, and
  // Kall's is set by his final phase but the player fights "Kall Fimbulbringer".
  const KEY_ALIAS = { queen: "seekerqueen", frozenkingp3: "frozenking" };
  const unlockFor = (key) => {
    if (!key) return null;
    const boss = /^defeated_(.+)$/i.exec(key);
    if (boss) {
      const k = boss[1].toLowerCase().replace(/_/g, "");
      const c = creatureByKey.get(KEY_ALIAS[k] ?? k);
      if (c) return { text: `${c.subcategory === "Boss" ? "Defeat" : "Kill a"} ${c.name}`, biome: c.biomes[0] ?? null };
      return { text: `Defeat ${boss[1]}`, biome: null };
    }
    const chest = /^Hildir(\d)$/.exec(key);
    if (chest) return { text: `Return ${loc(findItemName(`chest_hildir${chest[1]}`))}`, biome: null };
    return { text: key.replace(/_/g, " "), biome: null };
  };

  let offers = 0, synthetic = 0;
  const unmatched = [];
  for (const t of traders) {
    const vendor = TRADER_VENDOR[t.prefab] ?? loc(t.name) ?? t.prefab;
    for (const it of t.items ?? []) {
      const unlock = unlockFor(it.requiredGlobalKey);
      const offer = { vendor, price: it.price, stack: it.stack > 0 ? it.stack : 1, ...(unlock ? { requirement: unlock.text } : {}) };
      if (it.prefab) {
        const e = byId.get(it.prefab);
        if (!e) { unmatched.push(`${vendor}: ${it.prefab}`); continue; }
        e.vendors = [...(e.vendors ?? []).filter((v) => v.vendor !== vendor), offer];
        // Vendor-exclusive = no recipe and nothing in the world drops it. The
        // extractor's fallback source for those reads as world loot ("Pickup"),
        // and their biome is the vendor rule, never the item's theme.
        const exclusive = e.recipe.length === 0 && e.worldSources.length === 0 && e.drops.length === 0;
        if (exclusive) {
          e.source = ["Vendor"];
          const best = higher(VENDOR_BIOME[vendor], unlock?.biome);
          if (best && (e.biomes.length === 0 || tierOf(e.biomes[0]) < tierOf(best))) e.biomes = [best];
        } else if (!e.source.includes("Vendor")) {
          e.source = [...e.source, "Vendor"];
        }
        offers++;
        continue;
      }
      // Key purchase — no item behind it.
      const id = it.buyKey || it.incrementKey;
      if (!id) continue;
      const grants = it.incrementKey === "invrows"
        ? `+${it.incrementAmount} inventory row${it.incrementAmount === 1 ? "" : "s"}`
        : it.incrementKey ? `${it.incrementKey} +${it.incrementAmount}` : "";
      const entry = {
        id,
        token: it.name || "",
        name: loc(it.name) || id,
        type: "Misc",
        subcategory: "Vendor Upgrade",
        description: loc(it.tooltip) || "",
        biomes: [higher(VENDOR_BIOME[vendor], unlock?.biome) ?? VENDOR_BIOME[vendor]].filter(Boolean),
        source: ["Vendor"],
        station: "",
        stationLevel: 0,
        maxQuality: 1,
        stack: 1,
        weight: 0,
        value: 0,
        recipe: [],
        upgradeCosts: [],
        drops: [],
        worldSources: [],
        stats: [
          { label: "Price", value: `${it.price} coins` },
          ...(grants ? [{ label: "Grants", value: grants }] : []),
          // Trader.GetAvailableItems hides the entry once the player holds the
          // unique buy key, so it can be bought exactly once per character.
          ...(it.buyKey ? [{ label: "Purchase", value: "Once per character" }] : []),
        ],
        vendors: [offer],
        wikiUrl: "",
        wikiGroup: "",
      };
      if (!byId.has(id)) { converted.push(entry); byId.set(id, entry); synthetic++; }
      offers++;
    }
  }
  if (unmatched.length) console.log(`  Trader stock not in the item list: ${unmatched.join(", ")}`);
  console.log(
    traders.length
      ? `Vendors: ${offers} offers across ${traders.length} traders (${synthetic} key purchases added as items)`
      : "Vendors: dump has no `traders` section — re-run MegaDataExtractor 1.13.0+ in-game; vendor pages fall back to the legacy list"
  );
}

// ── Raw vs crafted materials ────────────────────────────────
// The stores expand every crafted ingredient down to the raw world materials
// a player gathers (Bread → Barley, Bronze → Copper Ore + Tin Ore). That needs
// three things the recipe list alone doesn't carry:
//   craftAmount  how many one craft yields (arrows 20, Bread Dough 2, meads 6)
//   producedBy   the factory conversion for outputs with no Recipe (Copper,
//                Linen Thread, Barley Flour, Coal, Refined Eitr, Bloodgold...)
//   materialClass "Raw" | "Crafted" on every non-equipment item
// Fuel (smelter Coal, refinery Sap) is not an input, so it isn't counted.
const FERMENTER_YIELD = 6; // one Mead Base ferments into six meads
// Conversions with several inputs: the route a player actually takes.
const PRODUCED_BY_PREFERRED = {
  Iron: "IronScrap",   // Iron Ore is rare; Scrap Iron from Swamp crypts is the bulk route
  Copper: "CopperOre",
  Coal: "Wood",
};
// Harvested crops the dump also lists as a factory output (1.0's Windmill
// takes Oat Seeds → Oat). A crop is gathered, not crafted.
const RAW_OVERRIDES = new Set(["Oat"]);
// Factory outputs typed Misc by mapItemType that are plain materials.
const MATERIAL_TYPE_FIXES = new Set(["BarleyFlour", "OatFlour"]);
const NON_MATERIAL_TYPES = new Set(["Weapon", "Armor", "Clothing", "Tool", "Ammo", "BuildPiece", "Creature", "WorldObject"]);

// Hand-kept processing-station descriptions/biomes/icons; conversions and fuel
// come from the dump wherever it has them (see processingStations below).
const PS_PATH = path.join(__dirname, "processing-stations.json");
const PS_FALLBACK = JSON.parse(fs.readFileSync(PS_PATH, "utf-8"));

// A station's routes as { from, to, amount }. A FUEL-ONLY Smelter (1.0's Frigid
// Kiln: m_maxOre 0, Ice as m_fuelItem, one conversion with m_from == null)
// burns m_fuelPerProduct fuel per output, so its fuel IS the input: 5 Ice -> 1
// Liquid Frost. MegaDataExtractor < 1.16.0 dropped that null-source row, so the
// kiln dumped `conversions: []` and Liquid Frost came out as a raw "Pickup" with
// no maker; the hand-kept processing-stations.json entry stands in for it until
// a fresh dump carries `from: ""`. Ticket 20261212-114000-8bc2306d.
function stationRoutes(st) {
  const out = [];
  for (const c of st.conversions || []) {
    if (!c.to) continue;
    if (c.from) out.push({ from: c.from, to: c.to, amount: 1 });
    else if (st.fuelItem) out.push({ from: st.fuelItem, to: c.to, amount: st.fuelPerProduct || 1 });
  }
  if (!out.length && st.kind === "Smelter" && st.fuelItem && !st.maxOre) {
    const hand = PS_FALLBACK.find((p) => p.prefab === st.prefab);
    for (const c of (hand && hand.conversions) || []) {
      out.push({ from: c.inputId, to: c.outputId, amount: c.inputAmount || 1 });
    }
  }
  return out;
}

const producedByMap = {};
for (const st of DUMP_STATIONS) {
  if (COOKING_STATION_PREFABS[st.prefab]) continue; // these get a synthetic recipe instead
  const stationName = loc(st.name) || st.prefab;
  for (const c of stationRoutes(st)) {
    if (c.from === c.to || RAW_OVERRIDES.has(c.to)) continue;
    const prev = producedByMap[c.to];
    const preferred = PRODUCED_BY_PREFERRED[c.to];
    if (prev && !(preferred && c.from === preferred && prev.inputs[0].id !== preferred)) continue;
    producedByMap[c.to] = {
      station: stationName,
      inputs: [{ id: c.from, name: loc(findItemName(c.from)), amount: c.amount }],
      output: 1,
    };
  }
}

let craftAmounts = 0, producedBys = 0, rawCount = 0, craftedCount = 0;
for (const e of converted) {
  const r = recipeMap[e.id];
  let yieldAmt = r && r.amount > 1 ? r.amount : 1;
  if (e.station === "Fermenter") yieldAmt = (r && r.amount > 0 ? r.amount : 1) * FERMENTER_YIELD;
  if (yieldAmt > 1 && e.recipe && e.recipe.length > 0) { e.craftAmount = yieldAmt; craftAmounts++; }

  if ((!e.recipe || e.recipe.length === 0) && producedByMap[e.id]) {
    e.producedBy = producedByMap[e.id];
    producedBys++;
    // Factory outputs came through as "Pickup" (the extractor saw them on the
    // ground) — they're made, not found.
    if (e.source.includes("Pickup") && (!e.worldSources || e.worldSources.length === 0)) {
      e.source = e.source.map((s) => (s === "Pickup" ? "Crafting" : s));
    }
  }
  if (MATERIAL_TYPE_FIXES.has(e.id)) {
    e.type = "Material";
    e.subcategory = "Material";
    e.source = ["Crafting"];
  }
  // Oven/rack outputs the extractor only saw lying on the ground.
  if (COOKING_CONVERSIONS[e.id] && e.source.includes("Pickup")) {
    e.source = e.source.map((s) => (s === "Pickup" ? "Cooking" : s));
  }
  // Fish are caught, not picked up.
  if (e.type === "Material" && e.subcategory === "Fish" && e.source.includes("Pickup")) {
    e.source = e.source.map((s) => (s === "Pickup" ? "Fishing" : s));
  }

  // Oven/rack outputs and Oat Milk were filed under "Raw Food" — they're made.
  if (e.type === "Food" && e.subcategory === "Raw Food" && e.recipe && e.recipe.length > 0) {
    e.subcategory = COOKING_CONVERSIONS[e.id] ? "Cooked Food" : "Prepared Food";
  }
  // Fishing gear and catch get their own Activity facet; baits are rod ammo,
  // never a crafting material.
  if (e.subcategory === "Fish" || e.id.startsWith("FishingBait") || e.id === "FishingRod") {
    e.tags = [...(e.tags || []), "Fishing"];
  }
}

// ── Item class + what each item is used for ──────────────────
//   itemClass  Raw      gathered from the world (mined, dropped, fished, bought...)
//              Crafted  made by the player AND used to make something else
//                       (Bronze, Mechanical Spring, Bread Dough, Cooked Deer Meat)
//              Item     a finished thing: gear, pieces, meals, meads, keys
//   usedFor    what an item ends up in, followed through every intermediate:
//              Copper Ore → Copper → Bronze → a sword is "Gear".
const allById = Object.fromEntries(converted.map((e) => [e.id, e]));
const consumersOf = {};
const addConsumer = (inputId, consumerId) => {
  (consumersOf[inputId] = consumersOf[inputId] || new Set()).add(consumerId);
};
for (const e of converted) {
  for (const r of e.recipe || []) addConsumer(r.id, e.id);
  for (const uc of e.upgradeCosts || []) for (const r of uc.resources) addConsumer(r.id, e.id);
  if (e.producedBy) for (const r of e.producedBy.inputs) addConsumer(r.id, e.id);
}
// Every factory route counts, not just the one producedBy picked — the Frost
// Foundry turns each Cast into its Nord weapon, Scrap Bronze smelts to Bronze.
for (const st of DUMP_STATIONS) {
  for (const c of stationRoutes(st)) {
    // Skip routes into a RAW_OVERRIDES crop: Oats are harvested, so the 1.0
    // Windmill's Oat Seeds → Oats entry must not make the seeds a food input.
    if (RAW_OVERRIDES.has(c.to)) continue;
    if (c.from !== c.to && allById[c.from] && allById[c.to]) addConsumer(c.from, c.to);
  }
}
for (const [finalId, baseRecipe] of Object.entries(MEAD_BASE_MAP)) {
  if (allById[baseRecipe.item] && allById[finalId]) addConsumer(baseRecipe.item, finalId);
}
const USED_FOR_BY_TYPE = {
  Food: "Food", Potion: "Meads & Potions", BuildPiece: "Building",
  Weapon: "Gear", Armor: "Gear", Clothing: "Gear", Tool: "Gear", Ammo: "Gear",
};
const extraUses = {}; // id → Set of uses that don't come from a recipe
const addUse = (id, use) => { (extraUses[id] = extraUses[id] || new Set()).add(use); };
for (const e of converted) {
  if (e.bossCaller) {
    addUse(e.bossCaller.id, "Boss Summoning");
    if (e.bossCaller.gate) addUse(e.bossCaller.gate.id, "Boss Summoning");
  }
  for (const f of e.tameFoods || []) addUse(f, "Taming");
}
const usedForMemo = {};
function usedForOf(id, stack = new Set()) {
  if (usedForMemo[id]) return usedForMemo[id];
  if (stack.has(id)) return new Set();
  stack.add(id);
  const uses = new Set(extraUses[id] || []);
  for (const cid of consumersOf[id] || []) {
    const c = allById[cid];
    if (!c || cid === id) continue;
    const direct = c.tags && c.tags.includes("Fishing") ? "Fishing" : USED_FOR_BY_TYPE[c.type];
    if (direct) uses.add(direct);
    for (const u of usedForOf(cid, stack)) uses.add(u);
  }
  stack.delete(id);
  usedForMemo[id] = uses;
  return uses;
}

const ITEM_CLASS_EXEMPT = new Set(["Creature", "WorldObject"]);
// Edibility is the game's: itemType "Consumable" with real food values
// (givesFood above). Bread Dough, raw Deer Meat and Raw Fish are "Material"
// and only carry their cooked form's numbers; eggs are "Misc".
const isMeadBase = (id) => id.startsWith("MeadBase") || id === "BarleyWineBase";
const isEdible = (e) => givesFood(dumpItemByPrefab[e.id])
  && (e.type === "Food" || e.type === "Material") && e.subcategory !== "Feast";
// Something you use as-is: gear, pieces, food you can eat, a drinkable mead.
const isUsable = (e) => NON_MATERIAL_TYPES.has(e.type) || e.type === "Plantable"
  || e.subcategory === "Feast" || isEdible(e) || (e.type === "Potion" && !isMeadBase(e.id));

//   itemClass is a LIST (Milord's rule): Raw = gathered, never made · Crafted =
//   made by a player at a station or factory · Item = a finished thing you use.
//   Eyescream, Bread and a Bronze Sword are Crafted + Item; Barley Flour and
//   Bread Dough are Crafted only; Raspberries are Raw. Whether a crafted thing
//   feeds something else is Food: Prep / Used For, not the class.
//   food       Ingredient (goes into another food, through any step) · Prep
//              (crafted only to cook into something else) · Eat as-is · Feast
const classCounts = { Raw: 0, Crafted: 0, Item: 0 };
const foodCounts = {};
for (const e of converted) {
  if (ITEM_CLASS_EXEMPT.has(e.type)) continue;
  const uses = usedForOf(e.id);
  if (uses.size > 0) e.usedFor = [...uses].sort();
  const consumed = (consumersOf[e.id] && consumersOf[e.id].size > 0) || !!extraUses[e.id];
  const made = !RAW_OVERRIDES.has(e.id) && ((e.recipe && e.recipe.length > 0) || !!e.producedBy);
  const usable = isUsable(e);
  const cls = [];
  if (made) {
    cls.push("Crafted");
    if (usable) cls.push("Item");
  } else if (NON_MATERIAL_TYPES.has(e.type) || e.type === "Plantable") {
    cls.push("Item");
  } else {
    // Gathered: anything that feeds a recipe or altar, every Material, and raw
    // food. Unused odds and ends (Hildir's chests, the barber kit) are things.
    cls.push(consumed || e.type === "Material" || e.type === "Food" ? "Raw" : "Item");
  }
  e.itemClass = cls;
  for (const c of cls) classCounts[c]++;

  const food = [];
  if (uses.has("Food")) food.push("Ingredient");
  if (made && uses.has("Food") && !usable) food.push("Prep");
  if (isEdible(e)) food.push("Eat as-is");
  if (e.type === "Food" && e.subcategory === "Feast") food.push("Feast");
  if (food.length > 0) e.food = food;
  for (const f of food) foodCounts[f] = (foodCounts[f] || 0) + 1;

  // Item Types this item ALSO belongs to. Food = anything edible OR anything
  // that goes into food (raw meat, Barley, Chicken Egg, Barley Flour) — the
  // Asksvin Egg, which only hatches, stays out. Plantable = seeds and crops.
  const also = [];
  if (e.type !== "Food" && (e.eatable || food.includes("Ingredient"))) also.push("Food");
  if (e.type !== "Plantable" && e.plantable) also.push("Plantable");
  if (THROWABLE_MATERIALS.has(e.id)) also.push("Weapon");
  if (also.length > 0) e.typeAlso = also;
  else delete e.typeAlso;

  // MegaLoad 1.21 / MegaApp 1.13 read materialClass; keep it to the two
  // material classes so their Raw / Crafted filter stays right.
  const legacy = NON_MATERIAL_TYPES.has(e.type) ? undefined : cls.find((c) => c !== "Item");
  if (legacy) e.materialClass = legacy;
  else delete e.materialClass;
}
console.log(`Item classes: ${classCounts.Raw} raw, ${classCounts.Crafted} crafted, ${classCounts.Item} item · food ${JSON.stringify(foodCounts)} · ${craftAmounts} recipes yield >1 · ${producedBys} factory outputs linked`);

// ── Comfort ─────────────────────────────────────────────────
// Piece.m_comfort / m_comfortGroup, straight off the dump's pieces. How the game
// adds them up (SE_Rested.CalculateComfortLevel + PieceComfortSort, 1.0 IL):
// nearby comfort pieces are sorted by group, then comfort highest-first, and only
// the FIRST of each group is added — your best chair counts, a second chair adds
// nothing. Ungrouped pieces (ComfortGroup.None: Maypole, Yule Tree) each add,
// once per distinct piece. Placed meads carry comfort 1 in the Chair group in the
// game data, so they show here too. Tags every entry whose prefab is a comfort
// piece (the item form of a mead shares the placed piece's prefab).
const COMFORT_UNGROUPED = "Ungrouped";
const comfortPieceByPrefab = new Map(pieces.filter((p) => p.comfort > 0).map((p) => [p.prefab, p]));
const comfortGroupMax = {};
const comfortGroupTop = {};
for (const e of converted) {
  const p = comfortPieceByPrefab.get(e.id);
  if (!p) continue;
  const group = p.comfortGroup && p.comfortGroup !== "None" ? p.comfortGroup : COMFORT_UNGROUPED;
  e.comfort = p.comfort;
  e.comfortGroup = group;
  e.comfortFacet = ["Any", group];
  if (group === COMFORT_UNGROUPED) continue;
  if (p.comfort > (comfortGroupMax[group] || 0)) {
    comfortGroupMax[group] = p.comfort;
    comfortGroupTop[group] = [];
  }
  if (p.comfort === comfortGroupMax[group]) comfortGroupTop[group].push(e.name);
}
let comfortCount = 0;
for (const e of converted) {
  if (!e.comfort) continue;
  comfortCount++;
  if (e.comfortGroup !== COMFORT_UNGROUPED && e.comfort === comfortGroupMax[e.comfortGroup]) e.comfortBest = true;
}
// Filter values: every group the data has, best-comfort groups first.
const comfortGroupValues = Object.keys(comfortGroupMax)
  .sort((a, b) => comfortGroupMax[b] - comfortGroupMax[a] || a.localeCompare(b))
  .map((g) => {
    const top = [...new Set(comfortGroupTop[g])].sort();
    const names = top.length > 3 ? `${top.slice(0, 3).join(", ")} +${top.length - 3} more` : top.join(", ");
    return { value: g, label: g, hint: `Only your best ${g} piece counts. Top: ${names} (${comfortGroupMax[g]})` };
  });
if (converted.some((e) => e.comfortGroup === COMFORT_UNGROUPED)) {
  comfortGroupValues.push({ value: COMFORT_UNGROUPED, label: COMFORT_UNGROUPED, hint: "No group: each different piece adds its comfort (two Maypoles still count once)" });
}
console.log(`Comfort: ${comfortCount} entries tagged from ${comfortPieceByPrefab.size} comfort pieces · groups ${JSON.stringify(comfortGroupMax)}`);

// ── Dev-command-only entries ────────────────────────────────
// A scenery container (Morkhalla's Ancient Chest) is still something you loot, so it stays.
const devCounts = { cut: 0, scenery: 0 };
for (const e of converted) {
  const why = e.type === "WorldObject" ? undefined : DEV_ONLY[e.id];
  if (!why || (why === "scenery" && e.storageSlots > 0)) continue;
  e.devOnly = why;
  devCounts[why]++;
}
console.log(`Dev-command only: ${devCounts.cut} cut, ${devCounts.scenery} scenery pieces`);
// Idol odds: one roll per attempt, a miss can destroy the item.
for (const e of converted) {
  const odds = e.refinement && IDOL_ODDS[e.refinement.id];
  if (odds) e.refinement = { ...e.refinement, success: odds.success, break: odds.break };
}

// ── Live meta: filters, rollup rules, factory tables ────────
// Published beside the items as /data/valheim-meta.json so a new filter or a
// corrected factory table reaches MegaLoad and MegaApp without an app release.
// Bundled into src/data/valheim-meta.ts as the offline fallback.
const FACETS = [
  {
    id: "itemClass", title: "Class", field: "itemClass",
    values: [
      { value: "Raw", label: "Raw", color: "#a3e635", hint: "Gathered: mined, chopped, dropped, fished, picked or bought" },
      { value: "Crafted", label: "Crafted", color: "#fbbf24", hint: "Made by you, at a station or a factory" },
      { value: "Item", label: "Item", color: "#60a5fa", hint: "A finished thing you use: gear, pieces, meals, meads (Eyescream is Crafted and an Item)" },
    ],
  },
  {
    id: "food", title: "Food", field: "food",
    values: [
      { value: "Ingredient", label: "Ingredient", color: "#fdba74", hint: "Goes into another food, directly or through a step (Barley → Barley Flour → Bread)" },
      { value: "Prep", label: "Prep", color: "#fbbf24", hint: "Made only to cook or bake into something else (Barley Flour, Bread Dough, Uncooked dishes)" },
      { value: "Eat as-is", label: "Eat as-is", color: "#86efac", hint: "Food you can eat straight away (Bread, Deer Stew, Raspberries)" },
      { value: "Feast", label: "Feast", color: "#f472b6", hint: "Placed on a table and served to the group" },
    ],
  },
  {
    id: "usedFor", title: "Used For", field: "usedFor",
    values: [
      { value: "Food", label: "Food", color: "#f97316" },
      { value: "Meads & Potions", label: "Meads & Potions", color: "#c084fc" },
      { value: "Gear", label: "Gear", color: "#94a3b8" },
      { value: "Building", label: "Building", color: "#d6a35c" },
      { value: "Fishing", label: "Fishing", color: "#38bdf8" },
      { value: "Boss Summoning", label: "Boss Summoning", color: "#f87171" },
      { value: "Taming", label: "Taming", color: "#34d399" },
    ],
  },
  {
    id: "activity", title: "Activity", field: "tags",
    values: [
      { value: "Fishing", label: "Fishing", color: "#38bdf8", hint: "Rod, baits and every fish" },
    ],
  },
  {
    // Comfort pieces, filterable as a whole ("Any") or by comfort group. While a
    // value is ticked the table grows Comfort + Group columns (MegaLoad 1.28.6+;
    // older clients get the filter, not the columns).
    id: "comfort", title: "Comfort", field: "comfortFacet",
    values: [
      { value: "Any", label: "All comfort pieces", color: "#fcd34d", hint: "Everything that adds to Rested. Only the best piece in each comfort group counts" },
      ...comfortGroupValues,
    ],
    columns: [
      { field: "comfort", label: "Comfort", width: 72 },
      { field: "comfortGroup", label: "Group", width: 110, flagField: "comfortBest", flagHint: "Highest comfort in its group. Only the best piece of each group counts towards Rested" },
    ],
  },
];

// Processing stations: hand-kept descriptions/biomes/icons in
// scripts/processing-stations.json, with conversions and fuel taken from the
// dump wherever it has the station — so Gold Ore → Bloodgold, Oat → Oat Flour
// and the Eitr Refinery's Soft-Tissue-in / Sap-as-fuel come from the game.
const dumpStationByPrefab = Object.fromEntries(DUMP_STATIONS.map((s) => [s.prefab, s]));
const itemName = (id) => (allById[id] && allById[id].name) || loc(findItemName(id)) || id;
const processingStations = PS_FALLBACK.map((ps) => {
  const st = dumpStationByPrefab[ps.prefab];
  const routes = st ? stationRoutes(st) : [];
  if (!routes.length) return ps;
  const seen = new Set();
  const conversions = [];
  for (const c of routes) {
    const key = c.from + ">" + c.to;
    if (seen.has(key)) continue;
    seen.add(key);
    conversions.push({
      inputId: c.from, inputName: itemName(c.from),
      ...(c.amount > 1 ? { inputAmount: c.amount } : {}),
      outputId: c.to, outputName: itemName(c.to),
    });
  }
  const fuels = st.fuelItem ? [{ name: itemName(st.fuelItem), id: st.fuelItem }] : undefined;
  return { ...ps, conversions, ...(fuels ? { fuels } : { fuels: undefined }) };
});

const VALHEIM_META = {
  schema: 1,
  generated: new Date().toISOString(),
  facets: FACETS,
  rollup: {
    oneOfRecipes: [...OR_RECIPE_ALTERNATIVES],
    // Items carrying these tags are left out of materials rollups unless the
    // matching facet value is switched on (baits stay out of Prep Table mats).
    excludeTags: ["Fishing"],
  },
  processingStations,
};
const META_JSON = JSON.stringify(VALHEIM_META);
fs.writeFileSync(
  path.join(__dirname, "..", "src", "data", "valheim-meta.ts"),
  `// ── Valheim meta (bundled fallback) ─────────────────────────\n` +
  `// Auto-generated by convert-dump.cjs — DO NOT EDIT. The live copy is\n` +
  `// /data/valheim-meta.json on the MegaWorker (publish-data.cjs).\n` +
  `import type { ValheimMeta } from "./valheimMeta";\n\n` +
  `export const BUNDLED_VALHEIM_META: ValheimMeta = ${JSON.stringify(VALHEIM_META, null, 2)};\n`,
  "utf-8",
);
console.log(`Meta: ${FACETS.length} facets, ${processingStations.length} processing stations (${META_JSON.length} bytes)`);

let ts = `// @ts-nocheck — generated data, array literal too large for TS union inference
// ── Valheim Item Database ──────────────────────────────────
// Auto-generated from game data dump (assembly_valheim.dll via MegaDataExtractor)
// ${converted.length} items extracted from Valheim ${new Date().toISOString().split("T")[0]}
// DO NOT EDIT MANUALLY — re-run convert-dump.cjs to regenerate

export interface RecipeIngredient {
  id: string;
  name: string;
  amount: number;
}

export interface ItemDrop {
  id: string;
  name: string;
  chance: number; // 0-1
  min: number;
  max: number;
}

export interface ItemStat {
  label: string;
  value: string;
}

// What a Forsaken's altar wants. Read off the altar's OfferingBowl by
// MegaDataExtractor 1.13.0+ (\`altars\` section): the item and count, and whether
// it is offered at the bowl or placed on the altar's item stands. The Queen has
// no bowl — her gate is a keyed door — so hers is method "key".
export interface BossCaller {
  id: string;        // Boss Caller item prefab (e.g. "DragonEgg")
  name: string;      // Display name (e.g. "Dragon Egg")
  amount: number;    // How many the altar wants
  method: "offer" | "stands" | "key"; // offer = use at the bowl · stands = place on the item stands · key = unlocks the gate
  altar: string;     // Altar / gate display name (e.g. "Sacrificial Altar")
  location: string;  // Location prefab the altar lives in (e.g. "Dragonqueen"), "" if unknown
  gate?: { id: string; name: string; amount: number; altar: string }; // A separate step on the way in — The Queen's Sealbreaker door, Kall's gate bowl — when the game keys it to something other than the summon itself
}

// One trader's offer for an item: Trader.TradeItem off the NPC prefab. \`requirement\`
// is the m_requiredGlobalKey turned into words ("Defeat Moder", "Return Hildir's
// Brass Chest"); a key purchase (the Pockets) has no item prefab and is emitted as
// its own synthetic entry with subcategory "Vendor Upgrade".
export interface VendorOffer {
  vendor: string;        // "Haldor" | "Hildir" | "Bog Witch"
  price: number;         // coins
  stack: number;         // how many the price buys (Fishing Bait = 20)
  requirement?: string;  // unlock condition, absent when always in stock
}

export interface UpgradeCost {
  level: number;
  stationLevel: number;
  resources: RecipeIngredient[];
}

export interface WorldSource {
  source: string;    // "Beech Tree", "Copper Deposit", etc.
  type: string;      // "Tree", "Rock", "Destructible", "Pickup", "Crafting"
  biomes: string[];  // Biomes where this source is found
}

// Set status effect carried on the chest piece's m_setStatusEffect.
// Modifiers are the non-zero/non-default SE_Stats fields dumped by
// MegaDataExtractor v1.5.0+; resistance pairs (fire-resist / physical-weakness)
// come through via the \`mods\` sub-object when present.
export interface SetEffect {
  name: string;        // Internal name (e.g. "SetEffect_FenringArmor")
  displayName: string; // Localisation token (e.g. "$se_fenringseteffect_name")
  tooltip: string;     // Localisation token for the in-game tooltip
  modifiers: Record<string, string | number | boolean | Record<string, string>>;
}

// A trinket's adrenaline effect (m_fullAdrenalineSE), fired when the adrenaline
// bar fills. effectLines is the game's own tooltip (MegaDataExtractor 1.15.0+);
// older dumps carry only the localised name + description.
export interface TrinketEffect {
  effectName: string;      // e.g. "Neckstabber"
  description: string;     // e.g. "Health regenerates faster, running and attacking costs less stamina..."
  effectLines: string[];   // e.g. ["Health regen: +50%", "Duration: 30"]
  duration?: number;       // seconds
  maxAdrenaline?: number;  // adrenaline needed to trigger
  blockAdrenaline?: number;        // adrenaline per block
  perfectBlockAdrenaline?: number; // adrenaline per parry
}

export type ItemType =
  | "Material"
  | "Weapon"
  | "Armor"
  | "Clothing"
  | "Food"
  | "Potion"
  | "Tool"
  | "Ammo"
  | "BuildPiece"
  | "Plantable"
  | "Creature"
  | "WorldObject"
  | "Misc";

export interface ValheimItem {
  id: string;           // Internal prefab name (for console commands)
  token: string;        // Localization token from game data (e.g. "$item_axe_stone")
  name: string;         // Display name
  type: ItemType;
  subcategory: string;  // e.g. "Ore", "Ingot", "Trophy", "Sword", "Chest"
  description: string;
  biomes: string[];     // Biomes where found (can be multiple)
  source: string[];     // How to obtain: "Mining", "Looting", "Crafting", etc.
  station: string;      // Crafting station: "Forge", "Workbench", "Cauldron", ""
  stationLevel: number; // Min station level required (0 = none)
  upgradeStation?: string; // Upgrade-only recipe (m_noCraftOnlyUpgrade): where it upgrades; it is made elsewhere (Nord gear -> Frost Foundry)
  maxQuality: number;   // Max upgrade level (1 = no upgrades)
  stack: number;        // Max stack size
  weight: number;       // Weight per unit
  value: number;        // Trader value (0 = not tradeable)
  recipe: RecipeIngredient[];
  upgradeCosts: UpgradeCost[]; // Resources needed per upgrade level (level 2+)
  drops: ItemDrop[];    // What this creature/source drops (for Creature type)
  worldSources: WorldSource[];  // Trees, rocks, destructibles that drop this item
  stats: ItemStat[];    // Flexible stats (damage, armor, duration, etc.)
  plantable?: boolean;  // True for items planted via the Cultivator — saplings,
                        // crop seeds, plantable produce/mushrooms. Surfaces these
                        // under the Plantable filter even when their primary
                        // type is Material/Food.
  eatable?: boolean;    // From the game (Consumable + real food values): raw foraged/farmed plants that can also be
                        // eaten directly for a Health/Stamina/Eitr buff (Mushroom,
                        // Blueberries, Honey, Carrot, Onion, JotunPuffs,
                        // Magecap, SmokePuff, RoyalJelly, Fiddlehead, Vineberry).
                        // Surfaces these under the Food filter while keeping
                        // their primary type as Material.
  tameable?: boolean;   // Creatures only — true for Boar, Wolf, Lox, Asksvin
  tameFoods?: string[]; // Creatures only — prefab IDs of foods this creature will eat to tame
  faction?: string;     // Creatures only — pretty-printed (e.g. "Forest")
  staggerLimit?: string; // Creatures only — e.g. "50%"
  dealsDamage?: string[]; // Creatures only — damage types this creature's attacks deal
  immuneTo?: string[];   // Creatures only — damage types ignored/immune
  resistantTo?: string[]; // Creatures only — resistant damage types
  weakTo?: string[];     // Creatures only — weak-to damage types
  veryWeakTo?: string[];      // Subset of weakTo graded "VeryWeak" by the game
  veryResistantTo?: string[]; // Subset of resistantTo graded "VeryResistant"
  neutralTo?: string[];  // Creatures only — normal-damage types
  baits?: { id: string; name: string }[];   // Fish only — bait variants that catch this fish (MegaBug 20260621-133714)
  catches?: { id: string; name: string }[]; // Fishing bait only — fish this bait attracts (reverse of baits)
  summons?: { id: string; name: string; amount?: number }[]; // Summon staves — what the cast calls up; Boss Callers — the Forsaken they call (amount = how many the altar wants)
  bossCaller?: BossCaller; // Bosses only — what to bring to the altar and how many (OfferingBowl.m_bossItem x m_bossItems; MegaDataExtractor 1.13.0+)
  vendors?: VendorOffer[]; // Sold by a trader — read off the NPC's Trader component (MegaDataExtractor 1.13.0+); the stores derive each vendor's stock from this
  storageSlots?: number; // Containers only — inventory slots (e.g. Barrel = 12)
  storageGrid?: string;  // Containers only — the slot grid, e.g. "6x2"
  comfort?: number;      // Comfort pieces only — Piece.m_comfort (Dragon Bed 2, Raven Throne 3)
  comfortGroup?: string; // Piece.m_comfortGroup ("Bed", "Chair"...), "Ungrouped" for None
  comfortBest?: boolean; // Highest comfort in its group — the one that counts in-game
  comfortFacet?: string[]; // ["Any", group] — drives the Comfort filter
  wikiUrl: string;     // Verified wiki URL (empty if no page exists)
  wikiGroup: string;    // Wiki group page name (empty if item has its own page)
  setEffect?: SetEffect | null; // Armor only — set bonus mechanics on the chest piece
  trinket?: TrinketEffect; // Trinkets only — what fires when the adrenaline bar fills
  refinement?: { id: string; name: string; success?: number; break?: number } | null; // Idol the Forge of Potential consumes to refine this item (1.0); not a crafting cost. Odds per attempt: success first, else break destroys the item, else it drops a level
  devOnly?: "cut" | "scenery"; // Not obtainable without dev commands: cut = never spawns, scenery = in ruins but not in any build menu
  craftAmount?: number; // How many one craft yields, when more than 1 (arrows 20, Bread Dough 2, meads 6)
  producedBy?: ProducedBy; // Factory conversion for outputs with no Recipe (Copper ← Copper Ore at the Smelter)
  materialClass?: "Raw" | "Crafted"; // Legacy (1.21): Raw / Crafted materials only — see itemClass
  itemClass?: Array<"Raw" | "Crafted" | "Item">; // Raw = gathered · Crafted = made by a player · Item = finished thing you use (Eyescream is Crafted + Item)
  food?: string[];      // Food role: "Ingredient", "Prep", "Eat as-is", "Feast"
  typeAlso?: string[];  // Item Types it ALSO shows under: raw meat / Barley / berries → "Food", seeds → "Plantable"
  usedFor?: string[];   // What it ends up in, through every intermediate: "Food", "Gear", "Building", "Fishing"...
  tags?: string[];      // Activity tags ("Fishing") that drive meta facets
}

export interface ProducedBy {
  station: string;              // "Smelter", "Windmill", "Charcoal Kiln", ...
  inputs: RecipeIngredient[];   // What goes in per output (fuel not counted)
  output: number;               // Units out per input batch
}

export const VALHEIM_ITEMS: ValheimItem[] = [\n`;

for (let i = 0; i < converted.length; i++) {
  const e = converted[i];
  ts += `  ${JSON.stringify(e)}${i < converted.length - 1 ? "," : ""}\n`;
}

ts += `];\n\n`;

// Add lookup maps
ts += `// ── Lookup Maps ─────────────────────────────────────────────
/** Prefab ID → ValheimItem */
export const itemMap = new Map<string, ValheimItem>();
/** Lowercase localization token → ValheimItem (e.g. "$item_axe_stone" → AxeStone item) */
export const tokenMap = new Map<string, ValheimItem>();
for (const item of VALHEIM_ITEMS) {
  itemMap.set(item.id, item);
  if (item.token) tokenMap.set(item.token.toLowerCase(), item);
}
`;

fs.writeFileSync(OUTPUT_PATH, ts, "utf-8");
console.log(`Refinement Idols split out of ${refinementSplits} recipe resource lists (${Object.keys(REFINEMENT_BY_ITEM).length} items carry a refinement Idol)`);
console.log(`\nWritten to: ${OUTPUT_PATH}`);
console.log(`File size: ${(fs.statSync(OUTPUT_PATH).size / 1024).toFixed(1)} KB`);

// Character portraits are read at runtime by the get_character_portrait_png
// Tauri command from %APPDATA%\MegaLoad\character-portraits\, so no build-time
// copy is needed anymore. (MegaDataExtractor 1.4.3+ writes straight there.)

// ── Prefab name table for the Rust save parser ──────────────────────────────
// Valheim 1.0 stopped writing item names into character files. From inventory
// format 108 an item carries only the *stable hash* of its prefab name, so the
// .fch parser in src-tauri can't name anything without a reverse lookup. We
// emit the raw prefab names here (pre-filtering, so items MegaLoad hides in the
// UI still resolve in a save) and the Rust side hashes them on first use.
const PREFAB_NAMES_RS = path.join(
  __dirname, "..", "src-tauri", "src", "commands", "prefab_names.rs"
);

const prefabNames = new Set();
for (const section of ["items", "pieces", "worldPrefabs"]) {
  for (const entry of raw[section] ?? []) {
    const id = entry?.prefab ?? entry?.prefabName ?? entry?.id ?? entry?.name;
    if (typeof id === "string" && id && !id.includes('"') && !id.includes("\\")) {
      prefabNames.add(id);
    }
  }
}
const sortedNames = [...prefabNames].sort();

let rs = `// GENERATED by scripts/convert-dump.cjs — DO NOT EDIT MANUALLY.
// ${sortedNames.length} prefab names from the Valheim data dump.
//
// Valheim 1.0's inventory format (108+) writes an item's prefab as a stable
// hash instead of a string, so \`player_data.rs\` needs this list to turn a
// saved item back into a name. Re-run the converter whenever the game updates;
// anything missing here simply shows as "Unknown item (<hash>)", which is also
// what modded items do — their prefabs were never in the vanilla dump.
pub const PREFAB_NAMES: &[&str] = &[
`;
for (const n of sortedNames) rs += `    ${JSON.stringify(n)},\n`;
rs += `];\n`;

fs.writeFileSync(PREFAB_NAMES_RS, rs, "utf-8");
console.log(`Prefab name table: ${sortedNames.length} names -> ${PREFAB_NAMES_RS}`);
