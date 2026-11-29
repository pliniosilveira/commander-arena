// Planar Portal deck, dice group: Ebony Fly read from its real Oracle text and run by the engine.
// "{4}: Roll a d6. Until end of turn, you may have this artifact become an X/X Insect artifact creature with flying, where X is the result."
// Pins: CR 706.1, 706.2 (the d6 is rolled as the ability resolves, X is its result), CR 608.2d (the controller chooses as the ability resolves, after seeing the result: declining
// leaves nothing to choose later in the turn), CR 205.1b (the artifact keeps its types and gets creature and Insect), CR 613.1d, 613.1f, 613.4b (types, flying, base power and toughness
// X/X), CR 514.2 (until end of turn).
import { nextInt } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const FLY = real('Ebony Fly');
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

/** Seat 0 has the Fly and four Islands, ready to activate its {4} ability (the first is the mana ability). */
function board(seed: number): ScenarioGame {
  const b = scenario().seed(seed).define(FLY);
  b.seat(0)
    .library(...Array.from({ length: 5 }, () => 'Island'))
    .battlefield(FLY.name, { label: 'fly' })
    .battlefield('Island', { count: 4 });
  b.seat(1).library(...Array.from({ length: 5 }, () => 'Plains'));
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Activates the {4} ability (the second activated one: the first is the mana ability) and resolves it up to the question. */
function activate(g: ScenarioGame): void {
  g.act(0).activate('fly', { pay: true });
  g.passAll();
}

describe('Ebony Fly', () => {
  test('rolls a d6 and, when the controller accepts, becomes an X/X Insect artifact creature with flying, X the result', () => {
    for (const seed of SEEDS) {
      const g = board(seed);
      const x = (nextInt(g.state.rng, 6)[0] ?? -1) + 1;
      activate(g);
      expect(g.state.pending?.kind).toBeDefined();
      g.act(0).accept();
      g.expect.pt('fly', x, x);
      g.expect.derived('fly', {
        types: ['artifact', 'creature'],
        subtypes: ['Insect'],
        keywords: ['flying'],
      });
    }
  });

  test('the controller may decline after seeing the result, and the Fly stays a plain artifact (ruling: no later choice)', () => {
    const g = board(2);
    activate(g);
    g.act(0).decline();
    g.expect.derived('fly', { types: ['artifact'], subtypes: [], keywords: [] });
    g.expect.noEvent({ kind: 'dieRolled', seat: 1 });
    expect(g.events.filter((e) => e.kind === 'dieRolled')).toHaveLength(1);
  });

  test('it is a creature only until end of turn (CR 514.2)', () => {
    const g = board(3);
    activate(g);
    g.act(0).accept();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.derived('fly', { types: ['artifact'], keywords: [] });
  });
});
