// Issue 156 (Scythe Specter): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override and is played through applyAction on a four-seat
// table. Pins: CR 701.9 (Discard), CR 101.4 (each opponent chooses in turn order, the chosen cards are discarded together, so nobody sees another's card), CR 202.3 (the mana
// value of a discarded card), CR 608.2c (the greatest among the cards discarded this way), CR 119.3 (loses life), ruling 2011-09-22 (a tie: each of them loses the life).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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

/** A card of the golden corpus with its text replaced, imported through the grammar. */
function withText(name: string, text: string) {
  const card = GOLDEN.find((c) => c.name === name);
  const [face] = card?.faces ?? [];
  if (card === undefined || face === undefined) throw new Error(`${name} is not in the corpus`);
  return importCard(
    fromGoldenCard({ ...card, faces: [{ ...face, oracleText: text }] }),
    undefined,
    NO_OVERRIDES,
  );
}

const ANGEL = 'Serra Angel'; // mana value 5
const SPIDER = 'Giant Spider'; // mana value 4
const BEARS = 'Grizzly Bears'; // mana value 2
const ELVES = 'Llanowar Elves'; // mana value 1

describe('Scythe Specter', () => {
  const specter = real('Scythe Specter');
  const NAME = specter.name;

  /** A four-seat table; `hands[i]` is the hand of seat i + 1. Seat 0 attacks seat 1 with the Specter. */
  const table = (hands: readonly (readonly string[])[]) => {
    let b = scenario({ seats: 4 }).define(specter).seat(0).battlefield(NAME);
    hands.forEach((hand, i) => {
      b = b.seat(i + 1);
      if (hand.length > 0) b = b.hand(...hand);
    });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const attack = (g: ReturnType<typeof table>) => {
    g.playCombat({ attack: [{ attacker: NAME, target: { player: 1 } }], until: 'combatDamage' });
    g.passAll();
  };

  test('the card is valid and reads the cards discarded this way', () => {
    expect(validateCard(specter)).toEqual([]);
    expect(JSON.stringify(specter)).toContain('"discardedGreatest"');
    expect(JSON.stringify(specter)).toContain('"together":true');
  });

  test('each opponent discards a card and only the player with the greatest mana value loses that much life', () => {
    const g = table([[SPIDER, ELVES], [BEARS], [ANGEL, ELVES]]);
    attack(g);
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards(SPIDER);
    // CR 101.4: the cards are discarded together once the last opponent has chosen.
    g.expect.zone(SPIDER, 'hand', { seat: 1 });
    g.expect.pending('chooseCards', 3);
    g.act(3).chooseCards(ANGEL);
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 3 });
    g.expect.life(3, 35);
    g.expect.life(1, 36);
    g.expect.life(2, 40);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('a tie for the greatest mana value: every player who discarded one loses that much (ruling 2011-09-22)', () => {
    const g = table([[ANGEL, ELVES], [BEARS], [ANGEL, ELVES]]);
    attack(g);
    g.act(1).chooseCards({ name: ANGEL, seat: 1 });
    g.act(3).chooseCards({ name: ANGEL, seat: 3 });
    g.expect.life(1, 31);
    g.expect.life(2, 40);
    g.expect.life(3, 35);
  });

  test('an opponent with no card discards nothing and loses no life, even with the greatest value of nobody', () => {
    const g = table([[], [BEARS], []]);
    attack(g);
    g.expect.life(1, 36);
    g.expect.life(2, 38);
    g.expect.life(3, 40);
  });

  test('cards of mana value 0 are discarded and their players lose no life', () => {
    const g = table([['Forest'], ['Island'], []]);
    attack(g);
    g.expect.life(1, 36);
    g.expect.life(2, 40);
  });
});

describe('texts that are not Scythe Specter are dropped, never half run (SYNTHETIC)', () => {
  test.each([
    // the least value
    'Flying\nWhenever this creature deals combat damage to a player, each opponent discards a card. Each player who discarded a card with the least mana value among cards discarded this way loses life equal to that mana value.',
    // no discard before it
    'Flying\nWhenever this creature deals combat damage to a player, each opponent loses 1 life. Each player who discarded a card with the greatest mana value among cards discarded this way loses life equal to that mana value.',
  ])('%s', (text) => {
    const imported = withText('Scythe Specter', text);
    expect(imported.support.status).not.toBe('supported');
  });
});
