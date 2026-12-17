// Merciless Rage deck (issue 203), Aeon Engine read from its real Oracle text and run by the engine: "This artifact enters tapped." and "{T}, Exile this artifact: Reverse the
// game's turn order." No Comprehensive Rule defines reversing: the basis is the card's rulings of 2019-08-23 on top of CR 103.1 (the default turn order proceeds clockwise),
// CR 101.4 (APNAP uses the turn order), CR 614.1c / 614.12 (enters tapped) and CR 602.2 (activating an ability, its cost). The scenarios hold for any number of seats.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const ENGINE = 'Aeon Engine';
const FILLER = Array.from({ length: 12 }, () => 'Island');

const aeon = real(ENGINE);

/** `n` seats; seat 0 is active at its precombat main, with the Engine in hand (and five mana) or on the battlefield. */
function table(n: number, where: 'hand' | 'battlefield', untapped = true): ScenarioGame {
  const b = scenario({ seats: n }).define(aeon);
  for (let seat = 0; seat < n; seat += 1) b.seat(seat).library(...FILLER);
  const s0 = b.seat(0);
  if (where === 'hand') s0.hand(ENGINE).pool('CCCCC');
  else s0.battlefield(ENGINE, { tapped: !untapped });
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** The seat of each turn from the next one on, `turns` of them. */
function seatsOfNextTurns(g: ScenarioGame, turns: number): number[] {
  const seen: number[] = [];
  for (let i = 0; i < turns; i += 1) {
    g.advanceTo('upkeep', { turn: 'next' });
    seen.push(g.state.turn.activeSeat);
  }
  return seen;
}

describe('Aeon Engine', () => {
  test('the lowering is the enters-tapped clause and an activated ability that reverses the turn order', () => {
    const abilities = aeon.faces[0]?.abilities ?? [];
    expect(abilities).toHaveLength(2);
    expect(abilities).toContainEqual({
      kind: 'activated',
      cost: [{ kind: 'tap' }, { kind: 'exileThis' }],
      effect: { kind: 'reverseTurnOrder' },
    });
  });

  test('it enters tapped, and cannot be used the turn it is cast', () => {
    const g = table(3, 'hand');
    g.act(0).cast(ENGINE, { pay: true });
    g.passAll();
    g.expect.zone(ENGINE, 'battlefield');
    g.expect.tapped(ENGINE);
    expect(g.legalActions(0).some((a) => a.kind === 'activate')).toBe(false);
  });

  test('three seats: tap and exile it, and the next turns go 2, 1, 0', () => {
    const g = table(3, 'battlefield');
    g.act(0).activate(ENGINE);
    g.passAll();
    g.expect.zone(ENGINE, 'exile');
    expect(g.state.turnOrderReversed).toBe(true);
    g.expect.eventLog([{ kind: 'turnOrderReversed', reversed: true }]);
    expect(seatsOfNextTurns(g, 3)).toEqual([2, 1, 0]);
    g.expect.invariants();
  });

  test('four seats: the next turns go 3, 2, 1, 0 (ruling: the next turn is the previous seat’s)', () => {
    const g = table(4, 'battlefield');
    g.act(0).activate(ENGINE);
    g.passAll();
    expect(seatsOfNextTurns(g, 4)).toEqual([3, 2, 1, 0]);
    g.expect.invariants();
  });

  test('the cost taps it: a tapped Engine cannot be activated', () => {
    expect(
      table(3, 'battlefield')
        .legalActions(0)
        .some((a) => a.kind === 'activate'),
    ).toBe(true);
    const g = table(3, 'battlefield', false);
    expect(g.legalActions(0).some((a) => a.kind === 'activate')).toBe(false);
  });

  test('two seats: the order stays 1, 0, 1 (ruling: no change with two players)', () => {
    const g = table(2, 'battlefield');
    g.act(0).activate(ENGINE);
    g.passAll();
    expect(seatsOfNextTurns(g, 3)).toEqual([1, 0, 1]);
  });
});
