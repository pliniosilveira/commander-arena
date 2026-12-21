// Mockingbird (top-1000 group G2), read from its real Oracle text and run by the engine: "You may have ~ enter as a copy of any creature on the battlefield with mana value less than or
// equal to the amount of mana spent to cast ~, except it's a Bird in addition to its other types and it has flying." The creatures on the battlefield are SYNTHETIC, named so.
// Pins (read from the CR text): CR 614.12 and 614.1c (as it enters), CR 707.9a and 707.9b (the exceptions are part of the copiable values), CR 202.3 (mana value of a permanent), CR 601.2h
// (the mana spent to cast a spell), CR 107.3 and 202.3e (an {X} of the cost counts, as paid, on the stack; 0 on the battlefield), CR 111.1 (a token is not cast).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped } from './parser-p5-helpers';

const BIRD = real('Mockingbird');
const body = (name: string, mana: string, subtype: string, text = '') =>
  parsed(`SYNTHETIC ${name}`, `Creature — ${subtype}`, text, {
    manaCost: mana,
    colors: ['G'],
    power: '2',
    toughness: '3',
  });
const ZERO = body('Zero Drop', '{0}', 'Elf', 'When ~ enters, you gain 1 life.');
const ONE = body('One Drop', '{G}', 'Elf');
const THREE = body('Three Drop', '{2}{G}', 'Beast', 'Vigilance');
const FOUR = body('Four Drop', '{3}{G}', 'Wurm');
const REANIMATE = parsed(
  'SYNTHETIC Parsed Reanimate',
  'Sorcery',
  'Return target creature card from your graveyard to the battlefield.',
  { manaCost: '{B}', colors: ['B'] },
);
const CLONER = parsed(
  'SYNTHETIC Parsed Cloner',
  'Instant',
  'Create a token that’s a copy of target creature you control.',
  { manaCost: '{U}', colors: ['U'] },
);
const FILLER = Array.from({ length: 8 }, () => 'Island');

function start(seats: 2 | 3 | 4 = 2, setup?: (b: ReturnType<typeof scenario>) => void) {
  let b = scenario({ seats })
    .define(BIRD)
    .define(ZERO)
    .define(ONE)
    .define(THREE)
    .define(FOUR)
    .define(REANIMATE)
    .define(CLONER)
    .seat(0)
    .hand(BIRD.name)
    .battlefield('Island', { count: 6 })
    .battlefield(ONE.name)
    .battlefield(THREE.name)
    .library(...FILLER)
    .seat(1)
    .battlefield(FOUR.name)
    .battlefield(ZERO.name)
    .library(...FILLER);
  if (seats > 2)
    b = b
      .seat(2)
      .battlefield(THREE.name)
      .library(...FILLER);
  if (seats > 3) b = b.seat(3).library(...FILLER);
  setup?.(b);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('the real card is valid and lowered as a copy that reads the mana spent', () => {
  test('validateCard', () => {
    expect(validateCard(BIRD as CardDefinition)).toEqual([]);
  });

  test('the parsed replacement', () => {
    const ability = BIRD.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    expect(ability).toMatchObject({
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['creature'], manaValueAtMost: { kind: 'manaSpent' } },
        optional: true,
        duration: 'permanent',
        addSubtypes: ['Bird'],
        gains: [{ kind: 'flying' }],
      },
    });
    // Any creature, whoever controls it: no controller in the filter.
    expect(
      (ability as { replacement: { what: { controller?: unknown } } }).replacement.what.controller,
    ).toBeUndefined();
  });

  test('a limit of another kind of mana spent is not accepted', () => {
    const copy = structuredClone(BIRD) as CardDefinition;
    const ability = copy.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    if (ability?.kind !== 'replacement' || ability.replacement.kind !== 'entersAsCopy') {
      throw new Error('no copy replacement');
    }
    (ability.replacement.what as { manaValueAtMost: unknown }).manaValueAtMost = {
      kind: 'manaSpent',
      fromType: 'artifact',
    };
    expect(validateCard(copy).length).toBeGreaterThan(0);
  });
});

describe('the grammar reads the wording and nothing near it (SYNTHETIC lines)', () => {
  const line = (noun: string, limit: string, tail: string) =>
    `You may have ~ enter as a copy of ${noun} on the battlefield with mana value ${limit}, ${tail}`;
  const TAIL = "except it's a Bird in addition to its other types and it has flying.";
  const read = (text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Mockingbird Variant',
        typeLine: 'Creature — Bird',
        manaCost: '{X}{U}',
        oracleText: text,
        power: '1',
        toughness: '1',
      }),
    );

  test('the real wording is supported', () => {
    expect(
      read(line('any creature', 'less than or equal to the amount of mana spent to cast ~', TAIL))
        .support.status,
    ).toBe('supported');
  });

  test.each([
    line('a creature', 'less than or equal to the amount of mana spent to cast ~', TAIL),
    line('any creature', 'less than the amount of mana spent to cast ~', TAIL),
    line('any creature', 'less than or equal to the amount of mana spent to cast it', TAIL),
    line('any artifact', 'less than or equal to the amount of mana spent to cast ~', TAIL),
    line(
      'any creature',
      'less than or equal to the amount of mana spent to cast ~',
      'except it has flying.',
    ),
  ])('another wording is dropped, never half read: %s', (text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });
});

describe.each([2, 3, 4] as const)('Mockingbird is played at %i seats', (seats) => {
  const cast = (g: ReturnType<typeof start>, x: number) => {
    g.act(0).cast(BIRD.name, { x, pay: true });
    g.passAll();
  };
  const legalNames = (g: ReturnType<typeof start>) => {
    const d = g.state.pending;
    expect(d?.kind).toBe('choosePermanent');
    if (d?.kind !== 'choosePermanent') return [];
    expect(d.purpose).toBe('entersCopy');
    return [...d.legal].sort();
  };
  const at = (g: ReturnType<typeof start>, name: string, seat: number) =>
    g.id({ name, zone: 'battlefield', seat });

  test('with X = 2 (3 mana spent) any creature of mana value 3 or less may be copied, whoever controls it (CR 202.3, 601.2h)', () => {
    const g = start(seats);
    cast(g, 2);
    const expected = [
      at(g, ONE.name, 0),
      at(g, THREE.name, 0),
      at(g, ZERO.name, 1),
      ...(seats > 2 ? [at(g, THREE.name, 2)] : []),
    ].sort();
    expect(legalNames(g)).toEqual(expected);
  });

  test('with X = 0 (1 mana spent) only mana value 1 or less', () => {
    const g = start(seats);
    cast(g, 0);
    expect(legalNames(g)).toEqual([at(g, ONE.name, 0), at(g, ZERO.name, 1)].sort());
  });

  test('the copy is a Bird in addition to its other types, with flying, and the copied creature’s values (CR 707.9a, 707.9b)', () => {
    const g = start(seats);
    cast(g, 2);
    g.act(0).choosePermanents({ name: THREE.name, seat: 0 });
    const copy = g.id({ name: THREE.name, zone: 'battlefield', seat: 0, nth: 1 });
    g.expect.derived(copy, {
      subtypes: ['Beast', 'Bird'],
      keywords: ['vigilance', 'flying'],
    });
    g.expect.pt(copy, 2, 3);
    g.expect.invariants();
  });

  test('"you may": declining leaves the 1/1 Bird with flying', () => {
    const g = start(seats);
    cast(g, 2);
    g.act(0).choosePermanents();
    g.expect.pt(BIRD.name, 1, 1);
    g.expect.derived(BIRD.name, { subtypes: ['Bird', 'Bard'], keywords: ['flying'] });
  });

  test('put onto the battlefield without being cast, nothing was spent: only mana value 0 may be copied', () => {
    const g = start(seats, (b) =>
      b.seat(0).graveyard(BIRD.name).hand(REANIMATE.name).battlefield('Swamp'),
    );
    g.act(0).cast(REANIMATE.name, {
      targets: [{ name: BIRD.name, zone: 'graveyard', seat: 0 }],
      pay: true,
    });
    g.passAll();
    expect(legalNames(g)).toEqual([at(g, ZERO.name, 1)]);
    g.act(0).choosePermanents({ name: ZERO.name, seat: 1 });
    g.expect.derived(g.id({ name: ZERO.name, zone: 'battlefield', seat: 0 }), {
      subtypes: ['Elf', 'Bird'],
      keywords: ['flying'],
    });
  });

  test('a token that is a copy of it was not cast either: only mana value 0', () => {
    const g = start(seats, (b) => b.seat(0).battlefield(BIRD.name).hand(CLONER.name));
    g.act(0).cast(CLONER.name, {
      targets: [{ name: BIRD.name, zone: 'battlefield', seat: 0 }],
      pay: true,
    });
    g.passAll();
    expect(legalNames(g)).toEqual([at(g, ZERO.name, 1)]);
  });
});
