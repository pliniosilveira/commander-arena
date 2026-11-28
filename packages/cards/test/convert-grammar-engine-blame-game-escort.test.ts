// Blame Game deck, the Otherworldly Escort group: the real card read from its REAL Oracle text (the golden corpus) through the grammar with no override, and run by the engine as the parser wrote
// it, at three and four seats. Pins: CR 603.4 and 603.10a (the intervening "if" of a dies trigger asks what the creature was as it died: not a Spirit), CR 400.7 and 122.6 (it comes back as a
// new object with four charge counters as it enters), CR 205.3d and 613.1d (the new object has exactly the creature types Spirit and Detective for as long as it stays, the card types
// staying), CR 120.3 (the creature that dealt damage to the controller this turn, combat or not, and still the same object) and CR 608.2b (the target is checked again as the ability resolves).
// The grammar's own cases and near misses are in `parser-escort.test.ts`.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const entry = GOLDEN.find((c) => c.name === name);
  if (entry === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(entry), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const ESCORT = 'Otherworldly Escort';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

describe('the real card', () => {
  test('the AST the grammar writes: a dies trigger that returns the card and makes it a Spirit Detective, and the destroy ability', () => {
    const face = real(ESCORT).faces[0];
    expect(face?.abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'flash' } },
      {
        kind: 'triggered',
        trigger: { kind: 'dies', what: { kind: 'this' } },
        interveningIf: {
          kind: 'not',
          term: { kind: 'thisMatches', filter: { subtypes: ['Spirit'] } },
        },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'moveToZone',
              objects: { kind: 'triggerCard' },
              to: 'battlefield',
              controller: 'owner',
              withCounters: { count: 4, counter: 'charge' },
            },
            {
              kind: 'setTypes',
              objects: { kind: 'moved' },
              subtypes: ['Spirit', 'Detective'],
              duration: 'permanent',
            },
          ],
        },
      },
      {
        kind: 'activated',
        cost: [
          { kind: 'mana', symbols: ['1', 'W'] },
          { kind: 'tap' },
          { kind: 'removeCounters', counter: 'charge', count: 1 },
        ],
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', types: ['creature'], dealtDamageToYouThisTurn: true },
            },
          },
        ],
        effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
      },
    ]);
  });
});

describe('Otherworldly Escort, dying (CR 603.4, 603.10a, 122.6, 205.3d, 613.1d)', () => {
  const escort = real(ESCORT);
  /** Seat 0 has the Escort; seat 1 has two Bolts and a Mountain's worth of mana. */
  const game = (seats: 3 | 4 = 3): ScenarioGame => {
    const b = scenario({ seats })
      .define(escort)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ESCORT)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Mountain', { count: 2 })
      .hand(BOLT, BOLT)
      .seat(2)
      .library(...LIBRARY);
    return (seats === 4 ? b.seat(3).library(...LIBRARY) : b)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
  };

  test.each([3, 4] as const)(
    'a Human Detective that dies comes back under its owner’s control with four charge counters, as a Spirit Detective (%i seats)',
    (seats) => {
      const g = game(seats);
      g.expect.derived(ESCORT, { subtypes: ['Human', 'Detective'] });
      g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [ESCORT] });
      g.passAll();
      g.expect.zone(ESCORT, 'battlefield', { seat: 0 });
      g.expect.counters(ESCORT, { charge: 4 });
      g.expect.derived(ESCORT, { types: ['creature'], subtypes: ['Spirit', 'Detective'] });
      g.expect.pt(ESCORT, 4, 3);
      g.expect.invariants();
    },
  );

  test('a Spirit that dies stays dead: the intervening "if" reads the creature types it had on the battlefield', () => {
    const g = game();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [ESCORT] });
    g.passAll();
    g.expect.zone(ESCORT, 'battlefield', { seat: 0 });
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [ESCORT] });
    g.passAll();
    g.expect.zone(ESCORT, 'graveyard', { seat: 0 });
    g.expect.noObject(ESCORT, { zone: 'battlefield' });
    g.expect.invariants();
  });
});

describe('Otherworldly Escort, the destroy ability (CR 120.3, 400.7, 608.2b)', () => {
  const escort = real(ESCORT);
  /**
   * Seat 1 has the active turn with Bears and a Bolt; seat 2 has the Escort with its counters and two Plains (it gets priority right after the active player);
   * seat 0 has Bears too (4 seats: seat 3 as well).
   */
  const game = (seats: 3 | 4 = 3): ScenarioGame => {
    const b = scenario({ seats })
      .define(escort)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bears0' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bears1' })
      .battlefield('SYNTHETIC Pinger')
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(ESCORT, { counters: { charge: 4 } })
      .battlefield('Plains', { count: 2 });
    return (
      seats === 4
        ? b
            .seat(3)
            .library(...LIBRARY)
            .battlefield(BEARS, { label: 'bears3' })
        : b
    )
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
  };
  /** Seat 1 attacks `at` with its Bears and the combat damage is dealt; seat 1 passes, so seat 2 has priority. */
  const afterCombatDamage = (g: ScenarioGame, at: 0 | 2) => {
    g.playCombat({
      attack: [{ attacker: 'bears1', target: { player: at } }],
      until: 'combatDamage',
    });
    g.expect.life(at, 38);
    g.act(1).pass();
    return g;
  };

  test.each([3, 4] as const)(
    'it destroys a creature that dealt combat damage to you this turn, and spends a charge counter (%i seats)',
    (seats) => {
      const g = afterCombatDamage(game(seats), 2);
      g.act(2).activate(ESCORT, { targets: ['bears1'], pay: true });
      g.passAll();
      g.expect.zone(BEARS, 'graveyard', { seat: 1 });
      g.expect.counters(ESCORT, { charge: 3 });
      g.expect.tapped(ESCORT, true);
      g.expect.invariants();
    },
  );

  test('a creature that dealt no damage to you is no legal target, whoever controls it', () => {
    const g = afterCombatDamage(game(4), 2);
    expect(() => g.act(2).activate(ESCORT, { targets: ['bears0'], pay: true })).toThrow();
    expect(() => g.act(2).activate(ESCORT, { targets: ['bears3'], pay: true })).toThrow();
  });

  test('the ability reads damage to its own controller only: damage another player took does not count', () => {
    const g = afterCombatDamage(game(), 0);
    expect(g.act(2).try.activate(ESCORT).ok).toBe(false);
  });

  test('before any damage nothing is a legal target', () => {
    const g = game();
    g.act(1).pass();
    expect(g.act(2).try.activate(ESCORT).ok).toBe(false);
  });

  test('damage that is not combat damage counts: a creature that pinged you is a legal target, the spell that burned you is not a creature', () => {
    const g = game();
    g.act(1).activate('SYNTHETIC Pinger', { targets: [{ player: 2 }] });
    g.passAll();
    g.expect.life(2, 39);
    g.act(1).cast(BOLT, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.expect.life(2, 36);
    g.act(1).pass();
    g.act(2).activate(ESCORT, { targets: ['SYNTHETIC Pinger'], pay: true });
    g.passAll();
    g.expect.noObject('SYNTHETIC Pinger', { zone: 'battlefield' });
    g.expect.counters(ESCORT, { charge: 3 });
  });
});
