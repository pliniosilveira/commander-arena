// "You get that many additional upkeep steps after this phase" (Obeka, Splitter of Seconds; issue 1130): the effect `extraBeginningPhase` with `upkeepOnly`, a beginning phase whose untap
// and draw steps are skipped, added after the combat phase a combat damage trigger resolves in.
// Pins: CR 500.10 (an added step outside its phase is that phase, its other steps skipped), CR 500.10a ("you get" adds nothing in another player's turn), CR 500.8 (the most recently created
// phase occurs first; ruling 2024-04-12 of Obeka: an additional combat added later happens before the beginning phases), CR 500.11.
// Cards: SYNTHETIC Splitter Ogre and SYNTHETIC Upkeep Witness (src/cards/fixtures/synthetic-hashaton-g7.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const OGRE = 'SYNTHETIC Splitter Ogre';
const WITNESS = 'SYNTHETIC Upkeep Witness';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

type Game = ReturnType<ReturnType<typeof scenario>['build']>;

const stepsSince = (g: Game, from: number): string[] =>
  g.events.slice(from).flatMap((e) => (e.kind === 'stepBegan' ? [e.step] : []));

describe('where the effect is valid', () => {
  test('the fixtures are valid', () => {
    expect(validateCard(syntheticCard(OGRE))).toEqual([]);
    expect(validateCard(syntheticCard(WITNESS))).toEqual([]);
  });

  test('an added upkeep step is refused outside a triggered ability of combat damage', () => {
    const card = syntheticCard(WITNESS);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const on = (
      trigger: unknown,
      effect: unknown = { kind: 'extraBeginningPhase', upkeepOnly: true },
    ) =>
      ({
        ...card,
        faces: [{ ...face, abilities: [{ kind: 'triggered', trigger, effect }] }],
      }) as never;
    for (const trigger of [
      { kind: 'upkeep', whose: 'you' },
      { kind: 'step', step: 'main2', whose: 'you' },
      { kind: 'attacks', what: { kind: 'this' } },
    ]) {
      expect(validateCard(on(trigger)).length, JSON.stringify(trigger)).toBeGreaterThan(0);
    }
    const damage = { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' };
    expect(validateCard(on(damage))).toEqual([]);
    // a whole beginning phase stays refused there
    expect(validateCard(on(damage, { kind: 'extraBeginningPhase' })).length).toBeGreaterThan(0);
    expect(
      validateCard(on(damage, { kind: 'extraBeginningPhase', upkeepOnly: false })).length,
    ).toBeGreaterThan(0);
  });
});

describe('the order of the added phases (CR 500.8)', () => {
  test('the additional combat created after the upkeep step happens first, then the upkeep step, then the second main phase', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(OGRE)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(OGRE);
    g.advanceTo('combatDamage', { block: false });
    const from = g.events.length;
    // the added combat: the Ogre is tapped, so nothing attacks
    g.advanceTo('postcombatMain');
    expect(stepsSince(g, from)).toEqual([
      'endOfCombat',
      'beginningOfCombat',
      'declareAttackers',
      'endOfCombat',
      'upkeep',
      'postcombatMain',
    ]);
    g.expect.invariants();
  });
});

describe('"you get": only in the turn of the controller (CR 500.10a)', () => {
  test('a trigger of the defending player adds nothing; one of the active player adds two', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', WITNESS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(WITNESS)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Grizzly Bears', { player: 1 });
    g.advanceTo('combatDamage', { block: false });
    const from = g.events.length;
    for (let i = 0; i < 6 && g.state.turn.step !== 'postcombatMain'; i += 1) {
      if (g.state.pending?.kind === 'orderTriggers') {
        g.act(g.state.pending.seat).orderTriggers(0);
        continue;
      }
      g.advanceTo('postcombatMain');
    }
    // seat 0's Witness: two upkeep steps; seat 1's Witness: none
    expect(stepsSince(g, from)).toEqual(['endOfCombat', 'upkeep', 'upkeep', 'postcombatMain']);
  });
});
