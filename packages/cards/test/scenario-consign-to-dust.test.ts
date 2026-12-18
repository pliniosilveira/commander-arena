// Consign to Dust (Nature's Vengeance, issue 208): "Strive — This spell costs {2}{G} more to cast for each target beyond the first. Destroy any number of target artifacts and/or
// enchantments." A REAL card of the golden corpus read through the grammar only (no override), played through applyAction on three and four seats (CR 115.1, 601.2c, 601.2f, 701.8,
// 608.2b).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Consign to Dust');
if (golden === undefined) throw new Error('Consign to Dust is not in the golden corpus');
const CONSIGN = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = golden.name;

// SYNTHETIC enchantments with no text: the card only has to be an enchantment on the battlefield.
const CHARM = parsed('SYNTHETIC Quiet Charm', 'Enchantment', '');
const WARD = parsed('SYNTHETIC Quiet Ward', 'Enchantment', '');
const IDOL = parsed('SYNTHETIC Quiet Idol', 'Artifact', '');
const TRINKET = parsed('SYNTHETIC Quiet Trinket', 'Artifact', '');
const FILLER = ['Forest', 'Forest', 'Forest', 'Forest'] as const;

const table = (seats: 3 | 4, forests: number) => {
  const b = scenario({ seats })
    .define(CONSIGN.definition)
    .define(CHARM)
    .define(WARD)
    .define(IDOL)
    .define(TRINKET)
    .seat(0)
    .library(...FILLER)
    .hand(NAME)
    .battlefield(...Array.from({ length: forests }, () => 'Forest'))
    .seat(1)
    .library(...FILLER)
    .battlefield('Sol Ring', 'Grizzly Bears', CHARM.name)
    .seat(2)
    .library(...FILLER)
    .battlefield(TRINKET.name, WARD.name);
  const withFour =
    seats === 4
      ? b
          .seat(3)
          .library(...FILLER)
          .battlefield(IDOL.name)
      : b;
  return withFour.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('the card read', () => {
  test('supported, nothing left unparsed, validateCard is clean, a slot of any number of targets', () => {
    expect(CONSIGN.support.status).toBe('supported');
    expect(CONSIGN.support.unparsed).toEqual([]);
    expect(validateCard(CONSIGN.definition)).toEqual([]);
    expect(CONSIGN.definition.faces[0]?.spell).toMatchObject({
      targets: [{ id: 't1', anyNumber: true }],
      effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
    });
  });
});

describe('Consign to Dust (CR 115.1, 601.2c, 601.2f, 701.8, 608.2b)', () => {
  test.each([3, 4] as const)(
    '%i seats: two targets of different players cost {2}{G} more, and both are destroyed',
    (seats) => {
      const g = table(seats, 6);
      // {2}{G} for the spell, {2}{G} more for the second target (Strive): all six Forests.
      g.act(0).cast(NAME, { targets: ['Sol Ring', WARD.name], pay: true });
      g.passAll();
      g.expect.zone('Sol Ring', 'graveyard');
      g.expect.zone(WARD.name, 'graveyard');
      g.expect.zone('Grizzly Bears', 'battlefield');
      g.expect.zone(CHARM.name, 'battlefield');
      g.expect.zone(TRINKET.name, 'battlefield');
    },
  );

  test('one target costs only {2}{G}', () => {
    const g = table(3, 3);
    g.act(0).cast(NAME, { targets: [CHARM.name], pay: true });
    g.passAll();
    g.expect.zone(CHARM.name, 'graveyard');
    g.expect.zone('Sol Ring', 'battlefield');
  });

  test('any number includes none: cast with no target, nothing is destroyed', () => {
    const g = table(3, 3);
    g.act(0).cast(NAME, { targets: [], pay: true });
    g.passAll();
    g.expect.zone('Sol Ring', 'battlefield');
    g.expect.zone(CHARM.name, 'battlefield');
    g.expect.zone(TRINKET.name, 'battlefield');
  });

  test('Strive: a third target costs {2}{G} more again, so it is not offered with only eight lands', () => {
    const g = table(3, 8);
    expect(() =>
      g.act(0).cast(NAME, { targets: ['Sol Ring', CHARM.name, TRINKET.name], pay: true }),
    ).toThrow(/room for 2/);
  });

  test('three targets with nine lands: all three destroyed', () => {
    const g = table(3, 9);
    g.act(0).cast(NAME, { targets: ['Sol Ring', CHARM.name, TRINKET.name], pay: true });
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard');
    g.expect.zone(CHARM.name, 'graveyard');
    g.expect.zone(TRINKET.name, 'graveyard');
  });

  test('a creature is not a legal target', () => {
    const g = table(3, 3);
    expect(() => g.act(0).cast(NAME, { targets: ['Grizzly Bears'], pay: true })).toThrow();
  });
});
