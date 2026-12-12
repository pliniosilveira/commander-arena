// The Ruinous Powers deck (issue 163), group 4: Tallyman of Nurgle, Mortarion, Daemon Primarch, Assault Suit and Drach'Nyen, read through the grammar only from their real card
// data (the golden corpus lines) and played through applyAction at 3 seats. The CR text was not available here: the rules are cited as the code and docs already cite them (CR 700.4
// dies, CR 603.4 intervening "if", CR 608.2c, CR 614.1a "instead", CR 119.3 life lost).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const FILLER = Array.from({ length: 14 }, () => 'Plains');
const SWEEP = parsed(
  'SYNTHETIC Opponent Sweep',
  'Sorcery',
  'Destroy all creatures your opponents control.',
  { manaCost: '{B}', colors: ['B'] },
);

describe('Tallyman of Nurgle', () => {
  const tallyman = real('Tallyman of Nurgle');

  /** Seat 0 controls the Tallyman; `bears` Grizzly Bears of seats 1 and 2 (split between them) die to a sweep of seat 0's opponents' creatures when `sweep`. */
  const start = (bears: number, sweep: boolean) => {
    const b = scenario({ seats: 3 })
      .define(tallyman)
      .define(SWEEP)
      .at('precombatMain', { active: 0, turn: 2 });
    b.seat(0)
      .hand(SWEEP.name)
      .battlefield(tallyman.name, 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .library(...FILLER);
    b.seat(1)
      .battlefield(...Array.from({ length: Math.ceil(bears / 2) }, () => 'Grizzly Bears'))
      .library(...FILLER);
    b.seat(2)
      .battlefield(...Array.from({ length: Math.floor(bears / 2) }, () => 'Grizzly Bears'))
      .library(...FILLER);
    const g = b.build();
    if (sweep) {
      g.act(0).cast(SWEEP.name, { pay: true });
      g.passAll();
    }
    return g;
  };
  const handSize = (g: ReturnType<typeof start>) => g.state.seats[0]?.hand.length ?? 0;

  test('the trigger carries the intervening test and the "instead" as an else branch', () => {
    expect(tallyman.faces[0]?.abilities.find((a) => a.kind === 'triggered')).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'you' },
      interveningIf: { kind: 'amountIs', compare: { cmp: 'atLeast', value: 1 } },
      effect: {
        kind: 'conditional',
        condition: { kind: 'amountIs', compare: { cmp: 'atLeast', value: 7 } },
      },
    });
  });

  test('no creature died: nothing happens', () => {
    const g = start(2, false);
    const before = handSize(g);
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 40);
    expect(handSize(g)).toBe(before);
  });

  test('one creature died (any player\'s): draw a card and lose 1 life', () => {
    const g = start(1, true);
    const before = handSize(g);
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 39);
    expect(handSize(g)).toBe(before + 1);
  });

  test('six creatures died: still one card and 1 life', () => {
    const g = start(6, true);
    const before = handSize(g);
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 39);
    expect(handSize(g)).toBe(before + 1);
  });

  test('seven creatures died, of two other players: instead seven cards and 7 life', () => {
    const g = start(7, true);
    const before = handSize(g);
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 33);
    expect(handSize(g)).toBe(before + 7);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
  });

  test("it triggers at its controller's end step only: the next player's end step draws nothing", () => {
    const g = start(2, true);
    g.advanceTo('end');
    g.passAll();
    const drawn = handSize(g);
    g.advanceTo('end', { turn: 'next' });
    g.passAll();
    // The other player's turn: nothing died there, and the Tallyman does not trigger at their end step.
    expect(handSize(g)).toBe(drawn);
    g.expect.life(0, 39);
  });
});

describe('Mortarion, Daemon Primarch', () => {
  const mortarion = real('Mortarion, Daemon Primarch');
  const BOLT = 'Lightning Bolt';

  /** Seat 0 controls Mortarion, `lands` Swamps and a Bolt in hand and Mountains; `bolts` Bolts at its own face (3 damage each) come before the end step. */
  const start = (lands: number, bolts: number) => {
    const b = scenario({ seats: 3 })
      .define(mortarion)
      .at('precombatMain', { active: 0, turn: 2 });
    b.seat(0)
      .hand(...Array.from({ length: bolts }, () => BOLT))
      .battlefield(mortarion.name)
      .battlefield('Mountain', { count: Math.max(1, bolts) })
      .battlefield('Swamp', { count: lands })
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.build();
    for (let k = 0; k < bolts; k += 1) {
      g.act(0).cast({ name: BOLT, zone: 'hand', nth: 0 }, { targets: [{ player: 0 }], pay: true });
      g.passAll();
    }
    return g;
  };
  const warriors = (g: ReturnType<typeof start>) =>
    Object.values(g.state.objects).filter(
      (o) =>
        o.zone === 'battlefield' &&
        o.token?.characteristics.name === 'Astartes Warrior' &&
        o.token.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'menace'),
    );

  test('the offer is a payAnyAmount of generic mana capped by the life lost this turn', () => {
    const face = mortarion.faces[0];
    expect(face?.abilities.find((a) => a.kind === 'triggered')).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'you' },
      effect: {
        kind: 'payAnyAmount',
        symbol: '1',
        atMost: { kind: 'controllerLifeLostThisTurn' },
        ifPaid: { kind: 'createToken' },
      },
    });
  });

  test('no life lost: nobody is asked (the most is 0)', () => {
    const g = start(5, 0);
    g.advanceTo('end');
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseX');
    expect(warriors(g).length).toBe(0);
  });

  test('3 life lost, 5 Swamps: X is from 0 to 3, and X = 2 pays {2} for two 2/2 Warriors with menace', () => {
    const g = start(5, 1);
    g.expect.life(0, 37);
    g.advanceTo('end');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error('not asked');
    expect([d.min, d.max]).toEqual([0, 3]);
    g.act(0).chooseX(2);
    g.act(0).payAuto();
    g.passAll();
    expect(warriors(g).length).toBe(2);
    g.expect.invariants();
  });

  test('the most is the mana I have when that is less than the life lost', () => {
    const g = start(1, 2);
    g.expect.life(0, 34);
    g.advanceTo('end');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error('not asked');
    expect(d.max).toBe(1);
  });

  test('X = 0 creates nothing', () => {
    const g = start(5, 1);
    g.advanceTo('end');
    g.passAll();
    g.act(0).chooseX(0);
    g.passAll();
    expect(warriors(g).length).toBe(0);
  });
});
