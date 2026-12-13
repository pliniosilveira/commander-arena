// The First Tyrannic War: the REAL card of the golden corpus, read through the grammar only and played through applyAction. Chapter I: "You may put a creature card from your hand onto
// the battlefield. If its mana cost contains {X}, it enters with a number of +1/+1 counters on it equal to the number of lands you control." (CR 107.3, 614.1c, 122.6). Chapters II and III:
// "Double the number of each kind of counter on target creature you control." Rulings: a card that enters as a copy gets the counters only if the permanent it copies has {X}.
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

const SAGA = real('The First Tyrannic War');
const BEARS = 'Grizzly Bears'; // no {X}
const HYDRA = parsed('Test X Hydra', 'Creature — Hydra', '', {
  manaCost: '{X}{G}',
  power: '0',
  toughness: '0',
});

function game() {
  return scenario({ seats: 3 })
    .define(SAGA)
    .define(HYDRA)
    .seat(0)
    .hand(SAGA.name, HYDRA.name, BEARS)
    .battlefield('Forest', 'Forest', 'Forest', 'Island', 'Mountain')
    .library('Forest', 'Forest', 'Forest')
    .at('precombatMain', { active: 0 })
    .build();
}

describe('The First Tyrannic War, chapter I', () => {
  test('a creature with {X} in its mana cost enters with a counter for each land you control', () => {
    const g = game();
    g.act(0).cast(SAGA.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(HYDRA.name);
    g.expect.zone(HYDRA.name, 'battlefield');
    g.expect.counters(HYDRA.name, { '+1/+1': 5 });
  });

  test('a creature without {X} enters with no counters', () => {
    const g = game();
    g.act(0).cast(SAGA.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(BEARS);
    g.expect.zone(BEARS, 'battlefield');
    g.expect.counters(BEARS, {});
  });

  test('"you may": the card can be declined', () => {
    const g = game();
    g.act(0).cast(SAGA.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.zone(HYDRA.name, 'hand');
  });
});

describe('The First Tyrannic War, chapters II and III', () => {
  test('chapter II doubles every kind of counter on the creature you control', () => {
    const g = scenario({ seats: 3 })
      .define(SAGA)
      .seat(0)
      .battlefield(SAGA.name, { counters: { lore: 1 } })
      .battlefield(BEARS, { counters: { '+1/+1': 3, charge: 1 } })
      .library('Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Forest', 'Forest', 'Forest')
      .seat(2)
      .library('Forest', 'Forest', 'Forest')
      .at('end', { active: 2 })
      .build();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 6, charge: 2 });
  });
});
