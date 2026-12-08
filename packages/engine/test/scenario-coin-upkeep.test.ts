// "Cumulative upkeep—Flip a coin", "Whenever you win a coin flip" and "Whenever you lose a coin flip ... any target of an opponent's choice" (Karplusan Minotaur).
// Pins: CR 702.24a (an age counter, then the cost for each age counter, or sacrifice), CR 705.2 (the call is the controller's; a flip is won or lost), CR 603.3d (the
// player who chooses the target), CR 603.2 (a trigger for a lost flip). The card is SYNTHETIC (src/cards/fixtures/synthetic-coin.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const MINOTAUR = 'SYNTHETIC Coin Minotaur';
const PLAINS = Array.from({ length: 12 }, () => 'Plains');

describe('the card is valid', () => {
  test(MINOTAUR, () => {
    expect(validateCard(syntheticCard(MINOTAUR))).toEqual([]);
  });

  test('a coin flip is the whole cost: a cost beside it is refused', () => {
    const card = syntheticCard(MINOTAUR);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const keyword = {
      kind: 'cumulativeUpkeep',
      cost: [{ kind: 'payLife', amount: 1 }],
      flipCoin: true,
    };
    const bad = {
      ...card,
      faces: [{ ...face, abilities: [{ kind: 'keyword', keyword }] }],
    } as never;
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

/** The Minotaur is in play for seat 0 with one age counter's worth to come: the upkeep of the next turn of seat 0. */
function atUpkeep(seed: number) {
  const g = scenario()
    .seed(seed)
    .seat(0)
    .life(20)
    .library(...PLAINS)
    .battlefield(MINOTAUR)
    .seat(1)
    .life(20)
    .library(...PLAINS)
    .at('precombatMain', { active: 1 })
    .build();
  g.advanceTo('upkeep', { turn: 'next' });
  return g;
}

describe('cumulative upkeep with a coin flip (CR 702.24a)', () => {
  test('the controller can sacrifice it instead of flipping', () => {
    const g = atUpkeep(1);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error(`expected the choice, got ${d?.kind}`);
    expect(d.options).toEqual(['Flip the coins', 'Sacrifice']);
    g.act(0).chooseOption('Sacrifice');
    g.passAll();
    g.expect.zone(MINOTAUR, 'graveyard');
  });

  test('flipping asks for the call; a won flip triggers the 1 damage, a lost flip lets the opponent choose', () => {
    let won = 0;
    let lost = 0;
    for (let seed = 1; seed <= 8; seed += 1) {
      const g = atUpkeep(seed);
      g.passAll();
      g.act(0).chooseOption('Flip the coins');
      g.act(0).chooseOption('Heads');
      g.passAll();
      const d = g.state.pending;
      if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
      // Heads won: seat 0 chooses; heads lost: seat 1 chooses, for the controller.
      if (d.seat === 0) {
        won += 1;
        expect(d.forController).toBeUndefined();
      } else {
        lost += 1;
        expect(d.seat).toBe(1);
        expect(d.forController).toBe(0);
      }
      g.act(d.seat).chooseTargets({ player: 0 });
      g.passAll();
      g.expect.life(0, 19);
      g.expect.invariants();
    }
    // Both results occur across seeds.
    expect(won).toBeGreaterThan(0);
    expect(lost).toBeGreaterThan(0);
  });
});
