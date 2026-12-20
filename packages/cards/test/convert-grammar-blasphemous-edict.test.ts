// "You may pay {B} rather than pay this spell's mana cost if there are thirteen or more creatures on the battlefield. Each player sacrifices thirteen creatures of their choice."
// (Blasphemous Edict). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 118.9 and
// 601.2b (an alternative cost, chosen as the spell is cast, its condition read then), CR 701.21a (sacrifice), the card's ruling (a player with fewer than thirteen creatures sacrifices
// them all).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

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

const EDICT = real('Blasphemous Edict');
const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 10 }, () => 'Swamp');

/** Seat 0 has one Swamp and `mine` Bears, seat 1 has `theirs` Bears. */
function board(mine: number, theirs: number) {
  let b = scenario({ seats: 2 })
    .define(EDICT)
    .seat(0)
    .library(...LIB)
    .hand(EDICT.name)
    .battlefield('Swamp');
  if (mine > 0) b = b.battlefield(BEARS, { count: mine });
  b = b.seat(1).library(...LIB);
  if (theirs > 0) b = b.battlefield(BEARS, { count: theirs });
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Blasphemous Edict: {B} instead of its mana cost with thirteen or more creatures on the battlefield', () => {
  test('the card is valid', () => {
    expect(validateCard(EDICT)).toEqual([]);
  });

  test('with twelve creatures on the battlefield the alternative cost is not offered', () => {
    const g = board(6, 6);
    expect(g.act(0).try.cast(EDICT.name, { alternative: 'payMana' }).ok).toBe(false);
  });

  test('with thirteen, counting both players, it is cast for {B}; a player with fewer than thirteen sacrifices them all', () => {
    const g = board(3, 10);
    g.act(0).cast(EDICT.name, { alternative: 'payMana', pay: true });
    g.passAll();
    for (let i = 0; i < 4 && g.state.pending?.kind !== 'priority'; i += 1) g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 3 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 10 });
    g.expect.invariants();
  });

  test('a condition both before and after the cost is not read', () => {
    expect(
      dropped(
        "If you control a Swamp, you may pay {B} rather than pay this spell's mana cost if there are thirteen or more creatures on the battlefield.",
        'sorcery',
      ).text,
    ).toMatch(/thirteen/);
  });
});
