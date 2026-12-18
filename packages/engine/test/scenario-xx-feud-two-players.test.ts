// "As this enchantment enters, choose two players. If a source controlled by one of the chosen players would deal damage to the other chosen player or a permanent that player controls,
// that source deals double that damage to that player or permanent instead." (Bitter Feud): `asEntersChoose` of `twoPlayers` and the `damageDouble` of `recipients`
// `betweenChosenPlayers`. Pins: CR 614.12a (the choice is made as it enters), CR 607.2d (the replacement reads that choice), CR 614.1a and 120.3 (the same source deals the doubled
// damage), the Scryfall ruling that any damage of a source a chosen player controls counts, not only combat damage. Played at 3 seats. Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-damage-bonus.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import type { SeatId } from '../src/index';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const FEUD = 'SYNTHETIC Feud Sigil';
const BOLT = 'Lightning Bolt';
const V33 = 'SYNTHETIC Vanilla 3/3';
const V55 = 'SYNTHETIC Vanilla 5/5';

/** The Sigil on seat 0's battlefield, having chosen seats 1 and 2; `active` holds a Lightning Bolt and a Mountain. */
const game = (active: SeatId) => {
  const b = scenario({ seats: 3 });
  b.seat(0).battlefield(FEUD, { chosen: { players: [1, 2] } });
  b.seat(1).battlefield(V55, { label: 'big1' });
  b.seat(2).battlefield(V33, { label: 'mid2' });
  b.seat(active).hand(BOLT).battlefield('Mountain');
  return b.at('precombatMain', { active, turn: active + 1 }).build();
};

describe('damage between the two chosen players', () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(FEUD))).toEqual([]);
  });

  test('a source of one chosen player deals double to the other chosen player', () => {
    const g = game(1);
    g.act(1).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 34);
    g.expect.invariants();
  });

  test('and to a permanent the other chosen player controls, either way round', () => {
    const g = game(2);
    g.act(2).cast(BOLT, { targets: ['big1'], pay: true });
    g.passAll();
    g.expect.zone(V55, 'graveyard', { seat: 1 });
  });

  test('damage to a player who was not chosen is not doubled', () => {
    const g = game(1);
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('a source of a player who was not chosen is not doubled, even to a chosen player', () => {
    const g = game(0);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
  });

  test("a chosen player's damage to their own permanent is not doubled", () => {
    const g = game(2);
    g.act(2).cast(BOLT, { targets: ['mid2'], pay: true });
    g.passAll();
    g.expect.zone(V33, 'graveyard', { seat: 2 });
    const g2 = game(1);
    g2.act(1).cast(BOLT, { targets: ['big1'], pay: true });
    g2.passAll();
    g2.expect.damage('big1', 3);
  });
});

describe('the choice as it enters', () => {
  test('every pair of players is offered once, and the answer is kept', () => {
    const b = scenario({ seats: 3 });
    b.seat(0).hand(FEUD).battlefield('Mountain', { count: 5 });
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).cast(FEUD, { pay: true });
    g.passAll();
    const pending = g.state.pending;
    expect(pending?.kind === 'chooseOption' ? pending.options : []).toEqual([
      'seat:0+seat:1',
      'seat:0+seat:2',
      'seat:1+seat:2',
    ]);
    g.act(0).chooseOption('seat:0+seat:2');
    expect(g.object(FEUD).chosen?.players).toEqual([0, 2]);
  });
});
