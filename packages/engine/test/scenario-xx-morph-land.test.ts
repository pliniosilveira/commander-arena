// Morph on a land card (CR 702.37a, 702.37c, 702.37d, 708.4, 305.1, 116.2b): a land card with morph is cast, not played, as a 2/2 face-down creature spell for {3}; it enters
// as a face-down creature; turned face up for the morph cost it is a land again. Card is SYNTHETIC (src/cards/fixtures/synthetic-morph.ts).
import { describe, expect, test } from 'vitest';
import { isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const CAVERN = 'SYNTHETIC Morph Cavern'; // Land, {T}: Add {C}, morph {2}
type Builder = ReturnType<typeof scenario>;

function game(mine: (b: Builder) => Builder): ScenarioGame {
  return mine(scenario().seat(0).life(20).library('Plains', 'Plains', 'Plains'))
    .seat(1)
    .life(20)
    .library('Plains', 'Plains', 'Plains')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}
const resolveTop = (g: ScenarioGame): void => {
  g.pass();
  g.pass();
};
const withForests =
  (n: number, ...hand: string[]) =>
  (b: Builder) =>
    b
      .seat(0)
      .hand(...hand)
      .battlefield('Forest', { count: n })
      .seat(0);

describe('a land card with morph', () => {
  test('is valid and supported (CR 702.37a: the card is cast face down as a creature)', () => {
    expect(validateCard(syntheticCard(CAVERN))).toEqual([]);
    expect(isFeatureSupported('castAlternative:morph')).toBe(true);
  });

  test('is offered as a cast with the morph alternative for {3}, not for less', () => {
    const g = game(withForests(3, CAVERN));
    g.expect.legal(0, { cast: CAVERN, alternative: 'morph' });
    const poor = game(withForests(2, CAVERN));
    poor.expect.illegal(0, { cast: CAVERN, alternative: 'morph' });
  });

  test('cannot be cast face up: a land is played, never cast (CR 305.1)', () => {
    const g = game(withForests(3, CAVERN));
    g.expect.illegal(0, { cast: CAVERN });
  });

  test('can still be played face up as a land, which does not make it face down', () => {
    const g = game((b) => b.seat(0).hand(CAVERN));
    g.expect.legal(0, { playLand: CAVERN });
    g.act(0).playLand(CAVERN);
    expect(g.object(CAVERN).faceDown).toBeUndefined();
    g.expect.derived(CAVERN, { types: ['land'] });
  });

  test('cast face down it is a creature spell, not a land play (CR 708.4)', () => {
    const g = game(withForests(3, CAVERN));
    g.act(0).cast(CAVERN, { alternative: 'morph', pay: true });
    expect(g.object(CAVERN).faceDown?.by).toBe('morph');
    g.expect.derived(CAVERN, { types: ['creature'], subtypes: [] });
    g.expect.pt(CAVERN, 2, 2);
    g.expect.invariants();
  });

  test('it does not use the land drop, and a used land drop does not stop the cast', () => {
    const g = game(withForests(3, CAVERN, 'Plains', 'Plains'));
    g.act(0).playLand('Plains[0]');
    g.expect.illegal(0, { playLand: 'Plains[1]' });
    g.expect.legal(0, { cast: CAVERN, alternative: 'morph' });
    g.act(0).cast(CAVERN, { alternative: 'morph', pay: true });
    resolveTop(g);
    expect(g.object(CAVERN).zone).toBe('battlefield');
    const fresh = game(withForests(3, CAVERN, 'Plains'));
    fresh.act(0).cast(CAVERN, { alternative: 'morph', pay: true });
    resolveTop(fresh);
    fresh.expect.legal(0, { playLand: 'Plains' }); // casting it face down did not use the drop
  });

  test('resolves into a face-down creature with no mana ability (CR 708.2)', () => {
    const g = game(withForests(3, CAVERN));
    g.act(0).cast(CAVERN, { alternative: 'morph', pay: true });
    resolveTop(g);
    expect(g.object(CAVERN).zone).toBe('battlefield');
    g.expect.derived(CAVERN, { types: ['creature'] });
    g.expect.pt(CAVERN, 2, 2);
    expect(() => g.act(0).tapForMana(CAVERN)).toThrow(/no mana ability/);
    g.expect.invariants();
  });

  test('turned face up for {2} it is a land again, with its mana ability (CR 702.37e)', () => {
    const g = game((b) =>
      b
        .seat(0)
        .battlefield(CAVERN, { faceDown: 'morph' })
        .battlefield('Forest', { count: 2 })
        .seat(0),
    );
    g.expect.legal(0, { turnFaceUp: CAVERN });
    g.act(0).turnFaceUp(CAVERN, { pay: true });
    expect(g.object(CAVERN).faceDown).toBeUndefined();
    g.expect.derived(CAVERN, { types: ['land'] });
    g.expect.stack([]);
    g.act(0).tapForMana(CAVERN);
    g.expect.pool(0, 'C');
    g.expect.invariants();
  });

  test('cast, resolve, turn face up and tap for mana over one turn', () => {
    const g = game(withForests(5, CAVERN));
    g.act(0).cast(CAVERN, { alternative: 'morph', pay: true });
    resolveTop(g);
    g.act(0).turnFaceUp(CAVERN, { pay: true });
    g.expect.derived(CAVERN, { types: ['land'] });
    g.act(0).tapForMana(CAVERN);
    g.expect.pool(0, 'C');
    g.expect.invariants();
  });
});
