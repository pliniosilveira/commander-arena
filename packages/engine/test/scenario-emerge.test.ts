// Emerge (the Eldrazi Incursion deck, issue 115, group F: Elder Deep-Fiend's keyword): the alternative cost `sacrificePermanents` with `reduceByManaValue`.
// Pins: CR 702.119a (pay the emerge cost and sacrifice a creature rather than the mana cost; the total cost is reduced by its mana value), CR 702.119c (the creature is chosen
// as the cost is announced and sacrificed as it is paid), CR 601.2b, 601.2f (only generic mana is reduced), CR 601.2h, and the rulings of 2025-01-24 (the creature may pay mana
// before it is sacrificed; a creature of mana value at least the generic part leaves only the colored mana to pay).
// The card is SYNTHETIC; defined here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const FIEND = 'SYNTHETIC Emerging Horror';
const BEARS = 'Grizzly Bears'; // mana value 2
const ANGEL = 'Serra Angel'; // mana value 5
const ELVES = 'Llanowar Elves'; // mana value 1, "{T}: Add {G}."

const CARD = singleFaceCard({
  name: FIEND,
  manaCost: ['8'],
  types: ['creature'],
  subtypes: ['Eldrazi'],
  colors: [],
  colorIdentity: ['U'],
  power: 5,
  toughness: 6,
  oracleText: 'Emerge {4}{U}{U}',
  alternativeCosts: [
    {
      kind: 'sacrificePermanents',
      cost: [{ kind: 'mana', symbols: ['4', 'U', 'U'] }],
      filter: { types: ['creature'] },
      count: 1,
      reduceByManaValue: true,
    },
  ],
});

const board = (seats: 3 | 4, mine: readonly string[]) => {
  const b = scenario({ seats }).define(CARD);
  b.seat(0)
    .library('Island', { count: 4 })
    .hand(FIEND)
    .battlefield(...mine);
  for (let seat = 1; seat < seats; seat++) b.seat(seat).library('Island', { count: 4 });
  return b.at('precombatMain', { active: 0 }).build();
};
const untapped = (g: ReturnType<typeof board>, name: string): number =>
  g.find({ name, zone: 'battlefield' }).filter((o) => !o.tapped).length;

describe('the card is valid', () => {
  test(FIEND, () => {
    expect(validateCard(CARD)).toEqual([]);
  });

  test('emerge sacrifices one permanent', () => {
    const [alt] = CARD.faces[0]?.alternativeCosts ?? [];
    if (alt?.kind !== 'sacrificePermanents') throw new Error('no alternative');
    const two = {
      ...CARD,
      faces: [{ ...CARD.faces[0], alternativeCosts: [{ ...alt, count: 2 }] }],
    };
    expect(validateCard(two as typeof CARD)).not.toEqual([]);
  });
});

describe('Emerge {4}{U}{U} (CR 702.119a, 702.119c, 601.2f, 601.2h)', () => {
  test.each([3, 4] as const)(
    '%i seats: sacrificing a creature of mana value 2 makes the cost {2}{U}{U}',
    (seats) => {
      const g = board(seats, [BEARS, 'Island', 'Island', 'Island', 'Island', 'Island']);
      g.act(0).cast(FIEND, { alternative: 'sacrificePermanents', pay: true });
      g.expect.zone(BEARS, 'graveyard', { seat: 0 });
      expect(untapped(g, 'Island')).toBe(1);
      g.passAll();
      g.expect.zone(FIEND, 'battlefield', { seat: 0 });
      g.expect.invariants();
    },
  );

  test('the caster chooses the creature; a mana value above the generic part leaves only {U}{U} to pay', () => {
    const g = board(4, [BEARS, ANGEL, 'Island', 'Island', 'Island', 'Island']);
    g.act(0).cast(FIEND, { alternative: 'sacrificePermanents' });
    const pending = g.state.pending as { kind: string; legal?: readonly unknown[] };
    expect(pending.kind).toBe('choosePermanent');
    expect(pending.legal).toHaveLength(2);
    g.act(0).choosePermanents(ANGEL);
    g.act(0).payAuto();
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(untapped(g, 'Island')).toBe(2);
    g.passAll();
    g.expect.zone(FIEND, 'battlefield', { seat: 0 });
  });

  test('a creature whose mana value is too small for the mana available is not offered', () => {
    // Two Islands: only the Angel (5 off the {4}) leaves a cost of {U}{U} that can be paid; it is chosen at once.
    const g = board(4, [BEARS, ANGEL, 'Island', 'Island']);
    g.act(0).cast(FIEND, { alternative: 'sacrificePermanents', pay: true });
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('the chosen creature may tap for mana before it is sacrificed (the ruling)', () => {
    // {4}{U}{U} less 1 is {3}{U}{U}: four lands and the Elves' {G}.
    const g = board(4, [ELVES, 'Island', 'Island', 'Forest', 'Forest']);
    g.act(0).cast(FIEND, { alternative: 'sacrificePermanents', pay: true });
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.zone(FIEND, 'battlefield', { seat: 0 });
  });

  test('with no creature, or too little mana, the emerge cost cannot be chosen', () => {
    const none = board(4, ['Island', 'Island', 'Island', 'Island', 'Island', 'Island']);
    expect(none.act(0).try.cast(FIEND, { alternative: 'sacrificePermanents' }).ok).toBe(false);
    const poor = board(4, [BEARS, 'Island', 'Island', 'Island']);
    expect(poor.act(0).try.cast(FIEND, { alternative: 'sacrificePermanents' }).ok).toBe(false);
  });
});
