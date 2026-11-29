// Panoptic Projektor (a gap group of the Disguise deck), read from the golden corpus through the grammar and played with the scenario DSL on three seats.
// Pins: CR 601.2f, 118.7a and 708.4 ("The next face-down creature spell you cast this turn costs {3} less to cast": the face-down cast, {3}, becomes free, the effect is used up by
// it, a creature spell cast face up does not use it), CR 603.2d and 701.40b ("If turning a face-down permanent face up causes a triggered ability of a permanent you control to
// trigger, that ability triggers an additional time": a watcher of the controller triggers twice, one of another player once; two Projektors make three). The morph creature
// and the watcher are fixtures of the engine (SYNTHETIC).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const PROJEKTOR = real('Panoptic Projektor');
const BEAR = 'SYNTHETIC Morph Bear'; // {2}{G}{G} 4/4, morph {1}{G}; cast face down for {3}
const GAIN = 'SYNTHETIC Turn-Up Gain'; // whenever a permanent is turned face up (any player's), you gain 1 life
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

describe('Panoptic Projektor: the next face-down creature spell costs {3} less', () => {
  test('tapped, it makes the next face-down cast free, and only that one', () => {
    const g = scenario({ seats: 3 })
      .define(PROJEKTOR)
      .seat(0)
      .hand(BEAR, BEAR)
      .battlefield(PROJEKTOR.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.illegal(0, { cast: `${BEAR}[0]`, alternative: 'morph' });
    g.act(0).activate(PROJEKTOR.name);
    g.passAll();
    g.expect.legal(0, { cast: `${BEAR}[0]`, alternative: 'morph' });
    g.act(0).cast(`${BEAR}[0]`, { alternative: 'morph', pay: true });
    g.passAll();
    expect(Object.values(g.state.objects).filter((o) => o.faceDown !== undefined)).toHaveLength(1);
    // Used up: with no mana the second one can't be cast face down.
    g.expect.illegal(0, { cast: BEAR, alternative: 'morph' });
    g.expect.invariants();
  });
});

describe('Panoptic Projektor: triggers caused by turning a permanent face up', () => {
  const build = (projektors: number, watcherSeat: 0 | 2) => {
    let b = scenario({ seats: 3 })
      .define(PROJEKTOR)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield('Forest', { count: 2 });
    for (let i = 0; i < projektors; i += 1) b = b.battlefield(PROJEKTOR.name);
    b = b.battlefield(BEAR, { faceDown: 'morph' });
    if (watcherSeat === 0) b = b.battlefield(GAIN);
    b = b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER);
    if (watcherSeat === 2) b = b.battlefield(GAIN);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('a watcher of the controller triggers twice', () => {
    const g = build(1, 0);
    g.act(0).turnFaceUp(BEAR, { pay: true });
    expect(g.state.stack).toHaveLength(2);
    g.passAll();
    g.expect.life(0, 22);
  });

  test('two Projektors make it three', () => {
    const g = build(2, 0);
    g.act(0).turnFaceUp(BEAR, { pay: true });
    expect(g.state.stack).toHaveLength(3);
    g.passAll();
    g.expect.life(0, 23);
  });

  test('a watcher another player controls triggers once: it is not a permanent you control', () => {
    const g = build(1, 2);
    g.act(0).turnFaceUp(BEAR, { pay: true });
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    g.expect.life(2, 21);
  });
});
