// "You control enchanted creature." (Control Magic, Treachery, Confiscate and the Auras like them): a layer 2 control effect (CR 613.1b) of an Aura that makes its controller control the
// permanent it is attached to, for as long as the Aura is attached and has the ability (CR 611.3a, 613.1f), with the timestamp of the Aura (CR 613.7, 613.7e).
// Pins: CR 613.1b and 613.7 (layer 2), CR 611.3a (ends when the Aura leaves), CR 506.4 (the creature leaves combat when its controller changes), CR 302.6 (summoning sickness for
// the new controller), CR 108.3 and 110.2 (the owner and the entered-under controller do not change). SYNTHETIC cards of this file, Grizzly Bears, Serra Angel and the basic lands.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { attackCandidates } from '../src/rules/combat-legality';
import { controllerOf } from '../src/rules/control';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const MAGIC = 'SYNTHETIC Mind Seize'; // Enchant creature. You control enchanted creature.
const PURGE = 'SYNTHETIC Purge Aura'; // Instant. Destroy target enchantment.
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const magic = singleFaceCard({
  name: MAGIC,
  manaCost: ['2', 'U', 'U'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Enchant creature\nYou control enchanted creature.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    { kind: 'static', static: { kind: 'controlAttached', by: 'controller' } },
  ],
});

const purge = singleFaceCard({
  name: PURGE,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Destroy target enchantment.',
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['enchantment'] } },
      },
    ],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  },
});

/** Seat 0's precombat main phase with the Aura on seat 1's Bears; seat 2 has Serra Angel. */
function board(hand: readonly string[] = []): ScenarioGame {
  return scenario({ seats: 3 })
    .define(magic)
    .define(purge)
    .seat(0)
    .hand(...hand)
    .battlefield('Island', 'Island', 'Island', 'Plains')
    .battlefield(MAGIC, { attachedTo: BEARS })
    .library(...LIBRARY)
    .seat(1)
    .battlefield(BEARS)
    .library(...LIBRARY)
    .seat(2)
    .battlefield(ANGEL)
    .library(...LIBRARY)
    .at('precombatMain')
    .build();
}

const who = (g: ScenarioGame, name: string) => {
  const [found] = g.find({ name, zone: 'battlefield' });
  if (found === undefined) throw new Error(`${name} is not on the battlefield`);
  return controllerOf(g.state, found);
};

describe('"You control enchanted creature." (CR 613.1b)', () => {
  test('the Aura is a valid card', () => {
    expect(validateCard(magic)).toEqual([]);
  });

  test('the controller of the Aura controls the creature; the owner and the entered-under controller stay', () => {
    const g = board();
    expect(who(g, BEARS)).toBe(0);
    expect(g.object(g.id(BEARS)).owner).toBe(1);
    expect(g.object(g.id(BEARS)).controller).toBe(1);
  });

  test('a creature the Aura is not attached to is not affected, and neither is the Aura', () => {
    const g = board();
    expect(who(g, ANGEL)).toBe(2);
    expect(who(g, MAGIC)).toBe(0);
  });

  test('the view shows the creature on the Aura controller side for every seat', () => {
    const g = board();
    for (const seat of [0, 1, 2] as const) {
      expect(g.view(seat).battlefield.find((o) => o.name === BEARS)?.controller).toBe(0);
    }
  });

  test('cast on a creature, the Aura gives it to its controller, with the events, and it cannot attack yet (CR 302.6, 506.4)', () => {
    const g = scenario({ seats: 3 })
      .define(magic)
      .seat(0)
      .hand(MAGIC)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain')
      .build();
    expect(who(g, BEARS)).toBe(1);
    const mark = g.mark();
    g.act(0).cast(MAGIC, { targets: [BEARS], pay: true });
    g.passAll();
    expect(who(g, BEARS)).toBe(0);
    expect(g.eventsSince(mark)).toContainEqual(
      expect.objectContaining({ kind: 'controlChanged', from: 1, to: 0 }),
    );
    expect(attackCandidates(g.state, 0)).not.toContain(g.id(BEARS));
    g.expect.invariants();
  });

  test('it ends when the Aura leaves the battlefield: the creature goes back to its controller (CR 611.3a)', () => {
    const g = board([PURGE]);
    expect(who(g, BEARS)).toBe(0);
    const mark = g.mark();
    g.act(0).cast(PURGE, { targets: [MAGIC], pay: true });
    g.passAll();
    g.expect.zone(MAGIC, 'graveyard', { seat: 0 });
    expect(who(g, BEARS)).toBe(1);
    expect(g.eventsSince(mark)).toContainEqual(
      expect.objectContaining({ kind: 'controlChanged', from: 0, to: 1 }),
    );
    g.expect.invariants();
  });
});
