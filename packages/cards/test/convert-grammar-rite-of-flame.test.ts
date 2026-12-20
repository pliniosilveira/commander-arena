// "Add {R}{R}, then add {R} for each card named Rite of Flame in each graveyard." (Rite of Flame). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card
// with no override and is played through applyAction. Pins: CR 106.4 (mana added to the pool), CR 201.2 (a card's name), CR 404.1 (every player's graveyard), CR 608.2c (counted as the
// instruction runs: the resolving Rite is on the stack, not in a graveyard).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const RITE = real('Rite of Flame');
const LIB = Array.from({ length: 10 }, () => 'Mountain');

function resolve(mine: number, theirs: number, other = 0) {
  let b = scenario({ seats: 2 })
    .define(RITE)
    .seat(0)
    .library(...LIB)
    .hand(RITE.name)
    .battlefield('Mountain');
  for (let i = 0; i < mine; i += 1) b = b.graveyard(RITE.name);
  for (let i = 0; i < other; i += 1) b = b.graveyard('Lightning Bolt');
  b = b.seat(1).library(...LIB);
  for (let i = 0; i < theirs; i += 1) b = b.graveyard(RITE.name);
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).cast(RITE.name, { pay: true });
  g.passAll();
  g.expect.invariants();
  return g.state.seats[0]?.manaPool.filter((m) => m.color === 'R').length ?? -1;
}

describe('Rite of Flame: {R}{R}, plus {R} for each card named Rite of Flame in each graveyard', () => {
  test('the card is valid', () => {
    expect(validateCard(RITE)).toEqual([]);
  });

  test('with no other Rite in a graveyard it adds {R}{R} (the resolving one is on the stack)', () => {
    expect(resolve(0, 0)).toBe(2);
  });

  test("Rites in every player's graveyard count; other cards do not", () => {
    expect(resolve(2, 1, 3)).toBe(5);
  });

  test('"card named ~" on a card whose tilde may be a shorter name is not read', () => {
    const name = 'SYNTHETIC Rootha, Flame Adept';
    const short = parseOnly(
      syntheticCard({
        name,
        typeLine: 'Legendary Sorcery',
        oracleText: 'Add {R} for each card named SYNTHETIC Rootha in each graveyard.',
        manaCost: '{R}',
        colors: ['R'],
      }),
    );
    expect(short.support.status).not.toBe('supported');
  });
});
