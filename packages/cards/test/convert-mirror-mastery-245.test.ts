// Avatar of Fury and Magus of the Vineyard (issue 245, Mirror Mastery). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are
// played at a table of three seats. Pins: CR 601.2f, 118.7a, 505.1, 603.2.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const AVATAR = () => real('Avatar of Fury');
const MAGUS = () => real('Magus of the Vineyard');

describe('Avatar of Fury', () => {
  const game = (lands: number) => {
    const card = AVATAR();
    return scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield('Mountain', 'Mountain')
      .seat(2)
      .battlefield(...Array<string>(lands).fill('Forest'))
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('costs {R}{R} while one opponent controls seven lands', () => {
    const g = game(7);
    g.expect.legal(0, { cast: 'Avatar of Fury' });
    g.act(0).cast('Avatar of Fury', { pay: true });
    g.passAll();
    g.expect.zone('Avatar of Fury', 'battlefield');
  });

  test('costs the full eight mana with six lands', () => {
    game(6).expect.illegal(0, { cast: 'Avatar of Fury' });
  });
});

describe('Magus of the Vineyard', () => {
  test("each player gets {G}{G} at their own first main phase, the controller's opponents too", () => {
    const card = MAGUS();
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('upkeep', { active: 1, turn: 3 })
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    expect(g.state.seats[1]?.manaPool.map((m) => m.color)).toEqual(['G', 'G']);
    expect(g.state.seats[0]?.manaPool).toEqual([]);
  });
});
