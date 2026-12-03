// "Kicker [A] and/or [B]" (the Eldrazi Incursion deck, issue 115, group F: Wastescape Battlemage's keyword).
// Pins: CR 702.33b ("Kicker [cost 1] and/or [cost 2]" means "Kicker [cost 1], kicker [cost 2]"), CR 702.33d (a spell kicked with either cost is kicked), CR 702.33f ("if it was
// kicked with its [A] kicker" reads one cost), CR 601.2b (the kicker costs are announced before the targets), CR 601.2f (each kicker cost paid is added to the total cost).
// Cards are SYNTHETIC, built here.
import { describe, expect, test } from 'vitest';
import type { Ability, Condition, Cost, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const SPELL = 'SYNTHETIC Two-Kicker Bolt';
const BEAST = 'SYNTHETIC Two-Kicker Beast';
const R: readonly Cost[] = [{ kind: 'mana', symbols: ['R'] }];
const ONE_U: readonly Cost[] = [{ kind: 'mana', symbols: ['1', 'U'] }];
const WITH_R: Condition = { kind: 'kicked', withKicker: ['R'] };
const WITH_ONE_U: Condition = { kind: 'kicked', withKicker: ['1', 'U'] };
const when = (condition: Condition, effect: Effect): Effect => ({
  kind: 'conditional',
  condition,
  effect,
});

const spell = singleFace({
  name: SPELL,
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B', 'R', 'U'],
  oracleText:
    'Kicker {R} and/or {1}{U}. If this spell was kicked with its {R} kicker, each opponent loses 2 life. If it was kicked with its {1}{U} kicker, draw a card. If it was kicked, you gain 1 life.',
  abilities: [{ kind: 'keyword', keyword: { kind: 'kickerAndOr', costs: [R, ONE_U] } }],
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        when(WITH_R, { kind: 'loseLife', player: { kind: 'eachOpponent' }, amount: 2 }),
        when(WITH_ONE_U, { kind: 'draw', player: { kind: 'you' }, count: 1 }),
        when({ kind: 'kicked' }, { kind: 'gainLife', player: { kind: 'you' }, amount: 1 }),
      ],
    },
  },
});
const beast = singleFace({
  name: BEAST,
  manaCost: ['G'],
  types: ['creature'],
  subtypes: ['Beast'],
  colors: ['G'],
  colorIdentity: ['G', 'R', 'U'],
  power: 2,
  toughness: 2,
  oracleText:
    'Kicker {R} and/or {1}{U}. When this creature enters, if it was kicked with its {1}{U} kicker, draw a card.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'kickerAndOr', costs: [R, ONE_U] } },
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      interveningIf: WITH_ONE_U,
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});

const table = (seats: 3 | 4, lands: readonly string[]) => {
  const b = scenario({ seats }).define(spell).define(beast);
  b.seat(0)
    .library('Island', { count: 6 })
    .hand(SPELL, BEAST)
    .battlefield(...lands);
  for (let seat = 1; seat < seats; seat++) b.seat(seat).library('Island', { count: 4 });
  return b.at('precombatMain', { active: 0 }).build();
};
const ALL = ['Swamp', 'Mountain', 'Island', 'Island', 'Forest'] as const;

describe('the cards are valid', () => {
  test.each([spell, beast])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('"Kicker {R} and/or {1}{U}" (CR 702.33b, 702.33d, 702.33f, 601.2b, 601.2f)', () => {
  test.each([3, 4] as const)(
    '%i seats: both kicker costs paid: both linked effects and the "kicked" one',
    (seats) => {
      const g = table(seats, ALL);
      g.act(0).cast(SPELL).kicker(true).kicker(true).pay();
      g.passAll();
      for (let seat = 1; seat < seats; seat++) g.expect.life(seat as 1 | 2 | 3, 38);
      g.expect.life(0, 41);
      g.expect.handSize(0, 2);
      // {B} + {R} + {1}{U}: four lands tapped, the Forest left.
      g.expect.tapped('Forest', false);
      g.expect.invariants();
    },
  );

  test('only the first: the {R} effect and the "kicked" one, not the {1}{U} one', () => {
    const g = table(4, ALL);
    g.act(0).cast(SPELL).kicker(true).kicker(false).pay();
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(0, 41);
    g.expect.handSize(0, 1);
  });

  test('only the second: the {1}{U} effect and the "kicked" one, not the {R} one', () => {
    const g = table(4, ALL);
    g.act(0).cast(SPELL).kicker(false).kicker(true).pay();
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(0, 41);
    g.expect.handSize(0, 2);
  });

  test('neither: not kicked, nothing happens', () => {
    const g = table(4, ALL);
    g.act(0).cast(SPELL).kicker(false).kicker(false).pay();
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(0, 40);
    g.expect.handSize(0, 1);
  });

  test('a kicker cost that cannot be paid is not offered: with {B}{R} only, the {1}{U} question is skipped', () => {
    const g = table(4, ['Swamp', 'Mountain']);
    g.act(0).cast(SPELL).kicker(true).pay();
    g.passAll();
    g.expect.life(1, 38);
    g.expect.handSize(0, 1);
  });

  test('a permanent remembers which kicker it was kicked with: its enters trigger reads the {1}{U} kicker', () => {
    // No {R}: the first question is skipped, the second is the only one asked.
    const g = table(4, ['Forest', 'Island', 'Island']);
    g.act(0).cast(BEAST).kicker(true).pay();
    g.passAll();
    g.expect.zone(BEAST, 'battlefield', { seat: 0 });
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('kicked with the other cost only, the enters trigger does not trigger', () => {
    const g = table(4, ['Forest', 'Mountain']);
    g.act(0).cast(BEAST).kicker(true).pay();
    g.passAll();
    g.expect.zone(BEAST, 'battlefield', { seat: 0 });
    g.passAll();
    g.expect.handSize(0, 1);
  });
});

describe('where the engine refuses it', () => {
  const card = (abilities: readonly Ability[]) =>
    singleFace({
      name: 'SYNTHETIC Refused Kicker',
      manaCost: ['B'],
      types: ['sorcery'],
      colors: ['B'],
      colorIdentity: ['B'],
      oracleText: 'test',
      abilities,
      spell: { effect: when(WITH_R, { kind: 'gainLife', player: { kind: 'you' }, amount: 1 }) },
    });

  test('"kicked with its {R} kicker" without a "Kicker [A] and/or [B]"', () => {
    expect(
      validateCard(card([{ kind: 'keyword', keyword: { kind: 'kicker', cost: R } }])),
    ).not.toEqual([]);
  });

  test('a cost the face does not have', () => {
    expect(
      validateCard(
        card([{ kind: 'keyword', keyword: { kind: 'kickerAndOr', costs: [ONE_U, ONE_U] } }]),
      ),
    ).not.toEqual([]);
  });

  test('one cost, a life cost, and beside another kicker', () => {
    expect(
      validateCard(card([{ kind: 'keyword', keyword: { kind: 'kickerAndOr', costs: [R] } }])),
    ).not.toEqual([]);
    expect(
      validateCard(
        card([
          {
            kind: 'keyword',
            keyword: { kind: 'kickerAndOr', costs: [R, [{ kind: 'payLife', amount: 2 }]] },
          },
        ]),
      ),
    ).not.toEqual([]);
    expect(
      validateCard(
        card([
          { kind: 'keyword', keyword: { kind: 'kickerAndOr', costs: [R, ONE_U] } },
          { kind: 'keyword', keyword: { kind: 'kicker', cost: ONE_U } },
        ]),
      ),
    ).not.toEqual([]);
  });
});
