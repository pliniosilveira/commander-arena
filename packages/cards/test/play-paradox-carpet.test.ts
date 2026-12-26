// Carpet of Flowers (the real card of the golden corpus): "At the beginning of each of your main phases, if you haven't added mana with this ability this turn, you may add X mana of any
// one color, where X is the number of Islands target opponent controls." Pins CR 603.4 (intervening "if"), 505.1 (main phases) and the ruling that a different opponent can be chosen.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './play-paradox-helpers';

const CARPET = real('Carpet of Flowers');

function game() {
  let b = scenario({ seats: 3 }).define(CARPET);
  b = b.seat(0).battlefield(CARPET.name).library('Forest', 'Forest');
  b = b.seat(1).battlefield('Island', 'Island').library('Forest', 'Forest');
  b = b.seat(2).battlefield('Island', 'Island', 'Island').library('Forest', 'Forest');
  return b.at('upkeep', { active: 0 }).build();
}

type Game = ReturnType<typeof game>;

/** Passes until the trigger asks for its target. */
function untilTargets(g: Game) {
  g.advanceTo('precombatMain');
  if (g.state.pending?.kind !== 'targets') throw new Error(`got ${g.state.pending?.kind}`);
}

const pool = (g: Game) => g.state.seats[0]?.manaPool.length ?? 0;

describe('Carpet of Flowers', () => {
  test('adds one mana of the chosen color for each Island of the chosen opponent, once a turn', () => {
    const g = game();
    untilTargets(g);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseOption('{G}');
    expect(pool(g)).toBe(3);
    g.advanceTo('postcombatMain');
    g.expect.stack([]);
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test('declined in the first main phase, it triggers again in the second', () => {
    const g = game();
    untilTargets(g);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.act(0).decline();
    g.advanceTo('postcombatMain');
    expect(g.state.pending?.kind).toBe('targets');
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseOption('{R}');
    expect(pool(g)).toBe(2);
  });
});
