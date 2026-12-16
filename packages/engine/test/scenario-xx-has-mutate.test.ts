// "Return target creature card with mutate from your graveyard to your hand" (Otrimi, the Ever-Playful): `ObjectFilter.hasMutate` (CR 702.140a) reads the mutate cost a card lists, from the
// card itself, so a creature card in a graveyard has it although it has no permanent to have a keyword. Cards are SYNTHETIC (src/cards/fixtures/synthetic-mutate.ts) except the real filler cards.
import { describe, expect, test } from 'vitest';
import { isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const RECALL = 'SYNTHETIC Mutate Recall'; // {B} sorcery
const DRAKE = 'SYNTHETIC Mutate Drake'; // a creature card with mutate
const WOLF = 'SYNTHETIC Mutate Wolf'; // another creature card with mutate
const HUMAN = 'SYNTHETIC Mutate Human'; // a creature card without mutate
const BEARS = 'Grizzly Bears';

const table = () =>
  scenario({ seats: 3 })
    .seat(0)
    .hand(RECALL)
    .battlefield('Swamp')
    .graveyard(DRAKE, HUMAN, BEARS)
    .seat(1)
    .graveyard(WOLF)
    .seat(2)
    .build();

describe('a creature card with mutate in a graveyard', () => {
  test('the card is valid and the selector is supported', () => {
    expect(validateCard(syntheticCard(RECALL))).toEqual([]);
    expect(isFeatureSupported('selector:hasMutate')).toBe(true);
  });

  test('only your own cards that list a mutate cost are legal targets', () => {
    const g = table();
    g.act(0).cast(RECALL, { targets: [DRAKE], pay: true });
    g.passAll();
    g.expect.zone(DRAKE, 'hand', { seat: 0 });
    g.expect.zone(HUMAN, 'graveyard', { seat: 0 });
    g.expect.zone(WOLF, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('a creature card without mutate and another player card are not targets (CR 115.1, 702.140a)', () => {
    const g = table();
    const spell = g.act(0).cast(RECALL);
    expect(() => spell.targets([HUMAN])).toThrow(/target|legal/i);
    expect(() => spell.targets([BEARS])).toThrow(/target|legal/i);
    expect(() => spell.targets([{ name: WOLF, seat: 1 }])).toThrow(/target|legal/i);
    spell.targets([DRAKE]).pay();
    g.passAll();
    g.expect.zone(DRAKE, 'hand', { seat: 0 });
  });

  test('without such a card in the graveyard the spell cannot be cast', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(RECALL)
      .battlefield('Swamp')
      .graveyard(HUMAN)
      .seat(1)
      .seat(2)
      .build();
    g.expect.illegal(0, { cast: RECALL });
  });
});
