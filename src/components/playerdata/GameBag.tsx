import { useMemo, useState } from "react";
import type { CharacterData, InventoryItem } from "../../lib/tauri-api";
import { itemMap } from "../../data/valheim-items";
import { ItemHoverCard } from "./ItemHoverCard";

/**
 * The bag as the game draws it. With an equipment panel only rows 0..5 are the bag (the panel's
 * slot cells live from row 6 down); without one every row is shown, as before.
 */
export function GameBag({ character, panelMode, onItemClick }: { character: CharacterData; panelMode: boolean; onItemClick: (id: string) => void }) {
  const [hover, setHover] = useState<{ item: InventoryItem; x: number; y: number } | null>(null);
  const { grid, rows } = useMemo(() => {
    const items = character.inventory.filter((i) => i.name && (!panelMode || i.grid_y < 6));
    const maxRow = Math.max(3, ...items.map((i) => i.grid_y));
    const g = new Map<string, InventoryItem>();
    for (const i of items) g.set(`${i.grid_x},${i.grid_y}`, i);
    return { grid: g, rows: maxRow + 1 };
  }, [character, panelMode]);
  const { armour, weight, capacity } = useMemo(() => carryStats(character), [character]);
  const used = grid.size;

  return (
    <section aria-label="Bag" className="relative font-averia rounded-lg px-3.5 pt-2.5 pb-3"
      style={{ background: "linear-gradient(180deg, rgba(43,32,21,.96), rgba(28,21,14,.96))", border: "2px solid #5a4630", boxShadow: "inset 0 0 0 1px rgba(0,0,0,.6)" }}
      onMouseLeave={() => setHover(null)}>
      <div className="text-center font-bold text-[16px] text-[#ffd973] mb-2">Inventory</div>
      <div className="grid justify-center gap-1" style={{ gridTemplateColumns: "repeat(8, 44px)" }}>
        {Array.from({ length: rows * 8 }, (_, k) => {
          const x = k % 8, y = Math.floor(k / 8);
          const it = grid.get(`${x},${y}`);
          const v = it ? itemMap.get(it.name) : undefined;
          return (
            <button key={k} type="button" aria-label={it ? (v?.name ?? it.name) : "Empty"}
              onClick={() => it && onItemClick(it.name)}
              onMouseEnter={(e) => {
                if (!it) return setHover(null);
                const host = (e.currentTarget.closest("section") as HTMLElement).getBoundingClientRect();
                const r = e.currentTarget.getBoundingClientRect();
                setHover({ item: it, x: r.left - host.left, y: r.top - host.top + r.height });
              }}
              className="relative w-11 h-11 p-0 rounded-[4px] hover:brightness-125"
              style={{ background: it?.equipped ? "rgba(70,120,190,.42)" : "rgba(0,0,0,.42)", border: "1px solid rgba(255,255,255,.08)", boxShadow: "inset 0 0 0 1px rgba(0,0,0,.5)", cursor: it ? "pointer" : "default" }}>
              {it && <img src={`/icons/${it.name}.png`} alt="" loading="lazy" draggable={false} className="absolute object-contain" style={{ left: "12%", top: "12%", width: "76%", height: "76%" }}
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = "hidden"; }} />}
              {y === 0 && <span className="absolute left-[3px] top-px text-[9px] text-[#99d1ff]">{x + 1}</span>}
              {it && it.quality > 1 && <span className="absolute right-[3px] top-px text-[9px] font-bold text-[#ffb43a]">{it.quality}</span>}
              {it && (v?.stack ?? 1) > 1 && <span className="absolute inset-x-0 bottom-px text-center text-[9px] text-white [text-shadow:0_1px_2px_#000]">{it.stack}/{v?.stack}</span>}
            </button>
          );
        })}
      </div>
      <div className="flex justify-between mt-2.5 text-[13px] text-[#ffd973]">
        <span title={`${used} of ${rows * 8} bag slots used`}>Armour {armour}</span>
        <span>Weight {weight} / {capacity}</span>
      </div>
      {hover && <ItemHoverCard item={hover.item} style={{ left: Math.min(hover.x, 130), top: hover.y + 6 }} />}
    </section>
  );
}

/** Armour from worn pieces ("12 (+2/lvl)" at the item's quality) and carried weight vs capacity. */
export function carryStats(c: CharacterData): { armour: number; weight: number; capacity: number } {
  let armour = 0, weight = 0, belt = false;
  for (const it of c.inventory) {
    const v = itemMap.get(it.name);
    if (!v) continue;
    weight += (v.weight ?? 0) * Math.max(1, it.stack);
    if (it.name === "BeltStrength" && it.equipped) belt = true;
    if (it.equipped && v.type === "Armor") {
      const a = v.stats?.find((st) => st.label === "Armor")?.value ?? "";
      const m = a.match(/^(\d+(?:\.\d+)?)(?:\s*\(\+(\d+(?:\.\d+)?)\/lvl\))?/);
      if (m) armour += parseFloat(m[1]) + (m[2] ? parseFloat(m[2]) * Math.max(0, it.quality - 1) : 0);
    }
  }
  return { armour: Math.round(armour), weight: Math.round(weight), capacity: 300 + (belt ? 150 : 0) };
}
