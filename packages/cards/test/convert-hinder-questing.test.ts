// Hinder and Questing Phelddagrif (issue 248, Enchantress Rubinia). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are played at a
// table of three seats. Pins: CR 701.6a, 614.1a, 608.2d (the counter's controller chooses, the ruling of 2020-08-07), 602.2, 115.1, 101.2.
import { readFileSync } from 'node:fs';
import type { CardDefinition, ObjectId } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

/** The name of the card an object id stands for. */
const nameOf = (g: ReturnType<ReturnType<typeof scenario>['build']>, id: ObjectId | undefined) => {
  const object = id === undefined ? undefined : g.state.objects[id];
  return object?.card === null || object?.card === undefined
    ? undefined
    : g.state.definitions[g.state.cards[object.card]?.definition ?? -1]?.name;
};

const HINDER = real('Hinder');
const PHELDDAGRIF = real('Questing Phelddagrif');
const BOLT = 'Lightning Bolt';

test('the cards are valid', () => {
  for (const card of [HINDER, PHELDDAGRIF]) expect(validateCard(card)).toEqual([]);
});

describe('Hinder', () => {
  const game = () => {
    let s = scenario({ seats: 3 }).define(HINDER);
    for (const seat of [0, 1, 2] as const) {
      s = s.seat(seat).library('Plains', 'Plains');
    }
    return s
      .seat(0)
      .hand(HINDER.name)
      .battlefield('Island', 'Island', 'Island')
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
  };
  const countered = (choice: string) => {
    const g = game();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(HINDER.name, { targets: [`${BOLT}[0]`], pay: true });
    g.passAll();
    g.act(0).chooseOption(choice);
    g.passAll();
    return g;
  };

  test("the counter's controller, not the owner, chooses; bottom of the owner's library", () => {
    const g = countered("on the bottom of its owner's library");
    expect(g.state.seats[1]?.graveyard).toEqual([]);
    expect(g.state.seats[1]?.library).toHaveLength(3);
    expect(nameOf(g, g.state.seats[1]?.library.at(-1))).toBe(BOLT);
    expect(g.state.seats[0]?.life).toBe(40);
  });

  test("top of the owner's library", () => {
    const g = countered("on top of its owner's library");
    expect(nameOf(g, g.state.seats[1]?.library[0])).toBe(BOLT);
    expect(g.state.seats[1]?.graveyard).toEqual([]);
  });
});

describe('Questing Phelddagrif', () => {
  const game = () => {
    let s = scenario({ seats: 3 }).define(PHELDDAGRIF);
    for (const seat of [0, 1, 2] as const) {
      s = s.seat(seat).library('Plains', 'Plains');
    }
    return s
      .seat(0)
      .battlefield(PHELDDAGRIF.name, 'Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('{U}: flying until end of turn, and only the chosen opponent is asked to draw', () => {
    for (const answer of [true, false]) {
      const g = game();
      g.act(0).activate(PHELDDAGRIF.name, { ability: 2, targets: [{ player: 2 }], pay: true });
      g.passAll();
      expect(g.state.pending?.kind).toBe('confirmOptional');
      expect(g.state.pending?.seat).toBe(2);
      if (answer) g.act(2).accept();
      else g.act(2).decline();
      g.expect.derived(PHELDDAGRIF.name, { keywords: ['flying'] });
      expect(g.state.seats[2]?.hand).toHaveLength(answer ? 1 : 0);
      expect(g.state.seats[1]?.hand).toHaveLength(0);
    }
  });
});
