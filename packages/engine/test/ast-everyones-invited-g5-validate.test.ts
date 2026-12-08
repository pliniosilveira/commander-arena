// Validation of the two nodes group G5 of the Everyone's Invited deck (issue 142) added: `dealDamageFromEach` with `amount: 'power'` (The Bears of Littjara, CR 120.3, 608.2h) and the
// choice `fromGraveyardOf` (Realmbreaker, CR 608.2d, 404.1). A node the engine does not run, or runs in one place only, is refused with a message, never accepted and half run.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, syntheticCard, validateCard } from '../src/index';

/** The card with the text of its spell replaced by `effect`. */
function withSpell(name: string, effect: unknown): CardDefinition {
  const card = syntheticCard(name);
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  return { ...card, faces: [{ ...face, spell: { effect } }] } as never;
}

const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);
const TIDE = 'SYNTHETIC Reckoning Tide';
const OWN = { kind: 'each', filter: { types: ['creature'], controller: 'you' } } as const;
const T1 = { kind: 'target', id: 't1' } as const;

describe("dealDamageFromEach with amount 'power'", () => {
  test('is valid; a number is still valid; any other word, 0 and 1.5 are not', () => {
    for (const amount of ['power', 1, 3]) {
      expect(
        messages(withSpell(TIDE, { kind: 'dealDamageFromEach', sources: OWN, to: T1, amount })),
        String(amount),
      ).not.toContain("dealDamageFromEach deals a positive whole number of damage, or 'power'");
    }
    for (const amount of ['toughness', 0, 1.5]) {
      expect(
        messages(withSpell(TIDE, { kind: 'dealDamageFromEach', sources: OWN, to: T1, amount })),
        String(amount),
      ).toContain("dealDamageFromEach deals a positive whole number of damage, or 'power'");
    }
  });
});

describe('a choice among the cards in the graveyard of one player (fromGraveyardOf)', () => {
  const move = (objects: unknown) =>
    withSpell(TIDE, { kind: 'moveToZone', objects, to: 'battlefield', tapped: true });
  const choose = (extra: Record<string, unknown>, zone = 'graveyard') => ({
    kind: 'choose',
    filter: { zone, types: ['land'], controller: 'you' },
    fromGraveyardOf: { kind: 'you' },
    ...extra,
  });

  test('names the graveyard as its zone', () => {
    expect(messages(move(choose({}))).join(' | ')).not.toContain('fromGraveyardOf');
    expect(messages(move(choose({}, 'exile'))).join(' | ')).toContain(
      'names the graveyard as its zone',
    );
  });

  test('is not combined with a choice from every graveyard, from the moved cards or an opponent’s choice', () => {
    for (const extra of [
      { fromAnyGraveyard: true },
      { fromMoved: true },
      { chosenBy: 'opponent' },
    ]) {
      expect(messages(move(choose(extra))).join(' | '), JSON.stringify(extra)).toContain(
        'names the graveyard as its zone',
      );
    }
  });
});
