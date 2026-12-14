// Dimir Charm (third mode): "Look at the top three cards of target player's library. Put one back and the rest into that player's graveyard."
// CR 401.2 (a library's order is hidden), 701.20e (look), 404.1 (cards go to their owner's graveyard), 608.2d. The `lookAtTop` effect with `from` and `take.to: 'top'`.
// The spell is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { applyAction } from '../src/index';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';
import { graveyardNames, libraryNames } from './scry-helpers';

const PEEK = singleFace({
  name: 'SYNTHETIC Peek And Bury',
  manaCost: ['U', 'B'],
  types: ['instant'],
  colors: ['U', 'B'],
  colorIdentity: ['U', 'B'],
  oracleText:
    "SYNTHETIC: look at the top three cards of target player's library. Put one back and the rest into that player's graveyard.",
  spell: {
    targets: [{ id: 'p', what: { kind: 'player', filter: 'any' } }],
    effect: {
      kind: 'lookAtTop',
      count: 3,
      from: { kind: 'target', id: 'p' },
      take: { filter: {}, max: 1, min: 1, hidden: true, to: 'top' },
      rest: 'graveyard',
    },
  },
});

function game(seats: 2 | 3 = 2) {
  let b = scenario({ seats }).define(PEEK).seat(0).hand(PEEK.name).pool('UB');
  b = b.seat(1);
  for (const [i, name] of ['Island', 'Forest', 'Plains', 'Mountain'].entries()) {
    b = b.library(name, { label: String.fromCharCode(97 + i) });
  }
  if (seats === 3) b = b.seat(2);
  return b.build();
}

describe('look at the top of target player’s library, put one back and the rest into their graveyard', () => {
  test('the shape is a valid card', () => {
    expect(validateCard(PEEK)).toEqual([]);
  });

  test.each([2, 3] as const)(
    'the caster chooses which stays; the others go to that player’s graveyard (%i seats)',
    (seats) => {
      const g = game(seats);
      g.act(0).cast(PEEK.name, { targets: [{ player: 1 }], pay: true });
      g.passAll();
      const d = chooseCardsDecision(g);
      expect(d.seat).toBe(0);
      expect(d.min).toBe(1);
      expect(d.max).toBe(1);
      expect(d.legal).toEqual(['a', 'b', 'c'].map((l) => g.id(l)));
      g.act(0).chooseCards('b');
      expect(libraryNames(g, 1)).toEqual(['Forest', 'Mountain']);
      expect(graveyardNames(g, 1).sort()).toEqual(['Island', 'Plains']);
      expect(graveyardNames(g, 0)).toEqual(['SYNTHETIC Peek And Bury']);
      g.expect.invariants();
    },
  );

  test('exactly one card must be chosen', () => {
    const g = game();
    g.act(0).cast(PEEK.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    const before = g.hash();
    for (const objects of [[], [g.id('a'), g.id('b')], [g.id('d')]]) {
      expect(applyAction(g.state, 0, { kind: 'chooseCards', objects }).ok).toBe(false);
    }
    expect(g.hash()).toBe(before);
  });
});
