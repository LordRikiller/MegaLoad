import { useMemo } from "react";
import type { StatBlock } from "../../lib/tauri-api";
import {
  achievementIcon, blockHasData, evaluateAchievements, stat, STAT, topKills, topTokens,
  type AchievementDef, type EnemyInfo,
 buildPiecesOnly } from "../../lib/playerStats";

const fmt = (n: number) => Math.round(n).toLocaleString();
const km = (m: number) => {
  const k = m / 1000;
  return k >= 100 ? Math.round(k).toLocaleString() : k >= 10 ? k.toFixed(1) : k.toFixed(2);
};
/** Validated with the dataviz palette script against the dark panel surface (all checks pass). */
const DIST_COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05"];
const DIST_TEXT = ["#fff", "#fff", "#0a0f1a", "#0a0f1a"];

export function SagaTab({ block, blockLabel, defs, enemies, onItemClick }: {
  block: StatBlock; blockLabel: string; defs: AchievementDef[]; enemies: Record<string, EnemyInfo>; onItemClick: (id: string) => void;
}) {
  const data = useMemo(() => {
    const total = stat(block, STAT.DistanceTraveled);
    const parts = [
      { name: "Walking", v: stat(block, STAT.DistanceWalk) }, { name: "Running", v: stat(block, STAT.DistanceRun) },
      { name: "Airborne", v: stat(block, STAT.DistanceAir) }, { name: "Sailing", v: stat(block, STAT.DistanceSail) },
    ];
    const sum = parts.reduce((s, p) => s + p.v, 0) || 1;
    const kills = topKills(block, enemies, 6);
    const kinds = Object.values(block.kills).filter((v) => v > 0).length;
    const singles = defs.filter((d) => d.stats.length === 1 && !d.secret && !d.enemies.length && !d.others.length);
    // Closest unfinished first; fill with earned ones rather than showing untouched 0 / 1s.
    const evals = evaluateAchievements(singles, block);
    const going = evals.filter((a) => !a.earned && a.progress > 0).sort((a, b) => b.progress - a.progress);
    const done = evals.filter((a) => a.earned);
    const feats = [...going, ...done].slice(0, 4);
    return {
      total, parts: parts.map((p, i) => ({ ...p, share: p.v / sum, color: DIST_COLORS[i], text: DIST_TEXT[i] })),
      kills, kinds, feats,
      gathered: topTokens(block.pickables, enemies, 6),
      // Real build pieces only: no levelled ground, raised earth, paths or replanting.
      built: topTokens(buildPiecesOnly(block.pieces_placed), enemies, 6),
      piecesTotal: Object.values(buildPiecesOnly(block.pieces_placed)).reduce((s, v) => s + v, 0),
    };
  }, [block, defs, enemies]);

  if (!blockHasData(block)) {
    return (
      <section className="glass rounded-xl p-6 text-sm text-zinc-400">
        This character has no stats recorded in the <b className="text-zinc-200">{blockLabel}</b> block. Valheim keeps a separate
        tally per difficulty; switch to Lifetime to see everything.
      </section>
    );
  }

  const podium = [data.kills[1], data.kills[0], data.kills[2]].filter(Boolean);
  return (
    <div className="flex flex-col gap-3.5">
      <section className="glass rounded-xl p-4">
        <div className="flex items-baseline gap-3 flex-wrap">
          <span className="text-[56px] font-extrabold leading-none tracking-tight text-zinc-50">
            {km(data.total)}<span className="text-2xl font-bold text-zinc-300"> km</span>
          </span>
          <span className="text-[13px] text-zinc-300">
            travelled · {fmt(stat(block, STAT.Jumps))} jumps · {fmt(stat(block, STAT.PortalDungeonIn))} dungeons entered
          </span>
        </div>
        <div role="img" aria-label={`Distance split: ${data.parts.map((p) => `${p.name} ${km(p.v)} km`).join(", ")}`} className="flex gap-0.5 h-7 mt-3.5">
          {data.parts.filter((p) => p.v > 0).map((p) => (
            <div key={p.name} title={`${p.name}: ${km(p.v)} km`} className="h-7 rounded flex items-center pl-2 text-xs font-bold overflow-hidden whitespace-nowrap min-w-0"
              style={{ flex: `${Math.max(p.share * 1000, 0.5)} 1 0`, background: p.color, color: p.text }}>
              {p.share > 0.12 ? `${km(p.v)} km` : ""}
            </div>
          ))}
        </div>
        <div className="flex gap-4 mt-2.5 flex-wrap text-xs text-zinc-300">
          {data.parts.map((p) => (
            <span key={p.name} className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: p.color }} />{p.name}
              {p.share <= 0.12 && <span className="text-zinc-500">{km(p.v)} km</span>}
            </span>
          ))}
        </div>
      </section>

      {data.kills.length > 0 && (
        <section className="glass rounded-xl p-4">
          <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 flex">
            Most slain <span className="ml-auto normal-case tracking-normal font-medium">{fmt(Object.values(block.kills).reduce((s, v) => s + v, 0))} kills · {data.kinds} kinds</span>
          </h3>
          <div className="grid grid-cols-3 gap-2.5 items-end">
            {podium.map((k) => {
              const first = k === data.kills[0];
              const rank = data.kills.indexOf(k) + 1;
              return (
                <button key={k.token} type="button" onClick={() => k.itemId && onItemClick(k.itemId)}
                  className="relative rounded-2xl px-2.5 pb-3 flex flex-col items-center gap-1 border text-left"
                  style={{
                    paddingTop: first ? 18 : 12,
                    borderColor: first ? "rgba(192,138,38,.55)" : "rgba(56,66,90,.6)",
                    background: first ? "linear-gradient(180deg, rgba(192,138,38,.16), rgba(10,15,26,.5))" : "rgba(10,15,26,.5)",
                  }}>
                  <span className="absolute left-2.5 top-2 font-norse font-bold text-[22px]" style={{ color: first ? "#dfb860" : "#a4afc4" }}>{rank}</span>
                  {k.icon ? <img src={k.icon} alt="" className="object-contain [filter:drop-shadow(0_6px_10px_rgba(0,0,0,.55))]" style={{ width: first ? 84 : 62, height: first ? 84 : 62 }} />
                    : <div style={{ width: first ? 84 : 62, height: first ? 84 : 62 }} />}
                  <div className="text-[26px] font-extrabold leading-none">{fmt(k.count)}</div>
                  <div className="text-xs text-zinc-300">{k.name}</div>
                </button>
              );
            })}
          </div>
          {data.kills.length > 3 && (
            <div className="flex gap-2 mt-2.5 flex-wrap">
              {data.kills.slice(3).map((k, i) => (
                <span key={k.token} className="flex items-center gap-2 py-1 pl-1 pr-3 rounded-full bg-zinc-950/60 border border-zinc-700 text-xs">
                  {k.icon ? <img src={k.icon} alt="" className="w-[26px] h-[26px] object-contain" /> : <span className="w-[26px]" />}
                  <span className="text-zinc-500">{i + 4}</span>{k.name}<b>{fmt(k.count)}</b>
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {data.feats.length > 0 && (
        <section className="glass rounded-xl p-4">
          <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3">Feats <span className="normal-case tracking-normal font-normal">· each one feeds an achievement</span></h3>
          <div className="grid grid-cols-2 gap-2.5">
            {data.feats.map((f) => {
              const near = !f.earned && f.progress >= 0.9;
              const [cur, of] = f.label.split(" / ");
              return (
                <div key={f.def.id} className="rounded-xl bg-zinc-950/55 border px-3.5 py-3"
                  style={{ borderColor: f.earned ? "rgba(74,222,128,.35)" : near ? "rgba(192,138,38,.5)" : "rgba(56,66,90,.6)" }}>
                  <div className="flex items-center gap-2">
                    <img src={achievementIcon(f.def, f.earned)} alt="" className="w-8 h-8 rounded-md object-cover" />
                    <span className="text-[28px] font-extrabold leading-none">{cur}</span>
                    {of && <span className="text-[13px] text-zinc-400">/ {of}</span>}
                    <span className="ml-auto text-[11px] font-semibold" style={{ color: f.earned ? "#4ade80" : "#dfb860" }}>{f.earned ? "✓ Earned" : near ? "Almost" : ""}</span>
                  </div>
                  <div className="text-xs text-zinc-200 mt-1.5 mb-2">{f.def.desc}</div>
                  <div className="h-2 rounded-full overflow-hidden bg-[rgba(212,160,58,.18)]">
                    <div className="h-full rounded-full" style={{ width: `${f.progress * 100}%`, background: f.earned ? "#4ade80" : "#d4a03a" }} />
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1.5">{f.def.name}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3.5">
        {[{ title: "Gathered", total: "most picked", items: data.gathered }, { title: "Built most", total: `${fmt(data.piecesTotal)} pieces`, items: data.built }].map((g) => (
          <section key={g.title} className="glass rounded-xl p-4 min-w-0">
            <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 flex">{g.title}<span className="ml-auto normal-case tracking-normal font-medium">{g.total}</span></h3>
            {g.items.length === 0 ? <p className="text-xs text-zinc-500">Nothing recorded yet.</p> : (
              <div className="grid grid-cols-3 gap-2">
                {g.items.map((i) => (
                  <button key={i.token} type="button" title={i.name} onClick={() => i.itemId && onItemClick(i.itemId)}
                    className="rounded-xl bg-zinc-950/55 border border-zinc-700/60 p-2.5 flex flex-col items-center gap-1 text-center min-w-0 hover:border-brand-500/40">
                    {i.icon ? <img src={i.icon} alt="" className="w-[38px] h-[38px] object-contain" /> : <div className="w-[38px] h-[38px]" />}
                    <div className="text-[17px] font-extrabold leading-none">{fmt(i.count)}</div>
                    <div className="text-[10px] text-zinc-300 leading-tight whitespace-nowrap overflow-hidden text-ellipsis max-w-full">{i.name}</div>
                  </button>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
