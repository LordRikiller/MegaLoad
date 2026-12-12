import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import type { StatBlock } from "../../lib/tauri-api";
import { achievementIcon, evaluateAchievements, type AchievementDef, type AchievementProgress } from "../../lib/playerStats";
import { cn } from "../../lib/utils";

export function useAchievementProgress(defs: AchievementDef[], block: StatBlock) {
  return useMemo(() => {
    const list = evaluateAchievements(defs, block);
    const sorted = [...list].sort((a, b) => Number(b.earned) - Number(a.earned) || b.progress - a.progress || a.def.name.localeCompare(b.def.name));
    return { list: sorted, earned: list.filter((a) => a.earned).length, total: list.length };
  }, [defs, block]);
}

function Row({ a, compact = false }: { a: AchievementProgress; compact?: boolean }) {
  const hidden = a.def.secret && !a.earned;
  const near = !a.earned && a.progress >= 0.9;
  return (
    <div className={cn("flex gap-3 items-center rounded-xl border bg-zinc-950/50", compact ? "p-2.5" : "p-3.5")}
      style={{ borderColor: a.earned ? "rgba(74,222,128,.35)" : near ? "rgba(192,138,38,.5)" : "rgba(56,66,90,.6)", background: a.earned ? "rgba(74,222,128,.05)" : undefined }}>
      <img src={achievementIcon(a.def, a.earned)} alt="" className={cn("rounded-lg object-cover flex-none", compact ? "w-10 h-10" : "w-12 h-12", !a.earned && "opacity-80")} />
      <div className="flex-1 min-w-0">
        <div className="flex gap-2 items-baseline">
          <span className="text-[13px] font-semibold truncate">{hidden ? "Secret achievement" : a.def.name}</span>
          <span className="ml-auto flex-none text-[11px] font-medium" style={{ color: a.earned ? "#4ade80" : near ? "#dfb860" : "#a4afc4" }}>
            {a.earned ? "✓ Earned" : hidden ? "" : a.label}
          </span>
        </div>
        {!compact && <div className="text-xs text-zinc-300 mt-0.5 truncate">{hidden ? "Keep playing to discover this one." : a.def.desc}</div>}
        <div className="mt-2 h-1.5 rounded-full overflow-hidden bg-[rgba(212,160,58,.18)]">
          <div className="h-full rounded-full" style={{ width: `${(hidden ? 0 : a.progress) * 100}%`, background: a.earned ? "#4ade80" : "#d4a03a" }} />
        </div>
      </div>
    </div>
  );
}

export function AchievementsTab({ defs, block, onOpenAll }: { defs: AchievementDef[]; block: StatBlock; onOpenAll: () => void }) {
  const { list, earned, total } = useAchievementProgress(defs, block);
  return (
    <section className="glass rounded-xl p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider mb-3 flex text-brand-300">
        {earned} of {total} earned · closest first
        <button type="button" onClick={onOpenAll} className="ml-auto normal-case tracking-normal text-brand-300 hover:text-brand-200">Open the full list →</button>
      </h3>
      <div className="grid grid-cols-2 gap-2.5">
        {list.slice(0, 10).map((a) => <Row key={a.def.id} a={a} compact />)}
      </div>
    </section>
  );
}

const FILTERS = [["all", "All"], ["earned", "Earned"], ["progress", "In progress"], ["locked", "Not started"]] as const;

export function AchievementsModal({ name, defs, block, blockLabel, onClose }: {
  name: string; defs: AchievementDef[]; block: StatBlock; blockLabel: string; onClose: () => void;
}) {
  const { list, earned, total } = useAchievementProgress(defs, block);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const shown = list.filter((a) => filter === "all" || (filter === "earned" ? a.earned : filter === "progress" ? !a.earned && a.progress > 0 : !a.earned && a.progress === 0));
  const pct = total ? earned / total : 0;
  const counts = { all: total, earned, progress: list.filter((a) => !a.earned && a.progress > 0).length, locked: list.filter((a) => !a.earned && a.progress === 0).length };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(5,8,15,.72)] p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="ach-title" className="w-full max-w-[1040px] max-h-[88vh] flex flex-col rounded-[18px] border border-zinc-700 bg-[#0f1524] shadow-2xl overflow-hidden">
        <div className="px-7 pt-6 pb-4 border-b border-zinc-800 flex gap-6 items-center">
          <svg width="72" height="72" viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="15" fill="none" stroke="#1e2740" strokeWidth="4" />
            <circle cx="18" cy="18" r="15" fill="none" stroke="#d4a03a" strokeWidth="4" strokeDasharray={`${pct * 94.25} 94.25`} transform="rotate(-90 18 18)" strokeLinecap="round" />
            <text x="18" y="21" textAnchor="middle" fontSize="9" fontWeight="700" fill="#dfb860">{Math.round(pct * 100)}%</text>
          </svg>
          <div className="flex-1 min-w-0">
            <h2 id="ach-title" className="font-norse font-bold text-[32px] leading-none">Achievements · {name}</h2>
            <p className="mt-2 text-[13px] text-zinc-300">
              {earned} of {total} met in the {blockLabel} stats. Progress is read from the character file; the unlocks themselves live on Steam.
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="w-11 h-11 rounded-[10px] border border-zinc-700 text-zinc-400 hover:text-zinc-100 flex items-center justify-center">
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>
        <div className="px-7 py-3 border-b border-zinc-800/60">
          <div role="tablist" aria-label="Filter" className="inline-flex gap-0.5 bg-zinc-900 rounded-[10px] p-[3px]">
            {FILTERS.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={filter === id} type="button" onClick={() => setFilter(id)}
                className={cn("px-3.5 py-2.5 rounded-lg text-xs font-semibold", filter === id ? "bg-zinc-800 text-brand-300" : "text-zinc-400 hover:text-zinc-200")}>
                {label} {counts[id]}
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-7 py-5">
          <div className="grid grid-cols-2 gap-2.5">
            {shown.map((a) => <Row key={a.def.id} a={a} />)}
          </div>
        </div>
      </div>
    </div>
  );
}
