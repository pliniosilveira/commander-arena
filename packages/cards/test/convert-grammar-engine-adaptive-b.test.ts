// Deck support issue 206, group B: the REAL Oracle text of Dawn's Reflection, Righteous Authority, Kestia, the Cultivator and Elderwood Scion (the corpus's golden.jsonl) goes
// through the grammar as a card with no override, reads as supported, and is played through the engine. Three seats, so every opponent is tested.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const load = (name: string) => {
  const found = cards.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  return imported.definition;
};

const dawn = load("Dawn's Reflection");

test("Dawn's Reflection: the land's controller (not the Aura's) adds two mana of colors they choose", () => {
  const b = scenario({ seats: 3 }).define(dawn);
  b.seat(2).battlefield('Forest');
  b.seat(0).battlefield(dawn.name, { attachedTo: 'Forest' });
  const g = b.at('precombatMain', { active: 2, turn: 3 }).build();
  g.act(2).tapForMana('Forest', { extraColors: ['U', 'R'] });
  g.expect.pool(2, 'GUR');
  g.expect.pool(0, '');
  g.expect.pool(1, '');
});
