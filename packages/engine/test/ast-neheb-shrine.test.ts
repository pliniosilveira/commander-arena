// The amount `opponentsLifeLostThisTurn` (Neheb, the Eternal; CR 119.3) and the mana restriction `spendOnly.colorless` (Shrine of the Forsaken Gods; CR 106.6, 105.2c).
// The plays through applyAction are in packages/cards/test/scenario-neheb-shrine.test.ts.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, syntheticCard, validateCard } from '../src/index';
import { restrictionAllows } from '../src/mana';
import { amountOf } from '../src/rules/amounts';
import { scenario } from '../src/testing/index';

describe('the amount `opponentsLifeLostThisTurn`', () => {
  const read = (lost: readonly number[], controller: 0 | 1 | 2, gone: readonly number[] = []) => {
    const g = scenario({ seats: 3 }).seat(0).seat(1).seat(2).at('precombatMain').build();
    const seats = g.state.seats.map((s, i) => ({
      ...s,
      lifeLostThisTurn: lost[i] ?? 0,
      hasLost: gone.includes(i),
    }));
    const state = { ...g.state, seats } as typeof g.state;
    return amountOf(state, { kind: 'opponentsLifeLostThisTurn' }, { controller, source: null }, []);
  };

  test('is the sum over all the opponents and leaves out the controller own life lost', () => {
    expect(read([9, 2, 3], 0)).toBe(5);
    expect(read([9, 2, 3], 1)).toBe(12);
  });

  test('counts an opponent who has since left the game (the life was lost)', () => {
    expect(read([0, 4, 3], 0, [1])).toBe(7);
  });

  test('is 0 when no opponent lost life', () => {
    expect(read([5, 0, 0], 0)).toBe(0);
  });
});

describe('validateCard', () => {
  const withMana = (spendOnly: unknown): CardDefinition => {
    const card = syntheticCard('SYNTHETIC Plain Zombie');
    const [face] = card.faces;
    if (face === undefined) throw new Error('no face');
    const ability = {
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'fixed', mana: ['C', 'C'] },
      spendOnly,
    };
    return { ...card, faces: [{ ...face, abilities: [ability] }] } as never;
  };
  const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

  test('accepts a colorless-only spend restriction on its own', () => {
    expect(messages(withMana({ colorless: true }))).toEqual([]);
  });

  test('refuses colorless with another restriction or with a value other than true', () => {
    expect(messages(withMana({ colorless: true, types: ['creature'] })).join(' | ')).toContain(
      'colorless names nothing else',
    );
    expect(messages(withMana({ colorless: false })).join(' | ')).toContain('must be true');
  });
});

describe('the restriction `colorless`', () => {
  const colorless = { kind: 'spellMatch', colorless: true } as const;
  test('allows a spell with no color and refuses a colored one (CR 105.2c)', () => {
    expect(restrictionAllows(colorless, { types: ['artifact'], colors: [] })).toBe(true);
    expect(restrictionAllows(colorless, { types: ['artifact'], colors: ['G'] })).toBe(false);
    expect(restrictionAllows(colorless, { types: ['creature'], colors: ['W', 'U'] })).toBe(false);
  });

  test('refuses a spell whose colors are not given and every ability', () => {
    expect(restrictionAllows(colorless, { types: ['artifact'] })).toBe(false);
    expect(restrictionAllows(colorless, { ability: true })).toBe(false);
  });
});
