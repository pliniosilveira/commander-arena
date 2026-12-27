// The Urza's lands (CR 205.3i, 605.3b): "{T}: Add {C}. If you control an Urza's Power-Plant and an Urza's Tower, add {C}{C} instead." read as a mana ability with
// `instead` of an `and` of two land-type counts, and the type line "Land — Urza's Mine" read with the CR's apostrophe so the land types match.
import { describe, expect, test } from 'vitest';
import { parseTypeLine } from '../src/convert/type-line';
import { read, readAll } from './parser-p5-helpers';

const own = (kind: string) => ({
  kind: 'controlsAtLeast',
  filter: { subtypes: ['Urza’s', kind] },
  count: 1,
});

describe.each([
  ['Mine', 'Power-Plant', 'Tower', 'C}{C'],
  ['Power-Plant', 'Mine', 'Tower', 'C}{C'],
  ['Tower', 'Mine', 'Power-Plant', 'C}{C}{C'],
] as const)("Urza's %s", (kind, a, b, more) => {
  test('is a mana ability that makes more with the other two kinds', () => {
    const text = `{T}: Add {C}. If you control an Urza's ${a} and an Urza's ${b}, add {${more}} instead.`;
    const { abilities } = readAll(text, 'land', ['Urza’s', kind]);
    expect(abilities).toEqual([
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }],
        production: { kind: 'fixed', mana: ['C'] },
        instead: {
          condition: { kind: 'and', terms: [own(a), own(b)] },
          production: {
            kind: 'fixed',
            mana: more.split('}{'),
          },
        },
      },
    ]);
  });
});

test('"an Island and a Mountain" is the same kind of condition', () => {
  const { abilities } = readAll(
    '{T}: Add {C}. If you control an Island and a Mountain, add {C}{C} instead.',
    'artifact',
  );
  expect(JSON.stringify(abilities)).toContain('"kind":"and"');
});

test("a single Urza's kind asks for a land with both subtypes (CR 205.3i)", () => {
  const parsed = read("{T}: Add {C}. If you control an Urza's Tower, add {C}{C} instead.", 'land');
  expect(parsed.unparsed).toEqual([]);
  expect(JSON.stringify(parsed.abilities)).toContain('"subtypes":["Urza’s","Tower"]');
});

test('Mana Reflection is the manaDouble replacement effect (CR 106.12, 614.1a)', () => {
  const { abilities } = readAll(
    'If you tap a permanent for mana, it produces twice as much of that mana instead.',
    'enchantment',
  );
  expect(abilities).toEqual([{ kind: 'replacement', replacement: { kind: 'manaDouble' } }]);
});

test('"three times as much" is manaDouble with times 3 (CR 106.12, 614.1a)', () => {
  const { abilities } = readAll(
    'If you tap a permanent for mana, it produces three times as much of that mana instead.',
    'creature',
  );
  expect(abilities).toEqual([
    { kind: 'replacement', replacement: { kind: 'manaDouble', times: 3 } },
  ]);
});

test("the type line of an Urza's land has the CR's apostrophe", () => {
  expect(parseTypeLine("Land — Urza's Mine").subtypes).toEqual(['Urza’s', 'Mine']);
});
