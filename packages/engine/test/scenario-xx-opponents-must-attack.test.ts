// Seeker of Slaanesh: "Each opponent must attack with at least one creature each combat if able." (the SYNTHETIC permanent has the `opponentsMustAttack` static ability).
// Pins: CR 508.1d (a requirement to attack is obeyed as far as possible, never by paying a cost), CR 604.1 (a static ability of a permanent), for every opponent of three seats.
// The CR text could not be checked in this sandbox (no copy of the rules file).
import { describe, expect, test } from 'vitest';
import { getLegalActions, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SEEKER = 'SYNTHETIC Seeker Daemon';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const seeker = singleFaceCard({
  name: SEEKER,
  manaCost: ['2', 'B'],
  types: ['creature'],
  subtypes: ['Demon'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 2,
  toughness: 2,
  oracleText: 'Each opponent must attack with at least one creature each combat if able.',
  abilities: [{ kind: 'static', static: { kind: 'opponentsMustAttack' } }],
});

const build = (active: 0 | 1 | 2) =>
  scenario({ seats: 3 })
    .define(seeker)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(SEEKER, BEARS)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .at('precombatMain', { active })
    .build();

describe('the card is valid', () => {
  test('the node validates', () => {
    expect(validateCard(seeker)).toEqual([]);
  });
});

describe('each opponent of the controller must attack with at least one creature', () => {
  test.each([1, 2] as const)(
    'seat %i: an empty declaration is refused, any one attacker is legal',
    (seat) => {
      const g = build(seat);
      g.advanceTo('declareAttackers', { attack: false });
      const d = g.state.pending;
      if (d?.kind !== 'declareAttackers') throw new Error('expected declareAttackers');
      expect(d.mustAttackWithOne).toBe(true);
      expect(d.mustAttack).toEqual([]);
      expect(g.act(seat).try.declareAttackers([]).ok).toBe(false);
      const listed = getLegalActions(g.state, seat).filter((a) => a.kind === 'declareAttackers');
      expect(listed.length).toBeGreaterThan(0);
      expect(listed.every((a) => a.kind === 'declareAttackers' && a.attacks.length > 0)).toBe(true);
      g.act(seat).declareAttackers([{ attacker: BEARS, target: { player: 0 } }]);
      g.expect.combat({ attackers: [BEARS] });
    },
  );

  test('the controller is not required to attack on their own turn', () => {
    const g = build(0);
    g.advanceTo('declareAttackers', { attack: false });
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers') throw new Error('expected declareAttackers');
    expect(d.mustAttackWithOne).toBeUndefined();
    expect(g.act(0).try.declareAttackers([]).ok).toBe(true);
  });

  test('without the permanent an opponent need not attack', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(1).try.declareAttackers([]).ok).toBe(true);
  });

  test('a player with no creature able to attack is not required to (nothing to declare)', () => {
    const g = scenario({ seats: 3 })
      .define(seeker)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SEEKER)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('endOfCombat', { attack: false });
    g.expect.step('endOfCombat', { active: 1 });
  });
});
