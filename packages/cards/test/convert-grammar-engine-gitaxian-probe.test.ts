// Gitaxian Probe (top-1000 commander cards, group G1), read by the grammar and run by the engine. "Look at target player's hand." is the engine's `handCards` of a target player with no
// number (every card of the hand is named), followed by "Draw a card." The mana cost is one Phyrexian symbol, paid with {U} or 2 life.
// Pins: CR 115.1 (Targets: "target player" is chosen as the spell is cast), CR 402.3 (Hand: a hand is hidden, the player looks at it), CR 107.4f (Phyrexian mana: one mana of the colour or 2
// life), CR 121.1 (Drawing a card).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const PROBE = real('Gitaxian Probe');

const build = (seats = 3, ...mana: readonly string[]) => {
  const b = scenario({ seats })
    .define(PROBE)
    .seat(0)
    .hand(PROBE.name)
    .battlefield(...mana)
    .library('Forest', 'Forest', 'Forest');
  for (let s = 1; s < seats; s += 1)
    b.seat(s).hand('Island', 'Mountain').library('Island', 'Island');
  return b.at('precombatMain', { active: 0 }).build();
};

describe('Gitaxian Probe', () => {
  test('the spell reads as a look at the hand of a target player, then a draw', () => {
    const spell = PROBE.faces[0]?.spell;
    expect(spell?.targets).toEqual([{ id: 't1', what: { kind: 'player', filter: 'any' } }]);
    // No count: the whole hand is named.
    expect(spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'handCards', player: { kind: 'target', id: 't1' } },
        { kind: 'draw', player: { kind: 'you' }, count: 1 },
      ],
    });
  });

  test.each([1, 2])(
    'it can target the player in seat %i of three, and the controller draws',
    (target) => {
      const g = build(3, 'Island');
      g.act(0).cast(PROBE.name, { targets: [{ player: target as 1 | 2 }], pay: true });
      g.passAll();
      g.expect.zone(PROBE.name, 'graveyard', { seat: 0 });
      g.expect.handSize(0, 1);
      // Nothing is moved out of the hand that was looked at.
      g.expect.handSize(1, 2);
      g.expect.handSize(2, 2);
      g.expect.invariants();
    },
  );

  test('it can target the controller', () => {
    const g = build(2, 'Island');
    g.act(0).cast(PROBE.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('the Phyrexian symbol is paid with 2 life when there is no blue mana (CR 107.4f)', () => {
    const g = build(3);
    g.act(0).cast(PROBE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(0, 38);
    g.expect.handSize(0, 1);
  });

  test('a player with an empty hand is a legal target and the draw still happens', () => {
    const g = scenario({ seats: 3 })
      .define(PROBE)
      .seat(0)
      .hand(PROBE.name)
      .battlefield('Island')
      .library('Forest')
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(PROBE.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.handSize(2, 0);
    expect(g.state.pending?.kind).toBe('priority');
  });
});
