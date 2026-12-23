import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  X,
  ChevronLeft,
  ChevronDown,
  ExternalLink,
  Package,
  Sword,
  Shield,
  Utensils,
  FlaskConical,
  Wrench,
  Crosshair,
  Landmark,
  Skull,
  HelpCircle,
  Gem,
  ArrowUpDown,
  ShoppingCart,
  Lock,
  Store,
  Download,
  Trash2,
  LayoutGrid,
  Table2,
  ChevronsUpDown,
  ChevronUp,
  Factory,
  ArrowRight,
  Filter,
  Check,
  TreePine,
  Pickaxe,
  Hammer,
  Hand,
  Boxes,
  Archive,
  Eye,
  EyeOff,
  Shirt,
  MapPin,
  Copy,
  Sprout,
  Fish,
  ListChecks,
} from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { saveTextFile } from "../lib/tauri-api";
import { cn } from "../lib/utils";
import {
  useValheimDataStore,
  getFilteredItems,
  getCreatureDrops,
  isCartable,
  refineSteps,
  getUsedIn,
  getDroppedBy,
  getItemById,
  getWikiUrl,
  getRelatedItems,
  getTypeCounts,
  getBiomeCounts,
  getStationCounts,
  getVendorCounts,
  getFactoryCounts,
  getArmorSet,
  getArmorSetName,
  getVendorForItem,
  getVendorBuyPrice,
  getStationItems,
  getStationItemsByLevel,
  getStationMaterials,
  getCraftableMaterials,
  getCraftableItemCount,
  filterMaterialsByBiome,
  getFacets,
  getFacetCounts,
  activeFacetTags,
  type MaterialRollup,
  type CartMaterial,
  CRAFTABLE_TYPES,
  getProcessingStationForOutput,
  getProcessingStationForPiece,
  getStationsFuelledBy,
  getProcessedInto,
  getItemSource,
  VENDORS,
  VENDOR_LIST,
  BIOME_ORDER,
  STATION_LIST,
  STATION_ICONS,
  PROCESSING_STATIONS,
  PROCESSING_STATION_LIST,
  PROCESSING_STATION_ICONS,
  getStationUpgrades,
  getSubcategoryCounts,
  DAMAGE_TYPES,
  FACTION_LIST,
  type SortOption,
  type TableSortKey,
} from "../stores/valheimDataStore";
import { VALHEIM_ITEMS, type ValheimItem, type ItemType, itemMap, tokenMap } from "../data/valheim-items";
import type { FacetColumn } from "../data/valheimMeta";
import { MEAD_EFFECTS } from "../data/mead-effects";
import { usePlayerDataStore } from "../stores/playerDataStore";
import { ItemIcon } from "../components/ui/ItemIcon";
import { copyText } from "../lib/clipboard";
import { ExportToListModal } from "../components/megalist/ExportToListModal";
import { CartLevel, CartQuantity, CartQuickAdd, RefineWarning } from "../components/cart/CartControls";

/** Renders a station icon */
function StationIcon({ station, size = 36, className = "" }: { station: string; size?: number; className?: string }) {
  const iconId = STATION_ICONS[station];
  if (!iconId) return <Wrench className={cn("text-amber-400", className)} style={{ width: size * 0.5, height: size * 0.5 }} />;
  return (
    <img
      src={`/icons/${iconId}.png`}
      alt={station}
      width={size}
      height={size}
      className={cn("object-contain", className)}
      loading="lazy"
    />
  );
}

/** Parse "28 (+2/lvl)" (items) or "40/40lvl" (creatures) → { base, perLevel } */
function parseStatValue(value: string): { base: number; perLevel: number } | null {
  // Creature format: "40/40lvl"
  const cm = value.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)lvl$/);
  if (cm) return { base: parseFloat(cm[1]), perLevel: parseFloat(cm[2]) };
  // Item format: "105 (+6/lvl)"
  const im = value.match(/^(-?\d+(?:\.\d+)?)\s*(?:\(\+(\d+(?:\.\d+)?)\/lvl\))?$/);
  if (!im) return null;
  return { base: parseFloat(im[1]), perLevel: im[2] ? parseFloat(im[2]) : 0 };
}

/** Compute stat at a given quality level */
function statAtLevel(value: string, level: number): string {
  const p = parseStatValue(value);
  if (!p) return value;
  if (p.perLevel === 0) return value;
  const computed = p.base + p.perLevel * (level - 1);
  return Number.isInteger(computed) ? `${computed}` : computed.toFixed(1);
}

/** Parse a typed upgrade level. Any whole number >= 1, no upper cap: the Forge of
 *  Potential (1.0) takes items past their recipe max quality with Idols. Returns
 *  null for anything that isn't a usable level (blank, 0, decimals, overflow). */
function parseLevelInput(raw: string): number | null {
  const t = raw.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/** Check if an item has per-level stats (items: "/lvl", creatures: "Nlvl") */
function hasPerLevelStats(item: ValheimItem): boolean {
  return item.maxQuality > 1 && item.stats.some((s) => s.value.includes("lvl"));
}

const TYPE_ICONS: Record<ItemType, typeof Package> = {
  Material: Gem,
  Weapon: Sword,
  Armor: Shield,
  Clothing: Shirt,
  Food: Utensils,
  Potion: FlaskConical,
  Tool: Wrench,
  Ammo: Crosshair,
  BuildPiece: Landmark,
  Plantable: Sprout,
  Creature: Skull,
  WorldObject: MapPin,
  Misc: HelpCircle,
};

const TYPE_ORDER: ItemType[] = [
  "Material", "Weapon", "Armor", "Clothing", "Food", "Potion",
  "Tool", "Ammo", "BuildPiece", "Plantable", "Creature", "WorldObject", "Misc",
];

const TYPE_GROUP_LABELS: Partial<Record<ItemType, string>> = {
  Material: "Materials",
  Weapon: "Weapons",
  Armor: "Armour",
  Clothing: "Clothing",
  Food: "Food",
  Potion: "Potions",
  Tool: "Tools",
  Ammo: "Ammo",
  BuildPiece: "Build Pieces",
  Plantable: "Plantables",
  Creature: "Creatures",
  WorldObject: "World Objects",
  Misc: "Misc",
};

export const BIOME_COLORS: Record<string, string> = {
  Meadows: "text-lime-400",
  "Black Forest": "text-teal-400",
  Swamp: "text-green-500",
  Mountain: "text-slate-300",
  Plains: "text-yellow-400",
  Mistlands: "text-purple-400",
  Ocean: "text-blue-400",
  Ashlands: "text-orange-400",
  "Deep North": "text-sky-400",
};

export const BIOME_BG_COLORS: Record<string, string> = {
  Meadows: "bg-lime-500/10 border-lime-500/20",
  "Black Forest": "bg-teal-500/10 border-teal-500/20",
  Swamp: "bg-green-500/10 border-green-500/20",
  Mountain: "bg-slate-400/10 border-slate-400/20",
  Plains: "bg-yellow-500/10 border-yellow-500/20",
  Mistlands: "bg-purple-500/10 border-purple-500/20",
  Ocean: "bg-blue-500/10 border-blue-500/20",
  Ashlands: "bg-orange-500/10 border-orange-500/20",
  "Deep North": "bg-sky-500/10 border-sky-500/20",
};

const VENDOR_ICONS: Record<string, string> = {
  Haldor: "/icons/vendor_haldor.png",
  Hildir: "/icons/vendor_hildir.png",
  "Bog Witch": "/icons/vendor_bogwitch.png",
};

function VendorIcon({ name, size = 24, className = "" }: { name: string; size?: number; className?: string }) {
  const src = VENDOR_ICONS[name];
  if (!src) return <Store className={className} style={{ width: size, height: size }} />;
  return (
    <img
      src={src}
      alt={name}
      className={cn("rounded-full object-cover", className)}
      style={{ width: size, height: size }}
    />
  );
}

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "name-asc", label: "Name A→Z" },
  { value: "name-desc", label: "Name Z→A" },
  { value: "tier-asc", label: "Tier ↑ (Low → High)" },
  { value: "tier-desc", label: "Tier ↓ (High → Low)" },
  { value: "biome-grouped", label: "Biome (Progression)" },
];

/** Icon color classes per biome for group headers */
const BIOME_HEADER_COLORS: Record<string, string> = {
  Meadows: "text-lime-400",
  "Black Forest": "text-teal-400",
  Swamp: "text-green-500",
  Mountain: "text-slate-300",
  Plains: "text-yellow-400",
  Mistlands: "text-purple-400",
  Ocean: "text-blue-400",
  Ashlands: "text-orange-400",
  "Deep North": "text-sky-400",
  Unknown: "text-zinc-500",
};

function BiomeBadge({ biome, onClick }: { biome: string; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "px-2 py-0.5 rounded text-[10px] font-semibold border transition-all",
        onClick ? "cursor-pointer hover:brightness-125" : "cursor-default",
        BIOME_BG_COLORS[biome] || "bg-zinc-800/60 border-zinc-700/30",
        BIOME_COLORS[biome] || "text-zinc-400"
      )}
    >
      {biome}
    </button>
  );
}

function TypeBadge({ type, subcategory, onClick, onSubcategoryClick }: { type: string; subcategory?: string; onClick?: () => void; onSubcategoryClick?: () => void }) {
  return (
    <>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-zinc-800/80 border border-zinc-700/50 transition-colors",
          onClick ? "cursor-pointer hover:text-brand-400 hover:border-brand-500/30 text-zinc-400" : "cursor-default text-zinc-400"
        )}
      >
        {type === "BuildPiece" ? "Build Piece" : type}
      </button>
      {subcategory && subcategory !== type && (
        <button
          type="button"
          onClick={onSubcategoryClick}
          className={cn(
            "px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-zinc-800/50 border border-zinc-700/30 transition-colors",
            onSubcategoryClick ? "cursor-pointer hover:text-brand-400 hover:border-brand-500/30 text-zinc-500" : "cursor-default text-zinc-500"
          )}
        >
          {subcategory}
        </button>
      )}
    </>
  );
}

// ── Copy-to-clipboard ──────────────────────────────────────

/** Copies item.name to clipboard and fires a toast. Stops event propagation so it works inside clickable cards/rows. */
function copyItemName(item: ValheimItem, e?: React.MouseEvent) {
  copyText(item.name, e);
}

/**
 * Clickable pill for a damage type or faction/tameable value on a creature detail.
 * Matches the visual weight of BiomeBadge so cards feel consistent.
 */
// ── Best-weapon recommendation (MegaBug 20260621-133958-038e16fc) ──────────
// Turn a creature's damage modifiers into a plain "use this" recommendation.
// The three physical damage types map to melee weapon categories; elemental
// weaknesses are surfaced as a bonus tip with how to deliver them.
//
// "Any melee weapon" on its own was not enough — a player reading the Moder
// page asked what melee actually covers (MegaBug 20260920-065816-54ed6c16). So
// every recommendation now spells out the weapon families AND names real gear
// from the item database, capped at the creature's biome tier so a Mountain
// boss suggests Mountain-era weapons rather than Ashlands ones.
const WEAPON_BY_PHYSICAL: Record<string, string> = {
  Slash: "swords, axes or knives",
  Pierce: "spears, atgeirs, arrows or bolts",
  Blunt: "maces, sledgehammers or fists",
};
const ANY_MELEE_FAMILIES = "swords, axes, knives, maces, sledgehammers, spears, atgeirs or fists";
const ELEMENTAL_TIP: Record<string, string> = {
  Fire: "fire arrows or a fire staff",
  Frost: "frost arrows, Frostner or the frost staff",
  Lightning: "the lightning staff or needle arrows",
  Poison: "poison arrows",
  Spirit: "silver weapons — Frostner, silver sword or silver arrows",
};
const PHYSICAL_TYPES = ["Slash", "Pierce", "Blunt"];
const ELEMENTAL_TYPES = ["Fire", "Frost", "Lightning", "Poison", "Spirit"];

// Weapon subcategories that count as "melee" for the any-melee case, and the
// full set that may appear as a named example (keeps bombs, shovels and
// snowballs — subcategory "Weapon" — out of the suggestions).
const MELEE_FAMILIES = new Set(["Sword", "Axe", "Knife", "Mace", "Spear", "Polearm", "Fist"]);
const EXAMPLE_FAMILIES = new Set([...MELEE_FAMILIES, "Bow", "Staff", "Arrow", "Bolt"]);

/** Leading number of a damage stat: "35 (+6/lvl)" → 35, missing → 0. */
function statDamage(item: ValheimItem, label: string): number {
  const stat = item.stats.find((s) => s.label === label);
  if (!stat) return 0;
  const n = parseFloat(stat.value);
  return Number.isFinite(n) ? n : 0;
}

/** Biome tier of an item's earliest biome; items with no biome sort last. */
function biomeTier(item: ValheimItem): number {
  const order = BIOME_ORDER as readonly string[];
  const tiers = item.biomes.map((b) => order.indexOf(b)).filter((t) => t >= 0);
  return tiers.length ? Math.min(...tiers) : order.length;
}

/**
 * Real gear that deals the given damage type(s), strongest first, limited to what
 * a player fighting this creature can plausibly have — nothing from a later biome
 * than the creature's own. Falls back to the uncapped list when the cap leaves
 * nothing (an early biome with only later-tier elemental options, say).
 */
function weaponExamples(creature: ValheimItem, damageTypes: string[], meleeOnly: boolean, limit = 3): ValheimItem[] {
  const order = BIOME_ORDER as readonly string[];
  const capTiers = creature.biomes.map((b) => order.indexOf(b)).filter((t) => t >= 0);
  const cap = capTiers.length ? Math.max(...capTiers) : order.length;
  const pool = VALHEIM_ITEMS.filter((i) => {
    if (i.devOnly) return false;
    if (i.type !== "Weapon" && i.type !== "Ammo") return false;
    if (!EXAMPLE_FAMILIES.has(i.subcategory)) return false;
    if (meleeOnly && !MELEE_FAMILIES.has(i.subcategory)) return false;
    return true;
  });
  const score = (i: ValheimItem) => damageTypes.reduce((sum, t) => sum + statDamage(i, t), 0);
  const scored = pool.map((i) => ({ i, s: score(i), t: biomeTier(i) })).filter((x) => x.s > 0);
  // Within the cap: strongest first. Past the cap (nothing qualifies — Bonemass
  // is weak to Frost but the first frost weapon is a Mountain arrow): nearest
  // tier first, so the suggestion is the next thing to go and get, not the
  // Deep North's finest.
  const capped = scored.filter((x) => x.t <= cap).sort((a, b) => b.s - a.s || a.i.name.localeCompare(b.i.name));
  const beyond = scored.filter((x) => x.t > cap).sort((a, b) => a.t - b.t || b.s - a.s || a.i.name.localeCompare(b.i.name));
  const chosen = (capped.length ? capped : beyond).map((x) => x.i);
  // One entry per display name — upgraded variants share a name and would
  // otherwise crowd out a genuinely different weapon.
  const seen = new Set<string>();
  return chosen.filter((i) => (seen.has(i.name) ? false : (seen.add(i.name), true))).slice(0, limit);
}

/** A row of named-gear chips (icon + name) that open the item when clicked. */
function WeaponExamples({ items, onOpen }: { items: ValheimItem[]; onOpen: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
      <span className="text-[10px] text-zinc-500 uppercase tracking-wide">e.g.</span>
      {items.map((w) => (
        <button
          key={w.id}
          type="button"
          onClick={() => onOpen(w.id)}
          title={`Open ${w.name}`}
          className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-md border border-zinc-700/40 bg-zinc-800/60 hover:bg-zinc-800 hover:border-brand-500/30 transition-colors"
        >
          <ItemIcon id={w.id} type={w.type} size={16} />
          <span className="text-[11px] text-zinc-200">{w.name}</span>
        </button>
      ))}
    </div>
  );
}

type WeaponAdvice = {
  types: string[];          // physical type(s) tied for best
  rank: 0 | 1 | 2 | 3;      // 3 weak · 2 neutral · 1 resistant · 0 immune
  anyMelee: boolean;        // all three physical equal and ≥ neutral
  examples: ValheimItem[];  // named gear for the physical recommendation (tier-capped)
  tierCap: string;          // biome the examples were capped at ("" if unknown)
  elemental: { type: string; tip: string; examples: ValheimItem[] }[];
};

function recommendWeapon(item: ValheimItem): WeaponAdvice | null {
  if (item.type !== "Creature") return null;
  if (!item.weakTo?.length && !item.resistantTo?.length && !item.immuneTo?.length) return null;
  const rankOf = (t: string): 0 | 1 | 2 | 3 =>
    item.weakTo?.includes(t) ? 3
    : item.resistantTo?.includes(t) ? 1
    : item.immuneTo?.includes(t) ? 0
    : 2; // neutral / unspecified
  const rank = Math.max(...PHYSICAL_TYPES.map(rankOf)) as 0 | 1 | 2 | 3;
  const types = PHYSICAL_TYPES.filter((t) => rankOf(t) === rank);
  const anyMelee = types.length === 3 && rank >= 2;
  const examples = rank === 0 ? [] : weaponExamples(item, types, anyMelee, anyMelee ? 4 : 3);
  const elemental = ELEMENTAL_TYPES
    .filter((t) => item.weakTo?.includes(t))
    .map((t) => ({ type: t, tip: ELEMENTAL_TIP[t], examples: weaponExamples(item, [t], false) }));
  const order = BIOME_ORDER as readonly string[];
  const tierCap = item.biomes.filter((b) => order.includes(b)).sort((a, b) => order.indexOf(b) - order.indexOf(a))[0] ?? "";
  return { types, rank, anyMelee, examples, tierCap, elemental };
}

function DetailChip({
  label,
  tone = "zinc",
  onClick,
  title,
}: {
  label: string;
  tone?: "red" | "orange" | "emerald" | "zinc" | "purple" | "amber" | "blue";
  onClick?: () => void;
  title?: string;
}) {
  const tones: Record<string, string> = {
    red: "bg-red-500/10 text-red-300 border-red-500/25 hover:bg-red-500/20",
    orange: "bg-orange-500/10 text-orange-300 border-orange-500/25 hover:bg-orange-500/20",
    emerald: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25 hover:bg-emerald-500/20",
    zinc: "bg-zinc-800/60 text-zinc-300 border-zinc-700/40 hover:bg-zinc-800",
    purple: "bg-purple-500/10 text-purple-300 border-purple-500/25 hover:bg-purple-500/20",
    amber: "bg-amber-500/10 text-amber-300 border-amber-500/25 hover:bg-amber-500/20",
    blue: "bg-blue-500/10 text-blue-300 border-blue-500/25 hover:bg-blue-500/20",
  };
  const base = "inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors";
  if (!onClick) {
    return <span className={cn(base, tones[tone], "cursor-default")}>{label}</span>;
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={title ?? label}
      className={cn(base, tones[tone], "cursor-pointer")}
    >
      {label}
    </button>
  );
}

function CopyTextButton({
  text,
  size = 16,
  title,
  className = "",
}: {
  text: string;
  size?: number;
  title?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => copyText(text, e)}
      title={title ?? `Copy "${text}"`}
      aria-label={title ?? "Copy"}
      className={cn(
        "p-1 rounded text-zinc-500 hover:text-brand-400 hover:bg-zinc-800/60 transition-colors",
        className
      )}
    >
      <Copy style={{ width: size, height: size }} />
    </button>
  );
}

function CopyButton({
  item,
  size = 14,
  className = "",
  title = "Copy name",
}: {
  item: ValheimItem;
  size?: number;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => copyItemName(item, e)}
      title={title}
      aria-label={title}
      className={cn(
        "p-1 rounded text-zinc-500 hover:text-brand-400 hover:bg-zinc-800/60 transition-colors",
        className
      )}
    >
      <Copy style={{ width: size, height: size }} />
    </button>
  );
}

// ── Filter Sidebar Components ──────────────────────────────

function FilterAccordion({ title, defaultOpen = true, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-zinc-800/30 last:border-b-0">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center justify-between w-full py-1.5 px-1 text-[11px] font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
      >
        <span className="uppercase tracking-wider">{title}</span>
        <ChevronDown className={cn("w-3 h-3 transition-transform duration-200", !open && "-rotate-90")} />
      </button>
      {open && (
        <div className="pb-1.5 space-y-0.5">
          {children}
        </div>
      )}
    </div>
  );
}

function FilterCheckbox({
  checked,
  onChange,
  count,
  icon,
  children,
  labelClassName,
  className,
}: {
  checked: boolean;
  onChange: () => void;
  count?: number;
  icon?: React.ReactNode;
  children: React.ReactNode;
  labelClassName?: string;
  className?: string;
}) {
  return (
    <button type="button" onClick={onChange} className={cn("flex items-center gap-2 px-1 py-0.5 rounded cursor-pointer hover:bg-zinc-800/40 transition-colors group w-full text-left", className)}>
      <div className={cn(
        "w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors",
        checked
          ? "bg-brand-500 border-brand-500"
          : "border-zinc-700 group-hover:border-zinc-500"
      )}>
        {checked && <Check className="w-2.5 h-2.5 text-white" />}
      </div>
      {icon && <span className="shrink-0">{icon}</span>}
      <span className={cn("text-[11px] truncate flex-1", labelClassName || (checked ? "text-zinc-200" : "text-zinc-400"))}>
        {children}
      </span>
      {count != null && count > 0 && (
        <span className="text-[9px] text-zinc-600 tabular-nums shrink-0">{count}</span>
      )}
    </button>
  );
}

export function ValheimData() {
  const navigate = useNavigate();
  const {
    query, dataVersion, activeTypes, activeBiomes, activeStations, activeFactories, activeVendors, sortBy,
    selectedItem, selectedStation, selectedFactory, selectedVendor,
    cartItems, activeSubcategories, onlyTameable, onlyContainers, onlyDevItems, creatureDropsMode, activeFacets,
    activeFactions, activeDealsDamage, activeWeakTo,
    viewMode, tableSortKey, tableSortDir,
    stationMaterialsMode, setStationMaterialsMode,
    itemMaterialsMode, setItemMaterialsMode,
    setQuery, setActiveType, setActiveSubcategory, setActiveBiome,
    setActiveStation, setActiveFactory, setActiveVendor, setSortBy, setSelectedItem,
    setSelectedStation, setSelectedFactory, setSelectedVendor,
    setViewMode, setTableSort,
    toggleType, toggleSubcategory, toggleBiome, toggleStation, toggleFactory, toggleVendor,
    setOnlyTameable, toggleOnlyTameable,
    setOnlyContainers, toggleOnlyContainers, toggleFacet,
    setOnlyDevItems, setCreatureDropsMode,
    toggleFaction, toggleDealsDamage, toggleWeakTo,
  } = useValheimDataStore();

  const [searchInput, setSearchInput] = useState(query);
  const [sortOpen, setSortOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [megaListModalOpen, setMegaListModalOpen] = useState(false);
  const [discoveryFilter, setDiscoveryFilter] = useState<"all" | "discovered" | "undiscovered">("all");
  const pageCharacter = usePlayerDataStore((s) => s.character);
  const pageKnownPrefabs = useMemo(() => {
    if (!pageCharacter) return new Set<string>();
    const set = new Set<string>();
    const mats = pageCharacter.known_materials ?? [];
    const recipes = pageCharacter.known_recipes ?? [];
    for (const token of [...mats, ...recipes]) {
      if (itemMap.has(token)) {
        set.add(token);
      } else {
        const resolved = tokenMap.get(token.toLowerCase());
        if (resolved) set.add(resolved.id);
      }
    }
    return set;
  }, [pageCharacter]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sortRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const savedScrollPos = useRef(0);

  // Debounced live search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setQuery(searchInput);
    }, 250);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [searchInput]);

  // Close sort/export dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) setSortOpen(false);
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false);
    };
    if (sortOpen || exportOpen) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [sortOpen, exportOpen]);

  // Save scroll position before navigating to detail, restore on back
  const clearNavHistory = useValheimDataStore((s) => s.clearNavHistory);
  const selectItem = (item: ValheimItem) => {
    if (scrollContainerRef.current) {
      savedScrollPos.current = scrollContainerRef.current.scrollTop;
    }
    // List → detail starts a fresh navigation chain.
    clearNavHistory();
    setSelectedItem(item);
  };

  useEffect(() => {
    if (!selectedItem && !selectedStation && !selectedFactory && !selectedVendor && scrollContainerRef.current && savedScrollPos.current > 0) {
      scrollContainerRef.current.scrollTop = savedScrollPos.current;
    }
  }, [selectedItem, selectedStation, selectedFactory, selectedVendor]);

  const { rawItems, dropSources } = useMemo(() => {
    const filtered = (q: string, types: string[], facetSel: Record<string, string[]>) =>
      getFilteredItems(q, types, activeBiomes, activeStations, activeVendors, sortBy, activeSubcategories, activeFactories, onlyTameable, activeFactions, activeDealsDamage, activeWeakTo, onlyContainers, facetSel, onlyDevItems);
    if (!creatureDropsMode) {
      return { rawItems: filtered(query, activeTypes, activeFacets), dropSources: null };
    }
    // Drops: the filters choose the creatures, then we list what those drop.
    // Any other ticked type still shows its own items alongside.
    const drops = getCreatureDrops(query, filtered("", ["Creature"], {}), activeFacets, sortBy);
    const otherTypes = activeTypes.filter((t) => t !== "Creature");
    const others = otherTypes.length > 0 ? filtered(query, otherTypes, activeFacets) : [];
    return {
      rawItems: [...drops.items, ...others.filter((i) => !drops.sources.has(i.id))],
      dropSources: drops.sources,
    };
  }, [dataVersion, query, activeTypes, activeBiomes, activeStations, activeVendors, sortBy, activeSubcategories, activeFactories, onlyTameable, activeFactions, activeDealsDamage, activeWeakTo, onlyContainers, activeFacets, onlyDevItems, creatureDropsMode]);
  // Apply discovery filter. Creatures are skipped from this filter since they
  // aren't "discovered" in the save-file knowledge lists (those cover
  // materials / recipes / pieces).
  const items = useMemo(() => {
    if (discoveryFilter === "all" || !pageCharacter) return rawItems;
    return rawItems.filter((i) => {
      if (i.type === "Creature") return true;
      const known = pageKnownPrefabs.has(i.id);
      return discoveryFilter === "discovered" ? known : !known;
    });
  }, [rawItems, discoveryFilter, pageCharacter, pageKnownPrefabs]);
  const typeCounts = getTypeCounts(query, activeBiomes, activeStations);
  const biomeCounts = getBiomeCounts(query, activeTypes, activeStations);
  const stationCounts = getStationCounts(query, activeTypes, activeBiomes);
  const vendorCounts = getVendorCounts(query, activeTypes, activeBiomes, activeStations);
  const factoryCounts = getFactoryCounts(query, activeTypes, activeBiomes, activeStations);
  const subcategoryCounts = getSubcategoryCounts(query, activeTypes, activeBiomes, activeStations);
  // Facets (Class, Used For, Activity...) are defined by the live meta.
  const facets = getFacets();
  const facetCounts = getFacetCounts(query, activeTypes, activeBiomes, activeStations);
  const facetSelectionCount = Object.values(activeFacets).reduce((n, v) => n + v.length, 0);
  // Extra columns a ticked facet brings with it (Comfort → Comfort, Group).
  const facetColumns = facets.filter((f) => (activeFacets[f.id] || []).length > 0).flatMap((f) => f.columns || []);
  // Baits etc. only join the materials rollups when their Activity is ticked.
  const rollupTags = activeFacetTags(activeFacets);
  const totalMatching = items.length;
  // What the sidebar counts from: dev-only entries are either hidden or all there is.
  const shownPool = VALHEIM_ITEMS.filter((i) => !!i.devOnly === onlyDevItems);
  const devItemCount = VALHEIM_ITEMS.filter((i) => i.devOnly).length;

  const stationMaterials = useMemo<MaterialRollup>(() => {
    if (!stationMaterialsMode || activeStations.length === 0) return EMPTY_ROLLUP;
    // A station spans every biome, so the only way the sidebar biome filter can
    // scope this rollup is to filter the aggregated mats by their own biome —
    // otherwise Workbench Craft Mats leaks Mistlands/Ashlands/Plains ingredients.
    const rollup = getStationMaterials(activeStations, stationMaterialsMode, rollupTags);
    return {
      raw: filterMaterialsByBiome(rollup.raw, activeBiomes),
      crafted: filterMaterialsByBiome(rollup.crafted, activeBiomes),
    };
  }, [stationMaterialsMode, activeStations, activeBiomes, rollupTags.join("|")]);
  // Materials toggle is only meaningful when at least one craftable type is in
  // scope — Weapons / Armour / Food etc. Falls back to false otherwise so
  // selecting only Material / Creature / WorldObject hides the toggle.
  const hasCraftableType = activeTypes.some((t) => CRAFTABLE_TYPES.includes(t));
  const itemMaterialsActive = itemMaterialsMode === "materials" && hasCraftableType;
  const itemMaterials = useMemo<MaterialRollup>(() => {
    if (!itemMaterialsActive) return EMPTY_ROLLUP;
    return getCraftableMaterials(rawItems, rollupTags);
  }, [itemMaterialsActive, rawItems, rollupTags.join("|")]);
  const itemMaterialsItemCount = useMemo(() => {
    if (!itemMaterialsActive) return 0;
    return getCraftableItemCount(rawItems);
  }, [itemMaterialsActive, rawItems]);
  const subcategoryEntries = Object.entries(subcategoryCounts).sort((a, b) => b[1] - a[1]);
  const hasActiveFilters = query || activeTypes.length > 0 || activeSubcategories.length > 0 || activeBiomes.length > 0 || activeStations.length > 0 || activeFactories.length > 0 || activeVendors.length > 0 || onlyTameable || onlyContainers || onlyDevItems || facetSelectionCount > 0 || activeFactions.length > 0 || activeDealsDamage.length > 0 || activeWeakTo.length > 0 || sortBy !== "name-asc";

  // Group items by type (default) or by biome (when biome-grouped)
  const groupedItems = useMemo(() => {
    if (sortBy === "biome-grouped") {
      // Group by earliest biome in progression order
      const byBiome = new Map<string, ValheimItem[]>();
      for (const item of items) {
        // Pick the earliest biome (lowest tier) for grouping
        let biome = "Unknown";
        if (item.biomes.length > 0) {
          let minTier = Infinity;
          for (const b of item.biomes) {
            const idx = BIOME_ORDER.indexOf(b as any);
            const tier = idx >= 0 ? idx : BIOME_ORDER.length;
            if (tier < minTier) { minTier = tier; biome = b; }
          }
        }
        const list = byBiome.get(biome) || [];
        list.push(item);
        byBiome.set(biome, list);
      }
      const groups: { key: string; label: string; icon?: typeof Package; colorClass?: string; items: ValheimItem[] }[] = [];
      for (const biome of [...BIOME_ORDER]) {
        const list = byBiome.get(biome);
        if (list && list.length > 0) {
          groups.push({ key: biome, label: biome, colorClass: BIOME_HEADER_COLORS[biome], items: list });
        }
      }
      // Items with no recognized biome
      const unknown = byBiome.get("Unknown");
      if (unknown && unknown.length > 0) {
        groups.push({ key: "Unknown", label: "Unknown Biome", colorClass: BIOME_HEADER_COLORS["Unknown"], items: unknown });
      }
      return groups;
    }

    // Default: group by item type
    const groups: { key: string; label: string; icon?: typeof Package; colorClass?: string; items: ValheimItem[] }[] = [];
    const byType = new Map<string, ValheimItem[]>();
    for (const item of items) {
      const list = byType.get(item.type) || [];
      list.push(item);
      byType.set(item.type, list);
    }
    for (const type of TYPE_ORDER) {
      const list = byType.get(type);
      if (list && list.length > 0) {
        groups.push({ key: type, label: TYPE_GROUP_LABELS[type] || `${type}s`, icon: TYPE_ICONS[type] || Package, items: list });
      }
    }
    return groups;
  }, [items, sortBy]);

  // Export helpers
  const doExport = async (format: "csv" | "json" | "txt") => {
    setExportOpen(false);
    const ext = format;
    const filters = format === "csv"
      ? [{ name: "CSV", extensions: ["csv"] }]
      : format === "json"
        ? [{ name: "JSON", extensions: ["json"] }]
        : [{ name: "Text", extensions: ["txt"] }];
    const path = await save({ defaultPath: `valheim-data.${ext}`, filters });
    if (!path) return;

    let content: string;
    if (format === "json") {
      content = JSON.stringify(items.map(exportItem), null, 2);
    } else if (format === "csv") {
      content = exportCsv(items);
    } else {
      content = exportTxt(items);
    }
    await saveTextFile(path, content);
  };

  const activeFilterCount = activeTypes.length + activeSubcategories.length + activeBiomes.length + activeStations.length + activeFactories.length + activeVendors.length + (onlyTameable ? 1 : 0) + (onlyContainers ? 1 : 0) + (onlyDevItems ? 1 : 0) + facetSelectionCount + activeFactions.length + activeDealsDamage.length + activeWeakTo.length;

  // Browser-style back — first try to pop the in-page nav history (so chained
  // detail clicks unwind one step at a time). If history is empty: honour the
  // stored returnPath from a cross-page link (e.g. PlayerData → item detail),
  // otherwise just clear the selected detail to drop back to the list.
  const returnPath = useValheimDataStore((s) => s.returnPath);
  const setReturnPath = useValheimDataStore((s) => s.setReturnPath);
  const popSelection = useValheimDataStore((s) => s.popSelection);
  const backFromDetail = (clearer: () => void) => () => {
    if (popSelection()) {
      return;
    }
    if (returnPath) {
      const path = returnPath;
      setReturnPath(null);
      clearer();
      navigate(path);
    } else {
      clearer();
    }
  };

  // Station detail view
  if (selectedStation) {
    return <StationDetailView station={selectedStation} onBack={backFromDetail(() => setSelectedStation(null))} />;
  }

  // Factory (processing station) detail view
  if (selectedFactory) {
    return <ProcessingStationDetailView stationName={selectedFactory} onBack={backFromDetail(() => setSelectedFactory(null))} />;
  }

  // Vendor detail view
  if (selectedVendor) {
    return <VendorDetailView vendorName={selectedVendor} onBack={backFromDetail(() => setSelectedVendor(null))} />;
  }

  // Item detail view
  if (selectedItem) {
    return <DetailView item={selectedItem} onBack={backFromDetail(() => setSelectedItem(null))} />;
  }

  return (
    <div className="flex flex-col h-full animate-in fade-in slide-in-from-bottom-4 duration-500 w-full">
      {/* Title row */}
      <div className="mb-3">
        <h1 className="font-norse font-bold text-4xl text-zinc-100 tracking-wide leading-tight">Valheim Data</h1>
        <p className="text-zinc-500 text-xs">
          {totalMatching.toLocaleString()} item{totalMatching !== 1 ? "s" : ""}
          {hasActiveFilters ? " matching" : " in database"}
        </p>
      </div>

      {/* Controls row: search + discovery filter + sort + export + view + cart */}
      <div className="flex items-center gap-3 mb-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
          <input
            type="text"
            placeholder="Search items, creatures, biomes, materials..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full pl-10 pr-10 py-2 rounded-lg glass border border-zinc-800 text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-brand-500/50 focus:ring-1 focus:ring-brand-500/25 transition-all"
          />
          {searchInput && (
            <button
              title="Clear search"
              onClick={() => {
                setSearchInput("");
                setQuery("");
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Discovery filter — only when a character is loaded */}
        {pageCharacter && (
          <div className="flex items-center glass rounded-lg border border-zinc-800 overflow-hidden h-[36px]">
            {([
              { key: "all", label: "All" },
              { key: "discovered", label: "Discovered" },
              { key: "undiscovered", label: "Undiscovered" },
            ] as const).map((opt) => (
              <button
                key={opt.key}
                onClick={() => setDiscoveryFilter(opt.key)}
                title={
                  opt.key === "discovered"
                    ? "Only items this character has seen / crafted"
                    : opt.key === "undiscovered"
                      ? "Only items this character hasn't yet seen"
                      : "Show every item"
                }
                className={cn(
                  "px-3 h-full text-xs font-medium whitespace-nowrap transition-colors border-l border-zinc-800 first:border-l-0",
                  discoveryFilter === opt.key
                    ? "bg-brand-500/15 text-brand-400"
                    : "text-zinc-500 hover:text-zinc-200"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Sort Dropdown */}
        <div className="relative" ref={sortRef}>
          <button
            onClick={() => setSortOpen(!sortOpen)}
            className="flex items-center gap-2 px-3 h-[36px] rounded-lg glass border border-zinc-800 text-xs text-zinc-400 hover:text-zinc-200 transition-colors whitespace-nowrap"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            {SORT_OPTIONS.find((o) => o.value === sortBy)?.label}
            <ChevronDown className={cn("w-3 h-3 transition-transform", sortOpen && "rotate-180")} />
          </button>
          {sortOpen && (
            <div className="absolute right-0 top-full mt-1 z-50 min-w-[180px] glass rounded-lg border border-zinc-800 shadow-xl py-1">
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => { setSortBy(opt.value); setSortOpen(false); }}
                  className={cn(
                    "w-full text-left px-3 py-2 text-xs transition-colors",
                    sortBy === opt.value
                      ? "text-brand-400 bg-brand-500/10"
                      : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Export Dropdown */}
        <div className="relative" ref={exportRef}>
          <button
            onClick={() => setExportOpen(!exportOpen)}
            title="Export data"
            className="flex items-center gap-2 px-3 h-[36px] rounded-lg glass border border-zinc-800 text-xs text-zinc-400 hover:text-zinc-200 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export
            <ChevronDown className={cn("w-3 h-3 transition-transform", exportOpen && "rotate-180")} />
          </button>
          {exportOpen && (
            <div className="absolute right-0 top-full mt-1 z-50 min-w-[160px] glass rounded-lg border border-zinc-800 shadow-xl py-1">
              {(["csv", "json", "txt"] as const).map((fmt) => (
                <button
                  key={fmt}
                  onClick={() => doExport(fmt)}
                  className="w-full text-left px-3 py-2 text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 transition-colors"
                >
                  {fmt.toUpperCase()}
                </button>
              ))}
              <div className="border-t border-zinc-800/70 my-1" />
              <button
                onClick={() => {
                  setExportOpen(false);
                  setMegaListModalOpen(true);
                }}
                className="w-full text-left px-3 py-2 text-xs text-brand-400 hover:text-brand-300 hover:bg-brand-500/10 transition-colors"
              >
                Add to list…
              </button>
            </div>
          )}
        </div>

        {/* View Toggle */}
        <div className="flex items-center rounded-lg glass border border-zinc-800 overflow-hidden h-[36px]">
          <button
            title="Grid view"
            onClick={() => setViewMode("grid")}
            className={cn(
              "flex items-center justify-center w-[34px] h-full transition-colors",
              viewMode === "grid"
                ? "bg-brand-500/15 text-brand-400"
                : "text-zinc-500 hover:text-zinc-300"
            )}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-zinc-800" />
          <button
            title="Table view"
            onClick={() => setViewMode("table")}
            className={cn(
              "flex items-center justify-center w-[34px] h-full transition-colors",
              viewMode === "table"
                ? "bg-brand-500/15 text-brand-400"
                : "text-zinc-500 hover:text-zinc-300"
            )}
          >
            <Table2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Cart Button */}
        <button
          onClick={() => navigate("/cart")}
          className={cn(
            "relative flex items-center gap-2 px-3 h-[36px] rounded-lg glass border text-xs transition-colors whitespace-nowrap",
            cartItems.length > 0
              ? "border-brand-500/30 text-brand-400 hover:text-brand-300"
              : "border-zinc-800 text-zinc-400 hover:text-zinc-200"
          )}
        >
          <ShoppingCart className="w-3.5 h-3.5" />
          Cart
          {cartItems.length > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] rounded-full bg-brand-500 text-white text-[10px] font-bold flex items-center justify-center px-1">
              {cartItems.length}
            </span>
          )}
        </button>
      </div>

      {/* ── Main content: Sidebar + Items ── */}
      <div className="flex flex-1 min-h-0 gap-3">
        {/* Filter Sidebar */}
        <div className="w-56 shrink-0 glass rounded-xl border border-zinc-800/50 flex flex-col overflow-hidden">
          {/* Sidebar header */}
          <div className="flex items-center justify-between px-3 py-2.5 border-b border-zinc-800/50">
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-zinc-400" />
              <span className="text-xs font-semibold text-zinc-300">Filters</span>
              {activeFilterCount > 0 && (
                <span className="min-w-[18px] h-[18px] rounded-full bg-brand-500 text-white text-[10px] font-bold flex items-center justify-center px-1">
                  {activeFilterCount}
                </span>
              )}
            </div>
            {activeFilterCount > 0 && (
              <button
                onClick={() => {
                  setSearchInput("");
                  setQuery("");
                  setActiveType("");
                  setActiveSubcategory("");
                  setActiveBiome("");
                  setActiveStation("");
                  setActiveFactory("");
                  setActiveVendor("");
                  setOnlyTameable(false);
                  setOnlyContainers(false);
                  setOnlyDevItems(false);
                  useValheimDataStore.setState({ activeFactions: [], activeDealsDamage: [], activeWeakTo: [], activeFacets: {} });
                  setStationMaterialsMode(false);
                  setItemMaterialsMode(false);
                  setSortBy("name-asc");
                }}
                className="text-[10px] text-red-400 hover:text-red-300 transition-colors"
              >
                Clear all
              </button>
            )}
          </div>

          {/* Scrollable filter groups */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {/* Item Type */}
            <FilterAccordion title="Item Type" defaultOpen>
              {TYPE_ORDER.map((type) => {
                const count = typeCounts[type] || 0;
                if (count === 0 && query) return null;
                const Icon = TYPE_ICONS[type];
                return (
                  <FilterCheckbox
                    key={type}
                    checked={activeTypes.includes(type)}
                    onChange={() => toggleType(type)}
                    count={count}
                    icon={<Icon className="w-3 h-3" />}
                  >
                    {type === "BuildPiece" ? "Build Piece" : type === "Plantable" ? "Plantable" : type}
                  </FilterCheckbox>
                );
              })}
              {/* Creatures / Drops toggle: lists what the matching creatures
                  drop. The creature filters below still pick the creatures. */}
              {activeTypes.includes("Creature") && (
                <div className="flex items-center rounded-md bg-zinc-800/40 border border-zinc-700/30 overflow-hidden mt-1.5 mx-1">
                  {([[false, "Creatures"], [true, "Drops"]] as const).map(([mode, label]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setCreatureDropsMode(mode)}
                      className={cn(
                        "flex-1 flex items-center justify-center py-1 text-[10px] font-medium transition-colors first:border-r border-zinc-700/50",
                        creatureDropsMode === mode
                          ? mode ? "bg-amber-500/15 text-amber-400" : "bg-brand-500/15 text-brand-400"
                          : "text-zinc-500 hover:text-zinc-300"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {/* Items / Materials toggle — flips the result pane to an
                  aggregated raw-material rollup for whichever craftable
                  types the user has selected (Weapons + Armour + Forge,
                  every Food, etc.). Mirrors the BuildPiece UX, generalised. */}
              {hasCraftableType && (
                <div className="flex items-center rounded-md bg-zinc-800/40 border border-zinc-700/30 overflow-hidden mt-1.5 mx-1">
                  <button
                    type="button"
                    onClick={() => setItemMaterialsMode(false)}
                    className={cn(
                      "flex-1 flex items-center justify-center py-1 text-[10px] font-medium transition-colors",
                      !itemMaterialsMode
                        ? "bg-brand-500/15 text-brand-400"
                        : "text-zinc-500 hover:text-zinc-300"
                    )}
                  >
                    {activeTypes.length === 1 && activeTypes[0] === "BuildPiece" ? "Pieces" : "Items"}
                  </button>
                  <div className="w-px h-3 bg-zinc-700/50" />
                  <button
                    type="button"
                    onClick={() => setItemMaterialsMode("materials")}
                    className={cn(
                      "flex-1 flex items-center justify-center py-1 text-[10px] font-medium transition-colors",
                      itemMaterialsMode === "materials"
                        ? "bg-amber-500/15 text-amber-400"
                        : "text-zinc-500 hover:text-zinc-300"
                    )}
                  >
                    Materials
                  </button>
                </div>
              )}
            </FilterAccordion>

            {/* Special — Containers is always available; Tameable only makes
                sense while creatures are in view. */}
            <FilterAccordion title="Special" defaultOpen>
              <FilterCheckbox
                checked={onlyContainers}
                onChange={toggleOnlyContainers}
                count={shownPool.filter((i) => (i.storageSlots ?? 0) > 0).length}
                labelClassName="text-cyan-400"
              >
                Containers
              </FilterCheckbox>
              {(activeTypes.length === 0 || activeTypes.includes("Creature")) && (
                <FilterCheckbox
                  checked={onlyTameable}
                  onChange={toggleOnlyTameable}
                  count={shownPool.filter((i) => i.tameable).length}
                  labelClassName="text-emerald-400"
                >
                  Tameable
                </FilterCheckbox>
              )}
              {devItemCount > 0 && (
                <div title="Entries you can't get in normal play: cut content, and scenery you can't build. Hidden unless this is ticked.">
                  <FilterCheckbox
                    checked={onlyDevItems}
                    onChange={() => setOnlyDevItems(!onlyDevItems)}
                    count={devItemCount}
                    labelClassName="text-rose-400"
                  >
                    Dev commands only
                  </FilterCheckbox>
                </div>
              )}
            </FilterAccordion>

            {/* Live-meta facets — Class (Raw / Crafted / Item), Used For, Activity.
                Defined in /data/valheim-meta.json, so a new filter ships as a
                data publish. A group shows while any of its values match. */}
            {facets.map((f) => {
              const counts = facetCounts[f.id] || {};
              const selected = activeFacets[f.id] || [];
              const shown = f.values.filter((v) => (counts[v.value] || 0) > 0 || selected.includes(v.value));
              if (shown.length === 0) return null;
              return (
                <FilterAccordion key={f.id} title={f.title} defaultOpen={selected.length > 0 || f.id === "itemClass"}>
                  {shown.map((v) => (
                    <div key={v.value} title={v.hint}>
                      <FilterCheckbox
                        checked={selected.includes(v.value)}
                        onChange={() => toggleFacet(f.id, v.value)}
                        count={counts[v.value] || 0}
                      >
                        <span style={v.color ? { color: v.color } : undefined}>{v.label}</span>
                      </FilterCheckbox>
                    </div>
                  ))}
                </FilterAccordion>
              );
            })}

            {/* Subcategory — only shown when types are selected and subcategories exist */}
            {activeTypes.length > 0 && subcategoryEntries.length > 1 && (
              <FilterAccordion title="Subcategory" defaultOpen>
                {subcategoryEntries.map(([sub, count]) => (
                  <FilterCheckbox
                    key={sub}
                    checked={activeSubcategories.includes(sub)}
                    onChange={() => toggleSubcategory(sub)}
                    count={count}
                  >
                    {sub}
                  </FilterCheckbox>
                ))}
              </FilterAccordion>
            )}

            {/* Biome */}
            <FilterAccordion title="Biome" defaultOpen>
              {BIOME_ORDER.map((biome) => {
                const count = biomeCounts[biome] || 0;
                if (count === 0 && (query || activeTypes.length > 0 || activeStations.length > 0)) return null;
                return (
                  <FilterCheckbox
                    key={biome}
                    checked={activeBiomes.includes(biome)}
                    onChange={() => toggleBiome(biome)}
                    count={count}
                    labelClassName={BIOME_COLORS[biome]}
                  >
                    {biome}
                  </FilterCheckbox>
                );
              })}
            </FilterAccordion>

            {/* ── Creature-only filters — shown when Creature type is active, or no type is filtered ── */}
            {(activeTypes.length === 0 || activeTypes.includes("Creature")) && (
              <>
                <FilterAccordion title="Faction" defaultOpen={activeTypes.includes("Creature")}>
                  {FACTION_LIST.map((f) => {
                    const count = shownPool.filter((i) => i.type === "Creature" && i.faction === f).length;
                    return (
                      <FilterCheckbox
                        key={f}
                        checked={activeFactions.includes(f)}
                        onChange={() => toggleFaction(f)}
                        count={count}
                      >
                        {f}
                      </FilterCheckbox>
                    );
                  })}
                </FilterAccordion>

                <FilterAccordion title="Deals Damage" defaultOpen={false}>
                  {DAMAGE_TYPES.map((d) => {
                    const count = shownPool.filter((i) => i.dealsDamage?.includes(d)).length;
                    if (count === 0) return null;
                    return (
                      <FilterCheckbox
                        key={d}
                        checked={activeDealsDamage.includes(d)}
                        onChange={() => toggleDealsDamage(d)}
                        count={count}
                      >
                        {d}
                      </FilterCheckbox>
                    );
                  })}
                </FilterAccordion>

                <FilterAccordion title="Weak To" defaultOpen={false}>
                  {DAMAGE_TYPES.map((d) => {
                    const count = shownPool.filter((i) => i.weakTo?.includes(d)).length;
                    if (count === 0) return null;
                    return (
                      <FilterCheckbox
                        key={d}
                        checked={activeWeakTo.includes(d)}
                        onChange={() => toggleWeakTo(d)}
                        count={count}
                        labelClassName="text-emerald-400"
                      >
                        {d}
                      </FilterCheckbox>
                    );
                  })}
                </FilterAccordion>
              </>
            )}

            {/* Station — hidden when no matching stations */}
            {STATION_LIST.some((s) => (stationCounts[s] || 0) > 0 || activeStations.includes(s)) && (
            <FilterAccordion title="Station" defaultOpen>
              {activeStations.length > 0 && (
                <div className="flex items-center rounded-md bg-zinc-800/40 border border-zinc-700/30 overflow-hidden mb-1.5 mx-1">
                  <button
                    onClick={() => setStationMaterialsMode(false)}
                    className={cn(
                      "flex-1 flex items-center justify-center py-1 text-[10px] font-medium transition-colors",
                      !stationMaterialsMode
                        ? "bg-brand-500/15 text-brand-400"
                        : "text-zinc-500 hover:text-zinc-300"
                    )}
                  >
                    Items
                  </button>
                  <div className="w-px h-3 bg-zinc-700/50" />
                  <button
                    onClick={() => setStationMaterialsMode("craft")}
                    className={cn(
                      "flex-1 flex items-center justify-center py-1 text-[10px] font-medium transition-colors",
                      stationMaterialsMode === "craft"
                        ? "bg-amber-500/15 text-amber-400"
                        : "text-zinc-500 hover:text-zinc-300"
                    )}
                  >
                    Craft Mats
                  </button>
                  <div className="w-px h-3 bg-zinc-700/50" />
                  <button
                    onClick={() => setStationMaterialsMode("build")}
                    className={cn(
                      "flex-1 flex items-center justify-center py-1 text-[10px] font-medium transition-colors",
                      stationMaterialsMode === "build"
                        ? "bg-amber-500/15 text-amber-400"
                        : "text-zinc-500 hover:text-zinc-300"
                    )}
                  >
                    Build Mats
                  </button>
                </div>
              )}
              {STATION_LIST.map((station) => {
                const count = stationCounts[station] || 0;
                if (count === 0 && (query || activeTypes.length > 0 || activeBiomes.length > 0)) return null;
                return (
                  <div key={station} className="flex items-center gap-0">
                    <FilterCheckbox
                      checked={activeStations.includes(station)}
                      onChange={() => toggleStation(station)}
                      count={count}
                      className="flex-1"
                    >
                      {station}
                    </FilterCheckbox>
                    <button
                      title={`View ${station} page`}
                      onClick={() => { clearNavHistory(); setSelectedStation(station); }}
                      className="p-1 text-zinc-600 hover:text-zinc-300 transition-colors shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </FilterAccordion>
            )}

            {/* Vendor — hidden when no matching vendor items */}
            {VENDOR_LIST.some((v) => (vendorCounts[v] || 0) > 0 || activeVendors.includes(v)) && (
            <FilterAccordion title="Vendor" defaultOpen>
              {VENDOR_LIST.map((vendor) => {
                const count = vendorCounts[vendor] || 0;
                if (count === 0 && !activeVendors.includes(vendor) && (query || activeTypes.length > 0 || activeBiomes.length > 0)) return null;
                return (
                  <div key={vendor} className="flex items-center gap-0">
                    <FilterCheckbox
                      checked={activeVendors.includes(vendor)}
                      onChange={() => toggleVendor(vendor)}
                      count={count}
                      icon={<VendorIcon name={vendor} size={14} />}
                      className="flex-1"
                    >
                      {vendor}
                    </FilterCheckbox>
                    <button
                      title={`View ${vendor} page`}
                      onClick={() => { clearNavHistory(); setSelectedVendor(vendor); }}
                      className="p-1 text-zinc-600 hover:text-zinc-300 transition-colors shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </FilterAccordion>
            )}

            {/* Factory — hidden when no matching processing stations */}
            {PROCESSING_STATION_LIST.some((f) => (factoryCounts[f] || 0) > 0 || activeFactories.includes(f)) && (
            <FilterAccordion title="Factory" defaultOpen>
              {PROCESSING_STATION_LIST.map((factory) => {
                const count = factoryCounts[factory] || 0;
                if (count === 0 && !activeFactories.includes(factory) && (query || activeTypes.length > 0 || activeBiomes.length > 0)) return null;
                const iconId = PROCESSING_STATION_ICONS[factory];
                return (
                  <div key={factory} className="flex items-center gap-0">
                    <FilterCheckbox
                      checked={activeFactories.includes(factory)}
                      onChange={() => toggleFactory(factory)}
                      count={count}
                      icon={iconId ? <img src={`/icons/${iconId}.png`} alt="" className="w-3.5 h-3.5 object-contain" /> : undefined}
                      className="flex-1"
                    >
                      {factory}
                    </FilterCheckbox>
                    <button
                      title={`View ${factory} page`}
                      onClick={() => { clearNavHistory(); setSelectedFactory(factory); }}
                      className="p-1 text-zinc-600 hover:text-zinc-300 transition-colors shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </FilterAccordion>
            )}
          </div>
        </div>

        {/* Item Grid / Table — grouped by type */}
        <div ref={scrollContainerRef} className="flex-1 min-w-0 overflow-y-auto">
          {/* Active filter chips */}
          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-1.5 mb-3">
              {query && (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-800/50 text-[11px] text-zinc-300">
                  &ldquo;{query}&rdquo;
                  <button title="Clear search" onClick={() => { setSearchInput(""); setQuery(""); }}>
                    <X className="w-3 h-3 text-zinc-500 hover:text-zinc-300" />
                  </button>
                </span>
              )}
              {activeTypes.map((t) => (
                <span key={t} className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-500/10 text-[11px] text-brand-400">
                  {t}
                  <button title="Clear type filter" onClick={() => toggleType(t)}>
                    <X className="w-3 h-3 text-brand-400/50 hover:text-brand-400" />
                  </button>
                </span>
              ))}
              {activeSubcategories.map((s) => (
                <span key={s} className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-500/10 text-[11px] text-brand-300">
                  {s}
                  <button title="Clear subcategory" onClick={() => toggleSubcategory(s)}>
                    <X className="w-3 h-3 text-brand-300/50 hover:text-brand-300" />
                  </button>
                </span>
              ))}
              {activeBiomes.map((b) => (
                <span key={b} className={cn("flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-800/50 text-[11px]", BIOME_COLORS[b] || "text-zinc-300")}>
                  {b}
                  <button title="Clear biome" onClick={() => toggleBiome(b)}>
                    <X className="w-3 h-3 opacity-50 hover:opacity-100" />
                  </button>
                </span>
              ))}
              {onlyContainers && (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/10 text-[11px] text-cyan-400 border border-cyan-500/20">
                  Containers
                  <button title="Clear Containers filter" onClick={() => setOnlyContainers(false)}>
                    <X className="w-3 h-3 text-cyan-400/50 hover:text-cyan-400" />
                  </button>
                </span>
              )}
              {onlyDevItems && (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/10 text-[11px] text-rose-400 border border-rose-500/20">
                  Dev commands only
                  <button title="Back to normal items" onClick={() => setOnlyDevItems(false)}>
                    <X className="w-3 h-3 text-rose-400/50 hover:text-rose-400" />
                  </button>
                </span>
              )}
              {creatureDropsMode && (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-[11px] text-amber-300 border border-amber-500/20">
                  Creature drops
                  <button title="Switch back to creatures" onClick={() => setCreatureDropsMode(false)}>
                    <X className="w-3 h-3 text-amber-300/50 hover:text-amber-300" />
                  </button>
                </span>
              )}
              {facets.flatMap((f) => (activeFacets[f.id] || []).map((value) => {
                const v = f.values.find((x) => x.value === value);
                return (
                  <span key={`${f.id}:${value}`} className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-800/60 text-[11px] border border-zinc-700/40" style={v?.color ? { color: v.color } : undefined}>
                    {f.title}: {v?.label ?? value}
                    <button title={`Clear ${f.title}: ${v?.label ?? value}`} onClick={() => toggleFacet(f.id, value)}>
                      <X className="w-3 h-3 opacity-50 hover:opacity-100" />
                    </button>
                  </span>
                );
              }))}
              {onlyTameable && (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-[11px] text-emerald-400 border border-emerald-500/20">
                  Tameable
                  <button title="Clear Tameable filter" onClick={() => setOnlyTameable(false)}>
                    <X className="w-3 h-3 text-emerald-400/50 hover:text-emerald-400" />
                  </button>
                </span>
              )}
              {activeFactions.map((f) => (
                <span key={f} className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/10 text-[11px] text-purple-300 border border-purple-500/20">
                  Faction: {f}
                  <button title="Clear faction" onClick={() => toggleFaction(f)}>
                    <X className="w-3 h-3 text-purple-300/50 hover:text-purple-300" />
                  </button>
                </span>
              ))}
              {activeDealsDamage.map((d) => (
                <span key={d} className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-500/10 text-[11px] text-red-300 border border-red-500/20">
                  Deals: {d}
                  <button title="Clear damage filter" onClick={() => toggleDealsDamage(d)}>
                    <X className="w-3 h-3 text-red-300/50 hover:text-red-300" />
                  </button>
                </span>
              ))}
              {activeWeakTo.map((d) => (
                <span key={d} className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-[11px] text-emerald-300 border border-emerald-500/20">
                  Weak to: {d}
                  <button title="Clear weak-to filter" onClick={() => toggleWeakTo(d)}>
                    <X className="w-3 h-3 text-emerald-300/50 hover:text-emerald-300" />
                  </button>
                </span>
              ))}
              {activeStations.map((s) => (
                <span key={s} className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 text-[11px] text-amber-400">
                  {s}
                  <button title="Clear station" onClick={() => toggleStation(s)}>
                    <X className="w-3 h-3 text-amber-400/50 hover:text-amber-400" />
                  </button>
                </span>
              ))}
              {stationMaterialsMode && activeStations.length > 0 && (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-[11px] text-amber-300 border border-amber-500/20">
                  {stationMaterialsMode === "craft" ? "Craft Materials" : "Build Materials"}
                  <button title="Switch back to items" onClick={() => setStationMaterialsMode(false)}>
                    <X className="w-3 h-3 text-amber-300/50 hover:text-amber-300" />
                  </button>
                </span>
              )}
              {itemMaterialsActive && (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-[11px] text-amber-300 border border-amber-500/20">
                  {activeTypes.length === 1 && activeTypes[0] === "BuildPiece" ? "Build-Piece Materials" : "Materials"}
                  <button title="Switch back to items" onClick={() => setItemMaterialsMode(false)}>
                    <X className="w-3 h-3 text-amber-300/50 hover:text-amber-300" />
                  </button>
                </span>
              )}
              {activeVendors.map((v) => (
                <span key={v} className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-[11px] text-emerald-400">
                  {v}
                  <button title="Clear vendor" onClick={() => toggleVendor(v)}>
                    <X className="w-3 h-3 text-emerald-400/50 hover:text-emerald-400" />
                  </button>
                </span>
              ))}
              {activeFactories.map((f) => (
                <span key={f} className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-500/10 text-[11px] text-orange-400">
                  {f}
                  <button title="Clear factory" onClick={() => toggleFactory(f)}>
                    <X className="w-3 h-3 text-orange-400/50 hover:text-orange-400" />
                  </button>
                </span>
              ))}
              {sortBy !== "name-asc" && (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-800/50 text-[11px] text-zinc-400">
                  Sort: {SORT_OPTIONS.find((o) => o.value === sortBy)?.label}
                  <button title="Reset sort" onClick={() => setSortBy("name-asc")}>
                    <X className="w-3 h-3 text-zinc-500 hover:text-zinc-300" />
                  </button>
                </span>
              )}
            </div>
          )}

          {itemMaterialsActive ? (
            <ItemMaterialsView
              materials={itemMaterials}
              activeTypes={activeTypes}
              subcategories={activeSubcategories}
              itemCount={itemMaterialsItemCount}
              onItemClick={selectItem}
            />
          ) : stationMaterialsMode && activeStations.length > 0 ? (
            <StationMaterialsView materials={stationMaterials} stations={activeStations} mode={stationMaterialsMode} activeBiomes={activeBiomes} onItemClick={selectItem} />
          ) : items.length === 0 ? (
            <div className="text-center py-12">
              <Package className="w-12 h-12 text-zinc-700 mx-auto mb-4" />
              <p className="text-zinc-500">No items found</p>
            </div>
          ) : viewMode === "table" ? (
            <ItemTable items={items} dropSources={dropSources} extraColumns={facetColumns} tableSortKey={tableSortKey} tableSortDir={tableSortDir} onSort={setTableSort} onSelect={selectItem} knownPrefabs={pageKnownPrefabs} hasCharacter={!!pageCharacter} />
          ) : (
            <div className="space-y-6">
              {groupedItems.map(({ key, label, icon: GIcon, colorClass, items: groupItems }) => (
                <div key={key}>
                  {/* Group header */}
                  {groupedItems.length > 1 && (
                    <div className="flex items-center gap-2 mb-2 sticky top-0 z-10 bg-[#0c0e14]/90 backdrop-blur-sm py-1.5">
                      {GIcon ? (
                        <GIcon className="w-4 h-4 text-zinc-500" />
                      ) : (
                        <span className={cn("w-2.5 h-2.5 rounded-full inline-block", colorClass?.replace("text-", "bg-") || "bg-zinc-500")} />
                      )}
                      <span className={cn("text-sm font-semibold", colorClass || "text-zinc-300")}>
                        {label}
                      </span>
                      <span className="text-[11px] text-zinc-600">{groupItems.length}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {groupItems.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => selectItem(item)}
                        className="relative glass rounded-xl p-3.5 border border-zinc-800/50 hover:border-zinc-700/50 cursor-pointer transition-all duration-200 group"
                      >
                        <CopyButton
                          item={item}
                          size={12}
                          className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity"
                          title={`Copy "${item.name}"`}
                        />
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-lg bg-zinc-800/80 flex items-center justify-center shrink-0 overflow-hidden">
                            <ItemIcon id={item.id} type={item.type} size={36} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3 className="font-semibold text-zinc-200 text-sm truncate group-hover:text-brand-400 transition-colors">
                              {item.name}
                            </h3>
                            <div className="flex items-center gap-2 mt-0.5">
                              {item.subcategory && (
                                <span className="text-[10px] text-zinc-500">{item.subcategory}</span>
                              )}
                              {(() => {
                                const setName = getArmorSetName(item);
                                return setName ? (
                                  <span className="text-[10px] text-amber-500/80 truncate" title={`${setName} set`}>
                                    · {setName} set
                                  </span>
                                ) : null;
                              })()}
                            </div>
                            {facetColumns.length > 0 && (
                              <div className="flex flex-wrap gap-x-2 mt-0.5 text-[10px] text-amber-300/90">
                                {facetColumns.map((c) => {
                                  const v = facetColumnValue(item, c);
                                  if (v === null) return null;
                                  const flagged = facetColumnFlagged(item, c);
                                  return (
                                    <span key={c.field} title={flagged ? c.flagHint : undefined}>
                                      {c.label} {v}{flagged && " ★"}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                            {item.biomes.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {item.biomes.map((b) => (
                                  <span
                                    key={b}
                                    className={cn(
                                      "text-[10px] font-medium",
                                      BIOME_COLORS[b] || "text-zinc-500"
                                    )}
                                  >
                                    {b}
                                  </span>
                                ))}
                              </div>
                            )}
                            {dropSources?.has(item.id) && (
                              <p className="text-[10px] text-zinc-500 mt-1 line-clamp-2" title={dropSources.get(item.id)!.join("\n")}>
                                Dropped by {dropSources.get(item.id)!.join(", ")}
                              </p>
                            )}
                          </div>
                          <CartQuickAdd item={item} className="self-end" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <ExportToListModal
        open={megaListModalOpen}
        onClose={() => setMegaListModalOpen(false)}
        itemIds={
          itemMaterialsActive
            ? [...itemMaterials.raw, ...itemMaterials.crafted].map((m) => m.id)
            : stationMaterialsMode && activeStations.length > 0
              ? [...stationMaterials.raw, ...stationMaterials.crafted].map((m) => m.id)
              : items.map((i) => i.id)
        }
        filterSnapshot={{
          query: query || undefined,
          types: activeTypes.length ? activeTypes : undefined,
          subcategories:
            itemMaterialsActive
              ? ["Materials", ...activeSubcategories]
              : stationMaterialsMode && activeStations.length > 0
                ? [stationMaterialsMode === "craft" ? "Craft Materials" : "Build Materials"]
                : creatureDropsMode
                  ? ["Creature Drops", ...activeSubcategories]
                  : activeSubcategories.length
                    ? activeSubcategories
                    : undefined,
          biomes: activeBiomes.length ? activeBiomes : undefined,
          stations: activeStations.length ? activeStations : undefined,
          factories: activeFactories.length ? activeFactories : undefined,
          vendors: activeVendors.length ? activeVendors : undefined,
          onlyTameable: onlyTameable || undefined,
        }}
      />
    </div>
  );
}

// ── Table View ─────────────────────────────────────────────

const TABLE_COLUMNS: { key: TableSortKey; label: string; className: string }[] = [
  { key: "name", label: "Name", className: "flex-[2] min-w-[180px]" },
  { key: "type", label: "Type", className: "w-[90px]" },
  { key: "subcategory", label: "Sub", className: "w-[100px]" },
  { key: "biome", label: "Biome", className: "flex-1 min-w-[120px]" },
  { key: "from", label: "From", className: "w-[130px]" },
  { key: "found", label: "Found", className: "w-[60px] text-center" },
];

/** Wide enough for the in-cart quantity control, so adding never shifts a row. */
const CART_COLUMN = "w-[132px] shrink-0 px-1";

/** A facet column's display value for an item, or null when it has none. */
function facetColumnValue(item: ValheimItem, col: FacetColumn): string | null {
  const v = (item as unknown as Record<string, unknown>)[col.field];
  if (typeof v === "number" || (typeof v === "string" && v)) return String(v);
  return null;
}

function facetColumnFlagged(item: ValheimItem, col: FacetColumn): boolean {
  return !!col.flagField && (item as unknown as Record<string, unknown>)[col.flagField] === true;
}

function tableSortValue(item: ValheimItem, key: TableSortKey, knownPrefabs: Set<string>): string | number {
  if (key.startsWith("field:")) {
    const v = (item as unknown as Record<string, unknown>)[key.slice(6)];
    return typeof v === "number" ? v : typeof v === "string" ? v.toLowerCase() : -1;
  }
  switch (key) {
    case "name": return item.name.toLowerCase();
    case "type": return item.type;
    case "subcategory": return item.subcategory;
    case "biome": {
      const b = item.biomes[0] || "";
      const idx = BIOME_ORDER.indexOf(b as any);
      return idx >= 0 ? idx : BIOME_ORDER.length;
    }
    case "from": return getItemSource(item);
    case "found": {
      if (item.type === "Creature") return 2; // N/A — keep at bottom
      return knownPrefabs.has(item.id) ? 0 : 1;
    }
  }
  return "";
}

function ItemTable({
  items,
  dropSources,
  extraColumns,
  tableSortKey,
  tableSortDir,
  onSort,
  onSelect,
  knownPrefabs,
  hasCharacter,
}: {
  items: ValheimItem[];
  /** Creature Drops mode: who drops each item, shown in the From column. */
  dropSources: Map<string, string[]> | null;
  extraColumns: FacetColumn[];
  tableSortKey: TableSortKey;
  tableSortDir: "asc" | "desc";
  onSort: (key: TableSortKey) => void;
  onSelect: (item: ValheimItem) => void;
  knownPrefabs: Set<string>;
  hasCharacter: boolean;
}) {
  // A facet column's sort stops applying once its facet is unticked.
  const sortKey: TableSortKey =
    tableSortKey.startsWith("field:") && !extraColumns.some((c) => `field:${c.field}` === tableSortKey) ? "name" : tableSortKey;
  const from = (item: ValheimItem) => dropSources?.get(item.id)?.join(", ") ?? getItemSource(item);
  const sorted = useMemo(() => {
    const value = (i: ValheimItem) => (sortKey === "from" ? from(i) : tableSortValue(i, sortKey, knownPrefabs));
    const arr = [...items];
    arr.sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      let cmp = 0;
      if (typeof va === "number" && typeof vb === "number") cmp = va - vb;
      else cmp = String(va).localeCompare(String(vb));
      return tableSortDir === "desc" ? -cmp : cmp;
    });
    return arr;
  }, [items, dropSources, sortKey, tableSortDir, knownPrefabs]);

  // Facet columns sit right after Name; the built-in ones follow.
  const headerColumns: { key: TableSortKey; label: string; className: string; style?: CSSProperties }[] = [
    TABLE_COLUMNS[0],
    ...extraColumns.map((c) => ({
      key: `field:${c.field}` as TableSortKey,
      label: c.label,
      className: "shrink-0",
      style: { width: c.width ?? 80 },
    })),
    ...TABLE_COLUMNS.slice(1),
  ];

  return (
    <div className="rounded-xl border border-zinc-800/50">
      {/* Header */}
      <div className="flex items-center gap-0 bg-zinc-900/95 backdrop-blur-sm border-b border-zinc-800/50 sticky top-0 z-10 rounded-t-xl">
        {/* Icon spacer */}
        <div className="w-[44px] shrink-0" />
        {headerColumns.map((col) => (
          <button
            key={col.key}
            onClick={() => onSort(col.key)}
            style={col.style}
            className={cn(
              "flex items-center gap-1 px-2 py-2 text-[11px] font-semibold uppercase tracking-wider transition-colors select-none",
              col.className,
              sortKey === col.key ? "text-brand-400" : "text-zinc-500 hover:text-zinc-300"
            )}
          >
            {col.label}
            {sortKey === col.key ? (
              <ChevronUp className={cn("w-3 h-3 transition-transform", tableSortDir === "desc" && "rotate-180")} />
            ) : (
              <ChevronsUpDown className="w-3 h-3 opacity-40" />
            )}
          </button>
        ))}
        <div className={cn("text-[11px] font-semibold uppercase tracking-wider text-zinc-500 text-center", CART_COLUMN)}>Cart</div>
      </div>
      {/* Rows */}
      <div>
        {sorted.map((item) => (
          <div
            key={item.id}
            onClick={() => onSelect(item)}
            className="flex items-center gap-0 px-0 py-1.5 border-b border-zinc-800/30 hover:bg-zinc-800/30 cursor-pointer transition-colors group"
          >
            {/* Icon */}
            <div className="w-[44px] shrink-0 flex items-center justify-center">
              <div className="w-7 h-7 rounded bg-zinc-800/60 flex items-center justify-center overflow-hidden">
                <ItemIcon id={item.id} type={item.type} size={28} />
              </div>
            </div>
            {/* Name */}
            <div className={cn("px-2 flex items-center gap-1 text-sm text-zinc-200 group-hover:text-brand-400 transition-colors font-medium", TABLE_COLUMNS[0].className)}>
              <span className="truncate flex-1">{item.name}</span>
              <CopyButton
                item={item}
                size={12}
                className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                title={`Copy "${item.name}"`}
              />
            </div>
            {/* Facet columns (Comfort, Group) */}
            {extraColumns.map((c) => {
              const v = facetColumnValue(item, c);
              const flagged = facetColumnFlagged(item, c);
              return (
                <div
                  key={c.field}
                  className="px-2 shrink-0 text-[11px] text-amber-300/90 truncate"
                  style={{ width: c.width ?? 80 }}
                  title={flagged ? c.flagHint : undefined}
                >
                  {v ?? <span className="text-zinc-700">—</span>}
                  {flagged && <span className="text-amber-400"> ★</span>}
                </div>
              );
            })}
            {/* Type */}
            <div className={cn("px-2 text-[11px] text-zinc-500", TABLE_COLUMNS[1].className)}>
              {item.type === "BuildPiece" ? "Build" : item.type}
            </div>
            {/* Subcategory */}
            <div className={cn("px-2 text-[11px] text-zinc-600 truncate", TABLE_COLUMNS[2].className)}>
              {(() => {
                const setName = getArmorSetName(item);
                const sub = item.subcategory !== item.type ? item.subcategory : "";
                if (setName) {
                  return (
                    <span title={`${setName} set`}>
                      {sub && <span>{sub} · </span>}
                      <span className="text-amber-500/80">{setName}</span>
                    </span>
                  );
                }
                return sub;
              })()}
            </div>
            {/* Biome */}
            <div className={cn("px-2 flex flex-wrap gap-1", TABLE_COLUMNS[3].className)}>
              {item.biomes.map((b) => (
                <span key={b} className={cn("text-[10px] font-medium", BIOME_COLORS[b] || "text-zinc-500")}>{b}</span>
              ))}
            </div>
            {/* From */}
            <div className={cn("px-2 text-[11px] text-zinc-500 truncate", TABLE_COLUMNS[4].className)} title={from(item)}>
              {from(item) || "—"}
            </div>
            {/* Found */}
            <div className={cn("px-2 flex items-center justify-center", TABLE_COLUMNS[5].className)}>
              {!hasCharacter || item.type === "Creature" ? (
                <span className="text-zinc-700 text-[11px]">—</span>
              ) : knownPrefabs.has(item.id) ? (
                <Eye className="w-3.5 h-3.5 text-emerald-400" aria-label="Discovered" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-zinc-600" aria-label="Not discovered" />
              )}
            </div>
            {/* Cart */}
            <div className={cn("flex items-center justify-center", CART_COLUMN)}>
              <CartQuickAdd item={item} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Detail View ────────────────────────────────────────────

function DetailView({ item, onBack }: { item: ValheimItem; onBack: () => void }) {
  const { setSelectedItem, setActiveType, setActiveSubcategory, setActiveBiome, cartItems, addToCart, removeFromCart, updateCartLevel, setOnlyTameable, pushSelection, clearNavHistory } = useValheimDataStore();
  const character = usePlayerDataStore((s) => s.character);
  const [statsLevel, setStatsLevel] = useState(1);
  // What's in the level box while the user is typing; null = mirror statsLevel.
  const [levelDraft, setLevelDraft] = useState<string | null>(null);
  const [cartLevel, setCartLevel] = useState(1);
  const cartEntry = cartItems.find((c) => c.id === item.id);
  const [listModalOpen, setListModalOpen] = useState(false);
  const usedIn = getUsedIn(item.id);
  const droppedBy = getDroppedBy(item.id);
  const armorSet = getArmorSet(item);
  const vendorSell = getVendorForItem(item.id);
  const vendorBuy = getVendorBuyPrice(item.id);
  const showLevelTabs = hasPerLevelStats(item);
  // Items (not creature star tabs) also get a free-entry level box: the Forge of
  // Potential upgrades past maxQuality with Idols, and there's no known ceiling.
  const showLevelInput = showLevelTabs && item.type !== "Creature";
  const pastRecipeMax = showLevelInput && statsLevel > item.maxQuality;
  const relatedItems = getRelatedItems(item);
  const wikiUrl = getWikiUrl(item);

  // Build set of known prefab IDs from player's discoveries
  const knownPrefabs = useMemo(() => {
    if (!character) return new Set<string>();
    const set = new Set<string>();
    const mats = character.known_materials ?? [];
    const recipes = character.known_recipes ?? [];
    for (const token of [...mats, ...recipes]) {
      if (itemMap.has(token)) {
        set.add(token);
      } else {
        const resolved = tokenMap.get(token.toLowerCase());
        if (resolved) set.add(resolved.id);
      }
    }
    return set;
  }, [character]);

  const handleNavigate = (id: string) => {
    const target = getItemById(id);
    if (target) {
      setStatsLevel(1);
      setLevelDraft(null);
      setCartLevel(1);
      pushSelection({ item: target, station: null, factory: null, vendor: null });
    }
  };

  const navigateToType = (type: string) => {
    clearNavHistory();
    setActiveType(type as ItemType);
    setSelectedItem(null);
  };
  const navigateToSubcategory = (type: string, subcategory: string) => {
    clearNavHistory();
    setActiveType(type as ItemType);
    setActiveSubcategory(subcategory);
    setSelectedItem(null);
  };
  const navigateToBiome = (biome: string) => {
    clearNavHistory();
    setActiveBiome(biome);
    setSelectedItem(null);
  };
  const navigateToStation = (station: string) => {
    pushSelection({ item: null, station, factory: null, vendor: null });
  };

  // When this item IS a crafting station's build piece, list its upgrade pieces.
  const ownStation = Object.keys(STATION_ICONS).find((s) => STATION_ICONS[s] === item.id);
  const stationUpgrades = ownStation ? getStationUpgrades(ownStation) : [];
  const ownStationItemCount = ownStation ? getStationItems(ownStation).length : 0;
  // When this item IS a factory's build piece (Smelter, Frost Foundry...), its
  // fuel and conversions; and the factories this item fuels or feeds.
  const ownFactory = getProcessingStationForPiece(item.id);
  const fuelledStations = getStationsFuelledBy(item.id);
  const processedInto = getProcessedInto(item.id);
  const openFactory = (name: string) => pushSelection({ item: null, station: null, factory: name, vendor: null });

  // Filter out "Set" and "Max Quality" from the stat grid — shown elsewhere
  const displayStats = item.stats.filter((s) => s.label !== "Set" && s.label !== "Max Quality");

  return (
    <div className="flex flex-col h-full animate-in fade-in slide-in-from-right-4 duration-300 max-w-5xl mx-auto w-full">
      {/* Back */}
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-zinc-400 hover:text-zinc-200 mb-4 transition-colors w-fit shrink-0"
      >
        <ChevronLeft className="w-4 h-4" />
        Back to list
      </button>

      {/* ── Header Card (static) ── */}
      <div className="glass rounded-xl p-6 border border-zinc-800/50 mb-4 shrink-0">
        <div className="flex items-start gap-5">
          <div className="w-14 h-14 rounded-xl bg-zinc-800/80 flex items-center justify-center shrink-0 overflow-hidden">
            <ItemIcon id={item.id} type={item.type} size={56} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-norse font-bold text-4xl text-zinc-100 tracking-wide leading-none">{item.name}</h1>
              <CopyButton item={item} size={16} title={`Copy "${item.name}"`} />
              <TypeBadge
                type={item.type}
                subcategory={item.subcategory}
                onClick={() => navigateToType(item.type)}
                onSubcategoryClick={() => navigateToSubcategory(item.type, item.subcategory)}
              />
              {item.maxQuality > 1 && (
                <span className="px-2.5 py-0.5 rounded-md text-[10px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  {item.type === "Creature" ? "★ 0–2 Star" : `★ Max Lv ${item.maxQuality}`}
                </span>
              )}
              {item.devOnly && (
                <span className="px-2.5 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                  {item.devOnly === "cut" ? "Dev command only" : "Scenery only"}
                </span>
              )}
              {item.tameable && (
                <button
                  type="button"
                  title="Filter to all tameable creatures"
                  onClick={() => {
                    clearNavHistory();
                    setSelectedItem(null);
                    setOnlyTameable(true);
                    setActiveType("Creature");
                  }}
                  className="px-2.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
                >
                  Tameable
                </button>
              )}
            </div>
            <div className="flex items-center gap-1 mt-0.5">
              <p className="text-xs text-zinc-500 font-mono">{item.id}</p>
              <CopyTextButton text={item.id} size={12} title="Copy internal ID" className="-my-1" />
            </div>
            {item.description && (
              <p className="text-sm text-zinc-400 mt-2 leading-relaxed">{item.description}</p>
            )}
            {item.devOnly && (
              <p className="text-xs text-rose-300/80 mt-2">
                {item.devOnly === "cut"
                  ? "This is in the game files but nothing in the world gives or spawns it, so only a dev command can."
                  : "This turns up in the world as scenery, but you can't build it without a dev command."}
              </p>
            )}
            {MEAD_EFFECTS[item.id] && (
              <div className="mt-2 flex items-start gap-2 rounded-lg bg-brand-500/10 border border-brand-500/20 px-3 py-2">
                <FlaskConical className="w-4 h-4 text-brand-400 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-brand-400/80 leading-none mb-1">Effect</p>
                  <p className="text-sm text-brand-100/90 leading-relaxed">{MEAD_EFFECTS[item.id]}</p>
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                {item.biomes.map((b) => (
                  <BiomeBadge key={b} biome={b} onClick={() => navigateToBiome(b)} />
                ))}
                {(() => {
                  const extraSources = item.source.filter((s) => !item.biomes.includes(s));
                  return extraSources.length > 0 && (
                    <span className="text-[10px] text-zinc-500">
                      {extraSources.join(" · ")}
                    </span>
                  );
                })()}
              </div>
            </div>
          </div>
          <div className="flex flex-col items-end gap-2 shrink-0">
            {wikiUrl && (
              <a
                href={wikiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg glass border border-zinc-800 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Wiki
              </a>
            )}
            <div className="flex items-center gap-2">
              {isCartable(item) && (
                <CartLevel item={item} level={cartEntry?.targetLevel ?? cartLevel} onChange={(n) => (cartEntry ? updateCartLevel(item.id, n) : setCartLevel(n))} />
              )}
              {cartEntry ? (
                <>
                  <CartQuantity item={item} quantity={cartEntry.quantity} />
                  <button
                    onClick={() => removeFromCart(item.id)}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass border border-zinc-800 text-[11px] text-red-400 hover:text-red-300 hover:border-red-500/30 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                </>
              ) : isCartable(item) && (
                <button
                  onClick={() => addToCart(item.id, cartLevel)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-500/15 border border-brand-500/30 text-[11px] font-medium text-brand-400 hover:bg-brand-500/25 transition-colors"
                >
                  <ShoppingCart className="w-3 h-3" />
                  Cart
                </button>
              )}
            </div>
            <button
              onClick={() => setListModalOpen(true)}
              title="Add to a MegaList"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass border border-zinc-800 text-[11px] font-medium text-zinc-400 hover:text-brand-400 hover:border-brand-500/30 transition-colors"
            >
              <ListChecks className="w-3 h-3" />
              List
            </button>
          </div>
        </div>
        {refineSteps(item, cartEntry?.targetLevel ?? cartLevel) > 0 && (
          <div className="mt-3">
            <RefineWarning item={item} level={cartEntry?.targetLevel ?? cartLevel} />
          </div>
        )}
      </div>
      <ExportToListModal
        open={listModalOpen}
        onClose={() => setListModalOpen(false)}
        itemIds={[item.id]}
        filterSnapshot={{}}
        summary={`Add ${item.name} to a list`}
        source="manual"
        navigateAfter={false}
      />

      {/* ── Scrollable Content ── */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-4">
        {/* ── Two-Column Layout ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left Column */}
          <div className="space-y-4">
            {/* Crafting Station */}
            {item.station && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">Crafting Station</h2>
                <button
                  onClick={() => navigateToStation(item.station!)}
                  className="flex items-center gap-3 w-full hover:bg-zinc-800/30 rounded-lg p-1 -m-1 transition-colors text-left"
                >
                  <div className="w-9 h-9 rounded-lg bg-amber-500/10 flex items-center justify-center overflow-hidden">
                    <StationIcon station={item.station!} size={32} />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-brand-400 hover:underline">{item.station}</p>
                    {item.stationLevel > 0 && (
                      <p className="text-[10px] text-zinc-500">Level {item.stationLevel} required</p>
                    )}
                  </div>
                </button>
              </div>
            )}

            {/* Vendors */}
            {(vendorSell || vendorBuy) && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3 flex items-center gap-2">
                  <Store className="w-4 h-4 text-emerald-400" />
                  Vendors
                </h2>
                <div className="space-y-3">
                  {vendorSell && (
                    <div>
                      <div className="flex items-center justify-between">
                        <button
                          onClick={() => pushSelection({ item: null, station: null, factory: null, vendor: vendorSell.vendor.name })}
                          className="flex items-center gap-3 text-left hover:opacity-80 transition-opacity"
                        >
                          <VendorIcon name={vendorSell.vendor.name} size={32} />
                          <div>
                            <p className="text-sm font-medium text-brand-400 hover:underline">{vendorSell.vendor.name}</p>
                            <p className="text-[10px] text-zinc-500">{vendorSell.vendor.location}</p>
                          </div>
                        </button>
                        <BiomeBadge biome={vendorSell.vendor.biome} onClick={() => navigateToBiome(vendorSell.vendor.biome)} />
                      </div>
                      <div className="flex items-center gap-2 mt-2 pt-2 border-t border-zinc-800/30">
                        <ShoppingCart className="w-3.5 h-3.5 text-amber-400" />
                        <span className="text-xs text-zinc-300">
                          Buy for {vendorSell.entry.price > 0
                            ? `${vendorSell.entry.price} ${vendorSell.entry.currency}${
                                vendorSell.entry.stack && vendorSell.entry.stack > 1 ? ` for ${vendorSell.entry.stack}` : ""
                              }`
                            : vendorSell.entry.currency}
                        </span>
                      </div>
                      {vendorSell.entry.requirement && (
                        <div className="flex items-center gap-2 mt-1">
                          <Lock className="w-3.5 h-3.5 text-red-400" />
                          <span className="text-[11px] text-red-400/80">{vendorSell.entry.requirement}</span>
                        </div>
                      )}
                    </div>
                  )}
                  {vendorBuy && (
                    <div className={vendorSell ? "pt-3 border-t border-zinc-800/30" : ""}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <ShoppingCart className="w-3.5 h-3.5 text-amber-400" />
                          <span className="text-xs text-zinc-300">Sell to {vendorBuy.vendor.name}</span>
                        </div>
                        <span className="text-sm font-bold text-amber-400">{vendorBuy.sellPrice} Coins</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Creature Info (wiki-style Details table) */}
            {item.type === "Creature" && (item.faction || item.biomes.length > 0 || item.tameable !== undefined) && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">Details</h2>
                <div className="space-y-0">
                  <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                    <span className="text-xs text-zinc-500">Internal ID</span>
                    <span className="text-xs text-zinc-200 font-mono">{item.id}</span>
                  </div>
                  {item.faction && (
                    <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                      <span className="text-xs text-zinc-500">Faction</span>
                      <DetailChip
                        label={item.faction}
                        tone="purple"
                        title={`Filter to all ${item.faction} creatures`}
                        onClick={() => {
                          clearNavHistory();
                          setSelectedItem(null);
                          useValheimDataStore.setState({ activeFactions: [item.faction!], activeTypes: ["Creature"] });
                        }}
                      />
                    </div>
                  )}
                  {item.biomes.length > 0 && (
                    <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                      <span className="text-xs text-zinc-500">Main biome</span>
                      <BiomeBadge biome={item.biomes[0]} onClick={() => navigateToBiome(item.biomes[0])} />
                    </div>
                  )}
                  <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                    <span className="text-xs text-zinc-500">Tameable</span>
                    {item.tameable ? (
                      <DetailChip
                        label="Yes"
                        tone="emerald"
                        title="Filter to all tameable creatures"
                        onClick={() => { clearNavHistory(); setSelectedItem(null); setOnlyTameable(true); setActiveType("Creature"); }}
                      />
                    ) : (
                      <DetailChip label="No" tone="zinc" />
                    )}
                  </div>
                  {item.subcategory === "Boss" && (
                    <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                      <span className="text-xs text-zinc-500">Boss</span>
                      <DetailChip label="Yes" tone="amber" />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Trinket — the adrenaline effect that fires when the bar fills.
                effectLines is the game's own tooltip ("Health regen: +50%"). */}
            {item.trinket && (
              <div className="glass rounded-xl p-5 border border-amber-500/20">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-sm font-semibold text-zinc-200">Adrenaline Effect</h2>
                  {item.trinket.maxAdrenaline != null && (
                    <span className="text-[10px] text-zinc-500" title="Adrenaline needed to trigger the effect">
                      Triggers at <span className="text-amber-400 font-medium">{item.trinket.maxAdrenaline}</span> adrenaline
                    </span>
                  )}
                </div>
                {item.trinket.effectName && (
                  <p className="text-sm text-amber-300 font-medium">{item.trinket.effectName}</p>
                )}
                {item.trinket.description && (
                  <p className="text-xs text-zinc-400 mt-1">{item.trinket.description}</p>
                )}
                {(item.trinket.effectLines.length > 0 ||
                  item.trinket.blockAdrenaline != null ||
                  item.trinket.perfectBlockAdrenaline != null) && (
                  <div className="space-y-0 mt-3">
                    {item.trinket.effectLines.map((line, i) => {
                      const idx = line.lastIndexOf(":");
                      const label = idx > 0 ? line.slice(0, idx).trim() : line;
                      const value = idx > 0 ? line.slice(idx + 1).trim() : "";
                      return (
                        <div key={i} className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                          <span className="text-xs text-zinc-500">{label}</span>
                          {value && <span className="text-xs text-amber-400 font-medium">{value}</span>}
                        </div>
                      );
                    })}
                    {item.trinket.blockAdrenaline != null && (
                      <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                        <span className="text-xs text-zinc-500">Adrenaline per block</span>
                        <span className="text-xs text-zinc-200 font-medium">{item.trinket.blockAdrenaline}</span>
                      </div>
                    )}
                    {item.trinket.perfectBlockAdrenaline != null && (
                      <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                        <span className="text-xs text-zinc-500">Adrenaline per parry</span>
                        <span className="text-xs text-zinc-200 font-medium">{item.trinket.perfectBlockAdrenaline}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Stats with level tabs */}
            {displayStats.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-zinc-200">Stats</h2>
                  {showLevelTabs && (
                    <div className="flex items-center gap-1">
                      {Array.from({ length: item.maxQuality }, (_, i) => i + 1).map((lv) => {
                        const isCreature = item.type === "Creature";
                        const label = isCreature
                          ? lv === 1 ? "0★ Base" : lv === 2 ? "1★" : "2★"
                          : `Lv ${lv}`;
                        return (
                          <button
                            key={lv}
                            onClick={() => setStatsLevel(lv)}
                            className={cn(
                              "px-2 py-0.5 rounded text-[10px] font-medium transition-colors",
                              statsLevel === lv
                                ? "bg-brand-500/20 text-brand-400 border border-brand-500/30"
                                : "text-zinc-500 hover:text-zinc-300 border border-transparent"
                            )}
                          >
                            {label}
                          </button>
                        );
                      })}
                      {showLevelInput && (
                        <label className="flex items-center gap-1 ml-1" title="Any level — the Forge of Potential upgrades past the recipe max with Idols">
                          <span className="text-[10px] text-zinc-500">Lv</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            aria-label="Upgrade level"
                            value={levelDraft ?? String(statsLevel)}
                            onChange={(e) => {
                              setLevelDraft(e.target.value);
                              const lv = parseLevelInput(e.target.value);
                              if (lv !== null) setStatsLevel(lv);
                            }}
                            onBlur={() => setLevelDraft(null)}
                            className={cn(
                              "w-16 px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-900/60 border text-zinc-200 focus:outline-none focus:ring-1 focus:ring-brand-500/25 transition-colors",
                              pastRecipeMax ? "border-amber-500/40 text-amber-300" : "border-zinc-800 focus:border-brand-500/50"
                            )}
                          />
                        </label>
                      )}
                    </div>
                  )}
                </div>
                {pastRecipeMax && (
                  <p className="text-[10px] text-amber-400/90 leading-relaxed mb-2">
                    Lv {statsLevel} is past this item's recipe max (Lv {item.maxQuality}) — reached at the Forge of Potential with Idols. Set that level on the cart to see how many.
                  </p>
                )}
                <div className="space-y-0">
                  {displayStats.map((stat, i) => {
                    // Attack Types row ("Swing attack Types", value "Blunt 60, Slash 30") →
                    // render each damage type as a badge that links to Deals Damage filter.
                    const isTypesRow = item.type === "Creature" && /\bTypes$/.test(stat.label);
                    if (isTypesRow) {
                      const parts = stat.value.split(",").map((s) => s.trim()).filter(Boolean);
                      return (
                        <div key={i} className="flex items-start justify-between gap-3 py-1.5 border-b border-zinc-800/30 last:border-0">
                          <span className="text-xs text-zinc-500 pt-0.5">{stat.label}</span>
                          <div className="flex flex-wrap gap-1 justify-end">
                            {parts.map((p, j) => {
                              const m = p.match(/^([A-Za-z]+)\s+(\d+(?:\.\d+)?)$/);
                              if (!m) return <DetailChip key={j} label={p} tone="zinc" />;
                              const [, dmgName, dmgValue] = m;
                              return (
                                <DetailChip
                                  key={j}
                                  label={`${dmgName} ${dmgValue}`}
                                  tone="red"
                                  title={`Filter to creatures that deal ${dmgName}`}
                                  onClick={() => {
                                    clearNavHistory();
                                    setSelectedItem(null);
                                    useValheimDataStore.setState({
                                      activeDealsDamage: [dmgName],
                                      activeTypes: ["Creature"],
                                    });
                                  }}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div key={i} className="flex items-center justify-between py-1.5 border-b border-zinc-800/30 last:border-0">
                        <span className="text-xs text-zinc-500">{stat.label}</span>
                        <span className="text-xs text-zinc-200 font-medium">
                          {showLevelTabs ? statAtLevel(stat.value, statsLevel) : stat.value}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Best weapon (creatures) — MegaBug 20260621-133958-038e16fc */}
            {(() => {
              const advice = recommendWeapon(item);
              if (!advice) return null;
              const rankTone = (["red", "orange", "blue", "emerald"] as const)[advice.rank];
              return (
                <div className="glass rounded-xl p-5 border border-amber-500/20 bg-amber-500/[0.02]">
                  <h2 className="text-sm font-semibold text-amber-400 mb-3 flex items-center gap-2">
                    <Sword className="w-4 h-4" />
                    Best Weapon
                  </h2>
                  {advice.rank === 0 ? (
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Shrugs off every physical weapon — go elemental.
                    </p>
                  ) : advice.anyMelee ? (
                    <div className="space-y-1.5">
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        No physical weakness — <span className="text-zinc-100 font-medium">any melee weapon</span> does the job:
                        {" "}{ANY_MELEE_FAMILIES}.
                      </p>
                      <WeaponExamples items={advice.examples} onOpen={handleNavigate} />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {advice.types.map((t) => (
                        <div key={t} className="flex items-start gap-2">
                          <DetailChip label={t} tone={rankTone} />
                          <span className="text-xs text-zinc-300 pt-0.5">{WEAPON_BY_PHYSICAL[t]}</span>
                        </div>
                      ))}
                      <WeaponExamples items={advice.examples} onOpen={handleNavigate} />
                      <p className="text-[10px] text-zinc-500 pt-0.5">
                        {advice.rank === 3
                          ? "Weak point — hits extra hard."
                          : advice.rank === 2
                          ? "Takes full damage from these — the others are resisted."
                          : "Best of a bad lot — even these are resisted, so chip away or go elemental."}
                      </p>
                    </div>
                  )}
                  {advice.elemental.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-zinc-800/40 space-y-2">
                      {advice.elemental.map((e) => (
                        <div key={e.type} className="space-y-1">
                          <p className="text-xs text-zinc-400 leading-relaxed">
                            <span className="text-emerald-400 font-medium">Weak to {e.type}</span> — {e.tip}.
                          </p>
                          <WeaponExamples items={e.examples} onOpen={handleNavigate} />
                        </div>
                      ))}
                    </div>
                  )}
                  {advice.tierCap && (advice.examples.length > 0 || advice.elemental.some((e) => e.examples.length > 0)) && (
                    <p className="text-[10px] text-zinc-600 mt-3 pt-2 border-t border-zinc-800/40">
                      Examples are gear you can have by the {advice.tierCap} — click one to open it.
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Resistances (creatures) */}
            {item.type === "Creature" && (item.immuneTo?.length || item.resistantTo?.length || item.weakTo?.length || item.neutralTo?.length || item.staggerLimit) && (() => {
              // Applies the Weak-To filter to a given damage type and returns to the list.
              const filterWeakTo = (dmg: string) => {
                clearNavHistory();
                setSelectedItem(null);
                useValheimDataStore.setState({
                  activeWeakTo: [dmg],
                  activeTypes: ["Creature"],
                });
              };
              return (
                <div className="glass rounded-xl p-5 border border-zinc-800/50">
                  <h2 className="text-sm font-semibold text-zinc-200 mb-3">Resistances</h2>
                  <div className="space-y-0">
                    {item.immuneTo && item.immuneTo.length > 0 && (
                      <div className="flex items-start justify-between gap-3 py-1.5 border-b border-zinc-800/30">
                        <span className="text-xs text-zinc-500 shrink-0 pt-0.5">Immune to</span>
                        <div className="flex flex-wrap gap-1 justify-end">
                          {item.immuneTo.map((d) => (
                            <DetailChip key={d} label={d} tone="red" />
                          ))}
                        </div>
                      </div>
                    )}
                    {item.resistantTo && item.resistantTo.length > 0 && (
                      <div className="flex items-start justify-between gap-3 py-1.5 border-b border-zinc-800/30">
                        <span className="text-xs text-zinc-500 shrink-0 pt-0.5">Resistant to</span>
                        <div className="flex flex-wrap gap-1 justify-end">
                          {item.resistantTo.map((d) => (
                            <DetailChip
                              key={d}
                              label={item.veryResistantTo?.includes(d) ? `${d} (very)` : d}
                              tone="orange"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    {item.weakTo && item.weakTo.length > 0 && (
                      <div className="flex items-start justify-between gap-3 py-1.5 border-b border-zinc-800/30">
                        <span className="text-xs text-zinc-500 shrink-0 pt-0.5">Weak to</span>
                        <div className="flex flex-wrap gap-1 justify-end">
                          {item.weakTo.map((d) => {
                            // Valheim grades weakness in two tiers; "very" is the
                            // one worth building a loadout around.
                            const very = item.veryWeakTo?.includes(d);
                            return (
                              <DetailChip
                                key={d}
                                label={very ? `${d} (very)` : d}
                                tone="emerald"
                                title={
                                  very
                                    ? `Very weak to ${d} — filter to creatures weak to ${d}`
                                    : `Filter to creatures weak to ${d}`
                                }
                                onClick={() => filterWeakTo(d)}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {item.neutralTo && item.neutralTo.length > 0 && (
                      <div className="flex items-start justify-between gap-3 py-1.5 border-b border-zinc-800/30">
                        <span className="text-xs text-zinc-500 shrink-0 pt-0.5">Neutral to</span>
                        <div className="flex flex-wrap gap-1 justify-end">
                          {item.neutralTo.map((d) => (
                            <DetailChip key={d} label={d} tone="zinc" />
                          ))}
                        </div>
                      </div>
                    )}
                    {item.staggerLimit && (
                      <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30 last:border-0">
                        <span className="text-xs text-zinc-500">Stagger limit</span>
                        <DetailChip label={item.staggerLimit} tone="zinc" />
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Armor Set */}
            {armorSet && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-1">
                  {armorSet.setName} <span className="text-zinc-500 font-normal">({armorSet.setSize}pc set)</span>
                </h2>
                {armorSet.bonus && (
                  <div className="mb-3">
                    <p className="text-xs text-amber-400 font-semibold">{armorSet.bonus.name}</p>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">{armorSet.bonus.tooltip}</p>
                    {armorSet.bonusLines.length > 0 && (
                      <ul className="mt-2 space-y-0.5">
                        {armorSet.bonusLines.map((line) => (
                          <li key={line} className="text-xs text-zinc-300 flex items-start gap-1.5">
                            <span className="text-amber-400/60 mt-[2px]">•</span>
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                <div className="space-y-1">
                  {armorSet.pieces.map((piece) => (
                    <button
                      key={piece.id}
                      onClick={() => handleNavigate(piece.id)}
                      className={cn(
                        "flex items-center gap-2.5 w-full px-3 py-2 rounded-lg transition-colors text-left",
                        piece.id === item.id
                          ? "bg-brand-500/10 border border-brand-500/20"
                          : "hover:bg-zinc-800/50"
                      )}
                    >
                      <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                        <ItemIcon id={piece.id} type={piece.type} size={24} />
                      </div>
                      <span className={cn(
                        "text-xs flex-1",
                        piece.id === item.id ? "text-brand-400 font-semibold" : "text-brand-400 hover:underline"
                      )}>
                        {piece.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Properties */}
            {(item.weight > 0 || item.stack > 1 || item.value > 0 || !!item.storageSlots) && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">Properties</h2>
                <div className="space-y-0">
                  {/* Storage first — for a chest, cart or boat it's the headline number. */}
                  {!!item.storageSlots && (
                    <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                      <span className="text-xs text-zinc-500">Storage</span>
                      <span className="text-xs text-cyan-400 font-medium">
                        {item.storageSlots} slots
                        {item.storageGrid && (
                          <span className="text-zinc-500 font-normal"> ({item.storageGrid})</span>
                        )}
                      </span>
                    </div>
                  )}
                  {item.weight > 0 && (
                    <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                      <span className="text-xs text-zinc-500">Weight</span>
                      <span className="text-xs text-zinc-200 font-medium">{item.weight}</span>
                    </div>
                  )}
                  {item.stack > 1 && (
                    <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                      <span className="text-xs text-zinc-500">Stack</span>
                      <span className="text-xs text-zinc-200 font-medium">{item.stack}</span>
                    </div>
                  )}
                  {item.value > 0 && (
                    <div className="flex items-center justify-between py-1.5 border-b border-zinc-800/30">
                      <span className="text-xs text-zinc-500">Value</span>
                      <span className="text-xs text-amber-400 font-medium">{item.value}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Summons — staves that call something up rather than dealing damage
                themselves. Without this the stat block just looks empty. */}
            {item.summons && item.summons.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">Summons</h2>
                <div className="grid grid-cols-1 gap-1">
                  {item.summons.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleNavigate(s.id)}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-zinc-800/40 transition-colors text-left"
                    >
                      <ItemIcon id={s.id} type="Creature" size={24} />
                      <span className="text-xs text-zinc-300 flex-1">{s.name}</span>
                      {s.amount != null && s.amount > 0 && (
                        <span className="text-[10px] text-zinc-500" title="How many the altar wants">x{s.amount}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Drops + Tames With moved to right column for creatures */}

            {/* Dropped By / World Sources */}
            {(item.worldSources?.length > 0 || droppedBy.length > 0) && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">
                  Dropped By ({(item.worldSources?.length || 0) + droppedBy.length})
                </h2>
                <div className="grid grid-cols-1 gap-1">
                  {/* World sources (trees, rocks, destructibles) */}
                  {item.worldSources?.map((ws) => (
                    <div
                      key={ws.source}
                      className="px-3 py-2 rounded-lg"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                          {ws.type === "Tree" ? <TreePine className="w-4 h-4 text-green-400" /> :
                           ws.type === "Rock" ? <Pickaxe className="w-4 h-4 text-stone-400" /> :
                           ws.type === "Pickup" ? <Hand className="w-4 h-4 text-sky-400" /> :
                           ws.type === "Crafting" ? <Hammer className="w-4 h-4 text-amber-400" /> :
                           ws.type === "Chest" ? <Archive className="w-4 h-4 text-yellow-400" /> :
                           ws.type === "Spawner" ? <Skull className="w-4 h-4 text-red-400" /> :
                           <Boxes className="w-4 h-4 text-orange-400" />}
                        </div>
                        <span className="text-xs text-zinc-200">
                          {ws.source}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 mt-1.5 ml-[34px]">
                        {ws.biomes.map((b) => (
                          <BiomeBadge key={b} biome={b} onClick={() => navigateToBiome(b)} />
                        ))}
                      </div>
                    </div>
                  ))}
                  {/* Separator between world sources and creatures */}
                  {item.worldSources?.length > 0 && droppedBy.length > 0 && (
                    <div className="border-t border-zinc-800/30 my-1" />
                  )}
                  {/* Creature drops */}
                  {droppedBy.map((creature) => (
                    <button
                      key={creature.id}
                      onClick={() => handleNavigate(creature.id)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left"
                    >
                      <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                        <ItemIcon id={creature.id} type={creature.type} size={24} />
                      </div>
                      <span className="text-xs text-brand-400 hover:underline truncate flex-1">
                        {creature.name}
                      </span>
                      <span className="text-[10px] text-zinc-600 shrink-0">{creature.type}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column */}
          <div className="space-y-4">
            {/* Tames With (tameable creatures) — shown first in right col so it's visible above the fold */}
            {item.tameFoods && item.tameFoods.length > 0 && (
              <div className="glass rounded-xl p-5 border border-emerald-500/20 bg-emerald-500/[0.02]">
                <h2 className="text-sm font-semibold text-emerald-400 mb-1 flex items-center gap-2">
                  Tames With
                  <span className="text-[10px] font-normal text-zinc-500">
                    ({item.tameFoods.length} {item.tameFoods.length === 1 ? "food" : "foods"})
                  </span>
                </h2>
                <p className="text-[10px] text-zinc-500 mb-3">
                  Drop one of these within 1m. Avoid scaring the creature — red "!" resets progress.
                </p>
                <div className="space-y-1">
                  {item.tameFoods.map((foodId) => {
                    const food = getItemById(foodId);
                    if (!food) return null;
                    return (
                      <button
                        key={foodId}
                        onClick={() => handleNavigate(foodId)}
                        className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left"
                      >
                        <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                          <ItemIcon id={foodId} type={food.type} size={24} />
                        </div>
                        <span className="text-xs text-brand-400 hover:underline flex-1">{food.name}</span>
                        {food.biomes?.[0] && (
                          <BiomeBadge biome={food.biomes[0]} onClick={() => navigateToBiome(food.biomes[0])} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Fishing: bait ↔ fish (MegaBug 20260621-133714-0a3b7ee5) */}
            {((item.baits?.length ?? 0) > 0 || (item.catches?.length ?? 0) > 0) && (
              <div className="glass rounded-xl p-5 border border-sky-500/20 bg-sky-500/[0.02]">
                <h2 className="text-sm font-semibold text-sky-400 mb-1 flex items-center gap-2">
                  <Fish className="w-4 h-4" />
                  {item.baits?.length ? "Caught With" : "Catches"}
                </h2>
                <p className="text-[10px] text-zinc-500 mb-3">
                  {item.baits?.length
                    ? "Load one of these baits on a fishing rod to reel this fish in."
                    : "Load this bait on a fishing rod to attract these fish."}
                </p>
                <div className="space-y-1">
                  {(item.baits ?? item.catches ?? []).map((ref) => {
                    const target = itemMap.get(ref.id);
                    return (
                      <button
                        key={ref.id}
                        type="button"
                        onClick={() => handleNavigate(ref.id)}
                        className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left"
                      >
                        <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                          <ItemIcon id={ref.id} type={target?.type} size={24} />
                        </div>
                        <span className="text-xs text-brand-400 hover:underline flex-1">{ref.name}</span>
                        {target?.biomes?.[0] && (
                          <BiomeBadge biome={target.biomes[0]} onClick={() => navigateToBiome(target.biomes[0])} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Boss Caller — what to bring to the altar and how many. Read off the
                altar's OfferingBowl by MegaDataExtractor 1.13.0+; the Queen's is her
                keyed door. MegaBug 20260920-065816-54ed6c16. */}
            {item.bossCaller && (() => {
              const bc = item.bossCaller;
              const them = bc.amount === 1 ? "it" : "them";
              const how =
                bc.method === "stands" ? `Place ${them} on the item stands at the ${bc.altar}.`
                : bc.method === "key" ? `Unlocks the ${bc.altar} — the fight is inside.`
                : `Offer ${them} at the ${bc.altar}.`;
              return (
                <div className="glass rounded-xl p-5 border border-amber-500/20 bg-amber-500/[0.02]">
                  <h2 className="text-sm font-semibold text-amber-400 mb-3 flex items-center gap-2">
                    <Landmark className="w-4 h-4" />
                    Boss Caller
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleNavigate(bc.id)}
                    className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left"
                  >
                    <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                      <ItemIcon id={bc.id} size={24} />
                    </div>
                    <span className="text-xs text-brand-400 hover:underline flex-1">{bc.name}</span>
                    <span className="text-xs text-zinc-100 font-semibold">x{bc.amount}</span>
                  </button>
                  <p className="text-[11px] text-zinc-400 leading-relaxed px-3 pt-1">{how}</p>
                  {bc.gate && (
                    <div className="mt-3 pt-3 border-t border-zinc-800/40">
                      <p className="text-[10px] text-zinc-500 uppercase tracking-wide px-3 mb-1">On the way in</p>
                      <button
                        type="button"
                        onClick={() => handleNavigate(bc.gate!.id)}
                        className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left"
                      >
                        <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                          <ItemIcon id={bc.gate.id} size={24} />
                        </div>
                        <span className="text-xs text-brand-400 hover:underline flex-1">{bc.gate.name}</span>
                        <span className="text-xs text-zinc-100 font-semibold">x{bc.gate.amount}</span>
                      </button>
                      <p className="text-[11px] text-zinc-400 leading-relaxed px-3 pt-1">Opens the {bc.gate.altar}.</p>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Drops (creatures) */}
            {item.drops.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">Drops</h2>
                <div className="space-y-1">
                  {item.drops.map((drop) => (
                    <button
                      key={drop.id}
                      onClick={() => handleNavigate(drop.id)}
                      className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left"
                    >
                      <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                        <ItemIcon id={drop.id} size={24} />
                      </div>
                      <span className="text-xs text-brand-400 hover:underline flex-1">{drop.name}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] text-zinc-500">
                          {drop.min === drop.max ? `x${drop.min}` : `x${drop.min}-${drop.max}`}
                        </span>
                        <span className="text-[10px] text-zinc-600 font-mono w-12 text-right">
                          {Math.round(drop.chance * 100)}%
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Processed In (processing station / factory) */}
            {(() => {
              const ps = getProcessingStationForOutput(item.id);
              if (!ps) return null;
              return (
                <div className="glass rounded-xl p-5 border border-zinc-800/50">
                  <h2 className="text-sm font-semibold text-zinc-200 mb-3 flex items-center gap-2">
                    <Factory className="w-4 h-4 text-orange-400" />
                    Processed In
                  </h2>
                  <button
                    onClick={() => pushSelection({ item: null, station: null, factory: ps.station.name, vendor: null })}
                    className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg hover:bg-zinc-800/50 transition-colors text-left"
                  >
                    <div className="w-8 h-8 rounded bg-orange-500/10 flex items-center justify-center shrink-0 overflow-hidden">
                      <img src={`/icons/${ps.station.prefab}.png`} alt="" className="w-7 h-7 object-contain" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-sm text-brand-400 hover:underline font-medium">{ps.station.name}</span>
                      <span className="text-[10px] text-zinc-500 block">{ps.station.biome}</span>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 mt-2 px-3 pt-2 border-t border-zinc-800/30">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleNavigate(ps.conversion.inputId)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(ps.conversion.inputId)}
                      className="flex items-center gap-1.5 cursor-pointer"
                    >
                      <div className="w-5 h-5 shrink-0 flex items-center justify-center">
                        <ItemIcon id={ps.conversion.inputId} size={20} />
                      </div>
                      <span className="text-xs text-brand-400 hover:underline">{ps.conversion.inputName}</span>
                      {(ps.conversion.inputAmount ?? 1) > 1 && (
                        <span className="text-[10px] text-zinc-500 font-mono">x{ps.conversion.inputAmount}</span>
                      )}
                    </div>
                    <CopyTextButton text={ps.conversion.inputName} size={12} title={`Copy "${ps.conversion.inputName}"`} />
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                    <span className="text-xs text-zinc-200 font-medium">{item.name}</span>
                    <CopyButton item={item} size={12} title={`Copy "${item.name}"`} />
                  </div>
                </div>
              );
            })()}

            {/* Factory — this item IS a processing station's build piece */}
            {ownFactory && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3 flex items-center gap-2">
                  <Factory className="w-4 h-4 text-orange-400" />
                  Factory
                  <button
                    onClick={() => openFactory(ownFactory.name)}
                    className="text-[10px] text-zinc-500 font-normal ml-auto hover:text-brand-400 transition-colors"
                  >
                    Open factory view
                  </button>
                </h2>
                {ownFactory.fuels && ownFactory.fuels.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap px-3 pb-2 mb-2 border-b border-zinc-800/30">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-wider">Fuel:</span>
                    {ownFactory.fuels.map((f, i) => (
                      <div key={f.id} className="flex items-center">
                        {i > 0 && <span className="text-[10px] text-zinc-600 mr-2">or</span>}
                        <button onClick={() => handleNavigate(f.id)} className="flex items-center gap-1.5">
                          <div className="w-5 h-5 shrink-0 flex items-center justify-center">
                            <ItemIcon id={f.id} size={20} />
                          </div>
                          <span className="text-xs text-brand-400 hover:underline">{f.name}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {ownFactory.conversions.length > 0 && (
                  <>
                    <p className="text-[10px] text-zinc-500 uppercase tracking-wider px-3 mb-1">
                      {ownFactory.conversions.every((c) => c.inputId === c.outputId) ? "Accepts" : "Makes"} ({ownFactory.conversions.length})
                    </p>
                    <div className="space-y-0.5 max-h-96 overflow-y-auto">
                      {ownFactory.conversions.map((c) => (
                        <div key={`${c.inputId}-${c.outputId}`} className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-zinc-800/40 transition-colors">
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => handleNavigate(c.inputId)}
                            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(c.inputId)}
                            className="flex items-center gap-1.5 flex-1 min-w-0 cursor-pointer"
                          >
                            <div className="w-5 h-5 shrink-0 flex items-center justify-center">
                              <ItemIcon id={c.inputId} size={20} />
                            </div>
                            <span className="text-xs text-brand-400 hover:underline truncate">{c.inputName}</span>
                            {(c.inputAmount ?? 1) > 1 && <span className="text-[10px] text-zinc-500 font-mono">x{c.inputAmount}</span>}
                          </div>
                          {c.inputId !== c.outputId && (
                            <>
                              <ArrowRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => handleNavigate(c.outputId)}
                                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(c.outputId)}
                                className="flex items-center gap-1.5 flex-1 min-w-0 cursor-pointer"
                              >
                                <div className="w-5 h-5 shrink-0 flex items-center justify-center">
                                  <ItemIcon id={c.outputId} size={20} />
                                </div>
                                <span className="text-xs text-brand-400 hover:underline truncate">{c.outputName}</span>
                                {(c.outputAmount ?? 1) > 1 && <span className="text-[10px] text-zinc-500 font-mono">x{c.outputAmount}</span>}
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Crafted Here — this item IS a crafting station's build piece */}
            {ownStation && ownStationItemCount > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">Crafted Here</h2>
                <button
                  onClick={() => navigateToStation(ownStation)}
                  className="flex items-center gap-3 w-full hover:bg-zinc-800/30 rounded-lg p-1 -m-1 transition-colors text-left"
                >
                  <div className="w-9 h-9 rounded-lg bg-amber-500/10 flex items-center justify-center overflow-hidden">
                    <StationIcon station={ownStation} size={32} />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-brand-400 hover:underline">{ownStationItemCount} items at the {ownStation}</p>
                    <p className="text-[10px] text-zinc-500">Open the station view</p>
                  </div>
                </button>
              </div>
            )}

            {/* Fuel For — this item is burnt by a factory */}
            {fuelledStations.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3 flex items-center gap-2">
                  <Factory className="w-4 h-4 text-orange-400" />
                  Fuel For
                </h2>
                <div className="space-y-1">
                  {fuelledStations.map((ps) => (
                    <button
                      key={ps.name}
                      onClick={() => openFactory(ps.name)}
                      className="flex items-center gap-3 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left"
                    >
                      <div className="w-8 h-8 rounded bg-orange-500/10 flex items-center justify-center shrink-0 overflow-hidden">
                        <img src={`/icons/${ps.prefab}.png`} alt="" className="w-7 h-7 object-contain" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-sm text-brand-400 hover:underline font-medium">{ps.name}</span>
                        <span className="text-[10px] text-zinc-500 block">{ps.biome}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Processed Into — this item goes INTO a factory */}
            {processedInto.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3 flex items-center gap-2">
                  <Factory className="w-4 h-4 text-orange-400" />
                  Processed Into
                </h2>
                <div className="space-y-1">
                  {processedInto.map(({ station: ps, conversion: c }) => (
                    <div key={`${ps.name}-${c.outputId}`} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-zinc-800/40 transition-colors">
                      <button onClick={() => openFactory(ps.name)} className="flex items-center gap-1.5 shrink-0">
                        <div className="w-5 h-5 shrink-0 flex items-center justify-center overflow-hidden">
                          <img src={`/icons/${ps.prefab}.png`} alt="" className="w-5 h-5 object-contain" />
                        </div>
                        <span className="text-xs text-brand-400 hover:underline">{ps.name}</span>
                        {(c.inputAmount ?? 1) > 1 && <span className="text-[10px] text-zinc-500 font-mono">x{c.inputAmount}</span>}
                      </button>
                      <ArrowRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => handleNavigate(c.outputId)}
                        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(c.outputId)}
                        className="flex items-center gap-1.5 flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="w-5 h-5 shrink-0 flex items-center justify-center">
                          <ItemIcon id={c.outputId} size={20} />
                        </div>
                        <span className="text-xs text-brand-400 hover:underline truncate">{c.outputName}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recipe */}
            {item.recipe.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">
                  Recipe
                  {item.station && (
                    <button
                      onClick={() => navigateToStation(item.station!)}
                      className="text-[10px] text-zinc-500 font-normal ml-2 hover:text-brand-400 transition-colors"
                    >
                      at {item.station}{item.stationLevel > 0 ? ` Lv ${item.stationLevel}` : ""}
                    </button>
                  )}
                </h2>
                <div className="space-y-1">
                  {item.recipe.map((ing) => (
                    <div
                      key={ing.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleNavigate(ing.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(ing.id)}
                      className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                    >
                      <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                        <ItemIcon id={ing.id} size={24} />
                      </div>
                      <span className="text-xs text-brand-400 hover:underline flex-1">{ing.name}</span>
                      <CopyTextButton
                        text={ing.name}
                        size={12}
                        title={`Copy "${ing.name}"`}
                        className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                      />
                      {knownPrefabs.size > 0 && (
                        knownPrefabs.has(ing.id)
                          ? <Eye className="w-3.5 h-3.5 text-brand-400 shrink-0" />
                          : <EyeOff className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                      )}
                      <span className="text-xs text-zinc-400 font-mono">x{ing.amount}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Upgrade Costs */}
            {item.upgradeCosts.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">Upgrade Costs</h2>
                <div className="space-y-3">
                  {item.upgradeCosts.map((uc) => (
                    <div key={uc.level}>
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-zinc-300">Level {uc.level}</span>
                        {uc.stationLevel > 0 && (
                          <span className="text-[10px] text-zinc-600">
                            {item.upgradeStation || item.station} Lv {uc.stationLevel}
                          </span>
                        )}
                      </div>
                      <div className="space-y-0.5 pl-3 border-l-2 border-zinc-800">
                        {uc.resources.map((r) => (
                          <div
                            key={r.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => handleNavigate(r.id)}
                            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(r.id)}
                            className="flex items-center gap-2 w-full px-2 py-1.5 rounded hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                          >
                            <div className="w-5 h-5 shrink-0 flex items-center justify-center">
                              <ItemIcon id={r.id} size={20} />
                            </div>
                            <span className="text-[11px] text-brand-400 hover:underline flex-1">{r.name}</span>
                            <CopyTextButton
                              text={r.name}
                              size={11}
                              title={`Copy "${r.name}"`}
                              className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                            />
                            {knownPrefabs.size > 0 && (
                              knownPrefabs.has(r.id)
                                ? <Eye className="w-3 h-3 text-brand-400 shrink-0" />
                                : <EyeOff className="w-3 h-3 text-zinc-600 shrink-0" />
                            )}
                            <span className="text-[11px] text-zinc-500 font-mono">x{r.amount}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Total Costs (recipe + all upgrades combined) */}
            {item.recipe.length > 0 && item.upgradeCosts.length > 0 && (() => {
              const totals = new Map<string, { id: string; name: string; amount: number }>();
              for (const ing of item.recipe) {
                const prev = totals.get(ing.id);
                totals.set(ing.id, { id: ing.id, name: ing.name, amount: (prev?.amount || 0) + ing.amount });
              }
              for (const uc of item.upgradeCosts) {
                for (const r of uc.resources) {
                  const prev = totals.get(r.id);
                  totals.set(r.id, { id: r.id, name: r.name, amount: (prev?.amount || 0) + r.amount });
                }
              }
              const entries = [...totals.values()];
              return (
                <div className="glass rounded-xl p-5 border border-zinc-800/50">
                  <h2 className="text-sm font-semibold text-zinc-200 mb-3">
                    Total Costs
                    <span className="text-[10px] text-zinc-500 font-normal ml-2">Lv 1 → {item.upgradeCosts.length + 1}</span>
                  </h2>
                  <div className="space-y-1">
                    {entries.map((mat) => (
                      <div
                        key={mat.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleNavigate(mat.id)}
                        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(mat.id)}
                        className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                      >
                        <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                          <ItemIcon id={mat.id} size={24} />
                        </div>
                        <span className="text-xs text-brand-400 hover:underline flex-1">{mat.name}</span>
                        <CopyTextButton
                          text={mat.name}
                          size={12}
                          title={`Copy "${mat.name}"`}
                          className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                        />
                        {knownPrefabs.size > 0 && (
                          knownPrefabs.has(mat.id)
                            ? <Eye className="w-3.5 h-3.5 text-brand-400 shrink-0" />
                            : <EyeOff className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                        )}
                        <span className="text-xs text-zinc-400 font-mono">x{mat.amount}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Station Upgrades — only on a crafting station's own build piece */}
            {stationUpgrades.length > 0 && (() => {
              const totals = new Map<string, { id: string; name: string; amount: number }>();
              for (const ing of [...item.recipe, ...stationUpgrades.flatMap((u) => u.recipe)]) {
                const prev = totals.get(ing.id);
                totals.set(ing.id, { id: ing.id, name: ing.name, amount: (prev?.amount || 0) + ing.amount });
              }
              const entries = [...totals.values()];
              return (
                <>
                  <div className="glass rounded-xl p-5 border border-zinc-800/50">
                    <h2 className="text-sm font-semibold text-zinc-200 mb-3">
                      Station Upgrades
                      <span className="text-[10px] text-zinc-500 font-normal ml-2">Lv 1 → {stationUpgrades.length + 1}</span>
                    </h2>
                    <div className="space-y-3">
                      {stationUpgrades.map((up, i) => (
                        <div key={up.id}>
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => handleNavigate(up.id)}
                            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(up.id)}
                            className="flex items-center gap-2 mb-1.5 rounded hover:bg-zinc-800/50 transition-colors cursor-pointer group"
                          >
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px] font-bold border border-amber-500/20 shrink-0">
                              Lv {i + 2}
                            </span>
                            <div className="w-5 h-5 shrink-0 flex items-center justify-center">
                              <ItemIcon id={up.id} type={up.type} size={20} />
                            </div>
                            <span className="text-xs font-semibold text-brand-400 hover:underline flex-1">{up.name}</span>
                            <CopyButton
                              item={up}
                              size={11}
                              className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                              title={`Copy "${up.name}"`}
                            />
                          </div>
                          <div className="space-y-0.5 pl-3 border-l-2 border-zinc-800">
                            {up.recipe.map((r) => (
                              <div
                                key={r.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => handleNavigate(r.id)}
                                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(r.id)}
                                className="flex items-center gap-2 w-full px-2 py-1.5 rounded hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                              >
                                <div className="w-5 h-5 shrink-0 flex items-center justify-center">
                                  <ItemIcon id={r.id} size={20} />
                                </div>
                                <span className="text-[11px] text-brand-400 hover:underline flex-1">{r.name}</span>
                                <CopyTextButton
                                  text={r.name}
                                  size={11}
                                  title={`Copy "${r.name}"`}
                                  className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                                />
                                {knownPrefabs.size > 0 && (
                                  knownPrefabs.has(r.id)
                                    ? <Eye className="w-3 h-3 text-brand-400 shrink-0" />
                                    : <EyeOff className="w-3 h-3 text-zinc-600 shrink-0" />
                                )}
                                <span className="text-[11px] text-zinc-500 font-mono">x{r.amount}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="glass rounded-xl p-5 border border-zinc-800/50">
                    <h2 className="text-sm font-semibold text-zinc-200 mb-3">
                      Total Costs
                      <span className="text-[10px] text-zinc-500 font-normal ml-2">station + all upgrades</span>
                    </h2>
                    <div className="space-y-1">
                      {entries.map((mat) => (
                        <div
                          key={mat.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleNavigate(mat.id)}
                          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(mat.id)}
                          className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                        >
                          <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                            <ItemIcon id={mat.id} size={24} />
                          </div>
                          <span className="text-xs text-brand-400 hover:underline flex-1">{mat.name}</span>
                          <CopyTextButton
                            text={mat.name}
                            size={12}
                            title={`Copy "${mat.name}"`}
                            className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                          />
                          {knownPrefabs.size > 0 && (
                            knownPrefabs.has(mat.id)
                              ? <Eye className="w-3.5 h-3.5 text-brand-400 shrink-0" />
                              : <EyeOff className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                          )}
                          <span className="text-xs text-zinc-400 font-mono">x{mat.amount}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              );
            })()}

            {/* Related Items (wiki group) */}
            {relatedItems.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-zinc-200">
                    Related ({relatedItems.length})
                  </h2>
                  {item.wikiGroup && (
                    <span className="text-[10px] text-zinc-500">{item.wikiGroup}</span>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {relatedItems.map((related) => (
                    <div
                      key={related.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleNavigate(related.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(related.id)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                    >
                      <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                        <ItemIcon id={related.id} type={related.type} size={24} />
                      </div>
                      <span className="text-xs text-brand-400 hover:underline truncate flex-1">
                        {related.name}
                      </span>
                      <CopyButton
                        item={related}
                        size={12}
                        className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                        title={`Copy "${related.name}"`}
                      />
                      <span className="text-[10px] text-zinc-600 shrink-0">{related.subcategory}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Used In */}
            {usedIn.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">
                  Used In ({usedIn.length})
                </h2>
                <div className="grid grid-cols-1 gap-1">
                  {usedIn.map((recipe) => (
                    <div
                      key={recipe.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleNavigate(recipe.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(recipe.id)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                    >
                      <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                        <ItemIcon id={recipe.id} type={recipe.type} size={24} />
                      </div>
                      <span className="text-xs text-brand-400 hover:underline truncate flex-1">
                        {recipe.name}
                      </span>
                      <CopyButton
                        item={recipe}
                        size={12}
                        className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                        title={`Copy "${recipe.name}"`}
                      />
                      <span className="text-[10px] text-zinc-600 shrink-0">{recipe.type}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Station Materials View ─────────────────────────────────
const EMPTY_ROLLUP: MaterialRollup = { raw: [], crafted: [] };

function rollupCopyText(r: MaterialRollup): string {
  const lines = r.raw.map((m) => `${m.name} x${m.amount}`);
  if (r.crafted.length > 0) {
    lines.push("", "Crafted along the way:", ...r.crafted.map((m) => `${m.name} x${m.amount}`));
  }
  return lines.join("\n");
}

// Two groups: RAW (what to gather — the real shopping list) and CRAFTED (the
// intermediates you'll make on the way: Bronze, Bread Dough, Linen Thread...).
function MaterialRollupList({ materials, activeBiomes = [], onItemClick }: {
  materials: MaterialRollup;
  activeBiomes?: string[];
  onItemClick: (item: ValheimItem) => void;
}) {
  const section = (title: string, hint: string, list: CartMaterial[], tone: string) =>
    list.length === 0 ? null : (
      <div className="glass rounded-xl border border-zinc-800/50 overflow-hidden">
        <div className="flex items-baseline gap-2 px-4 py-2 border-b border-zinc-800/50 bg-zinc-900/40">
          <span className={cn("text-[11px] font-semibold uppercase tracking-wide", tone)}>{title}</span>
          <span className="text-[10px] text-zinc-500">{list.length} · {hint}</span>
        </div>
        <div className="divide-y divide-zinc-800/30">
          {list.map((mat) => {
            const matItem = getItemById(mat.id);
            // When biomes are filtered, show a biome tag that's actually in the
            // active set (a mat can span several) so the tag never contradicts
            // the filter; otherwise fall back to the primary biome.
            const biome = activeBiomes.length > 0
              ? (matItem?.biomes.find((b) => activeBiomes.includes(b)) ?? matItem?.biomes[0])
              : matItem?.biomes[0];
            return (
              <div
                key={mat.id}
                onClick={() => matItem && onItemClick(matItem)}
                className="flex items-center gap-3 px-4 py-2 hover:bg-zinc-800/20 transition-colors cursor-pointer group"
              >
                <div className="w-6 h-6 shrink-0">
                  <ItemIcon id={mat.id} size={24} />
                </div>
                <span className="text-sm text-brand-400 hover:underline flex-1 truncate">
                  {mat.name}
                </span>
                <CopyTextButton
                  text={mat.name}
                  size={14}
                  title={`Copy "${mat.name}"`}
                  className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                />
                {biome && (
                  <span className={cn("text-[10px] font-medium shrink-0", BIOME_COLORS[biome] || "text-zinc-400")}>
                    {biome}
                  </span>
                )}
                <span className="text-sm text-zinc-400 font-mono shrink-0 w-16 text-right">
                  x{mat.amount.toLocaleString()}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  return (
    <>
      {section("Raw materials", "gather these", materials.raw, "text-lime-400")}
      {section("Crafted materials", "made along the way", materials.crafted, "text-amber-400")}
    </>
  );
}

function StationMaterialsView({ materials, stations, mode, activeBiomes, onItemClick }: {
  materials: MaterialRollup;
  stations: string[];
  mode: "craft" | "build";
  activeBiomes: string[];
  onItemClick: (item: ValheimItem) => void;
}) {
  const totalCraftable = useMemo(() => {
    // getStationItems now expands Iron Cooking Station → also includes Cooking
    // Station items. Dedupe by item id so mixed selections don't double count.
    const seen = new Set<string>();
    for (const s of stations) {
      for (const item of getStationItems(s)) {
        if (seen.has(item.id)) continue;
        if (mode === "craft" && item.type !== "BuildPiece") seen.add(item.id);
        if (mode === "build" && item.type === "BuildPiece") seen.add(item.id);
      }
    }
    return seen.size;
  }, [stations, mode]);
  const modeLabel = mode === "craft" ? "Crafting Materials" : "Building Materials";
  const modeDesc = mode === "craft" ? "craft" : "build";

  return (
    <div className="space-y-3">
      {/* Summary header */}
      <div className="glass rounded-xl p-4 border border-amber-500/20">
        <div className="flex items-center gap-3">
          <Package className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-zinc-200 flex items-center gap-1">
              {modeLabel}
              <span className="text-zinc-500 font-normal ml-2">
                ({materials.raw.length} raw · {materials.crafted.length} crafted)
              </span>
              <CopyTextButton
                text={rollupCopyText(materials)}
                size={14}
                title="Copy all materials to clipboard"
                className="ml-1"
              />
            </h2>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              {activeBiomes.length > 0 ? (
                <>
                  Ingredients from {activeBiomes.join(", ")} needed to {modeDesc} at{" "}
                  {stations.join(", ")}
                </>
              ) : (
                <>
                  All ingredients needed to {modeDesc} {totalCraftable} items at{" "}
                  {stations.join(", ")}
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      <MaterialRollupList materials={materials} activeBiomes={activeBiomes} onItemClick={onItemClick} />
    </div>
  );
}

// ── Item Materials View ────────────────────────────────────
// Generic raw-material rollup for any filtered set of craftable items
// (Weapons + Armour + Forge, every Food, every BuildPiece in a subcategory…).
// Mirrors StationMaterialsView's layout so the Pieces/Materials toggle on the
// sidebar feels symmetrical regardless of which craftable type is in scope.
function ItemMaterialsView({ materials, activeTypes, subcategories, itemCount, onItemClick }: {
  materials: MaterialRollup;
  activeTypes: string[];
  subcategories: string[];
  itemCount: number;
  onItemClick: (item: ValheimItem) => void;
}) {
  const isBuildPieceOnly = activeTypes.length === 1 && activeTypes[0] === "BuildPiece";
  const heading = isBuildPieceOnly ? "Build-Piece Materials" : "Materials";
  const typeLabel = activeTypes.length === 0
    ? "items"
    : activeTypes
      .map((t) => TYPE_GROUP_LABELS[t as keyof typeof TYPE_GROUP_LABELS] || t)
      .join(" + ")
      .toLowerCase();
  const noun = isBuildPieceOnly ? "build" : "craft";
  const subScope = subcategories.length > 0 ? ` (${subcategories.join(", ")})` : "";

  return (
    <div className="space-y-3">
      {/* Summary header */}
      <div className="glass rounded-xl p-4 border border-amber-500/20">
        <div className="flex items-center gap-3">
          <Package className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-zinc-200 flex items-center gap-1">
              {heading}
              <span className="text-zinc-500 font-normal ml-2">
                ({materials.raw.length} raw · {materials.crafted.length} crafted)
              </span>
              <CopyTextButton
                text={rollupCopyText(materials)}
                size={14}
                title="Copy all materials to clipboard"
                className="ml-1"
              />
            </h2>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              All ingredients needed to {noun} {itemCount} {typeLabel}{subScope}
            </p>
          </div>
        </div>
      </div>

      <MaterialRollupList materials={materials} onItemClick={onItemClick} />
    </div>
  );
}

// ── Station Detail View ────────────────────────────────────

function StationDetailView({ station, onBack }: { station: string; onBack: () => void }) {
  const { pushSelection } = useValheimDataStore();
  const itemsByLevel = getStationItemsByLevel(station);
  const allItems = getStationItems(station);
  const upgrades = getStationUpgrades(station);
  const levels = [...itemsByLevel.keys()].sort((a, b) => a - b);
  const maxLevel = upgrades.length > 0 ? upgrades.length + 1 : levels.length;
  const buildMaterials = getStationMaterials([station], "build").raw;
  const buildPieceCount = allItems.filter((i) => i.type === "BuildPiece" && i.subcategory !== "Siege" && i.subcategory !== "Vehicle").length;

  // Find the station's own build piece item (for its recipe)
  const stationPrefab = STATION_ICONS[station];
  const stationItem = stationPrefab ? getItemById(stationPrefab) : undefined;
  // Also try matching by name if prefab lookup fails
  const stationBuildPiece = stationItem || VALHEIM_ITEMS.find((i) => i.name === station && i.type === "BuildPiece");

  const handleNavigate = (id: string) => {
    const target = getItemById(id);
    if (target) {
      pushSelection({ item: target, station: null, factory: null, vendor: null });
    }
  };

  // Group items by type within each level.
  // "Siege" and "Vehicle" are synthetic buckets: BuildPiece items with the
  // matching subcategory (catapult/ram + their ammo, or cart/boats) land here
  // so the Workbench detail surfaces hammer-menu "Others" entries that would
  // otherwise be hidden by the BuildPiece exclusion.
  const typeOrder = ["Weapon", "Armor", "Tool", "Food", "Potion", "Ammo", "Siege", "Vehicle", "Material", "Misc"];
  const groupKeyFor = (i: ValheimItem) => {
    if (i.subcategory === "Siege" || i.subcategory === "Siege Ammo") return "Siege";
    if (i.subcategory === "Vehicle") return "Vehicle";
    return i.type;
  };

  return (
    <div className="flex flex-col h-full animate-in fade-in slide-in-from-right-4 duration-300 max-w-5xl mx-auto w-full">
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-zinc-400 hover:text-zinc-200 mb-4 transition-colors w-fit"
      >
        <ChevronLeft className="w-4 h-4" />
        Back to list
      </button>

      {/* Header — pinned above scroll */}
      <div className="glass rounded-xl p-6 border border-zinc-800/50 mb-4 shrink-0">
        <div className="flex items-start gap-5">
          <div className="w-14 h-14 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0 overflow-hidden">
            <StationIcon station={station} size={48} />
          </div>
          <div>
            <h1 className="font-norse font-bold text-3xl text-zinc-100 tracking-wide">{station}</h1>
            <CopyTextButton text={station} />
            <p className="text-sm text-zinc-400 mt-1">
              {allItems.length} item{allItems.length !== 1 ? "s" : ""} craftable
              {maxLevel > 1 && <> · Max level {maxLevel}</>}
            </p>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto space-y-4">
        {/* Build Recipe + Station Upgrades — 2 column layout */}
        {(stationBuildPiece?.recipe.length || upgrades.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {stationBuildPiece && stationBuildPiece.recipe.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">Build Recipe</h2>
                <div className="space-y-1">
                  {stationBuildPiece.recipe.map((ing) => (
                    <div
                      key={ing.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleNavigate(ing.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(ing.id)}
                      className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                    >
                      <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                        <ItemIcon id={ing.id} size={24} />
                      </div>
                      <span className="text-xs text-brand-400 hover:underline flex-1">{ing.name}</span>
                      <CopyTextButton
                        text={ing.name}
                        size={12}
                        title={`Copy "${ing.name}"`}
                        className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                      />
                      <span className="text-xs text-zinc-400 font-mono">x{ing.amount}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {upgrades.length > 0 && (
              <div className="glass rounded-xl p-5 border border-zinc-800/50">
                <h2 className="text-sm font-semibold text-zinc-200 mb-3">
                  Station Upgrades
                  <span className="text-zinc-500 font-normal ml-2 text-xs">
                    Lv 1 → Lv {maxLevel}
                  </span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {upgrades.map((item, i) => (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleNavigate(item.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(item.id)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px] font-bold border border-amber-500/20 shrink-0">
                        Lv {i + 2}
                      </span>
                      <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                        <ItemIcon id={item.id} type={item.type} size={24} />
                      </div>
                      <span className="text-xs text-brand-400 hover:underline truncate flex-1">
                        {item.name}
                      </span>
                      <CopyButton
                        item={item}
                        size={12}
                        className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                        title={`Copy "${item.name}"`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Build Materials — aggregate mats for BuildPieces at this station
            (walls, floors, roofs, furniture). Siege engines are excluded
            — their mats roll up under Craft Mats instead. */}
        {buildMaterials.length > 0 && buildPieceCount > 0 && (
          <div className="glass rounded-xl p-5 border border-zinc-800/50">
            <h2 className="text-sm font-semibold text-zinc-200 mb-3 flex items-center gap-2">
              Build Materials
              <span className="text-zinc-500 font-normal text-xs">
                {buildPieceCount} piece{buildPieceCount !== 1 ? "s" : ""} · {buildMaterials.length} unique mat{buildMaterials.length !== 1 ? "s" : ""}
              </span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1">
              {buildMaterials.map((mat) => (
                <div
                  key={mat.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleNavigate(mat.id)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(mat.id)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                >
                  <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                    <ItemIcon id={mat.id} size={24} />
                  </div>
                  <span className="text-xs text-brand-400 hover:underline truncate flex-1">{mat.name}</span>
                  <CopyTextButton
                    text={mat.name}
                    size={12}
                    title={`Copy "${mat.name}"`}
                    className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Items by level */}
        {levels.map((level) => {
          const levelItems = itemsByLevel.get(level) || [];
          // Group by type (siege items bucket together regardless of type)
          const grouped: Record<string, ValheimItem[]> = {};
          for (const item of levelItems) {
            const t = groupKeyFor(item);
            if (!grouped[t]) grouped[t] = [];
            grouped[t].push(item);
          }
          const sortedTypes = typeOrder.filter((t) => grouped[t]);

          return (
            <div key={level} className="glass rounded-xl p-5 border border-zinc-800/50">
              <h2 className="text-sm font-semibold text-zinc-200 mb-3 flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px] font-bold border border-amber-500/20">
                  Lv {level}
                </span>
                <span className="text-zinc-500 font-normal text-xs">{levelItems.length} items</span>
              </h2>
              <div className="space-y-3">
                {sortedTypes.map((type) => (
                  <div key={type}>
                    <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-1">{type}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                      {grouped[type].sort((a, b) => a.name.localeCompare(b.name)).map((item) => (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleNavigate(item.id)}
                          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(item.id)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                        >
                          <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                            <ItemIcon id={item.id} type={item.type} size={24} />
                          </div>
                          <span className="text-xs text-brand-400 hover:underline truncate flex-1">
                            {item.name}
                          </span>
                          <CopyButton
                            item={item}
                            size={12}
                            className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                            title={`Copy "${item.name}"`}
                          />
                          <div className="flex gap-1">
                            {item.biomes.slice(0, 2).map((b) => (
                              <span key={b} className={cn("text-[9px]", BIOME_COLORS[b] || "text-zinc-500")}>
                                {b}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Processing Station (Factory) Detail View ────────────────

function ProcessingStationDetailView({ stationName, onBack }: { stationName: string; onBack: () => void }) {
  const { pushSelection } = useValheimDataStore();
  const station = PROCESSING_STATIONS[stationName];
  if (!station) return null;

  // Get the build piece for this station
  const buildPiece = getItemById(station.prefab);

  const handleNavigate = (id: string) => {
    const target = getItemById(id);
    if (target) {
      pushSelection({ item: target, station: null, factory: null, vendor: null });
    }
  };

  return (
    <div className="flex flex-col h-full animate-in fade-in slide-in-from-right-4 duration-300 max-w-5xl mx-auto w-full">
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-zinc-400 hover:text-zinc-200 mb-4 transition-colors w-fit"
      >
        <ChevronLeft className="w-4 h-4" />
        Back to list
      </button>

      {/* Header */}
      <div className="glass rounded-xl p-6 border border-zinc-800/50 mb-4 shrink-0">
        <div className="flex items-start gap-5">
          <div className="w-14 h-14 rounded-xl bg-orange-500/10 flex items-center justify-center shrink-0 overflow-hidden">
            <img src={`/icons/${station.prefab}.png`} alt={station.name} className="w-12 h-12 object-contain" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <h1 className="font-norse font-bold text-3xl text-zinc-100 tracking-wide">{station.name}</h1>
              <CopyTextButton text={station.name} />
              <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-orange-500/10 text-orange-400 border border-orange-500/20">
                Factory
              </span>
              <BiomeBadge biome={station.biome} />
            </div>
            <p className="text-sm text-zinc-400 mt-2 leading-relaxed">{station.description}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-2">
              {buildPiece?.station && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-zinc-500 uppercase tracking-wider">Requires:</span>
                  <span className="text-xs text-zinc-300">{buildPiece.station}</span>
                </div>
              )}
              {station.fuels && station.fuels.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] text-zinc-500 uppercase tracking-wider">Fuel:</span>
                  {station.fuels.map((f, i) => (
                    <div key={f.id} className="flex items-center">
                      {i > 0 && <span className="text-[10px] text-zinc-600 mr-2">or</span>}
                      <button onClick={() => handleNavigate(f.id)} className="flex items-center gap-1.5 hover:text-brand-400 transition-colors">
                        <div className="w-5 h-5 shrink-0 flex items-center justify-center">
                          <ItemIcon id={f.id} size={20} />
                        </div>
                        <span className="text-xs text-brand-400 hover:underline">{f.name}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto space-y-4">
        {/* Build Recipe */}
        {buildPiece && buildPiece.recipe.length > 0 && (
          <div className="glass rounded-xl p-5 border border-zinc-800/50">
            <h2 className="text-sm font-semibold text-zinc-200 mb-3">
              Build Recipe
              {buildPiece.station && (
                <span className="text-[10px] text-zinc-500 font-normal ml-2">
                  at {buildPiece.station}
                </span>
              )}
            </h2>
            <div className="space-y-1">
              {buildPiece.recipe.map((ing) => (
                <div
                  key={ing.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleNavigate(ing.id)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(ing.id)}
                  className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                >
                  <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                    <ItemIcon id={ing.id} size={24} />
                  </div>
                  <span className="text-xs text-brand-400 hover:underline flex-1">{ing.name}</span>
                  <CopyTextButton
                    text={ing.name}
                    size={12}
                    title={`Copy "${ing.name}"`}
                    className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                  />
                  <span className="text-xs text-zinc-400 font-mono">x{ing.amount}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Conversions / Accepts Ammo */}
        {station.conversions.length > 0 && (() => {
          const isConsumerOnly = station.conversions.every((c) => c.inputId === c.outputId);
          return (
            <div className="glass rounded-xl p-5 border border-zinc-800/50">
              <h2 className="text-sm font-semibold text-zinc-200 mb-3">
                {isConsumerOnly ? "Accepts Ammo" : "Conversions"}
                <span className="text-zinc-500 font-normal ml-2 text-xs">
                  {station.conversions.length} {isConsumerOnly ? "type" : "recipe"}{station.conversions.length !== 1 ? "s" : ""}
                </span>
              </h2>
              <div className="space-y-1">
                {station.conversions.map((conv) => (
                  <div key={`${conv.inputId}-${conv.outputId}`} className="flex items-center gap-2 px-3 py-2.5 rounded-lg hover:bg-zinc-800/30 transition-colors group">
                    {/* Input */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleNavigate(conv.inputId)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(conv.inputId)}
                      className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="w-7 h-7 rounded bg-zinc-800/60 flex items-center justify-center shrink-0 overflow-hidden">
                        <ItemIcon id={conv.inputId} size={28} />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs text-brand-400 hover:underline block truncate">{conv.inputName}</span>
                        {(conv.inputAmount ?? 1) > 1 && (
                          <span className="text-[10px] text-zinc-500 font-mono">x{conv.inputAmount}</span>
                        )}
                      </div>
                    </div>
                    <CopyTextButton
                      text={conv.inputName}
                      size={12}
                      title={`Copy "${conv.inputName}"`}
                      className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                    />

                    {/* Arrow + Output (only for real conversions) */}
                    {conv.inputId !== conv.outputId && (
                      <>
                        <ArrowRight className="w-4 h-4 text-zinc-600 shrink-0" />
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => handleNavigate(conv.outputId)}
                          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(conv.outputId)}
                          className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="w-7 h-7 rounded bg-zinc-800/60 flex items-center justify-center shrink-0 overflow-hidden">
                            <ItemIcon id={conv.outputId} size={28} />
                          </div>
                          <div className="min-w-0">
                            <span className="text-xs text-brand-400 hover:underline block truncate">{conv.outputName}</span>
                            {(conv.outputAmount ?? 1) > 1 && (
                              <span className="text-[10px] text-zinc-500 font-mono">x{conv.outputAmount}</span>
                            )}
                          </div>
                        </div>
                        <CopyTextButton
                          text={conv.outputName}
                          size={12}
                          title={`Copy "${conv.outputName}"`}
                          className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                        />
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}

// ── Vendor Detail View ─────────────────────────────────────

function VendorDetailView({ vendorName, onBack }: { vendorName: string; onBack: () => void }) {
  const { pushSelection } = useValheimDataStore();
  const vendor = VENDORS[vendorName];

  const handleNavigate = (id: string) => {
    const target = getItemById(id);
    if (target) {
      pushSelection({ item: target, station: null, factory: null, vendor: null });
    }
  };

  if (!vendor) return null;

  return (
    <div className="flex flex-col h-full animate-in fade-in slide-in-from-right-4 duration-300 max-w-5xl mx-auto w-full">
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-zinc-400 hover:text-zinc-200 mb-4 transition-colors w-fit"
      >
        <ChevronLeft className="w-4 h-4" />
        Back to list
      </button>

      {/* Header — pinned above scroll */}
      <div className="glass rounded-xl p-6 border border-zinc-800/50 mb-4 shrink-0">
        <div className="flex items-start gap-5">
          <div className="w-14 h-14 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0 overflow-hidden">
            <VendorIcon name={vendor.name} size={56} className="rounded-xl" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-norse font-bold text-3xl text-zinc-100 tracking-wide">{vendor.name}</h1>
              <CopyTextButton text={vendor.name} />
              <BiomeBadge biome={vendor.biome} />
            </div>
            <p className="text-sm text-zinc-400 mt-2 leading-relaxed">{vendor.description}</p>
            <p className="text-[10px] text-zinc-500 mt-2">{vendor.location}</p>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Sells */}
          {vendor.sells.length > 0 && (
            <div className="glass rounded-xl p-5 border border-zinc-800/50">
              <h2 className="text-sm font-semibold text-zinc-200 mb-3 flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-emerald-400" />
                Sells ({vendor.sells.length})
              </h2>
              <div className="space-y-1">
                {vendor.sells.map((entry) => {
                  const item = getItemById(entry.id);
                  const name = item?.name || entry.id;
                  return (
                    <div
                      key={entry.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleNavigate(entry.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(entry.id)}
                      className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                    >
                      <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                        <ItemIcon id={entry.id} type={item?.type} size={24} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-xs text-brand-400 hover:underline truncate block">
                          {name}
                        </span>
                        {entry.requirement && (
                          <span className="flex items-center gap-1 mt-0.5">
                            <Lock className="w-2.5 h-2.5 text-red-400" />
                            <span className="text-[9px] text-red-400/70">{entry.requirement}</span>
                          </span>
                        )}
                      </div>
                      <CopyTextButton
                        text={name}
                        size={12}
                        title={`Copy "${name}"`}
                        className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                      />
                      <span className="text-[10px] text-amber-400 font-medium shrink-0">
                        {entry.price > 0
                          ? `${entry.price} coins${entry.stack && entry.stack > 1 ? ` for ${entry.stack}` : ""}`
                          : entry.currency}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Buys */}
          {vendor.buys.length > 0 && (
            <div className="glass rounded-xl p-5 border border-zinc-800/50">
              <h2 className="text-sm font-semibold text-zinc-200 mb-3 flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-amber-400" />
                Buys ({vendor.buys.length})
              </h2>
              <div className="space-y-1">
                {vendor.buys.map((entry) => {
                  const item = getItemById(entry.id);
                  const name = item?.name || entry.id;
                  return (
                    <div
                      key={entry.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleNavigate(entry.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleNavigate(entry.id)}
                      className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg hover:bg-zinc-800/50 transition-colors text-left cursor-pointer group"
                    >
                      <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                        <ItemIcon id={entry.id} type={item?.type} size={24} />
                      </div>
                      <span className="text-xs text-brand-400 hover:underline flex-1">
                        {name}
                      </span>
                      <CopyTextButton
                        text={name}
                        size={12}
                        title={`Copy "${name}"`}
                        className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                      />
                      <span className="text-[10px] text-amber-400 font-medium">
                        {entry.sellPrice} coins
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* No buys message */}
          {vendor.buys.length === 0 && vendor.sells.length > 0 && (
            <div className="glass rounded-xl p-5 border border-zinc-800/50 flex items-center justify-center">
              <p className="text-xs text-zinc-500">This vendor does not buy items</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Cart Panel ─────────────────────────────────────────────

// ── Export Helpers ──────────────────────────────────────────

function exportItem(item: ValheimItem) {
  return {
    id: item.id,
    name: item.name,
    type: item.type,
    subcategory: item.subcategory,
    description: item.description,
    biomes: item.biomes,
    source: item.source,
    station: item.station || "",
    stationLevel: item.stationLevel,
    maxQuality: item.maxQuality,
    stack: item.stack,
    weight: item.weight,
    value: item.value,
    storageSlots: item.storageSlots ?? "",
    recipe: item.recipe.map((r) => `${r.name} x${r.amount}`).join(", "),
    stats: item.stats.map((s) => `${s.label}: ${s.value}`).join(", "),
    wikiUrl: item.wikiUrl,
  };
}

const CSV_COLUMNS = [
  "id", "name", "type", "subcategory", "description", "biomes", "source",
  "station", "stationLevel", "maxQuality", "stack", "weight", "value",
  "recipe", "stats", "wikiUrl",
] as const;

function csvEscape(val: unknown): string {
  const s = Array.isArray(val) ? val.join("; ") : String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function exportCsv(items: ValheimItem[]): string {
  const header = CSV_COLUMNS.join(",");
  const rows = items.map((item) => {
    const flat = exportItem(item);
    return CSV_COLUMNS.map((col) => csvEscape(flat[col])).join(",");
  });
  return [header, ...rows].join("\n");
}

function exportTxt(items: ValheimItem[]): string {
  const lines: string[] = [];
  lines.push(`Valheim Data Export — ${items.length} items`);
  lines.push("=".repeat(60));
  lines.push("");

  let currentType = "";
  for (const item of items) {
    if (item.type !== currentType) {
      currentType = item.type;
      lines.push("");
      lines.push(`── ${TYPE_GROUP_LABELS[currentType as ItemType] || `${currentType}s`} ──`);
      lines.push("");
    }
    lines.push(`${item.name} (${item.id})`);
    lines.push(`  Type: ${item.type}${item.subcategory ? ` / ${item.subcategory}` : ""}`);
    if (item.biomes.length > 0) lines.push(`  Biomes: ${item.biomes.join(", ")}`);
    if (item.station) lines.push(`  Station: ${item.station}${item.stationLevel > 1 ? ` (lvl ${item.stationLevel})` : ""}`);
    if (item.recipe.length > 0) lines.push(`  Recipe: ${item.recipe.map((r) => `${r.name} x${r.amount}`).join(", ")}`);
    if (item.stats.length > 0) lines.push(`  Stats: ${item.stats.map((s) => `${s.label}: ${s.value}`).join(", ")}`);
    if (item.wikiUrl) lines.push(`  Wiki: ${item.wikiUrl}`);
    lines.push("");
  }
  return lines.join("\n");
}
