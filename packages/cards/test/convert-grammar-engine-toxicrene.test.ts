// Toxicrene: the REAL card of the golden corpus, read through the grammar only and played through applyAction. "All lands have "{T}: Add one mana of any color" and lose all other
// abilities." is one static ability: layer 6 (CR 613.1f) takes away every ability of every land, whoever controls it, and gives the mana ability, which is read after the loss so it
// stays (CR 613.7). A land keeps its types (the ruling: type-changing effects come first). Built for several seats.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const TOXICRENE = real('Toxicrene');
// A land with a mana ability of its own and an activated ability that is not one.
const ODD_LAND = parsed('Test Odd Land', 'Land', '{T}: Add {C}.\n{2}, {T}: Draw a card.');

describe('Toxicrene', () => {
  test('reads as two effects of one static ability: the abilities go, then the mana ability is given', () => {
    const ast = JSON.stringify(TOXICRENE.faces[0]?.abilities);
    expect(ast.indexOf('loseAllAbilities')).toBeGreaterThan(-1);
    expect(ast.indexOf('loseAllAbilities')).toBeLessThan(ast.indexOf('grantAbility'));
  });

  test('a basic land of any player taps for one mana of any color, and only one', () => {
    const g = scenario({ seats: 3 })
      .define(TOXICRENE)
      .seat(0)
      .battlefield(TOXICRENE.name)
      .seat(2)
      .battlefield('Forest')
      .at('precombatMain', { active: 2 })
      .build();
    g.act(2).tapForMana('Forest', { color: 'R' });
    g.expect.pool(2, 'R');
  });

  test('a land loses its other abilities: the draw ability of a land cannot be activated', () => {
    const g = scenario()
      .define(TOXICRENE)
      .define(ODD_LAND)
      .seat(0)
      .battlefield(TOXICRENE.name, ODD_LAND.name, 'Forest', 'Forest')
      .library('Forest', 'Forest')
      .build();
    // The driver finds no activated ability to activate: the land has lost it.
    expect(() => g.act(0).activate(ODD_LAND.name, { pay: true })).toThrow(/no activated ability/);
    g.expect.derived(ODD_LAND.name, { types: ['land'] });
    g.expect.derived(TOXICRENE.name, { keywords: ['reach', 'deathtouch'] });
  });

  test('without Toxicrene the land has its abilities again', () => {
    const g = scenario()
      .define(ODD_LAND)
      .seat(0)
      .battlefield(ODD_LAND.name, 'Forest', 'Forest')
      .library('Forest', 'Forest')
      .build();
    g.act(0).activate(ODD_LAND.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });
});
