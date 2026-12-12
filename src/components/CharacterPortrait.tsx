import { User } from "lucide-react";
import { PlayerAvatar } from "./PlayerAvatar";

/**
 * Character portrait: the character's head and shoulders drawn from the game's own body / hair /
 * beard meshes (PlayerAvatar), tinted with the save's skin and hair colour. Replaces the old
 * character-select screenshots, which only existed for characters seen in the extractor.
 */
export function CharacterPortrait({
  model,
  beard,
  hair,
  skinColor,
  hairColor,
  name,
  equipment,
  compact = false,
}: {
  model: number;
  beard: string;
  hair: string;
  skinColor: [number, number, number];
  hairColor: [number, number, number];
  name: string;
  /** Equipped prefab names: drawn wearing them when given. */
  equipment?: string[];
  /** If true, use a smaller ring + no labels under it (for dashboard side column). */
  compact?: boolean;
}) {
  const isMale = model === 0;
  const hasBeard = isMale && beard && beard !== "BeardNone";
  const prettyHair = hair && hair !== "HairNone" ? hair.replace(/Hair/, "Hair ") : "Bald";
  const prettyBeard = hasBeard ? beard.replace(/Beard/, "Beard ") : "Clean-shaven";
  const sizeClass = compact ? "w-24 h-24" : "w-36 h-36";

  const ring = (
    <div className={`relative ${sizeClass} rounded-full overflow-hidden ring-2 ring-brand-500/50 shadow-lg shadow-brand-500/20`}
      style={{ background: "radial-gradient(circle at 50% 35%, #2a3550, #0a0f1a 80%)" }}>
      <PlayerAvatar model={model} hair={hair} beard={beard} skinColor={skinColor} hairColor={hairColor} framing="bust" equipment={equipment}
        className="absolute inset-0" label={`${name}'s portrait`} />
    </div>
  );

  if (compact) {
    return (
      <div className="flex flex-col items-center">
        {ring}
        <div className="mt-2 text-center font-norse font-bold text-base text-zinc-100 tracking-wide leading-none">{name}</div>
      </div>
    );
  }

  return (
    <div className="glass rounded-xl p-4 overflow-hidden relative">
      <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 flex items-center gap-2">
        <User className="w-3.5 h-3.5" /> Portrait
      </h3>
      <div className="flex flex-col items-center">
        {ring}
        <div className="mt-3 text-center">
          <div className="font-norse font-bold text-xl text-zinc-100 tracking-wide leading-none">{name}</div>
          <div className="text-[10px] text-zinc-500 mt-1">
            {isMale ? "Male" : "Female"} · {prettyHair} · {prettyBeard}
          </div>
        </div>
      </div>
    </div>
  );
}
