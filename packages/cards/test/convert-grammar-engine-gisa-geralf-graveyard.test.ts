// Tainted Indulgence and Wail of the Forgotten (Gisa and Geralf deck support, issue 983): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override,
// is defined in an engine scenario and is played through applyAction. Support is proven per rule and primitive: the engine's `differentManaValuesAmong` (CR 202.3) and the modal
// `maxIf` of a count of cards in a graveyard (CR 700.2, 700.2a, 601.2b). Names of other cards start with "SYNTHETIC".
//
// Tainted Indulgence: "Draw two cards. Then discard a card unless there are five or more mana values among cards in your graveyard." Rulings (Scryfall, as the issue carried them): it
// means five different mana values; a split card counts the total of both halves; a double-faced card in a graveyard uses its front face; X is 0 in a graveyard; a land has mana value 0.
// Wail of the Forgotten: "Descend 8 — Choose one. If there are eight or more permanent cards in your graveyard as you cast this spell, choose one or more instead." and three modes.
// Rulings: with every target of the chosen modes illegal the spell is countered, otherwise it does what it can; the modes run in the printed order.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { creature, instant, multi } from './convert-layout-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const TAINTED = real('Tainted Indulgence');
const WAIL = real('Wail of the Forgotten');

/** A SYNTHETIC vanilla creature card of the given cost, to put in a graveyard with that mana value. */
const vanilla = (name: string, manaCost: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Bear', '', { manaCost, power: '1', toughness: '1' });
const MV: Record<number, CardDefinition> = {
  1: vanilla('One', '{G}'),
  2: vanilla('Two', '{1}{G}'),
  3: vanilla('Three', '{2}{G}'),
  4: vanilla('Four', '{3}{G}'),
  5: vanilla('Five', '{4}{G}'),
};
const X_CARD = parsed('SYNTHETIC Ex', 'Instant', 'You gain 1 life.', { manaCost: '{X}{R}' });
const SPLIT = importCard(
  multi('split', [
    instant('SYNTHETIC Half A', 'You gain 1 life.', { manaCost: '{1}{R}' }),
    instant('SYNTHETIC Half B', 'You gain 2 life.', { manaCost: '{2}{R}' }),
  ]),
  undefined,
  NO_OVERRIDES,
).definition;
const MDFC = importCard(
  multi('transform', [
    creature('SYNTHETIC Front', { manaCost: '{2}{G}' }),
    creature('SYNTHETIC Back', { manaCost: '{5}{G}' }),
  ]),
  undefined,
  NO_OVERRIDES,
).definition;

const FILLER = Array.from({ length: 10 }, () => 'Island');

describe('the cards read as the real Oracle text says', () => {
  test.each([TAINTED, WAIL])('$name: valid', (definition) => {
    expect(validateCard(definition)).toEqual([]);
  });

  test('Tainted Indulgence: draw two, then discard a card unless five or more different mana values are in the graveyard', () => {
    expect(TAINTED.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'draw', player: { kind: 'you' }, count: 2 },
        {
          kind: 'conditional',
          condition: {
            kind: 'not',
            term: {
              kind: 'amountIs',
              amount: {
                kind: 'differentManaValuesAmong',
                filter: { zone: 'graveyard', controller: 'you' },
              },
              compare: { cmp: 'atLeast', value: 5 },
            },
          },
          effect: { kind: 'discard', player: { kind: 'you' }, count: 1 },
        },
      ],
    });
  });

  test('Wail of the Forgotten: one mode, or one or more while eight permanent cards are in the graveyard', () => {
    const spell = WAIL.faces[0]?.spell;
    expect(spell?.modes).toHaveLength(3);
    expect(spell?.chooseModes).toMatchObject({
      min: 1,
      max: 1,
      maxIf: {
        max: 3,
        condition: { kind: 'amountIs', compare: { cmp: 'atLeast', value: 8 } },
      },
    });
  });
});

describe('Tainted Indulgence', () => {
  const board = (graveyard: readonly string[], seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .define(TAINTED)
      .define(X_CARD)
      .define(SPLIT)
      .define(MDFC)
      .define(MV[1] as CardDefinition)
      .define(MV[2] as CardDefinition)
      .define(MV[3] as CardDefinition)
      .define(MV[4] as CardDefinition)
      .define(MV[5] as CardDefinition)
      .seat(0)
      .library(...FILLER)
      .hand(TAINTED.name)
      .battlefield('Island', 'Swamp');
    for (const name of graveyard) b = b.graveyard(name);
    b = b
      .seat(1)
      .library(...FILLER)
      .graveyard('Lightning Bolt');
    if (seats === 3) b = b.seat(2).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };
  const cast = (g: ReturnType<typeof board>) => {
    g.act(0).cast(TAINTED.name, { pay: true });
    g.passAll();
  };
  const five = [MV[1], MV[2], MV[3], MV[4], MV[5]].map((c) => c?.name ?? '');

  test('four different mana values: two cards are drawn and one is discarded', () => {
    const g = board(five.slice(0, 4));
    cast(g);
    g.expect.handSize(0, 2);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Island[0]');
    g.expect.handSize(0, 1);
    g.expect.zone('Island', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('five different mana values: no discard', () => {
    const g = board(five);
    cast(g);
    g.expect.handSize(0, 2);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.invariants();
  });

  test('five cards with the same mana value are one value: the discard still happens', () => {
    const g = board([MV[1], MV[1], MV[1], MV[1], MV[1]].map((c) => c?.name ?? ''));
    cast(g);
    g.expect.pending('chooseCards', 0);
  });

  test('lands are 0 and an X spell is 0 in a graveyard: together they are one value (ruling)', () => {
    const g = board([
      'Forest',
      X_CARD.name,
      MV[1]?.name ?? '',
      MV[2]?.name ?? '',
      MV[3]?.name ?? '',
    ]);
    cast(g);
    // 0 (land and X card), 1, 2, 3 = four values.
    g.expect.pending('chooseCards', 0);
  });

  test('a land makes the zero that completes five (ruling: lands have mana value 0)', () => {
    const g = board([
      'Forest',
      MV[1]?.name ?? '',
      MV[2]?.name ?? '',
      MV[3]?.name ?? '',
      MV[4]?.name ?? '',
    ]);
    cast(g);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
  });

  test('a split card counts the total of both halves, once (ruling)', () => {
    // {1}{R} + {2}{R} = 5; with 1, 2, 3 and 4 beside it that is five values, and not three or four of them.
    const g = board([
      SPLIT.name,
      MV[1]?.name ?? '',
      MV[2]?.name ?? '',
      MV[3]?.name ?? '',
      MV[4]?.name ?? '',
    ]);
    cast(g);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
  });

  test('a double-faced card uses its front face, never the back (ruling)', () => {
    // Front {2}{G} is 3, the same as the Three beside it; the back would be 6. With 1, 2, 3 and 4 that is four values, not five.
    const g = board([MDFC.name, ...[1, 2, 3, 4].map((n) => MV[n]?.name ?? '')]);
    cast(g);
    g.expect.pending('chooseCards', 0);
  });

  test("an opponent's graveyard is not read, in a three-seat game too", () => {
    const g = board(five.slice(0, 4), 3);
    cast(g);
    g.expect.pending('chooseCards', 0);
  });
});

describe('Wail of the Forgotten', () => {
  const MODE_RETURN = 0;
  const MODE_DISCARD = 1;
  const MODE_LOOK = 2;
  /** Seat 0 has `permanents` land cards in the graveyard; seats 1 and 2 (when three) hold cards and a creature each. */
  const board = (permanents: number, seats: 2 | 3 | 4 = 2) => {
    let b = scenario({ seats })
      .define(WAIL)
      .seat(0)
      .library('Plains', 'Swamp', 'Lightning Bolt', ...FILLER)
      .hand(WAIL.name)
      .battlefield('Island', 'Swamp');
    for (let i = 0; i < permanents; i++) b = b.graveyard('Forest');
    b = b
      .seat(1)
      .library(...FILLER)
      .hand('Mountain', 'Island')
      .battlefield('Grizzly Bears', 'Forest');
    if (seats >= 3)
      b = b
        .seat(2)
        .library(...FILLER)
        .hand('Mountain');
    if (seats >= 4)
      b = b
        .seat(3)
        .library(...FILLER)
        .hand('Mountain');
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('below eight permanent cards only one mode may be chosen', () => {
    const g = board(7);
    g.act(0).cast(WAIL.name);
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseModes');
    if (d?.kind !== 'chooseModes') return;
    expect(d.sets).toEqual([[0], [1], [2]]);
  });

  test('instants and sorceries in the graveyard are not permanent cards', () => {
    const g = scenario()
      .define(WAIL)
      .seat(0)
      .library(...FILLER)
      .hand(WAIL.name)
      .battlefield('Island', 'Swamp')
      .graveyard('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .graveyard('Lightning Bolt', 'Lightning Bolt')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(WAIL.name);
    const d = g.state.pending;
    if (d?.kind !== 'chooseModes') throw new Error('expected a mode choice');
    expect(d.sets.every((s) => s.length === 1)).toBe(true);
  });

  test('with eight permanent cards one, two or all three modes may be chosen', () => {
    const g = board(8);
    g.act(0).cast(WAIL.name);
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseModes');
    if (d?.kind !== 'chooseModes') return;
    expect(d.sets).toEqual([[0], [1], [2], [0, 1], [0, 2], [1, 2], [0, 1, 2]]);
  });

  test('one mode, the discard: an opponent chosen as the target discards a card', () => {
    const g = board(0);
    g.act(0)
      .cast(WAIL.name)
      .modes(MODE_DISCARD)
      .targets([{ player: 1 }])
      .pay();
    g.passAll();
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards('Mountain');
    g.expect.handSize(1, 1);
    g.expect.zone('Mountain', 'graveyard', { seat: 1 });
  });

  test('the discard works for any opponent of a four-seat game', () => {
    const g = board(0, 4);
    g.act(0)
      .cast(WAIL.name)
      .modes(MODE_DISCARD)
      .targets([{ player: 3 }])
      .pay();
    g.passAll();
    // A hand of one card is discarded without a choice.
    g.expect.handSize(3, 0);
    g.expect.handSize(1, 2);
    g.expect.handSize(2, 1);
  });

  test('one mode, the return: a nonland permanent goes to its owner hand', () => {
    const g = board(0);
    g.act(0).cast(WAIL.name).modes(MODE_RETURN).targets(['Grizzly Bears']).pay();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    g.expect.zone('Forest', 'battlefield', { seat: 1 });
  });

  test('the return cannot target a land', () => {
    const g = board(0);
    expect(() =>
      g
        .act(0)
        .cast(WAIL.name)
        .modes(MODE_RETURN)
        .targets([{ name: 'Forest', seat: 1 }]),
    ).toThrow();
  });

  test('one mode, the look: one of the top three cards goes to the hand and the other two to the graveyard', () => {
    const g = board(0);
    g.act(0).cast(WAIL.name).modes(MODE_LOOK).pay();
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Swamp');
    g.expect.zone('Swamp', 'hand', { seat: 0 });
    g.expect.zone('Plains', 'graveyard', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('all three modes with eight permanent cards: each does its part, in the printed order', () => {
    const g = board(8);
    g.act(0)
      .cast(WAIL.name)
      .modes(MODE_RETURN, MODE_DISCARD, MODE_LOOK)
      .targets(['Grizzly Bears', { player: 1 }])
      .pay();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    // The discard comes after the return (printed order): the Bears are in the hand, and the opponent chooses what to discard.
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards('Mountain');
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Plains');
    g.expect.zone('Plains', 'hand', { seat: 0 });
    g.expect.zone('Mountain', 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('with seven permanent cards two modes are refused', () => {
    const g = board(7);
    expect(() => g.act(0).cast(WAIL.name).modes(MODE_RETURN, MODE_DISCARD)).toThrow();
  });

  test('the count is read as the spell is cast: the spell itself is not a card in the graveyard', () => {
    const g = board(7);
    g.act(0).cast(WAIL.name);
    const d = g.state.pending;
    if (d?.kind !== 'chooseModes') throw new Error('expected a mode choice');
    expect(d.sets.every((s) => s.length === 1)).toBe(true);
  });

  test('if the only target becomes illegal the spell is countered on resolution and does nothing (CR 608.2b)', () => {
    const g = scenario()
      .define(WAIL)
      .seat(0)
      .library(...FILLER)
      .hand(WAIL.name)
      .battlefield('Island', 'Swamp')
      .seat(1)
      .library(...FILLER)
      .hand('Lightning Bolt')
      .battlefield('Mountain', 'Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(WAIL.name).modes(MODE_RETURN).targets(['Grizzly Bears']).pay();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.zone(WAIL.name, 'graveyard', { seat: 0 });
    g.expect.noEvent({ kind: 'discarded' });
    g.expect.invariants();
  });

  test('with two modes, one with an illegal target, the other still happens (ruling)', () => {
    const g = scenario()
      .define(WAIL)
      .seat(0)
      .library(...FILLER)
      .hand(WAIL.name)
      .battlefield('Island', 'Swamp')
      .graveyard('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...FILLER)
      .hand('Lightning Bolt', 'Island')
      .battlefield('Mountain', 'Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0)
      .cast(WAIL.name)
      .modes(MODE_RETURN, MODE_DISCARD)
      .targets(['Grizzly Bears', { player: 1 }])
      .pay();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    // The Bears died in response; the discard still happens: the opponent has the Island only.
    g.expect.zone('Island', 'graveyard', { seat: 1 });
    g.expect.zone(WAIL.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
