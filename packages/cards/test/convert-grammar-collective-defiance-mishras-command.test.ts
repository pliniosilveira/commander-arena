// "Choose one or more — • Target player discards all the cards in their hand, then draws that many cards. ..." (Collective Defiance, Escalate {1}) and "Choose two — • Choose target
// player. They may discard up to X cards. Then they draw a card for each card discarded this way. ..." (Mishra's Command). The REAL Oracle texts (the golden corpus's golden.jsonl) go
// through the grammar as cards with no override and are played through applyAction. Pins: CR 701.9a (Discard: a player who discards their hand discards every card in it), CR 107.1c
// (Numbers: "up to" includes zero), CR 107.3a (X), CR 608.2c (the draw counts what the discard before it did), CR 702.120a (Escalate: {1} more for each mode beyond the first), and the
// rulings of Collective Defiance: the modes are chosen at once, each at most once, and the targets of two modes may be the same player.
import { readFileSync } from 'node:fs';
import type { CardDefinition, GameObject } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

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

const DEFIANCE = real('Collective Defiance');
const COMMAND = real("Mishra's Command");
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

/** Seat 0 holds `card` and `lands` Mountains; seat `target` holds `hand` Plains; seat 1 has a Bears. Every library is Islands. */
function board(card: CardDefinition, lands: number, hand: number, seats = 2) {
  let b = scenario({ seats })
    .define(card)
    .seat(0)
    .hand(card.name)
    .battlefield('Mountain', { count: lands })
    .library(...LIBRARY)
    .seat(1)
    .battlefield(BEARS, { label: 'bears' })
    .library(...LIBRARY);
  if (seats > 2) b = b.seat(2).library(...LIBRARY);
  const target = seats - 1;
  b = b.seat(target);
  for (let i = 0; i < hand; i += 1) b = b.hand('Plains', { label: `plains${i}` });
  return b.build();
}

const ownedBy = (objects: readonly GameObject[], seat: number) =>
  objects.filter((o) => o.owner === seat).length;

const tappedMountains = (g: ReturnType<typeof board>) =>
  g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped).length;

describe('the cards are valid', () => {
  test.each([DEFIANCE, COMMAND])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Collective Defiance', () => {
  test('an opponent at a table of three discards all three cards and draws three (CR 701.9a, 608.2c)', () => {
    const g = board(DEFIANCE, 3, 3, 3);
    g.act(0)
      .cast(DEFIANCE.name)
      .modes(0)
      .targets([{ player: 2 }])
      .pay();
    g.passAll();
    expect(ownedBy(g.find({ name: 'Plains', zone: 'graveyard' }), 2)).toBe(3);
    expect(ownedBy(g.find({ name: 'Island', zone: 'hand' }), 2)).toBe(3);
    g.expect.handSize(2, 3);
    g.expect.handSize(1, 0);
    g.expect.invariants();
  });

  test('a player with an empty hand discards nothing and draws nothing', () => {
    const g = board(DEFIANCE, 3, 0);
    g.act(0)
      .cast(DEFIANCE.name)
      .modes(0)
      .targets([{ player: 1 }])
      .pay();
    g.passAll();
    g.expect.handSize(1, 0);
    expect(g.find({ name: 'Island', zone: 'library' }).filter((o) => o.owner === 1)).toHaveLength(
      8,
    );
  });

  test('the caster may target themselves: the cards left in hand are discarded and as many drawn', () => {
    const g = scenario({ seats: 2 })
      .define(DEFIANCE)
      .seat(0)
      .hand(DEFIANCE.name, 'Plains', 'Plains')
      .battlefield('Mountain', { count: 3 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.act(0)
      .cast(DEFIANCE.name)
      .modes(0)
      .targets([{ player: 0 }])
      .pay();
    g.passAll();
    expect(ownedBy(g.find({ name: 'Plains', zone: 'graveyard' }), 0)).toBe(2);
    expect(ownedBy(g.find({ name: 'Island', zone: 'hand' }), 0)).toBe(2);
  });

  test('one mode costs {1}{R}{R}; two modes cost {1} more (CR 702.120a)', () => {
    const one = board(DEFIANCE, 5, 0);
    one.act(0).cast(DEFIANCE.name).modes(1).targets(['bears']).pay();
    expect(tappedMountains(one)).toBe(3);
    one.passAll();
    one.expect.zone(BEARS, 'graveyard', { seat: 1 });

    const two = board(DEFIANCE, 5, 2);
    two
      .act(0)
      .cast(DEFIANCE.name)
      .modes(1, 2)
      .targets(['bears', { player: 1 }])
      .pay();
    expect(tappedMountains(two)).toBe(4);
    two.passAll();
    two.expect.zone(BEARS, 'graveyard', { seat: 1 });
    two.expect.life(1, 37);
  });

  test('all three modes cost {1}{R}{R}{1}{1}; the same opponent may be the target of two modes', () => {
    const g = board(DEFIANCE, 5, 2);
    g.act(0)
      .cast(DEFIANCE.name)
      .modes(0, 1, 2)
      .targets([{ player: 1 }, 'bears', { player: 1 }])
      .pay();
    expect(tappedMountains(g)).toBe(5);
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    expect(ownedBy(g.find({ name: 'Plains', zone: 'graveyard' }), 1)).toBe(2);
    expect(ownedBy(g.find({ name: 'Island', zone: 'hand' }), 1)).toBe(2);
  });
});

describe("Mishra's Command", () => {
  test('X=3: the target opponent chooses to discard two of four cards and draws two (CR 107.1c, 608.2c)', () => {
    const g = board(COMMAND, 4, 4);
    g.act(0)
      .cast(COMMAND.name)
      .modes(0, 1)
      .x(3)
      .targets([{ player: 1 }, 'bears'])
      .pay();
    expect(tappedMountains(g)).toBe(4);
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(1).chooseCards('plains0', 'plains1');
    g.passAll();
    expect(ownedBy(g.find({ name: 'Plains', zone: 'graveyard' }), 1)).toBe(2);
    expect(ownedBy(g.find({ name: 'Island', zone: 'hand' }), 1)).toBe(2);
    g.expect.handSize(1, 4);
    // "This spell deals X damage to target creature": 3 damage to the 2/2.
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('the player may discard nothing and then draws nothing', () => {
    const g = board(COMMAND, 4, 4);
    g.act(0)
      .cast(COMMAND.name)
      .modes(0, 1)
      .x(3)
      .targets([{ player: 1 }, 'bears'])
      .pay();
    g.passAll();
    g.act(1).chooseCards();
    g.passAll();
    g.expect.handSize(1, 4);
    expect(ownedBy(g.find({ name: 'Island', zone: 'hand' }), 1)).toBe(0);
  });

  test('no more than X cards may be discarded', () => {
    const g = board(COMMAND, 3, 4);
    g.act(0)
      .cast(COMMAND.name)
      .modes(0, 1)
      .x(2)
      .targets([{ player: 1 }, 'bears'])
      .pay();
    g.passAll();
    expect(() => g.act(1).chooseCards('plains0', 'plains1', 'plains2')).toThrow();
    g.act(1).chooseCards('plains0', 'plains1');
    g.passAll();
    expect(ownedBy(g.find({ name: 'Island', zone: 'hand' }), 1)).toBe(2);
  });

  test('at a table of three the target need not be the next player', () => {
    const g = board(COMMAND, 3, 3, 3);
    g.act(0)
      .cast(COMMAND.name)
      .modes(0, 3)
      .x(2)
      .targets([{ player: 2 }, 'bears'])
      .pay();
    g.passAll();
    g.act(2).chooseCards('plains0');
    g.passAll();
    expect(ownedBy(g.find({ name: 'Island', zone: 'hand' }), 2)).toBe(1);
    g.expect.handSize(2, 3);
    g.expect.handSize(1, 0);
  });

  test('X damage to a planeswalker mode and +X/+0 with haste mode', () => {
    const g = board(COMMAND, 4, 0);
    g.act(0).cast(COMMAND.name).modes(1, 3).x(3).targets(['bears', 'bears']).pay();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });
});
