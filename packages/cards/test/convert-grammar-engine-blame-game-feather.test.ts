// Blame Game deck, Feather, Radiant Arbiter: the real card read from its REAL Oracle text (the golden corpus) through the grammar with no override, and run by the engine as the parser wrote it, at
// three and four seats. Pins: CR 707.10 and 707.10e (a copy for each creature chosen that the spell could target, aimed at that creature alone), CR 118.3 and 601.2h (the mana is paid for all of them
// or none, and a copy is not cast).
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

const FEATHER = 'Feather, Radiant Arbiter';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

describe('the real card', () => {
  test('the AST the grammar writes: a "you may" cast trigger that chooses, pays and copies', () => {
    expect(real(FEATHER).faces[0]?.abilities.slice(2)).toEqual([
      {
        kind: 'triggered',
        trigger: {
          kind: 'castSpell',
          filter: { notTypes: ['creature'], stackKind: 'spell', targetsOnly: { isSource: true } },
          by: 'you',
        },
        optional: true,
        effect: {
          kind: 'copySpell',
          spell: { kind: 'triggerSubject' },
          newTargets: 'no',
          chooseAndPay: {
            filter: { zone: 'battlefield', types: ['creature'], other: true },
            cost: ['2'],
          },
        },
      },
    ]);
  });
});

describe('Feather, Radiant Arbiter (CR 707.10, 707.10e, 118.3)', () => {
  const feather = real(FEATHER);
  /** Seat 0 has Feather, Bears and `lands` lands; every other seat has Bears. */
  const game = (seats: 3 | 4 = 3, lands = 5): ScenarioGame => {
    const b = scenario({ seats })
      .define(feather)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(FEATHER)
      .battlefield(BEARS, { label: 'bears0' })
      .battlefield('Mountain')
      .battlefield('Plains', { count: lands - 1 })
      .hand(BOLT)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bears1' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bears2' });
    return (
      seats === 4
        ? b
            .seat(3)
            .library(...LIBRARY)
            .battlefield(BEARS, { label: 'bears3' })
        : b
    )
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  const castAtFeather = (g: ScenarioGame) => {
    g.act(0).cast(BOLT, { pay: true, targets: [FEATHER] });
    g.passAll();
    g.act(0).accept();
  };

  test.each([3, 4] as const)(
    'a copy is made for each creature chosen, {2} is paid for each, and each copy targets its creature alone (%i seats)',
    (seats) => {
      const g = game(seats);
      castAtFeather(g);
      g.act(0).choosePermanents('bears0', 'bears1');
      g.act(0).payAuto();
      g.passAll();
      g.expect.zone(BEARS, 'graveyard', { seat: 0 });
      g.expect.zone(BEARS, 'graveyard', { seat: 1 });
      g.expect.zone(BEARS, 'battlefield', { seat: 2 });
      if (seats === 4) g.expect.zone(BEARS, 'battlefield', { seat: 3 });
      g.expect.zone(FEATHER, 'graveyard', { seat: 0 });
      g.expect.invariants();
    },
  );

  test('choosing none makes no copy and pays nothing', () => {
    const g = game();
    castAtFeather(g);
    g.act(0).choosePermanents();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('backing out of the payment makes no copy', () => {
    const g = game();
    castAtFeather(g);
    g.act(0).choosePermanents('bears1');
    g.act(0).cancel();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('a player who cannot pay for everyone chosen makes no copy', () => {
    const g = game(3, 4);
    castAtFeather(g);
    g.act(0).choosePermanents('bears0', 'bears1');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('a copy is not cast: Feather does not trigger again for it', () => {
    const g = game();
    castAtFeather(g);
    g.act(0).choosePermanents('bears1');
    g.act(0).payAuto();
    g.expect.stack([BOLT, BOLT]);
    g.expect.invariants();
  });
});
