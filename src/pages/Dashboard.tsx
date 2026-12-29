import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Package, Users, Settings2, Globe, Gamepad2, Crown, Heart, Zap, Sparkles, ShieldCheck, ShieldAlert,
  ChevronRight, Trophy, Map as MapIcon, Flame, Swords, Wand2, Hammer, Footprints, Mountain, Bug,
} from "lucide-react";
import { useProfileStore } from "../stores/profileStore";
import { useModStore } from "../stores/modStore";
import { usePlayerDataStore } from "../stores/playerDataStore";
import { useUpdateStore } from "../stores/updateStore";
import { BIOME_ORDER, useValheimDataStore, TOTAL_RECIPES, countKnownRecipes } from "../stores/valheimDataStore";
import { cn } from "../lib/utils";
import { pickHeroPath } from "../lib/lastPlayed";
import { readCharacter, type CharacterData } from "../lib/tauri-api";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { KpiCards } from "../components/playerdata/KpiCards";
import { useAchievementProgress } from "../components/playerdata/Achievements";
import { BOSSES, blockOf, bossesBeaten, cheatState, useAchievementDefs, useEnemies } from "../lib/playerStats";

// ─────────────────────────────────────────────────────────────────────────────
// The Dashboard, rebuilt for Valheim 1.0 (MegaLoad 1.30, 2026-12-12): the hero you
// play stands front and centre in 3D, the saga cards from Player Data sit under
// them, and the whole journey through the Tenth World - nine biomes, eight
// Forsaken - reads left to right. Works in both interface styles (Modern glass,
// and Valheim Style, where .glass panels become carved wood).
// ─────────────────────────────────────────────────────────────────────────────

/** Each biome's Forsaken (Ocean has none, so it shows the Serpent trophy) and the colour its path stone glows. */
const JOURNEY: { biome: string; boss?: number; icon?: string; hue: string }[] = [
  { biome: "Meadows", boss: 0, hue: "#a3e635" },
  { biome: "Black Forest", boss: 1, hue: "#2dd4bf" },
  { biome: "Ocean", icon: "TrophySerpent", hue: "#60a5fa" },
  { biome: "Swamp", boss: 2, hue: "#22c55e" },
  { biome: "Mountain", boss: 3, hue: "#cbd5e1" },
  { biome: "Plains", boss: 4, hue: "#facc15" },
  { biome: "Mistlands", boss: 5, hue: "#c084fc" },
  { biome: "Ashlands", boss: 6, hue: "#fb923c" },
  { biome: "Deep North", boss: 7, hue: "#38bdf8" },
];

const SKILL_ICON: Record<string, typeof Swords> = {
  ElementalMagic: Wand2, BloodMagic: Wand2, Run: Footprints, Jump: Footprints, Swim: Footprints, Sneak: Footprints,
  WoodCutting: Hammer, Pickaxes: Hammer, Crafting: Hammer, Cooking: Flame, Farming: Flame, Fishing: Flame, Ride: Mountain,
};

const prettySkill = (n: string) => n.replace(/([A-Z])/g, " $1").trim();

export function Dashboard() {
  const { activeProfileId, fetchProfiles, activeProfile } = useProfileStore();
  const { mods, fetchMods } = useModStore();
  const { characters, fetchCharacters } = usePlayerDataStore();
  const { sessionUpdatedMods, updateResult } = useUpdateStore();
  const setActiveBiome = useValheimDataStore((s) => s.setActiveBiome);
  const setSelectedItem = useValheimDataStore((s) => s.setSelectedItem);
  const setReturnPath = useValheimDataStore((s) => s.setReturnPath);
  const clearNavHistory = useValheimDataStore((s) => s.clearNavHistory);
  const navigate = useNavigate();
  const profile = activeProfile();
  const defs = useAchievementDefs();
  const enemies = useEnemies();

  useEffect(() => { fetchProfiles(); }, [fetchProfiles]);
  useEffect(() => { if (profile?.bepinex_path) fetchMods(profile.bepinex_path); }, [profile?.bepinex_path, fetchMods]);
  useEffect(() => { fetchCharacters(); }, [fetchCharacters]);

  // Your hero: the character you play (last picked in Valheim), read fresh here.
  const [heroPath, setHeroPath] = useState<string | null>(null);
  const [character, setCharacter] = useState<CharacterData | null>(null);
  useEffect(() => {
    let live = true;
    pickHeroPath(characters, profile?.name).then((p) => { if (live) setHeroPath(p); });
    return () => { live = false; };
  }, [characters, profile?.name]);
  useEffect(() => {
    if (!heroPath) { setCharacter(null); return; }
    let live = true;
    readCharacter(heroPath).then((c) => { if (live) setCharacter(c); }).catch((e) => console.warn("[MegaLoad]", e));
    return () => { live = false; };
  }, [heroPath, characters]);

  const life = useMemo(() => (character ? blockOf(character, 0) : null), [character]);
  const ach = useAchievementProgress(defs, life ?? { stats: [], kills: {}, item_pickups: {}, item_crafts: {}, pickables: {}, foods_eaten: {}, pieces_placed: {}, known_worlds: {} });
  const beaten = useMemo(() => (character ? bossesBeaten(character) : []), [character]);
  const walked = useMemo(() => new Set(character?.known_biomes ?? []), [character]);
  const skills = useMemo(() => [...(character?.skills ?? [])].filter((s) => s.level > 0).sort((a, b) => b.level - a.level).slice(0, 6), [character]);
  const skillSum = useMemo(() => character?.skills.reduce((s, k) => s + Math.floor(k.level), 0) ?? 0, [character]);
  const recipes = useMemo(() => (character ? countKnownRecipes(character.known_recipes) : 0), [character]);
  const nextAch = useMemo(() => ach.list.filter((a) => !a.earned && a.progress > 0).sort((a, b) => b.progress - a.progress).slice(0, 3), [ach]);
  const updates = updateResult?.mods.filter((m) => m.status === "outdated").length ?? 0;
  const cheats = character ? cheatState(character) : null;
  const created = character?.date_created ? new Date(character.date_created * 1000).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : null;
  const guardian = character?.guardian_power ? character.guardian_power.replace(/^GP_/, "") : null;
  const bossCount = beaten.filter(Boolean).length;

  const openBiome = (biome: string) => {
    setReturnPath("/");
    clearNavHistory();
    setSelectedItem(null);
    setActiveBiome(biome);
    navigate("/valheim-data");
  };

  return (
    <div className="dash space-y-5 max-w-7xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* ─── HERO ─── */}
      <section className="glass dash-hero relative overflow-hidden rounded-3xl border border-white/5">
        <div className="absolute inset-0 pointer-events-none dash-aurora" />
        <div className="relative grid grid-cols-1 lg:grid-cols-[minmax(260px,340px)_1fr] gap-2">
          {/* The hero, in the round */}
          <div className="relative h-[360px] lg:h-[420px]">
            {character ? (
              <PlayerAvatar
                model={character.model}
                hair={character.hair}
                beard={character.beard}
                skinColor={character.skin_color}
                hairColor={character.hair_color}
                framing="full"
                equipment={character.inventory.filter((i) => i.equipped).map((i) => i.name)}
                className="absolute inset-0"
                label={character.name}
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-zinc-600"><Users className="w-16 h-16" /></div>
            )}
            <div className="absolute bottom-3 left-0 right-0 text-center text-[10px] uppercase tracking-[0.3em] text-zinc-500/70 pointer-events-none">drag to turn</div>
          </div>

          {/* Who they are */}
          <div className="relative p-6 lg:p-8 flex flex-col justify-center">
            {/* Runs on into the character's name below. Never the mod profile's name: that can be someone else. */}
            <div className="text-[11px] font-semibold text-brand-400/80 uppercase tracking-[0.35em]">{character ? "Skál," : "Skál, warrior"}</div>
            <h1 className="dash-name font-norse font-bold text-6xl lg:text-7xl leading-[0.9] tracking-wide mt-2">
              {character?.name ?? "Your saga awaits"}
            </h1>
            <div className="mt-3 text-sm text-zinc-400">
              {character
                ? [created ? `Since ${created}` : null, guardian ? `Forsaken power: ${guardian}` : null, `${skillSum.toLocaleString()} skill points`].filter(Boolean).join("  ·  ")
                : profile ? "Choose a character in Valheim and their saga appears here." : "Forge a profile to begin."}
            </div>
            {cheats && (
              <div className={cn("mt-3 inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-[11px]",
                cheats.clean ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : "border-red-500/30 bg-red-500/10 text-red-300")}>
                {cheats.clean ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                {cheats.clean ? "No cheats on this character" : `Cheats used${cheats.cheatedItems ? ` · ${cheats.cheatedItems} cheated items` : ""}`}
              </div>
            )}

            {character && (
              <div className="mt-6 flex flex-wrap items-center gap-6">
                <Ring icon={Heart} label="Health" value={Math.round(character.max_hp)} frac={1} color="#ef4444" />
                <Ring icon={Zap} label="Stamina" value={Math.round(character.stamina)} frac={1} color="#f59e0b" />
                <Ring icon={Sparkles} label="Eitr" value={Math.round(character.max_eitr)} frac={character.max_eitr > 0 ? 1 : 0} color="#a855f7" />
                <div className="h-14 w-px bg-white/10 hidden sm:block" />
                <Ring icon={Crown} label="Forsaken" value={bossCount} of={BOSSES.length} frac={bossCount / BOSSES.length} color="#c08a26" />
                <Ring icon={Trophy} label="Achievements" value={ach.earned} of={ach.total || undefined} frac={ach.total ? ach.earned / ach.total : 0} color="#22c55e" />
              </div>
            )}

            <div className="mt-6 flex flex-wrap gap-2">
              <button onClick={() => navigate("/player-data")} className="dash-cta">Open the full saga <ChevronRight className="w-4 h-4" /></button>
              <button onClick={() => navigate("/map")} className="dash-cta-ghost"><MapIcon className="w-4 h-4" /> World map</button>
            </div>
          </div>
        </div>
      </section>

      {/* ─── SAGA CARDS (shared with Player Data) ─── */}
      {character && <KpiCards character={character} enemies={enemies} />}

      {/* ─── THE JOURNEY: nine biomes, eight Forsaken ─── */}
      {character && (
        <section className="glass rounded-3xl border border-white/5 p-6">
          <SectionTitle title="Journey through the Tenth World" right={`${JOURNEY.filter((j) => walked.has(j.biome)).length} / ${BIOME_ORDER.length} biomes walked · ${bossCount} / ${BOSSES.length} Forsaken fallen`} />
          <div className="relative mt-5">
            <div className="absolute left-6 right-6 top-[38px] h-[3px] rounded-full bg-white/5" />
            <div className="absolute left-6 top-[38px] h-[3px] rounded-full dash-trail"
              style={{ width: `calc((100% - 48px) * ${Math.max(0, JOURNEY.map((j) => walked.has(j.biome)).lastIndexOf(true)) / (JOURNEY.length - 1)})` }} />
            <div className="relative grid grid-cols-9 gap-1">
              {JOURNEY.map((j) => {
                const seen = walked.has(j.biome);
                const boss = j.boss !== undefined ? BOSSES[j.boss] : undefined;
                const down = j.boss !== undefined && beaten[j.boss];
                const img = boss ? (boss.trophy ? `/icons/${boss.trophy}.png` : "/icons/CrownJewel.png") : j.icon ? `/icons/${j.icon}.png` : null;
                return (
                  <button key={j.biome} onClick={() => openBiome(j.biome)} title={`${j.biome}${boss ? ` · ${boss.name}${down ? " (defeated)" : ""}` : ""}`}
                    className="group flex flex-col items-center text-center">
                    <div className={cn("relative w-[76px] h-[76px] rounded-2xl flex items-center justify-center border transition-all duration-300 group-hover:-translate-y-1",
                      seen ? "border-white/15" : "border-white/5 opacity-40 grayscale")}
                      style={{ background: seen ? `radial-gradient(circle at 50% 35%, ${j.hue}33, transparent 70%), rgba(0,0,0,0.25)` : "rgba(0,0,0,0.25)", boxShadow: seen ? `0 0 24px ${j.hue}26` : undefined }}>
                      {img ? <img src={img} alt="" className={cn("w-12 h-12 object-contain drop-shadow-lg", boss && !down && "opacity-50 saturate-0")} />
                           : <Globe className="w-8 h-8" style={{ color: seen ? j.hue : undefined }} />}
                      {(boss ? down : seen) && <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-emerald-500 text-[10px] text-zinc-950 font-bold flex items-center justify-center shadow">✓</span>}
                    </div>
                    <div className="mt-2 text-[11px] font-semibold leading-tight" style={{ color: seen ? j.hue : undefined }}>{j.biome}</div>
                    <div className="text-[10px] text-zinc-500 leading-tight">{boss ? boss.name : seen ? "Sailed" : "—"}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ─── DISCIPLINES + ACHIEVEMENTS ─── */}
      {character && (
        <div className="grid grid-cols-1 xl:grid-cols-[1.4fr_1fr] gap-5">
          <section className="glass rounded-3xl border border-white/5 p-6">
            <SectionTitle title="Strongest disciplines" right={`${skillSum.toLocaleString()} total`} />
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-4">
              {skills.map((s) => {
                const Icon = SKILL_ICON[s.name] ?? Swords;
                return (
                  <div key={s.name} className="flex items-center gap-3 rounded-2xl bg-black/20 border border-white/5 p-3">
                    <Ring icon={Icon} value={Math.floor(s.level)} frac={Math.min(1, s.level / 100)} color="#d4a03a" size={56} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-200 truncate">{prettySkill(s.name)}</div>
                      <div className="text-[11px] text-zinc-500">{s.level >= 100 ? "Mastered" : `${Math.floor(s.level)} / 100`}</div>
                    </div>
                  </div>
                );
              })}
              {skills.length === 0 && <div className="text-sm text-zinc-500">No skills trained yet.</div>}
            </div>
          </section>

          <section className="glass rounded-3xl border border-white/5 p-6">
            <SectionTitle title="Achievements" right={`${ach.earned} / ${ach.total}`} />
            <div className="mt-4 h-2.5 rounded-full bg-white/5 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400" style={{ width: `${ach.total ? (ach.earned / ach.total) * 100 : 0}%` }} />
            </div>
            <div className="mt-4 space-y-3">
              {nextAch.map((a) => (
                <div key={a.def.id} className="flex items-center gap-3">
                  {a.def.icon ? <img src={`/achievements/icons/${a.def.icon}`} alt="" className="w-9 h-9 rounded-lg" /> : <Trophy className="w-9 h-9 text-zinc-600" />}
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-xs"><span className="text-zinc-200 font-semibold truncate">{a.def.name}</span><span className="text-zinc-500">{Math.round(a.progress * 100)}%</span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-white/5 overflow-hidden"><div className="h-full bg-brand-500" style={{ width: `${a.progress * 100}%` }} /></div>
                  </div>
                </div>
              ))}
              {nextAch.length === 0 && <div className="text-xs text-zinc-500">Nothing under way - every started achievement is earned.</div>}
            </div>
            <button onClick={() => navigate("/player-data")} className="mt-4 text-[11px] text-brand-400 hover:text-brand-300">All achievements →</button>
          </section>
        </div>
      )}

      {/* ─── MODS & FORGE ─── */}
      <section className="grid grid-cols-1 lg:grid-cols-[1fr_2fr] gap-5">
        <div className="glass rounded-3xl border border-white/5 p-6">
          <SectionTitle title={profile ? profile.name : "No profile"} right="profile" />
          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            <Stat label="Mods" value={mods.length} />
            <Stat label="Updates" value={updates} accent={updates > 0} />
            <Stat label="Recipes" value={recipes} of={TOTAL_RECIPES} />
          </div>
          {sessionUpdatedMods.length > 0 && (
            <div className="mt-4">
              <div className="text-[10px] uppercase tracking-wider text-emerald-400 mb-1.5">Just updated</div>
              <div className="flex flex-wrap gap-1.5">{sessionUpdatedMods.map((m) => <span key={m} className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">{m}</span>)}</div>
            </div>
          )}
          {!activeProfileId && <button onClick={() => navigate("/profiles")} className="dash-cta mt-4">Create a profile <ChevronRight className="w-4 h-4" /></button>}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Tile to="/mods" icon={Package} title="Mods" sub={updates > 0 ? `${updates} updates ready` : "Manage installed"} hue="#c08a26" badge={updates} />
          <Tile to="/browse" icon={Globe} title="Browse" sub="Thunderstore" hue="#22d3ee" />
          <Tile to="/config" icon={Settings2} title="Config" sub="Tune your mods" hue="#a78bfa" />
          <Tile to="/trainer" icon={Gamepad2} title="Trainer" sub="Godlike toggles" hue="#f87171" />
          <Tile to="/valheim-data" icon={Crown} title="Valheim Data" sub="Every item & creature" hue="#facc15" />
          <Tile to="/map" icon={MapIcon} title="World Map" sub="Your seed, mapped" hue="#34d399" />
          <Tile to="/player-data" icon={Users} title="Player Data" sub="The full saga" hue="#60a5fa" />
          <Tile to="/bugs" icon={Bug} title="MegaBugs" sub="Report & track" hue="#fb7185" />
        </div>
      </section>
    </div>
  );
}

// ─── pieces ───────────────────────────────────────────────────────────────

function SectionTitle({ title, right }: { title: string; right?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="dash-title font-norse font-bold text-2xl tracking-wide text-zinc-100">{title}</h2>
      {right && <span className="text-[11px] text-zinc-500 uppercase tracking-wider">{right}</span>}
    </div>
  );
}

/** A ring gauge: conic progress round an icon, the value under it. */
function Ring({ icon: Icon, label, value, of, frac, color, size = 64 }: { icon: typeof Heart; label?: string; value: number; of?: number; frac: number; color: string; size?: number }) {
  const deg = Math.round(Math.max(0, Math.min(1, frac)) * 360);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative rounded-full p-[3px]" style={{ width: size, height: size, background: `conic-gradient(${color} ${deg}deg, rgba(255,255,255,0.07) ${deg}deg)` }}>
        <div className="w-full h-full rounded-full bg-zinc-950/90 flex flex-col items-center justify-center">
          <Icon className="w-3.5 h-3.5 opacity-80" style={{ color }} />
          <span className="text-sm font-bold text-zinc-100 leading-none mt-0.5">{value}{of ? <span className="text-[9px] text-zinc-500">/{of}</span> : null}</span>
        </div>
      </div>
      {label && <span className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</span>}
    </div>
  );
}

function Stat({ label, value, of, accent }: { label: string; value: number; of?: number; accent?: boolean }) {
  return (
    <div className="rounded-2xl bg-black/20 border border-white/5 py-3">
      <div className={cn("font-extrabold text-[28px] tabular-nums tracking-tight leading-none", accent ? "text-brand-300" : "text-zinc-100")}>{value}{of ? <span className="text-xs text-zinc-500">/{of}</span> : null}</div>
      <div className="text-[10px] uppercase tracking-wider text-zinc-500 mt-1">{label}</div>
    </div>
  );
}

function Tile({ to, icon: Icon, title, sub, hue, badge }: { to: string; icon: typeof Package; title: string; sub: string; hue: string; badge?: number }) {
  const navigate = useNavigate();
  return (
    <button onClick={() => navigate(to)} className="glass dash-tile group relative rounded-2xl border border-white/5 p-4 text-left overflow-hidden">
      <div className="absolute -right-6 -top-6 w-24 h-24 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300" style={{ background: `radial-gradient(circle, ${hue}33, transparent 70%)` }} />
      <Icon className="w-6 h-6 transition-transform duration-300 group-hover:scale-110" style={{ color: hue }} />
      <div className="mt-3 font-norse font-bold text-lg text-zinc-100 leading-none">{title}</div>
      <div className="text-[11px] text-zinc-500 mt-1">{sub}</div>
      {badge ? <span className="absolute top-3 right-3 min-w-5 h-5 px-1.5 rounded-full bg-brand-500 text-zinc-950 text-[10px] font-bold flex items-center justify-center">{badge}</span> : null}
    </button>
  );
}
