// The Eldrazi Incursion deck (issue 115), group A: restricted mana and mana abilities. REAL cards of the golden corpus read through the grammar only (no override), defined in an engine
// scenario and played through applyAction on three and four seats: Cascading Cataracts ("{5}, {T}: Add five mana in any combination of colors.", CR 106.1b, 605.3b).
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

const CATARACTS = real('Cascading Cataracts');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([CATARACTS])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Cascading Cataracts: a mana ability of five mana in any combination of colors, for {5} and {T}', () => {
    const abilities = CATARACTS.card.definition.faces[0]?.abilities ?? [];
    expect(abilities.filter((a) => a.kind === 'mana')).toMatchObject([
      { production: { kind: 'fixed', mana: ['C'] } },
      {
        cost: [{ kind: 'mana', symbols: ['5'] }, { kind: 'tap' }],
        production: { kind: 'anyCombination', count: 5 },
      },
    ]);
  });
});

describe('Cascading Cataracts (CR 106.1b, 605.3b)', () => {
  const NAME = CATARACTS.golden.name;
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats }).define(CATARACTS.card.definition);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    return b
      .seat(0)
      .battlefield(NAME)
      .pool({ C: 5 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('the five mana are any combination of colors the player names', () => {
    const g = table(4);
    g.act(0).tapForMana(NAME, { ability: 2, combination: 'WUBRR' });
    g.expect.pool(0, { W: 1, U: 1, B: 1, R: 2 });
    g.expect.invariants();
  });

  test('all five of one color', () => {
    const g = table(3);
    g.act(0).tapForMana(NAME, { ability: 2, combination: 'GGGGG' });
    g.expect.pool(0, { G: 5 });
  });

  test('not four mana, not six, and never colorless (CR 106.1b: colorless is not a color)', () => {
    const g = table(4);
    expect(g.act(0).try.tapForMana(NAME, { ability: 2, combination: 'WUBR' }).ok).toBe(false);
    expect(g.act(0).try.tapForMana(NAME, { ability: 2, combination: 'WUBRGG' }).ok).toBe(false);
    expect(g.act(0).try.tapForMana(NAME, { ability: 2, combination: 'WUBRC' }).ok).toBe(false);
  });
});
