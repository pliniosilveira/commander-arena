/**
 * SYNTHETIC test data for the deck builder (issue 1174). None of these are real Scryfall objects: names, ids, ranks and
 * Oracle text are invented; the text only uses the wording the role patterns read.
 */
import type { CandidateCard } from '../src/build/index';
import type { ColorLetter, StoredCard } from '../src/types';
import { basicLand, type CardOptions, card } from './validate-helpers';

export function ranked(name: string, rank: number | null, options: CardOptions = {}): StoredCard {
  return { ...card(name, options), edhrecRank: rank };
}

export function candidate(stored: StoredCard, supported = true): CandidateCard {
  return { stored, supported };
}

export const RAMP_TEXT = '{T}: Add {C}.';
export const DRAW_TEXT = 'When this enters, draw two cards.';
export const REMOVAL_TEXT = 'Destroy target creature.';
export const WIPE_TEXT = 'Destroy all creatures.';

let rank = 0;

/** `count` cards of one job, most popular first, all supported and colorless unless `identity` says otherwise. */
export function many(
  label: string,
  count: number,
  options: CardOptions = {},
  identity: readonly ColorLetter[] = [],
): CandidateCard[] {
  return Array.from({ length: count }, (_, i) => {
    rank += 1;
    return candidate(
      ranked(`Synthetic ${label} ${String(i + 1).padStart(2, '0')}`, rank, {
        identity,
        ...options,
      }),
    );
  });
}

/** A pool that can fill a whole two-color (G, B) deck: every job, plain creatures, nonbasic lands and basics. */
export function fullPool(): CandidateCard[] {
  return [
    ...many('Ramp Rock', 15, { typeLine: 'Artifact', text: RAMP_TEXT }),
    ...many('Draw Spell', 15, { typeLine: 'Sorcery', text: 'Draw two cards.' }, ['B']),
    ...many('Removal Spell', 12, { typeLine: 'Instant', text: REMOVAL_TEXT }, ['B']),
    ...many('Wipe Spell', 4, { typeLine: 'Sorcery', text: WIPE_TEXT }, ['B']),
    ...many('Plain Creature', 60, { typeLine: 'Creature — Synthetic', text: '' }, ['G']),
    ...many('Utility Land', 20, { typeLine: 'Land', text: '{T}: Add {C}.' }),
    candidate(basicLand('Forest', 'G')),
    candidate(basicLand('Swamp', 'B')),
  ];
}
