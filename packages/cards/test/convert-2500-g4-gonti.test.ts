// Gonti, Night Minister: the REAL Oracle text through the grammar with no override, played through applyAction. A creature that damages an opponent lets its controller keep that player's top
// card, castable with any mana; casting a card you don't own makes a Treasure.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { creature, real, settle } from './convert-2500-g2-helpers';

const GONTI = real('Gonti, Night Minister');
const BEAR = creature('Bear', '', 2, 2);
const STOLEN = creature('Stolen Imp', '', 3, 3, '{U}');

function build(seats: number, attacker: 0 | 1, victim: 0 | 1 | 2) {
  let b = scenario({ seats });
  for (const card of [GONTI, BEAR, STOLEN]) b = b.define(card);
  for (let i = 0; i < seats; i += 1)
    b = b
      .seat(i)
      .library(...(i === victim ? [STOLEN.name] : []), ...Array<string>(6).fill('Plains'));
  b = b.seat(0).battlefield(GONTI.name, 'Plains');
  b = b.seat(attacker).battlefield(BEAR.name);
  if (attacker !== 0) b = b.seat(attacker).battlefield('Plains');
  const g = b.at('precombatMain', { turn: 3, active: attacker }).build();
  g.advanceTo('declareAttackers');
  g.act(attacker).declareAttackers([{ attacker: BEAR.name, target: { player: victim } }]);
  g.advanceTo('postcombatMain');
  settle(g);
  return g;
}

type Game = ReturnType<typeof build>;
const treasures = (g: Game, seat: number) =>
  g.state.battlefield.filter((id) => {
    const o = g.state.objects[id];
    return o?.card === null && o.controller === seat;
  }).length;

describe('Gonti, Night Minister', () => {
  test.each([3, 4])(
    '%i seats: my creature takes the card, I cast it with any mana and make a Treasure',
    (seats) => {
      const g = build(seats, 0, 1);
      const card = g.state.exile.map((id) => g.state.objects[id]).find((o) => o?.owner === 1);
      expect(card?.exiledFaceDown).toBe(true);
      g.act(0).cast({ name: STOLEN.name, seat: 1 }, { pay: true });
      settle(g);
      expect(treasures(g, 0)).toBe(1);
    },
  );

  test("another player's creature gives that player the card, not me", () => {
    const g = build(3, 1, 2);
    const card = g.state.exile.map((id) => g.state.objects[id]).find((o) => o?.owner === 2);
    expect(card?.lookers).toEqual([1]);
    g.act(1).cast({ name: STOLEN.name, seat: 2 }, { pay: true });
    settle(g);
    expect(treasures(g, 1)).toBe(1);
    expect(treasures(g, 0)).toBe(0);
  });

  test('a creature that damages me gives nothing', () => {
    const g = build(3, 1, 0);
    expect(g.state.exile).toHaveLength(0);
  });
});
