// "Creatures you control can boast twice during each of your turns rather than once." (Birgi, God of Storytelling // Harnfel, Horn of Bounty). The REAL Oracle text (the golden corpus's
// golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 702.142a (Boast: only if the creature attacked this turn, and only once
// each turn), CR 702.142b (to boast is to activate a Boast ability), CR 602.5b (the limit is the object's own), Birgi's ruling (the creature must still have attacked).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BIRGI = real('Birgi, God of Storytelling // Harnfel, Horn of Bounty');
const BIRGI_NAME = BIRGI.name;
const BOASTER = parsed(
  'SYNTHETIC BL Boaster',
  'Creature — Human Warrior',
  'Boast — {1}: You gain 1 life. (Activate only if this creature attacked this turn and only once each turn.)',
  { manaCost: '{1}{R}', power: '2', toughness: '2', colors: ['R'] },
);
const LIB = Array.from({ length: 10 }, () => 'Mountain');

/** Seat `active` attacks with its Boaster; seat 0 may control Birgi. Both seats have a Boaster and Mountains. */
function afterAttack(withBirgi: boolean, active: 0 | 1 = 0) {
  let b = scenario({ seats: 2 })
    .define(BIRGI)
    .define(BOASTER)
    .seat(0)
    .library(...LIB);
  if (withBirgi) b = b.battlefield(BIRGI_NAME);
  b = b
    .battlefield(BOASTER.name)
    .battlefield('Mountain', { count: 4 })
    .seat(1)
    .library(...LIB)
    .battlefield(BOASTER.name)
    .battlefield('Mountain', { count: 4 });
  const g = b.at('precombatMain', { active, turn: 3 }).build();
  g.advanceTo('declareAttackers');
  g.act(active).attack([{ name: BOASTER.name, seat: active }]);
  g.advanceTo('postcombatMain');
  return g;
}

const boast = (g: ReturnType<typeof afterAttack>, seat: 0 | 1) => {
  g.act(seat).activate({ name: BOASTER.name, seat }, { pay: true });
  g.passAll();
};

describe('Birgi, God of Storytelling: creatures you control can boast twice during each of your turns', () => {
  test('the card is valid and the static ability names the creatures of its controller, twice, on their turns', () => {
    expect(validateCard(BIRGI)).toEqual([]);
    expect(BIRGI.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'boastActivationLimit',
        creatures: { types: ['creature'], controller: 'you' },
        timesEachTurn: 2,
        yourTurnsOnly: true,
      },
    });
  });

  test('without Birgi a creature boasts once a turn', () => {
    const g = afterAttack(false);
    boast(g, 0);
    g.expect.illegal(0, { activate: { name: BOASTER.name, seat: 0 } });
  });

  test('with Birgi the same creature boasts twice, and not a third time', () => {
    const g = afterAttack(true);
    const life = g.state.seats[0]?.life ?? 0;
    boast(g, 0);
    g.expect.legal(0, { activate: { name: BOASTER.name, seat: 0 } });
    boast(g, 0);
    expect(g.state.seats[0]?.life).toBe(life + 2);
    g.expect.illegal(0, { activate: { name: BOASTER.name, seat: 0 } });
    g.expect.invariants();
  });

  test('the creature must still have attacked this turn (ruling)', () => {
    const g = scenario({ seats: 2 })
      .define(BIRGI)
      .define(BOASTER)
      .seat(0)
      .library(...LIB)
      .battlefield(BIRGI_NAME)
      .battlefield(BOASTER.name)
      .battlefield('Mountain', { count: 4 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.illegal(0, { activate: { name: BOASTER.name, seat: 0 } });
  });

  test("an opponent's creature boasts only once on its own turn", () => {
    const g = afterAttack(true, 1);
    boast(g, 1);
    g.expect.illegal(1, { activate: { name: BOASTER.name, seat: 1 } });
  });
});
