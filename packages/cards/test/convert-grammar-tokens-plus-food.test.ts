// "If one or more tokens would be created under your control, those tokens plus an additional Food token are created instead." (Peregrin Took). The REAL Oracle text (the golden corpus's
// golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 614.1a (a replacement effect), CR 111.2 (the player who creates the token),
// CR 111.10 (the predefined Food token), CR 614.5 (one creation is replaced once), and Peregrin's rulings: every kind of token, the creator must be its controller, and what the creating
// effect said (tapped) applies to the Food too.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const PIPPIN = real('Peregrin Took');
const SOLDIERS = parsed(
  'SYNTHETIC PT Soldiers',
  'Sorcery',
  'Create two 1/1 white Soldier creature tokens.',
  {
    manaCost: '{1}{W}',
    colors: ['W'],
  },
);
const TAPPED_ZOMBIE = parsed(
  'SYNTHETIC PT Tapped Zombie',
  'Sorcery',
  'Create a tapped 2/2 black Zombie creature token.',
  { manaCost: '{1}{B}', colors: ['B'] },
);
const LIB = Array.from({ length: 10 }, () => 'Forest');

function game(active: 0 | 1 = 0) {
  return scenario({ seats: 2 })
    .define(PIPPIN)
    .define(SOLDIERS)
    .define(TAPPED_ZOMBIE)
    .seat(0)
    .library(...LIB)
    .battlefield(PIPPIN.name)
    .battlefield('Plains', { count: 2 })
    .battlefield('Swamp', { count: 2 })
    .hand(SOLDIERS.name, TAPPED_ZOMBIE.name)
    .seat(1)
    .library(...LIB)
    .battlefield('Plains', { count: 2 })
    .hand(SOLDIERS.name)
    .at('precombatMain', { active, turn: 2 })
    .build();
}

type Game = ReturnType<typeof game>;
/** The tokens named `name` (a token's name is its subtypes, CR 111.4: "Soldier", "Food") that `seat` controls on the battlefield. */
const tokensOf = (g: Game, seat: 0 | 1, name: string) =>
  Object.values(g.state.objects).filter(
    (o) =>
      o.zone === 'battlefield' && o.token?.characteristics.name === name && o.controller === seat,
  );

describe('Peregrin Took: those tokens plus an additional Food token', () => {
  test('the card is valid and reads as a plusOne of the predefined Food token', () => {
    expect(validateCard(PIPPIN)).toEqual([]);
    expect(PIPPIN.faces[0]?.abilities[0]).toMatchObject({
      kind: 'replacement',
      replacement: {
        kind: 'tokensInstead',
        mode: 'plusOne',
        token: { kind: 'preset', preset: 'Food' },
      },
    });
  });

  test('two Soldier tokens come with one Food, not two (one creation, one replacement)', () => {
    const g = game();
    g.act(0).cast(SOLDIERS.name, { pay: true });
    g.passAll();
    expect(tokensOf(g, 0, 'Soldier')).toHaveLength(2);
    expect(tokensOf(g, 0, 'Food')).toHaveLength(1);
    g.expect.invariants();
  });

  test('what the effect said about the tokens applies to the Food too: it enters tapped (ruling)', () => {
    const g = game();
    g.act(0).cast(TAPPED_ZOMBIE.name, { pay: true });
    g.passAll();
    const [food] = tokensOf(g, 0, 'Food');
    expect(food?.tapped).toBe(true);
    expect(tokensOf(g, 0, 'Zombie')[0]?.tapped).toBe(true);
  });

  test("an opponent's tokens get no Food (ruling: you must be the one creating them)", () => {
    const g = game(1);
    g.act(1).cast(SOLDIERS.name, { pay: true });
    g.passAll();
    expect(tokensOf(g, 1, 'Soldier')).toHaveLength(2);
    expect(tokensOf(g, 1, 'Food')).toHaveLength(0);
    expect(tokensOf(g, 0, 'Food')).toHaveLength(0);
  });
});
