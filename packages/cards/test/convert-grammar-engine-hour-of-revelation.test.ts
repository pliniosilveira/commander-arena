// Hour of Revelation (Land's Wrath deck): "This spell costs {3} less to cast if there are ten or more nonland permanents on the battlefield." The REAL Oracle text from the
// golden corpus, run through `applyAction`'s view with the scenario DSL. Pins: CR 601.2f (the total cost is determined as the spell is cast), 118.7a (the generic part is reduced),
// 109.4 (the permanents of every player count).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const card = GOLDEN.find((c) => c.name === 'Hour of Revelation');
if (card === undefined) throw new Error('Hour of Revelation is not in the golden corpus');
const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
const HOUR: CardDefinition = imported.definition;

const BEAR = parsed('SYNTHETIC HR Bear', 'Creature — Bear', '', {
  manaCost: '{R}',
  power: '1',
  toughness: '1',
});
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const costWith = (mine: number, theirs: number) => {
  const b = scenario().define(HOUR).define(BEAR);
  const s0 = b
    .seat(0)
    .hand(HOUR.name)
    .library(...FILLER);
  if (mine > 0) s0.battlefield(...Array.from({ length: mine }, () => BEAR.name));
  const s1 = b.seat(1).library(...FILLER);
  if (theirs > 0) s1.battlefield(...Array.from({ length: theirs }, () => BEAR.name));
  const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
  return getView(g.state, 0).seats[0]?.hand?.find((c) => c.name === HOUR.name)?.castCost;
};

describe('Hour of Revelation', () => {
  test('is supported and valid', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(HOUR)).toEqual([]);
  });

  test('with nine nonland permanents, the full cost', () => {
    expect(costWith(5, 4)).toEqual(['3', 'W', 'W', 'W']);
  });

  test('with ten nonland permanents of both players, {3} less', () => {
    expect(costWith(5, 5)).toEqual(['W', 'W', 'W']);
  });
});
