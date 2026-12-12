/**
 * How hard each trophy is to come by, beyond its drop chance.
 *
 * Rarity = expected kills (1 / drop chance) x how rarely you meet the creature (encounter).
 * Drop chances come from the game's own creature drops (public/achievements/enemies.json); the
 * `chance` here only fills the creatures that table lacks. Encounter factors follow the spawn notes
 * in the Valheim Wiki's spawn tables as summarised by timesaver.gg's trophy list
 * (https://timesaver.gg/blog/valheim-trophies-list-drop-rates-trophy-collector), cross-checked with
 * 4netplayers' list. Everything not listed is an ordinary spawn: encounter 1.
 */
export interface TrophyRarity {
  /** Drop chance when the creature table has none (Deep North creatures, Writhan, Blob variants...). */
  chance?: number;
  /** 1 = everyday spawn ... 5 = you might meet one a session. */
  encounter?: number;
  /** Shown on the card's tooltip. */
  note?: string;
}

export const TROPHY_RARITY: Record<string, TrophyRarity> = {
  TrophyMorgen: { encounter: 5, note: "very rare in the middle of the Ashlands, or buried in ruins" },
  TrophyBjornUndead: { encounter: 5, note: "Plains, at night only, one at a time" },
  TrophyWraith: { encounter: 4, note: "Swamp, at night only, two at most, gone at dawn" },
  TrophySGolem: { encounter: 4, note: "only on the tallest mountain peaks, one at a time" },
  TrophyWrithan: { chance: 0.1, encounter: 4, note: "rare, Swamp only, 2–8 km from the world centre" },
  TrophySeekerBrute: { encounter: 3, note: "deep in the Mistlands, one per spawn zone" },
  TrophyFallenValkyrie: { encounter: 3, note: "uncommon in the Ashlands, one at a time" },
  TrophyBlob_Frost: { chance: 0.1, encounter: 3, note: "only spawns from a thrown Frost blob bomb" },
  TrophySerpent: { encounter: 3, note: "open ocean only, and the trophy sinks" },
  TrophyBonemawSerpent: { encounter: 3, note: "Ashlands sea only, and the trophy sinks" },
  TrophyBjorn: { encounter: 3, note: "an uncommon Black Forest spawn (Milord's call: sources give no spawn rate)" },
  TrophyGoblinBrute: { encounter: 2, note: "Fuling villages, stone circles and raids" },
  TrophyCharredMage: { encounter: 2, note: "fewer than Warriors and Marksmen (Milord's call: sources give no spawn rate)" },
  // Drop chances the creature table is missing (all 10% per the trophy lists).
  TrophyBarka: { chance: 0.1 }, TrophyElaking: { chance: 0.1 }, TrophyMole: { chance: 0.1 },
  TrophyJotunWitch: { chance: 0.1 }, TrophyJotunWarrior: { chance: 0.1 }, TrophyBlob_Lava: { chance: 0.1 },
  TrophyMoose: { chance: 0.1 }, TrophyBlob_Morkhalla: { chance: 0.1 }, TrophySeal: { chance: 0.1 },
  TrophyDraugrFem: { chance: 0.1 },
};
