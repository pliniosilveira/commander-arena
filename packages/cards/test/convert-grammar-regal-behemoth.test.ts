// Regal Behemoth (CR 725.2, 605.1b, 106.12, 605.4a): "Whenever you tap a land for mana while you're the monarch, add an additional one mana of any color." The REAL Oracle text
// (the Scryfall data of the deck support issue, in the golden corpus) goes through the grammar as a card with no override, is defined in an engine scenario with three seats and is
// played through applyAction, so the nodes the parser writes for the real text are what the engine runs.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the test data`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const behemoth = real('Regal Behemoth');
const FILLER = Array.from({ length: 8 }, () => 'Plains');

/** Three seats; seat 0 controls the Behemoth and a Forest, seat 1 a Forest of its own; `monarch` is who holds the designation. */
const start = (monarch: number | undefined) =>
  scenario({ seats: 3 })
    .define(behemoth)
    .seat(0)
    .battlefield(behemoth.name)
    .battlefield('Forest')
    .library(...FILLER)
    .seat(1)
    .battlefield('Forest')
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3, ...(monarch === undefined ? {} : { monarch }) })
    .build();

describe('Regal Behemoth', () => {
  test('the card is valid', () => {
    expect(validateCard(behemoth)).toEqual([]);
  });

  test('while you are the monarch, a Forest makes {G} and one more mana of the color you name', () => {
    const g = start(0);
    g.act(0).tapForMana('Forest', { extraColors: ['R'] });
    g.expect.pool(0, 'GR');
    g.expect.stack([]);
  });

  test.each([
    ['nobody is the monarch', undefined],
    ['an opponent is the monarch', 1],
    ['another opponent is the monarch', 2],
  ])('%s: the Forest makes only its own mana', (_name, monarch) => {
    const g = start(monarch);
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, 'G');
  });
});
