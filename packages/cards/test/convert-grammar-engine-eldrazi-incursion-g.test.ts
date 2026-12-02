// The Eldrazi Incursion deck (issue 115), group G: Ugin, the Ineffable. The REAL card of the golden corpus read through the grammar only (no override), defined in an engine scenario
// and played through applyAction on three and four seats: "Colorless spells you cast cost {2} less to cast." (CR 601.2f, 118.7a, 105.2c), "+1: Exile the top card of your library face
// down and look at it. Create a 2/2 colorless Spirit creature token. When that token leaves the battlefield, put the exiled card into your hand." (CR 406.3, 603.7, 603.7c, 603.6c) and
// "−3: Destroy target permanent that's one or more colors." (CR 115.1, 105.2, 105.2c).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const UGIN = real('Ugin, the Ineffable');
const NAME = UGIN.golden.name;
const BEARS = 'Grizzly Bears'; // {1}{G}, green
const SOL_RING = 'Sol Ring'; // {1}, colorless
const FILLER = ['Island', 'Island', 'Island', 'Island'] as const;

const table = (seats: 3 | 4, hand: readonly string[] = []) => {
  let s = scenario({ seats })
    .define(UGIN.card.definition)
    .seat(0)
    .library(BEARS, ...FILLER)
    .hand(...hand)
    .battlefield(NAME, 'Forest', 'Forest', 'Island')
    .seat(1)
    .library(...FILLER)
    .battlefield(BEARS, SOL_RING, 'Mountain');
  for (let seat = 2; seat < seats; seat += 1) s = s.seat(seat as 2 | 3).library(...FILLER);
  return s.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('the card read', () => {
  test('supported, nothing left unparsed, validateCard is clean', () => {
    expect(UGIN.card.support.status).toBe('supported');
    expect(UGIN.card.support.unparsed).toEqual([]);
    expect(validateCard(UGIN.card.definition)).toEqual([]);
    const face = UGIN.card.definition.faces[0];
    expect(face?.types).toEqual(['planeswalker']);
    expect(face?.subtypes).toEqual(['Ugin']);
    expect(face?.loyalty).toBe(4);
  });

  test('the AST: a reduction for colorless spells, the face-down exile with the token whose leaving returns the card, and the colored target', () => {
    expect(UGIN.card.definition.faces[0]?.abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'costReduction',
          spells: { colorless: true, controller: 'you' },
          amount: 2,
        },
      },
      {
        kind: 'activated',
        cost: [{ kind: 'loyalty', change: 1 }],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exileTop', count: 1, faceDown: true, lookAt: true },
            {
              kind: 'createToken',
              token: {
                kind: 'custom',
                definition: expect.objectContaining({
                  types: ['creature'],
                  subtypes: ['Spirit'],
                  colors: [],
                  power: 2,
                  toughness: 2,
                }),
              },
              count: 1,
              exiledToHandWhenLeaves: true,
            },
          ],
        },
      },
      {
        kind: 'activated',
        cost: [{ kind: 'loyalty', change: -3 }],
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', colorCount: { cmp: 'atLeast', value: 1 } },
            },
          },
        ],
        effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
      },
    ]);
  });
});

describe('"Colorless spells you cast cost {2} less to cast." (CR 601.2f, 118.7a, 105.2c)', () => {
  test('the ruling: a colorless spell of {1} costs {0}', () => {
    const g = table(4, [SOL_RING]);
    g.act(0).cast(SOL_RING, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand).toEqual([]);
    g.expect.zone(SOL_RING, 'battlefield', { seat: 0 });
    // Nothing was paid: no land of seat 0 is tapped.
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.tapped),
    ).toEqual([]);
  });

  test('a colored spell costs what it costs', () => {
    const g = table(3, [BEARS]);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    const forests = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.tapped,
    );
    expect(forests.map((o) => o.cardId)).toHaveLength(2);
  });
});

describe('+1: the card exiled face down, the Spirit, and the card back when the Spirit leaves (CR 406.3, 603.7c)', () => {
  test.each([3, 4] as const)('%i seats', (seats) => {
    const g = table(seats, ['Unsummon']);
    g.act(0).activate(NAME, { ability: 1 });
    g.passAll();
    g.expect.counters(NAME, { loyalty: 5 });
    const exiled = g.state.exile.map((id) => g.state.objects[id]);
    expect(exiled).toEqual([expect.objectContaining({ exiledFaceDown: true, lookers: [0] })]);
    const spirit = Object.values(g.state.objects).find(
      (o) => o.zone === 'battlefield' && o.token !== null,
    );
    expect(spirit?.controller).toBe(0);
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.act(0).cast('Unsummon', { targets: [{ name: 'Spirit' }], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    expect(g.state.exile).toEqual([]);
  });
});

describe('−3: "Destroy target permanent that\'s one or more colors." (CR 115.1, 105.2c)', () => {
  test('a green creature is a legal target and is destroyed', () => {
    const g = table(4);
    g.act(0).activate(NAME, { ability: 2, targets: [{ name: BEARS, seat: 1 }] });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.counters(NAME, { loyalty: 1 });
  });

  test('only the colored permanents are legal targets: not a colorless artifact, a land or the colorless walker', () => {
    const g = table(3);
    g.act(0).activate(NAME, { ability: 2 });
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    const legal = (d.specs[0]?.legal ?? []).map((t) => (t.kind === 'object' ? t.id : null));
    expect(legal).toEqual([g.id({ name: BEARS, seat: 1 })]);
  });
});
