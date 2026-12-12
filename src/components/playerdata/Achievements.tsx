import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Skull, X } from "lucide-react";
import type { StatBlock } from "../../lib/tauri-api";
import {
  achievementIcon, achievementRequirements, evaluateAchievements,
  type AchievementDef, type AchievementProgress, type EnemyInfo, type Requirement,
} from "../../lib/playerStats";
import { cn } from "../../lib/utils";

export function useAchievementProgress(defs: AchievementDef[], block: StatBlock) {
  return useMemo(() => {
    const list = evaluateAchievements(defs, block);
    const byId = new Map(list.map((a) => [a.def.id, a]));
    const sorted = [...list].sort((a, b) => Number(b.earned) - Number(a.earned) || b.progress - a.progress || a.def.name.localeCompare(b.def.name));
    return { list: sorted, byId, earned: list.filter((a) => a.earned).length, total: list.length };
  }, [defs, block]);
}

const fmt = (n: number) => (n >= 1000 ? Math.round(n).toLocaleString() : Number.isInteger(n) ? String(n) : n.toFixed(1));

function Chip({ r }: { r: Requirement }) {
  return (
    <div title={r.name} className={cn("flex items-center gap-2 rounded-lg border px-2 py-1.5 min-w-0",
      r.met ? "border-green-400/30 bg-green-400/[.06]" : "border-zinc-700/70 bg-zinc-950/40")}>
      {r.icon ? (
        <img src={r.icon} alt="" loading="lazy" className="w-7 h-7 object-contain flex-none" style={r.met ? undefined : { filter: "grayscale(1)", opacity: 0.45 }}
          onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = "hidden"; }} />
      ) : (
        // Creatures with no trophy in the game (Aspects, calves, Bats...) get a neutral glyph, not a gap.
        <span className="w-7 h-7 flex-none flex items-center justify-center">
          {r.key.startsWith("$") && !r.key.startsWith("$item_") && !r.key.startsWith("$piece_build") ? <Skull className={cn("w-4 h-4", r.met ? "text-zinc-300" : "text-zinc-600")} /> : null}
        </span>
      )}
      <span className={cn("text-xs truncate", r.met ? "text-zinc-100" : "text-zinc-400")}>{r.name}</span>
      <span className="ml-auto flex-none text-[11px]">
        {r.met ? <Check className="w-3.5 h-3.5 text-green-400" aria-label="done" />
          : r.need > 1 ? <span className="text-zinc-500">{fmt(r.have)}/{fmt(r.need)}</span> : null}
      </span>
    </div>
  );
}

function Checklist({ reqs }: { reqs: Requirement[] }) {
  const missing = reqs.filter((r) => !r.met);
  const done = reqs.filter((r) => r.met);
  return (
    <div className="mt-3 pt-3 border-t border-zinc-800 space-y-3">
      {[["Still missing", missing], ["Done", done]].map(([title, list]) => (list as Requirement[]).length > 0 && (
        <div key={title as string}>
          <div className="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: title === "Done" ? "#4ade80" : "#dfb860" }}>
            {title as string} · {(list as Requirement[]).length}
          </div>
          <div className="grid gap-1.5 max-h-[260px] overflow-y-auto pr-1" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))" }}>
            {(list as Requirement[]).map((r) => <Chip key={r.key} r={r} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

function Row({ a, reqs, compact = false, open, onToggle }: {
  a: AchievementProgress; reqs: Requirement[]; compact?: boolean; open: boolean; onToggle: () => void;
}) {
  const hidden = a.def.secret && !a.earned;
  const near = !a.earned && a.progress >= 0.9;
  const expandable = !hidden && reqs.length > 1;
  const body = (
    <>
      <img src={achievementIcon(a.def, a.earned)} alt="" className={cn("rounded-lg object-cover flex-none", compact ? "w-10 h-10" : "w-12 h-12", !a.earned && "opacity-80")} />
      <div className="flex-1 min-w-0">
        <div className="flex gap-2 items-baseline">
          <span className="text-[13px] font-semibold truncate">{hidden ? "Secret achievement" : a.def.name}</span>
          <span className="ml-auto flex-none text-[11px] font-medium" style={{ color: a.earned ? "#4ade80" : near ? "#dfb860" : "#a4afc4" }}>
            {a.earned ? "✓ Earned" : hidden ? "" : a.label}
          </span>
          {expandable && <ChevronDown className={cn("w-3.5 h-3.5 flex-none self-center text-zinc-500 transition-transform", open && "rotate-180")} />}
        </div>
        {!compact && <div className="text-xs text-zinc-300 mt-0.5 truncate">{hidden ? "Keep playing to discover this one." : a.def.desc}</div>}
        <div className="mt-2 h-1.5 rounded-full overflow-hidden bg-[rgba(212,160,58,.18)]">
          <div className="h-full rounded-full" style={{ width: `${(hidden ? 0 : a.progress) * 100}%`, background: a.earned ? "#4ade80" : "#d4a03a" }} />
        </div>
      </div>
    </>
  );
  return (
    <div className={cn("rounded-xl border bg-zinc-950/50", compact ? "p-2.5" : "p-3.5", open && "col-span-2")}
      style={{ borderColor: a.earned ? "rgba(74,222,128,.35)" : near ? "rgba(192,138,38,.5)" : "rgba(56,66,90,.6)", background: a.earned ? "rgba(74,222,128,.05)" : undefined }}>
      {expandable ? (
        <button type="button" onClick={onToggle} aria-expanded={open} title={open ? "Hide the checklist" : "Show what's done and what's missing"}
          className="w-full flex gap-3 items-center text-left">{body}</button>
      ) : (
        <div className="flex gap-3 items-center">{body}</div>
      )}
      {open && expandable && <Checklist reqs={reqs} />}
    </div>
  );
}

function List({ items, byId, defsBlock, enemies, compact }: {
  items: AchievementProgress[]; byId: Map<string, AchievementProgress>; defsBlock: StatBlock; enemies: Record<string, EnemyInfo>; compact?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {items.map((a) => (
        <Row key={a.def.id} a={a} compact={compact} open={open === a.def.id}
          onToggle={() => setOpen((o) => (o === a.def.id ? null : a.def.id))}
          reqs={achievementRequirements(a.def, defsBlock, enemies, byId)} />
      ))}
    </div>
  );
}

export function AchievementsTab({ defs, block, enemies, onOpenAll }: {
  defs: AchievementDef[]; block: StatBlock; enemies: Record<string, EnemyInfo>; onOpenAll: () => void;
}) {
  const { list, byId, earned, total } = useAchievementProgress(defs, block);
  return (
    <section className="glass rounded-xl p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider mb-3 flex text-brand-300">
        {earned} of {total} earned · closest first
        <button type="button" onClick={onOpenAll} className="ml-auto normal-case tracking-normal text-brand-300 hover:text-brand-200">Open the full list →</button>
      </h3>
      <List items={list.slice(0, 10)} byId={byId} defsBlock={block} enemies={enemies} compact />
    </section>
  );
}

const FILTERS = [["all", "All"], ["earned", "Earned"], ["progress", "In progress"], ["locked", "Not started"]] as const;

export function AchievementsModal({ name, defs, block, blockLabel, enemies, onClose }: {
  name: string; defs: AchievementDef[]; block: StatBlock; blockLabel: string; enemies: Record<string, EnemyInfo>; onClose: () => void;
}) {
  const { list, byId, earned, total } = useAchievementProgress(defs, block);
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
              {earned} of {total} met in the {blockLabel} stats. Click one with a checklist to see what's done and what's still missing.
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="w-11 h-11 rounded-[10px] border border-zinc-700 text-zinc-400 hover:text-zinc-100 flex items-center justify-center">
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>
        <div className="px-7 py-3 border-b border-zinc-800/60 flex items-center gap-4">
          <div role="tablist" aria-label="Filter" className="inline-flex gap-0.5 bg-zinc-900 rounded-[10px] p-[3px]">
            {FILTERS.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={filter === id} type="button" onClick={() => setFilter(id)}
                className={cn("px-3.5 py-2.5 rounded-lg text-xs font-semibold", filter === id ? "bg-zinc-800 text-brand-300" : "text-zinc-400 hover:text-zinc-200")}>
                {label} {counts[id]}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-zinc-500">Progress is read from the character file; the unlocks themselves live on Steam.</span>
        </div>
        <div className="flex-1 overflow-y-auto px-7 py-5">
          <List items={shown} byId={byId} defsBlock={block} enemies={enemies} />
        </div>
      </div>
    </div>
  );
}
