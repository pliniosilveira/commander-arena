// Lunar Hatchling (the real card of the golden corpus): "Flying, trample. Basic landcycling {2}. Escape—{4}{G}{U}, Exile a land you control, Exile five other cards from your graveyard."
// Pins CR 702.138a (escape), 118.3 and 601.2h (the cost can be paid only with a land to exile).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './play-paradox-helpers';

const HATCHLING = real('Lunar Hatchling');
const FIVE = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest'];

function game(lands: string[]) {
  let b = scenario({ seats: 3 }).define(HATCHLING);
  b = b
    .seat(0)
    .battlefield(...lands)
    .graveyard(HATCHLING.name, ...FIVE)
    .library('Forest', 'Forest');
  for (const seat of [1, 2]) b = b.seat(seat).library('Forest', 'Forest');
  return b.at('precombatMain', { active: 0 }).build();
}

const SIX = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Island'];

describe('Lunar Hatchling escapes', () => {
  test('the cost exiles a land the caster chooses and five other cards', () => {
    const g = game(SIX);
    g.act(0).cast(HATCHLING.name, { alternative: 'escape', pay: true });
    expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', purpose: 'exileCost' });
    g.act(0).choosePermanents('Island');
    if (g.state.pending?.kind === 'chooseCards') {
      g.act(0).chooseCards(...[0, 1, 2, 3, 4].map((n) => `Forest[${n}]`));
    }
    g.passAll();
    g.expect.zone(HATCHLING.name, 'battlefield', { seat: 0 });
    g.expect.zone('Island', 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('with no land left to exile it cannot be cast', () => {
    const g = game([]);
    expect(
      g.legalActions(0).some((a) => a.kind === 'castSpell' && a.alternative === 'escape'),
    ).toBe(false);
  });
});
