// "Sagas you control have read ahead" (CR 702.155a, 702.155b, 702.155c, 714.3b, 614.12): a permanent on the battlefield gives read ahead to Sagas, which then choose a chapter
// as they enter, whether cast or created as tokens. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const TEACHER = 'SYNTHETIC History Lesson';
const SAGA = 'SYNTHETIC Plain Chronicle';
const YOU = { kind: 'you' } as const;

const teacher = singleFace({
  name: TEACHER,
  manaCost: ['W'],
  types: ['creature'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 2,
  oracleText: 'Sagas you control have read ahead.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        keyword: { kind: 'readAhead' },
        subject: { kind: 'filter', filter: { subtypes: ['Saga'], controller: 'you' } },
      },
    },
  ],
});

const plain: CardDefinition = (() => {
  const base = singleFace({
    name: SAGA,
    manaCost: ['W'],
    types: ['enchantment'],
    subtypes: ['Saga'],
    colors: ['W'],
    colorIdentity: ['W'],
  colorIdentity: ['W'],
    oracleText: 'SYNTHETIC',
    abilities: [1, 2, 3].map((n) => ({
      kind: 'triggered' as const,
      trigger: { kind: 'chapter' as const, from: n, to: n },
      effect: { kind: 'gainLife' as const, player: YOU, amount: 10 ** (n - 1) },
    })),
  });
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  return { ...base, layout: 'saga', faces: [{ ...face, finalChapter: 3 }] };
})();

const COPIER = 'SYNTHETIC Echoing Page';
const copier = singleFace({
  name: COPIER,
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: "Create a token that's a copy of target enchantment.",
  abilities: [],
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['enchantment'] } } }],
    effect: {
      kind: 'createToken',
      count: 1,
      token: { kind: 'copyOf', object: { kind: 'target', id: 't1' } },
    },
  },
});

function game(withTeacher: boolean, opponent = false) {
  const b = scenario({ seats: 3 }).define(teacher).define(plain).seat(0).hand(SAGA);
  b.battlefield('Plains', 'Plains');
  if (withTeacher && !opponent) b.battlefield(TEACHER);
  b.seat(1);
  if (withTeacher && opponent) b.battlefield(TEACHER);
  b.seat(2);
  return b.build();
}

describe('read ahead given by another permanent', () => {
  test('the cards are valid', () => {
    expect(validateCard(teacher)).toEqual([]);
    expect(validateCard(plain)).toEqual([]);
  });

  test('a Saga cast while it is out asks for a chapter, and only that chapter triggers', () => {
    const g = game(true);
    g.act(0).cast(SAGA, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind === 'chooseOption' && d.options).toEqual(['1', '2', '3']);
    g.act(0).chooseOption('2');
    expect(g.object(SAGA).counters.lore).toBe(2);
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(50);
  });

  test('a token copy of a Saga asks for its chapter too', () => {
    const g = scenario()
      .define(teacher)
      .define(plain)
      .define(copier)
      .seat(0)
      .hand(COPIER)
      .battlefield('Plains', TEACHER)
      .battlefield(SAGA, { counters: { lore: 1 } })
      .build();
    g.act(0).cast(COPIER, { targets: [SAGA], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseOption');
    g.act(0).chooseOption('3');
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(140);
  });

  test('without it, or when another player has it, the Saga enters with one lore counter', () => {
    for (const [withTeacher, opponent] of [
      [false, false],
      [true, true],
    ] as const) {
      const g = game(withTeacher, opponent);
      g.act(0).cast(SAGA, { pay: true });
      g.passAll();
      expect(g.object(SAGA).counters.lore).toBe(1);
      expect(g.state.seats[0]?.life).toBe(41);
    }
  });
});
