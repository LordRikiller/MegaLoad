import { useMemo, useState } from "react";
import type { CharacterData, InventoryItem } from "../../lib/tauri-api";
import { itemMap } from "../../data/valheim-items";
import { PlayerAvatar } from "../PlayerAvatar";
import { ItemHoverCard } from "./ItemHoverCard";

/**
 * The MegaQoL / MiniQoL equipment panel, drawn with the mod's own geometry (EquipPanelUI.cs:
 * Pad 0.3, Header 0.75, RowGap 0.4, Inner 11, Sm 0.75, all in units of the grid spacing S).
 * The mods keep every slot as a real inventory cell from row 6 down: slot index = (y - 6) * 8 + x.
 */

type Group = "Left" | "Right" | "Quick" | "Tools" | "Fishing" | "Purse" | "Bombs" | "Meads" | "Circlet" | "Kit" | "Summon" | "KarveKit";
interface SlotDef { label: string; group: Group; ghost?: string; cap?: number; hotkey?: string }

const BAITS = ["FishingBaitForest", "FishingBaitSwamp", "FishingBaitCave", "FishingBaitPlains", "FishingBaitOcean", "FishingBaitMistlands", "FishingBaitAshlands", "FishingBaitDeepNorth"];
const BOMBS = ["BombOoze", "BombBile", "BombSmoke", "BombLava", "BombDynamite", "BombBlob_Poison", "BombBlob_PoisonElite", "BombBlob_Tar", "BombBlob_Frost", "BombBlob_Lava", "BombBlob_Morkhalla"];
const MEADS = ["MeadFrostResist", "MeadPoisonResist", "BarleyWine", "MeadTasty", "MeadStrength", "MeadLightfoot", "MeadHasty", "MeadSwimmer", "MeadBzerker", "MeadBugRepellent", "MeadTamer", "MeadTrollPheromones"];

/** Slot table in save-index order (EquipSlots.Define). Indices 79+ are MiniQoL's Karve kit. */
const SLOTS: SlotDef[] = [
  { label: "Head", group: "Left" }, { label: "Chest", group: "Left" }, { label: "Legs", group: "Left" }, { label: "Back", group: "Left" },
  { label: "Utility", group: "Left" }, { label: "Wishbone", group: "Left" }, { label: "Wisplight", group: "Left" }, { label: "Trinket", group: "Left" },
  { label: "Main", group: "Right" }, { label: "Off-hand", group: "Right" }, { label: "Ranged", group: "Right" },
  { label: "Crown", group: "Circlet", ghost: "HelmetCrownofValheim" },
  { label: "Swamp Key", group: "Right" }, { label: "Sealbreak", group: "Right" }, { label: "Intricate", group: "Right" },
  ...[1, 2, 3].map((n) => ({ label: "Food", group: "Quick" as Group, hotkey: `Alt + ${n}` })),
  { label: "Healing Mead", group: "Quick", ghost: "MeadHealthMinor", hotkey: "Alt + 4" },
  { label: "Stamina Mead", group: "Quick", ghost: "MeadStaminaMinor", hotkey: "Alt + 5" },
  { label: "Eitr Mead", group: "Quick", ghost: "MeadEitrMinor", hotkey: "Alt + 6" },
  ...[7, 8, 9].map((n) => ({ label: "Ammo", group: "Quick" as Group, hotkey: `Alt + ${n}` })),
  { label: "Hammer", group: "Tools" }, { label: "Cultivator", group: "Tools" }, { label: "Hoe", group: "Tools" }, { label: "Feaster", group: "Tools" },
  { label: "Scythe", group: "Tools" }, { label: "Knife", group: "Tools" }, { label: "Hook", group: "Tools" }, { label: "Pickaxe", group: "Tools" },
  { label: "Shovel", group: "Tools" },
  { label: "Rod", group: "Fishing", ghost: "FishingRod" }, { label: "Fishing Bait", group: "Fishing", ghost: "FishingBait" },
  ...[0, 1, 2].map(() => ({ label: "Coins", group: "Purse" as Group, ghost: "Coins" })),
  { label: "Axe", group: "Tools" }, { label: "Harpoon", group: "Tools" },
  ...BAITS.map((b) => ({ label: b, group: "Fishing" as Group, ghost: b })),
  ...BOMBS.map((b) => ({ label: b, group: "Bombs" as Group, ghost: b })),
  ...MEADS.map((m) => ({ label: m, group: "Meads" as Group, ghost: m })),
  { label: "Torch", group: "Right" },
  { label: "Circlet", group: "Circlet", ghost: "HelmetDverger" },
  ...([["Wood", 10], ["FineWood", 20], ["GreydwarfEye", 10], ["SurtlingCore", 2]] as const).map(([g, cap]) => ({ label: g, group: "Kit" as Group, ghost: g, cap })),
  { label: "Spirit Caller", group: "Summon", ghost: "StaffSpiritCaller" }, { label: "Dead Raiser", group: "Summon", ghost: "StaffSkeleton" },
  ...([["DeerHide", 10], ["Resin", 20], ["BronzeNails", 80], ["FineWood", 30]] as const).map(([g, cap]) => ({ label: g, group: "KarveKit" as Group, ghost: g, cap })),
];
const MEGAQOL_SLOTS = 79;
const SMALL = new Set<Group>(["Fishing", "Purse", "Bombs", "Meads", "Circlet", "Kit", "Summon", "KarveKit"]);
const RIGHT_ORDER = ["Main", "Off-hand", "Ranged", "Torch", "Swamp Key", "Sealbreak", "Intricate"];
const TOOL_ORDER = ["Hammer", "Cultivator", "Hoe", "Feaster", "Scythe", "Knife", "Hook", "Harpoon", "Axe", "Pickaxe", "Shovel"];

const Pad = 0.3, Header = 0.75, RowGap = 0.4, GroupGap = 0.25, Inner = 11, Sm = 0.75;
const FishingRowY = Pad + Header + 8 - 0.08 - Sm * 0.5;
const PreviewH = FishingRowY - (Sm * 0.5 + RowGap + 0.1 + Pad + Header);
const QuickRowY = Pad + Header + 8 + 0.2 + RowGap + 0.5;
const QuickLeft = Pad + (Inner - (9 + 2 * GroupGap)) * 0.5;
const MeadRowY = QuickRowY + (0.5 + 0.08 + 0.12 + RowGap + 0.04 + Sm * 0.5);
const PouchRowY = MeadRowY + (Sm * 0.5 + 0.08 + 0.12 + RowGap + 0.04 + Sm * 0.5);
const ToolRowY = PouchRowY + (Sm * 0.5 + 0.08 + 0.25 + 0.5);
const PanelW = Inner + 2 * Pad, PanelH = ToolRowY + 0.5 + Pad;
const KitLeft = Pad + Inner - 1.1 - 2 * Sm, KitRowY = Pad + Header + RowGap + 0.04 + Sm * 0.5;
const KarveRowY = KitRowY + (2 * Sm + RowGap + 0.2);
const FishingLeft = Pad + (Inner - 10 * Sm) * 0.5, MeadLeft = Pad + (Inner - 12 * Sm) * 0.5;
const PouchLeft = Pad + (Inner - 14 * Sm - GroupGap) * 0.5, PurseLeft = PouchLeft + 11 * Sm + GroupGap;

function centre(def: SlotDef, n: number): [number, number] {
  switch (def.group) {
    case "Left": return [Pad + 0.5, Pad + Header + n + 0.5];
    case "Right": return [Pad + Inner - 0.5, Pad + Header + RIGHT_ORDER.indexOf(def.label) + 0.5];
    case "Quick": return [QuickLeft + n + 0.5 + Math.floor(n / 3) * GroupGap, QuickRowY];
    case "Fishing": return [FishingLeft + (n + 0.5) * Sm, FishingRowY];
    case "Meads": return [MeadLeft + (n + 0.5) * Sm, MeadRowY];
    case "Bombs": return [PouchLeft + (n + 0.5) * Sm, PouchRowY];
    case "Purse": return [PurseLeft + (n + 0.5) * Sm, PouchRowY];
    case "Circlet": return [Pad + 1.1 + ((def.label === "Crown" ? 1 : 0) + 0.5) * Sm, Pad + Header + Sm * 0.5];
    case "Summon": return [Pad + 1.1 + (n + 0.5) * Sm, Pad + Header + Sm * 1.5];
    case "Kit": return [KitLeft + ((n % 2) + 0.5) * Sm, KitRowY + Math.floor(n / 2) * Sm];
    case "KarveKit": return [KitLeft + ((n % 2) + 0.5) * Sm, KarveRowY + Math.floor(n / 2) * Sm];
    default: return [Pad + TOOL_ORDER.indexOf(def.label) + 0.5, ToolRowY];
  }
}

/** Prefabs the character is wearing (the avatar picks out the armour it can draw). */
export function wornItems(c: CharacterData): string[] {
  return c.inventory.filter((i) => i.equipped && i.name).map((i) => i.name);
}

const TOOL_IDS: Record<string, (id: string) => boolean> = {
  Hammer: (id) => id === "Hammer", Cultivator: (id) => id === "Cultivator", Hoe: (id) => id === "Hoe", Feaster: (id) => id === "Feaster",
  Scythe: (id) => id === "Scythe", Knife: (id) => id === "KnifeButcher", Hook: (id) => id === "GrapplingHook",
  Pickaxe: (id) => id.startsWith("Pickaxe"), Shovel: (id) => id === "Shovel", Harpoon: (id) => id === "SpearChitin",
};
const NOT_MAIN = new Set(["Bow", "Staff", "Pickaxe", "Weapon", "Shield"]);

/** Would MegaQoL / MiniQoL's slot at `index` hold this prefab? Mirrors EquipSlots' Accepts rules. */
export function slotAccepts(index: number, prefab: string): boolean {
  const def = SLOTS[index];
  if (!def) return false;
  const it = itemMap.get(prefab);
  const t = it?.type ?? "", sc = it?.subcategory ?? "";
  if (def.ghost && def.group !== "Quick") return prefab === def.ghost;
  if (TOOL_IDS[def.label]) return TOOL_IDS[def.label](prefab);
  switch (def.label) {
    case "Head": return (t === "Armor" && sc === "Helmet" && prefab !== "HelmetDverger" && prefab !== "HelmetCrownofValheim") || (t === "Clothing" && /Hat|Crown/.test(sc));
    case "Chest": return (t === "Armor" && sc === "Chest") || (t === "Clothing" && sc === "Dress");
    case "Legs": return t === "Armor" && sc === "Legs";
    case "Back": return t === "Armor" && sc === "Cape";
    case "Utility": return sc === "Utility" && prefab !== "Wishbone" && prefab !== "Demister";
    case "Wishbone": return prefab === "Wishbone";
    case "Wisplight": return prefab === "Demister";
    case "Trinket": return sc === "Trinket";
    case "Main": return t === "Weapon" && !NOT_MAIN.has(sc) && prefab !== "SpearChitin";
    case "Off-hand": return sc === "Shield";
    case "Ranged": return sc === "Bow" || sc === "Staff";
    case "Swamp Key": return prefab === "CryptKey";
    case "Sealbreak": return prefab === "DvergrKey";
    case "Intricate": return prefab === "BloodGoldKey";
    case "Torch": return sc === "Torch" || prefab.startsWith("Torch");
    case "Food": return t === "Food";
    case "Ammo": return t === "Ammo" && !prefab.startsWith("FishingBait");
    case "Axe": return sc === "Axe";
    default: return def.ghost ? prefab.startsWith(def.ghost.replace(/Minor$/, "")) : false;
  }
}

/**
 * True when the save was written by MegaQoL / MiniQoL's equipment panel. Plenty of other mods also
 * store items from row 6 down (AzuExtendedPlayerInventory, bigger-bag configs), so it isn't enough
 * that the rows exist: most of what sits there has to fit the panel slot it's in.
 */
export function usesEquipPanel(c: CharacterData): boolean {
  const low = c.inventory.filter((i) => i.name && i.grid_y >= 6);
  if (low.length === 0) return false;
  const fit = low.filter((i) => slotAccepts((i.grid_y - 6) * 8 + i.grid_x, i.name)).length;
  return fit / low.length >= 0.7;
}

export function EquipPanel({ character, s = 48, onItemClick }: { character: CharacterData; s?: number; onItemClick: (id: string) => void }) {
  const [hover, setHover] = useState<{ item: InventoryItem; x: number; y: number } | null>(null);
  const bySlot = useMemo(() => {
    const m = new Map<number, InventoryItem>();
    for (const it of character.inventory) if (it.name && it.grid_y >= 6) m.set((it.grid_y - 6) * 8 + it.grid_x, it);
    return m;
  }, [character]);
  const hasKarve = [...bySlot.keys()].some((k) => k >= MEGAQOL_SLOTS);
  const px = (u: number) => Math.round(u * s * 10) / 10;

  const cells = useMemo(() => {
    const counters = new Map<Group, number>();
    return SLOTS.map((def, index) => {
      const n = counters.get(def.group) ?? 0;
      counters.set(def.group, n + 1);
      return { def, index, at: centre(def, n) };
    }).filter((c) => c.index < MEGAQOL_SLOTS || hasKarve);
  }, [hasKarve]);

  const box = (caption: string, left: number, rowY: number, n: number, size = 1, rows = 1) => ({
    caption, x: px(left - 0.08), y: px(rowY - (size * 0.5 + RowGap + 0.04)), w: px(n * size + 0.16), h: px(RowGap + rows * size + 0.12),
  });
  const boxes = [
    box("Food", QuickLeft, QuickRowY, 3), box("Mead", QuickLeft + 3 + GroupGap, QuickRowY, 3), box("Ammo", QuickLeft + 2 * (3 + GroupGap), QuickRowY, 3),
    box("Fishing", FishingLeft, FishingRowY, 10, Sm), box("Mead pouch", MeadLeft, MeadRowY, 12, Sm),
    box("Bombs", PouchLeft, PouchRowY, 11, Sm), box("Purse", PurseLeft, PouchRowY, 3, Sm), box("Portal kit", KitLeft, KitRowY, 2, Sm, 2),
    ...(hasKarve ? [box("Karve kit", KitLeft, KarveRowY, 2, Sm, 2)] : []),
  ];

  return (
    <div
      className="relative font-averia text-white rounded-lg"
      style={{
        width: px(PanelW), height: px(PanelH),
        background: "linear-gradient(180deg, rgba(43,32,21,.96), rgba(28,21,14,.96))",
        border: "2px solid #5a4630", boxShadow: "inset 0 0 0 1px rgba(0,0,0,.6), 0 12px 30px rgba(0,0,0,.45)",
      }}
      onMouseLeave={() => setHover(null)}
    >
      <div className="absolute flex items-center justify-center font-bold text-[#ffd973]"
        style={{ left: px(Pad + 1), top: px(Pad), width: px(Inner - 2), height: px(Header), fontSize: Math.round(s * 0.34) }}>
        {character.name}
      </div>

      <div className="absolute flex items-end justify-center" style={{ left: px(Pad + 1.15), top: px(Pad + Header), width: px(Inner - 2.3), height: px(PreviewH) }}>
        <PlayerAvatar
          model={character.model} hair={character.hair} beard={character.beard}
          skinColor={character.skin_color} hairColor={character.hair_color}
          framing="full" className="w-full h-full" equipment={wornItems(character)}
          label={`${character.name} in their equipped gear, drawn from the game's own models`}
        />
      </div>

      {boxes.map((b) => (
        <div key={b.caption} className="absolute pointer-events-none"
          style={{ left: b.x, top: b.y, width: b.w, height: b.h, border: "1px solid rgba(255,217,115,.28)", background: "rgba(0,0,0,.06)" }}>
          <div className="flex items-end justify-center text-[#ffd973] whitespace-nowrap leading-none" style={{ height: px(RowGap), fontSize: Math.max(10, s * 0.22) }}>
            {b.caption}
          </div>
        </div>
      ))}

      {cells.map(({ def, index, at }) => {
        const small = SMALL.has(def.group);
        const size = (small ? Sm : 1) * s * 0.92;
        const it = bySlot.get(index);
        const item = it ? itemMap.get(it.name) : undefined;
        const label = small ? "" : def.hotkey ?? def.label;
        const lfs = label ? Math.max(6.5, Math.min(s * 0.18, (size - 14) / (label.length * 0.52))) : 8;
        const maxStack = item?.stack ?? 1;
        const amount = it ? (def.cap ? `${it.stack}/${def.cap}` : maxStack > 1 ? `${it.stack}/${maxStack}` : "") : "";
        const iconId = it?.name ?? def.ghost;
        return (
          <button
            key={index}
            type="button"
            aria-label={it ? `${def.hotkey ? def.label : def.label}: ${item?.name ?? it.name}` : `${def.label}: empty`}
            onClick={() => it && onItemClick(it.name)}
            onMouseEnter={(e) => {
              if (!it) return setHover(null);
              const host = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
              const r = e.currentTarget.getBoundingClientRect();
              setHover({ item: it, x: r.left - host.left, y: r.top - host.top + r.height });
            }}
            className="absolute p-0 rounded-[4px] transition-[filter] hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffd973]"
            style={{
              left: px(at[0]) - size / 2, top: px(at[1]) - size / 2, width: size, height: size,
              background: it?.equipped ? "rgba(70,120,190,.42)" : "rgba(0,0,0,.42)",
              border: `1px solid ${it ? "rgba(255,255,255,.14)" : "rgba(255,255,255,.07)"}`,
              boxShadow: "inset 0 0 0 1px rgba(0,0,0,.5)", cursor: it ? "pointer" : "default",
            }}
          >
            {iconId && (
              <img src={`/icons/${iconId}.png`} alt="" draggable={false} loading="lazy"
                className="absolute object-contain" style={{ left: "12%", top: "12%", width: "76%", height: "76%", opacity: it ? 1 : 0.3 }}
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
            )}
            {label && (
              <span className="absolute left-1 top-0.5 right-3 text-left leading-[1.1] whitespace-nowrap overflow-hidden text-[#99d1ff]" style={{ fontSize: lfs }}>{label}</span>
            )}
            {it && it.quality > 1 && (
              <span className="absolute right-[3px] top-0.5 font-bold leading-[1.1] text-[#ffb43a]" style={{ fontSize: Math.max(8, s * 0.18) }}>{it.quality}</span>
            )}
            {amount && (
              <span className="absolute inset-x-0 bottom-0.5 text-center leading-none text-white [text-shadow:0_1px_2px_#000,0_0_2px_#000]" style={{ fontSize: Math.max(8, s * (small ? 0.17 : 0.2)) }}>{amount}</span>
            )}
          </button>
        );
      })}

      {hover && <ItemHoverCard item={hover.item} style={{ left: Math.min(hover.x, px(PanelW) - 260), top: hover.y + 6 }} />}
    </div>
  );
}
