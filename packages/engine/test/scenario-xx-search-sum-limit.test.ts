// "Search your library for a creature card with mana value X or less, where X is 2 plus the sacrificed creature's mana value." (top-1000 group G2, Eldritch Evolution's shape: the `search`
// effect whose filter `manaValueAtMost` is a `sum`, or the mana value of what the cost sacrificed, read as the search begins, the sacrificed creature as it last was).
// Pins: CR 107.3c (the text defines X), CR 202.3 (mana value), CR 608.2h and 113.7a (the spell reads what it sacrificed as it last was), CR 701.23 and 701.23b (search; a stated quality may
// find nothing), CR 601.2b-h (the sacrifice is an additional cost).
// Cards: the SYNTHETIC cards of this file.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, type Effect, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { chooseCardsDecision } from './pending-helpers';

const creature = (name: string, cost: string[]) =>
  singleFaceCard({
    name,
    manaCost: cost,
    types: ['creature'],
    subtypes: ['Elf'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities: [],
  });

const ZERO = 'SYNTHETIC Mv Zero';
const TWO = 'SYNTHETIC Mv Two';
const FOUR = 'SYNTHETIC Mv Four';
const FIVE = 'SYNTHETIC Mv Five';

const sacrificedValue: Effect = { kind: 'manaValueOf', of: { kind: 'sacrificedCost' } } as never;

const searcher = (name: string, limit: object, withCost = true): CardDefinition =>
  singleFaceCard({
    name,
    manaCost: ['G'],
    types: ['sorcery'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: '',
    ...(withCost
      ? { additionalCosts: [{ kind: 'sacrifice', what: { types: ['creature'] } }] }
      : {}),
    spell: {
      effect: {
        kind: 'search',
        player: { kind: 'you' },
        filter: { types: ['creature'], manaValueAtMost: limit },
        max: 1,
        destinations: [{ zone: 'battlefield', count: 1 }],
        reveal: false,
        shuffle: true,
      } as Effect,
    },
  } as never);

const SUM = searcher('SYNTHETIC Sum Search', { kind: 'sum', of: [2, sacrificedValue] });
const ALONE = searcher('SYNTHETIC Alone Search', sacrificedValue as never);

const lib = (name: string) => ({ name, zone: 'library', seat: 0 }) as const;
const legalIds = (g: ScenarioGame, ...names: string[]) => names.map((n) => g.id(lib(n))).sort();

const play = (spell: CardDefinition, sacrifice: string, seats: 2 | 3 | 4 = 2) => {
  let b = scenario({ seats })
    .define(spell)
    .define(creature(ZERO, ['0']))
    .define(creature(TWO, ['1', 'G']))
    .define(creature(FOUR, ['3', 'G']))
    .define(creature(FIVE, ['4', 'G']))
    .seat(0)
    .hand(spell.name)
    .battlefield('Forest')
    .battlefield(sacrifice)
    .library(FIVE, FOUR, TWO, ZERO, 'Forest')
    .seat(1)
    .library('Forest', 'Forest');
  if (seats > 2) b = b.seat(2).library('Forest', 'Forest');
  if (seats > 3) b = b.seat(3).library('Forest', 'Forest');
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(spell.name, { pay: true });
  g.passAll();
  return g;
};

describe('validation', () => {
  test('a search may read a sum or the sacrificed mana value as its limit when the cost sacrifices', () => {
    expect(validateCard(SUM)).toEqual([]);
    expect(validateCard(ALONE)).toEqual([]);
  });

  test('a sum needs a sacrifice to read: without one `sacrificedCost` is refused', () => {
    const issues = validateCard(
      searcher('SYNTHETIC No Cost Search', { kind: 'sum', of: [2, sacrificedValue] }, false),
    );
    expect(issues.map((i) => i.message).join('\n')).toMatch(/sacrificedCost/);
  });

  test('another effect or filter does not read a sum as a mana value limit', () => {
    const spell = singleFaceCard({
      name: 'SYNTHETIC Sum Target',
      manaCost: ['G'],
      types: ['sorcery'],
      colors: ['G'],
      colorIdentity: ['G'],
      oracleText: '',
      spell: {
        effect: {
          kind: 'destroy',
          objects: { kind: 'target', id: 't1' },
        } as Effect,
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: {
                zone: 'battlefield',
                manaValueAtMost: { kind: 'sum', of: [2, sacrificedValue] },
              },
            },
          },
        ],
      },
    } as never);
    expect(
      validateCard(spell)
        .map((i) => i.message)
        .join('\n'),
    ).toMatch(/the limit is/);
  });
});

describe('the search reads the limit as it begins', () => {
  test.each([2, 3, 4] as const)(
    'at %i seats, a mana value 2 creature sacrificed: mana value 4 or less is offered (2 + 2), not 5',
    (seats) => {
      const g = play(SUM, TWO, seats);
      const d = chooseCardsDecision(g);
      expect([...d.legal].sort()).toEqual(legalIds(g, FOUR, TWO, ZERO));
      // CR 701.23b: a stated quality, so the player need not find a card.
      expect(d.min).toBe(0);
      g.act(0).chooseCards(g.id(lib(FOUR)));
      g.expect.zone(FOUR, 'battlefield', { seat: 0 });
      g.expect.zone(FIVE, 'library', { seat: 0 });
      g.expect.invariants();
    },
  );

  test('a mana value 0 creature sacrificed: up to 2', () => {
    const g = play(SUM, ZERO);
    const d = chooseCardsDecision(g);
    expect(d.legal).toContain(g.id(lib(TWO)));
    expect(d.legal).not.toContain(g.id(lib(FOUR)));
  });

  test('the sacrificed mana value alone: a mana value 4 creature sacrificed offers up to 4', () => {
    const g = play(ALONE, FOUR);
    const d = chooseCardsDecision(g);
    expect(d.legal).toContain(g.id(lib(FOUR)));
    expect(d.legal).not.toContain(g.id(lib(FIVE)));
  });

  test('the sacrificed mana value alone: mana value 0 offers only mana value 0', () => {
    const g = play(ALONE, ZERO);
    const d = chooseCardsDecision(g);
    expect([...d.legal]).toEqual(legalIds(g, ZERO));
  });
});
