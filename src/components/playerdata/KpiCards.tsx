import { useMemo } from "react";
import type { CharacterData } from "../../lib/tauri-api";
import { itemMap } from "../../data/valheim-items";
import {
  BOSSES, blockOf, bossesBeaten, mostBuiltPiece, currentWeapon, latestBoss, rarestTrophy, stat, STAT, topDeathCause, topKills, topWorld,
  TOTAL_TROPHY_COUNT, type EnemyInfo,
} from "../../lib/playerStats";

interface Card {
  label: string; value: string; of?: string; img: string; color: string; sub?: string; title?: string;
  pips?: { src?: string; name: string; on: boolean }[]; meter?: number;
}

const fmt = (n: number) => Math.round(n).toLocaleString();

/** The seven headline cards; every picture comes from this character's own save. */
export function KpiCards({ character: c, enemies }: { character: CharacterData; enemies: Record<string, EnemyInfo> }) {
  const cards = useMemo<Card[]>(() => {
    const life = blockOf(c, 0);
    const built = mostBuiltPiece(c);
    const death = topDeathCause(life);
    const kills = topKills(life, enemies, 8);
    const killPic = kills.find((k) => k.icon);
    const beaten = bossesBeaten(c);
    const latest = latestBoss(c);
    const weapon = currentWeapon(c);
    const weaponItem = weapon ? itemMap.get(weapon.name) : undefined;
    const rare = rarestTrophy(c, enemies);
    const world = topWorld(life);
    const tallest = stat(life, STAT.MaxBuildingHeight);
    return [
      { label: "Deaths", value: fmt(c.deaths), img: "/playerdata/tombstone.png", color: "#f87171",
        sub: c.deaths === 0 ? "Deathless so far" : death ? `Mostly: ${death.name}` : undefined },
      { label: "Kills", value: fmt(c.kills), img: killPic?.icon ?? "/icons/TrophyGreydwarf.png", color: "#fb923c",
        sub: kills[0] ? `Top: ${kills[0].name} ×${fmt(kills[0].count)}` : undefined, title: killPic ? `${killPic.name} trophy` : undefined },
      { label: "Forsaken", value: String(beaten.filter(Boolean).length), of: `/ ${BOSSES.length}`, color: "#c084fc",
        img: latest?.trophy ? `/icons/${latest.trophy}.png` : latest ? "/icons/CrownJewel.png" : "/icons/TrophyEikthyr.png",
        title: latest ? `Latest: ${latest.name}` : "No Forsaken defeated yet",
        pips: BOSSES.map((b, i) => ({ src: b.trophy ? `/icons/${b.trophy}.png` : undefined, name: b.name, on: beaten[i] })) },
      { label: "Crafts", value: fmt(c.crafts), color: "#d4a03a",
        img: weapon ? `/icons/${weapon.name}.png` : "/icons/Hammer.png",
        sub: weaponItem ? weaponItem.name : `${fmt(stat(life, STAT.Upgrades))} upgrades`, title: weaponItem ? `Wielding ${weaponItem.name}` : undefined },
      { label: "Builds", value: fmt(c.builds), color: "#60a5fa",
        // The build piece placed most (lifetime): Black Marble, a stone wall... never levelled ground.
        img: built?.icon ?? "/playerdata/builds.png",
        title: built ? `Most built: ${built.name} (${fmt(built.count)})` : undefined,
        sub: tallest > 0 ? `Tallest ${Math.round(tallest)} m` : undefined },
      { label: "Trophies", value: String(c.trophies.length), of: `/ ${TOTAL_TROPHY_COUNT}`, color: "#facc15",
        img: rare ? `/icons/${rare.id}.png` : "/icons/TrophyDeer.png", meter: TOTAL_TROPHY_COUNT ? c.trophies.length / TOTAL_TROPHY_COUNT : 0,
        sub: rare ? `Rarest: ${rare.name.replace(/ Trophy$/, "")}` : undefined,
        title: rare ? `Rarest: ${rare.name}${rare.chance != null ? ` (${Math.round(rare.chance * 100)}% drop${rare.note ? `, ${rare.note}` : ""})` : ""}` : undefined },
      { label: "Worlds", value: fmt(c.world_count), img: "/icons/portal_stone.png", color: "#34d399", sub: world },
    ];
  }, [c, enemies]);

  return (
    <div className="grid grid-cols-7 gap-3 pt-5">
      {cards.map((k) => (
        <div key={k.label} title={k.title}
          className="kpi-card relative rounded-2xl p-3.5 min-h-[128px] border border-white/[.07]"
          style={{
            background: `radial-gradient(circle at 88% 6%, ${k.color}3d, transparent 58%), linear-gradient(160deg, rgba(30,39,64,.88), rgba(14,20,34,.9))`,
            boxShadow: "inset 0 1px 0 rgba(255,255,255,.07), 0 10px 26px rgba(0,0,0,.4)",
          }}>
          <div className="absolute left-3.5 right-3.5 top-0 h-0.5 rounded" style={{ background: `linear-gradient(90deg, ${k.color}, transparent)` }} />
          <img src={k.img} alt="" draggable={false} className="absolute -right-2 -top-6 w-[84px] h-[84px] object-contain"
            style={{ filter: `drop-shadow(0 8px 12px rgba(0,0,0,.6)) drop-shadow(0 0 16px ${k.color}5c)` }}
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = "hidden"; }} />
          <div className="text-[10px] font-bold tracking-[.1em] uppercase" style={{ color: k.color }}>{k.label}</div>
          <div className="h-9" />
          <div className="text-[30px] font-extrabold leading-none tracking-tight text-zinc-50">
            {k.value}{k.of && <span className="text-[13px] font-semibold tracking-normal text-zinc-400"> {k.of}</span>}
          </div>
          {k.pips && (
            <div className="flex gap-[3px] mt-2.5">
              {k.pips.map((p) => p.src ? (
                <img key={p.name} src={p.src} alt={p.name} title={`${p.name}${p.on ? "" : " (not yet)"}`}
                  className="w-3.5 h-3.5 object-contain" style={{ opacity: p.on ? 1 : 0.35, filter: p.on ? "none" : "grayscale(1)" }} />
              ) : (
                <span key={p.name} title={`${p.name}${p.on ? "" : " (not yet)"}`}
                  className="w-3.5 h-3.5 rounded-full border flex items-center justify-center text-[8px] font-bold"
                  style={{ borderColor: p.on ? k.color : "#45516d", color: p.on ? k.color : "#7685a2" }}>{p.on ? "✓" : "?"}</span>
              ))}
            </div>
          )}
          {k.meter != null && (
            <div className="mt-3 h-1.5 rounded-full overflow-hidden" style={{ background: `${k.color}2e` }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, k.meter * 100)}%`, background: k.color }} />
            </div>
          )}
          {k.sub && <div className="mt-2 text-[11px] text-zinc-300 whitespace-nowrap overflow-hidden text-ellipsis">{k.sub}</div>}
        </div>
      ))}
    </div>
  );
}
