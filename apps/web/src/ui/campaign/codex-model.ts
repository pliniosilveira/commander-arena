/**
 * What the story's pictures and codex show (issue 1175), from the saved state and the looked-up cards. Pure. The kind of an entry
 * comes from the card's own type line, not from the DM: a land is a place, an instant or sorcery a spell. A card the lookup did
 * not find is left out, so only real cards are shown.
 */
import { isBasicLand, type StoredCard, type StoredFace } from '@commander-arena/cards';
import { sameCard } from '../../campaign/deck';
import { type Mention, namesCard } from '../../campaign/mentions';
import type { ATTITUDES, CampaignState } from '../../campaign/schema';

export type Attitude = (typeof ATTITUDES)[number];

export const SECTIONS = [
  { id: 'people', title: 'People and creatures' },
  { id: 'places', title: 'Places' },
  { id: 'spells', title: 'Spells' },
  { id: 'items', title: 'Items' },
  { id: 'other', title: 'Powers and events' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

export interface CodexItem {
  readonly name: string;
  readonly art: CardArt | null;
  /** Null for a card the story only named: it takes no side. */
  readonly attitude: Attitude | null;
  /** The attitude before the latest scene, when that scene changed it. */
  readonly was: Attitude | null;
  /** First seen in the latest scene. */
  readonly fresh: boolean;
}

export interface CardArt {
  readonly card: string;
  /** The picture alone, for a header or a portrait. */
  readonly crop: string | null;
  /** The whole card. */
  readonly full: string | null;
  readonly artist: string | null;
}

/** The face the words name (an adventure's spell, the land on a card's back), else the front. */
function faceNamed(card: StoredCard, phrase: string): StoredFace | undefined {
  return card.faces.find((face) => namesCard({ phrase, card: face.name })) ?? card.faces[0];
}

export function artOf(card: StoredCard, phrase: string = card.name): CardArt {
  const face = faceNamed(card, phrase);
  // Both halves of a split card or an adventure share the front's picture.
  const uris = face?.imageUris ?? card.faces[0]?.imageUris ?? null;
  return {
    card: card.name,
    crop: uris?.artCrop ?? null,
    full: uris?.normal ?? uris?.large ?? null,
    artist: face?.artist ?? card.faces[0]?.artist ?? null,
  };
}

export function sectionOf(card: StoredCard, phrase: string = card.name): SectionId {
  const types = (faceNamed(card, phrase)?.typeLine ?? '').split('—')[0] ?? '';
  const is = (type: string) => types.includes(type);
  if (is('Land')) return 'places';
  // One section for both: a type line does not say who is a person (a Human Peasant and a Boar are both just creatures).
  if (is('Planeswalker') || is('Creature')) return 'people';
  if (is('Instant') || is('Sorcery')) return 'spells';
  if (is('Artifact')) return 'items';
  return 'other';
}

/** The characters and factions the player may see: those a scene named since the codex exists (`seen` in `schema.ts`). */
type Side = CampaignState['factions'][number];

function sideItem(side: Side, art: CardArt | null, latest: number): CodexItem | null {
  if (side.seen === null) return null;
  const now = side.seen.scene === latest;
  return {
    name: side.name,
    art,
    attitude: side.attitude,
    was: now && side.seen.from !== null && side.seen.from !== side.attitude ? side.seen.from : null,
    fresh: now && side.seen.from === null,
  };
}

/** Every card name the codex looks up. */
export function codexNames(state: CampaignState): string[] {
  const people = state.characters.flatMap((c) =>
    c.seen === null || c.card === null ? [] : [c.card],
  );
  return [...new Set([...people, ...(state.codex ?? []).map((e) => e.card)])];
}

export interface CodexView {
  readonly sections: Readonly<Record<SectionId, readonly CodexItem[]>>;
  readonly factions: readonly CodexItem[];
  readonly count: number;
}

/** The codex after scene `latest`, the newest entries first. */
export function codexView(
  state: CampaignState,
  cards: ReadonlyMap<string, StoredCard>,
  latest: number,
): CodexView {
  const sections: Record<SectionId, CodexItem[]> = {
    people: [],
    places: [],
    spells: [],
    items: [],
    other: [],
  };
  const met = state.characters.filter((c) => c.seen !== null);
  const characters: CodexItem[] = [];
  for (const c of met) {
    const card = c.card === null ? undefined : cards.get(c.card);
    const item = sideItem(c, card === undefined ? null : artOf(card), latest);
    if (item !== null) characters.push(item);
  }
  for (const entry of state.codex ?? []) {
    const card = cards.get(entry.card);
    if (card === undefined || isBasicLand(card)) continue;
    // A character stands once, with its attitude.
    if (met.some((c) => c.card !== null && sameCard(c.card, card.name))) continue;
    const art = artOf(card, entry.phrase);
    const name = faceNamed(card, entry.phrase)?.name ?? card.name;
    sections[sectionOf(card, entry.phrase)].push({
      name,
      art,
      attitude: null,
      was: null,
      fresh: entry.scene === latest,
    });
  }
  for (const { id } of SECTIONS) sections[id].reverse();
  // The story's characters, with their attitudes, stand before the cards it only named.
  sections.people.unshift(...characters.reverse());
  const factions = state.factions.flatMap((f) => sideItem(f, null, latest) ?? []).reverse();
  const count = SECTIONS.reduce((n, { id }) => n + sections[id].length, factions.length);
  return { sections, factions, count };
}

/** The scene's mentions that name their card, in the order the narration does. */
export function sceneMentions(narration: string, mentions: readonly Mention[]): Mention[] {
  return mentions
    .filter(namesCard)
    .map((mention) => ({ mention, at: narration.indexOf(mention.phrase) }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((m) => m.mention);
}

/** The picture at the head of a scene: its first place, as a story sets its stage, else the first card it names. */
export function sceneArt(
  mentions: readonly Mention[],
  cards: ReadonlyMap<string, StoredCard>,
): CardArt | null {
  const drawn = mentions.flatMap((m) => {
    const card = cards.get(m.card);
    if (card === undefined || isBasicLand(card)) return [];
    const art = artOf(card, m.phrase);
    return art.crop === null ? [] : [{ art, section: sectionOf(card, m.phrase) }];
  });
  return (drawn.find((d) => d.section === 'places') ?? drawn[0])?.art ?? null;
}
