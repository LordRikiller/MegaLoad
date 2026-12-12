import { lastPlayedCharacter, type CharacterSummary } from "./tauri-api";

const stem = (p: string) =>
  (p.replace(/\\/g, "/").split("/").pop() ?? "").replace(/\.fch$/i, "").toLowerCase();

/**
 * The character you play: the one last picked in Valheim's character select, else the one
 * named like the active profile, else the newest save. (The newest save alone is wrong with
 * MegaMates: it writes its mates' skills into their own files, so a mate in training is
 * always newer than your character - the Dashboard showed Sigyn to Thor, 2026-12-12.)
 */
export async function pickHeroPath(characters: CharacterSummary[], profileName?: string | null): Promise<string | null> {
  if (characters.length === 0) return null;
  let last: string | null = null;
  try {
    last = await lastPlayedCharacter();
  } catch {
    last = null;
  }
  const byLast = last ? characters.find((c) => stem(c.path) === last!.toLowerCase()) : undefined;
  const byProfile = profileName ? characters.find((c) => c.name.toLowerCase() === profileName.toLowerCase()) : undefined;
  return (byLast ?? byProfile ?? characters[0]).path;
}
