import type { CSSProperties } from "react";
import type { InventoryItem } from "../../lib/tauri-api";
import { itemMap } from "../../data/valheim-items";

/** The in-game style tooltip for one carried item: name, quality, stats, durability, crafter. */
export function ItemHoverCard({ item, style }: { item: InventoryItem; style?: CSSProperties }) {
  const v = itemMap.get(item.name);
  const stats = (v?.stats ?? []).filter((s) => !/^max quality$/i.test(s.label) && !/types$/i.test(s.label)).slice(0, 6);
  return (
    <div
      role="tooltip"
      className="absolute z-30 w-[250px] pointer-events-none rounded-lg px-3.5 py-3 font-averia text-[12px] text-[#e8e2d6]"
      style={{ background: "rgba(12,10,8,.96)", border: "1px solid #5a4630", boxShadow: "0 10px 24px rgba(0,0,0,.6)", ...style }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-bold text-[15px] text-[#ffd973] leading-tight">{v?.name ?? item.name}</span>
        {item.quality > 1 && <span className="font-bold text-[#ffb43a]">★{item.quality}</span>}
      </div>
      {v?.description && <div className="mt-1.5 mb-2 italic text-[#b9b0a0] leading-snug line-clamp-3">{v.description}</div>}
      <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
        {stats.map((s) => (
          <span key={s.label} className="contents"><span>{s.label}</span><span className="text-white text-right">{s.value}</span></span>
        ))}
        {item.stack > 1 && (<><span>Stack</span><span className="text-white text-right">{item.stack}</span></>)}
        {item.durability > 0 && (<><span>Durability</span><span className="text-[#6bd56b] text-right">{Math.round(item.durability)}</span></>)}
      </div>
      {(item.crafter_name || item.world_level > 0 || item.cheated) && (
        <div className="mt-2 pt-2 border-t border-[rgba(255,217,115,.2)] text-[#b9b0a0] space-y-0.5">
          {item.crafter_name && <div>Crafted by {item.crafter_name}</div>}
          {item.world_level > 0 && <div>World level {item.world_level}</div>}
          {item.cheated && <div className="text-red-400">Flagged as cheated</div>}
        </div>
      )}
    </div>
  );
}
