// Leveler cards (CR 702.87, 711) read through the grammar and played in the engine. The real card is Kazandu Tuskcaller of the golden corpus (read from the file, never typed
// again here); the SYNTHETIC cards (names start with "SYNTHETIC") change a number, a keyword or the layout only. The engine side is pinned in
// packages/engine/test/scenario-xx-leveler.test.ts.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, parseGolden } from '../src/index';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const KAZANDU: GoldenCard = (() => {
  const found = parseGolden(readFileSync(CORPUS, 'utf8')).find(
    (c) => c.name === 'Kazandu Tuskcaller',
  );
  if (found === undefined) throw new Error('Kazandu Tuskcaller is not in the golden corpus');
  return found;
})();

const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

/** A SYNTHETIC leveler (layout leveler) with the given text and printed power and toughness. */
const leveler = (text: string, options: { layout?: string; types?: string } = {}) =>
  parseOnly(
    syntheticCard(
      {
        name: 'SYNTHETIC Parsed Leveler',
        manaCost: '{1}{G}',
        typeLine: options.types ?? 'Creature — Human Shaman',
        oracleText: text,
        power: '1',
        toughness: '1',
        colors: ['G'],
      },
      { layout: options.layout ?? 'leveler', colorIdentity: ['G'] },
    ),
  );

const TEXT =
  'Level up {1}{G} (reminder)\nLEVEL 2-5\n3/3\nFlying\nLEVEL 6+\n4/4\nFlying\n{T}: Create a 3/3 green Elephant creature token.';

describe('the real card: Kazandu Tuskcaller', () => {
  const imported = parseOnly(fromGoldenCard(KAZANDU));

  test('is supported, with its level up keyword and the two level symbols', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(imported.definition.layout).toBe('leveler');
    const abilities = imported.definition.faces[0]?.abilities ?? [];
    expect(abilities.map((a) => a.kind)).toEqual(['keyword', 'levelBand', 'levelBand']);
    expect(abilities[0]).toEqual({
      kind: 'keyword',
      keyword: { kind: 'levelUp', cost: [{ kind: 'mana', symbols: ['1', 'G'] }] },
    });
    const [first, second] = abilities.slice(1);
    expect(first).toMatchObject({ kind: 'levelBand', min: 2, max: 5 });
    expect(second).toMatchObject({ kind: 'levelBand', min: 6 });
    expect(second && 'max' in second).toBe(false);
  });

  test('the printed box is the uppermost one; each symbol has its base power and toughness and its ability', () => {
    const face = imported.definition.faces[0];
    expect([face?.power, face?.toughness]).toEqual([1, 1]);
    for (const band of (face?.abilities ?? []).filter((a) => a.kind === 'levelBand')) {
      expect(band.abilities[0]).toEqual({
        kind: 'static',
        static: { kind: 'setPt', subject: { kind: 'this' }, power: 1, toughness: 1 },
      });
      expect(band.abilities.map((a) => a.kind)).toEqual(['static', 'activated']);
    }
  });

  // The derived abilities: the printed ones, then those of the symbol the counters give (its base power and toughness, its {T} ability), then the expansion of level up.
  const NAME = 'Kazandu Tuskcaller';
  const build = (level: number, seats = 2) => {
    const b = scenario({ seats })
      .seat(0)
      .library(...LIBRARY)
      .define(imported.definition)
      .battlefield(NAME, { counters: { level } })
      .battlefield('Forest', { count: 3 });
    for (let s = 1; s < seats; s += 1) b.seat(s).library(...LIBRARY);
    return b.build();
  };

  test.each([0, 1, 2, 5, 6, 9])(
    'with %i level counters the base power and toughness is 1/1',
    (level) => {
      build(level).expect.pt(NAME, 1, 1);
    },
  );

  test.each([
    [0, 1],
    [1, 1],
    [2, 3],
    [5, 3],
    [6, 3],
    [9, 3],
  ])(
    'with %i level counters the level up ability is ability %i and sorcery speed',
    (level, index) => {
      const g = build(level);
      g.expect.legal(0, { activate: NAME });
      g.act(0).activate(NAME, { ability: index }).pay();
      g.passAll();
      g.expect.counters(NAME, { level: level + 1 });
    },
  );

  test('below 2 level counters there is no {T} ability', () => {
    for (const level of [0, 1]) {
      expect(() => build(level).act(0).activate(NAME, { ability: 2 })).toThrow();
    }
  });

  for (const seats of [2, 3, 4]) {
    test(`${seats} seats: at level 2 the {T} ability makes one Elephant, at level 6 two`, () => {
      for (const [level, elephants] of [
        [2, 1],
        [6, 2],
      ] as const) {
        const g = build(level, seats);
        g.act(0).activate(NAME, { ability: 2 });
        g.passAll();
        const made = g.find({ name: 'Elephant', zone: 'battlefield' });
        expect(made).toHaveLength(elephants);
        expect(made.every((o) => o.controller === 0)).toBe(true);
        g.expect.pt('Elephant[0]', 3, 3);
        g.expect.tapped(NAME);
        g.expect.invariants();
      }
    });
  }
});

describe('what the grammar reads and refuses', () => {
  test('a synthetic leveler is supported and keeps the structure', () => {
    const imported = leveler(TEXT);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    const kinds = imported.definition.faces[0]?.abilities.map((a) => a.kind);
    expect(kinds).toEqual(['keyword', 'levelBand', 'levelBand']);
  });

  test('abilities printed before the first symbol are the card’s own, at every level', () => {
    const imported = leveler(`Vigilance\n${TEXT}`);
    expect(imported.support.status).toBe('supported');
    expect(imported.definition.faces[0]?.abilities.map((a) => a.kind)).toEqual([
      'keyword',
      'keyword',
      'levelBand',
      'levelBand',
    ]);
  });

  test('a symbol without its power and toughness box is refused whole, and so is every line under it', () => {
    const imported = leveler(
      'Level up {1}{G}\nLEVEL 2-5\nFlying\n{T}: Create a 3/3 green Elephant creature token.',
    );
    expect(imported.support.status).toBe('unsupported');
    expect(imported.support.unparsed.map((u) => u.text)).toEqual([
      'LEVEL 2-5',
      'Flying',
      '{T}: Create a 3/3 green Elephant creature token.',
    ]);
  });

  test('a line under a symbol that the grammar does not read makes the card unsupported', () => {
    const imported = leveler('Level up {1}{G}\nLEVEL 2-5\n3/3\nFlying\nFrobnicate the widget.');
    expect(imported.support.status).toBe('unsupported');
    expect(imported.support.unparsed.map((u) => u.text)).toEqual(['Frobnicate the widget.']);
  });

  test('symbols that overlap, or follow an open one, are refused', () => {
    const overlap = leveler('Level up {1}{G}\nLEVEL 2-5\n3/3\nFlying\nLEVEL 4-6\n4/4\nFlying');
    expect(overlap.support.status).toBe('unsupported');
    const afterOpen = leveler('Level up {1}{G}\nLEVEL 2+\n3/3\nFlying\nLEVEL 6+\n4/4\nFlying');
    expect(afterOpen.support.status).toBe('unsupported');
  });

  test('a level symbol on a card of another layout, or of a noncreature, is not read', () => {
    expect(leveler(TEXT, { layout: 'normal' }).support.status).toBe('unsupported');
    expect(leveler(TEXT, { types: 'Artifact' }).support.status).toBe('unsupported');
  });

  test('a leveler with no level up ability is not valid', () => {
    const imported = leveler('LEVEL 2-5\n3/3\nFlying');
    expect(imported.support.status).toBe('unsupported');
  });
});
