// "{T}: Add an amount of {G} equal to this creature's power." (Marwyn, the Nurturer): a mana ability whose fixed mana is added as many times as the power of the permanent itself.
// Pins: CR 605.1a, 605.3b (a mana ability resolves at once, so the power is read as it is activated), CR 208.1 (power), CR 107.1b (a negative number counts as 0).
// The cards are SYNTHETIC, defined in this file (a synthetic fixture of this shape would change the derive digests).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const make = (name: string, times: unknown, power = 1, toughness = 1) =>
  singleFace({
    name,
    manaCost: ['G'],
    types: ['creature'],
    subtypes: ['Elf'],
    colors: ['G'],
    colorIdentity: ['G'],
    power,
    toughness,
    oracleText: "SYNTHETIC: {T}: Add an amount of {G} equal to this creature's power.",
    abilities: [
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }],
        production: { kind: 'fixed', mana: ['G'], times },
      },
    ],
  } as Parameters<typeof singleFace>[0]);

const DRUID = make('SYNTHETIC Power Druid', { kind: 'powerOf', of: { kind: 'this' } });
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

const start = (card: ReturnType<typeof make>, counters: Record<string, number> = {}) =>
  scenario()
    .define(card)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(card.name, { label: 'druid', counters })
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('a fixed mana counted by the power of the permanent itself', () => {
  test('the card is valid', () => {
    expect(validateCard(DRUID)).toEqual([]);
  });

  test('it adds one mana for each point of power as it is activated', () => {
    const g = start(DRUID, { '+1/+1': 2 });
    g.act(0).tapForMana('druid');
    g.expect.pool(0, 'GGG');
    g.expect.stack([]);
  });

  test('a power of 0 or less makes no mana, so there is nothing to activate (CR 107.1b)', () => {
    const g = start(make('SYNTHETIC Weak Druid', { kind: 'powerOf', of: { kind: 'this' } }, -1, 3));
    expect(g.act(0).try.tapForMana('druid').ok).toBe(false);
    g.expect.pool(0, '');
  });

  test("another permanent's power is not what a mana ability reads: the card is invalid", () => {
    const other = make('SYNTHETIC Other Power Druid', {
      kind: 'powerOf',
      of: { kind: 'target', id: 't1' },
    });
    expect(validateCard(other).length).toBeGreaterThan(0);
  });
});
