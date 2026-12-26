// Beseech the Mirror, its REAL Oracle text from the golden corpus, through the grammar with no override and played. Pins: CR 702.166a-b (bargain is an optional sacrifice), CR 406.3 (the card
// is exiled face down and only its searcher sees it), CR 608.2g (cast during resolution, mana value 4 or less), and the card goes to the hand when it was not cast.
import { readFileSync } from 'node:fs';
import type { CardDefinition, GameState } from '@commander-arena/engine';
import { createRng, determinize, getView, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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

const BESEECH = real('Beseech the Mirror');
const WALL = real('Wall of Omens');
const ANGEL = real('Serra Angel');
const REVERSAL = real("Narset's Reversal");

/** Seat 0 holds Beseech with four Swamps; `fodder` adds an artifact it may bargain. The library holds a cheap creature and a dear one. */
function game(setup: { fodder?: boolean } = {}): ScenarioGame {
  let seat = scenario({ seats: 3 })
    .define(BESEECH)
    .define(WALL)
    .define(ANGEL)
    .seat(0)
    .hand(BESEECH.name)
    .library(WALL.name, ANGEL.name, 'Island', 'Island')
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp');
  if (setup.fodder !== false) seat = seat.battlefield('Sol Ring');
  return seat.seat(1).library('Island', 'Island').seat(2).library('Island', 'Island').build();
}

/** Casts Beseech, sacrificing for bargain or not, and searches for `card`. */
function beseech(g: ScenarioGame, card: string, bargain: boolean): void {
  g.act(0).cast(BESEECH.name).pay();
  if (g.state.pending?.kind === 'choosePermanent') {
    g.act(0).choosePermanents(...(bargain ? ['Sol Ring'] : []));
  }
  g.passAll();
  g.act(0).chooseCards(card);
}

/** The names a seat sees in exile. */
function exileSeenBy(state: GameState, seat: 0 | 1 | 2): string[] {
  const view = getView(state, seat);
  return view.exile.map((o) => o.name);
}

test('the card is valid', () => {
  expect(validateCard(BESEECH)).toEqual([]);
});

describe('Beseech the Mirror', () => {
  test('bargain asks for one artifact, enchantment or token, or none', () => {
    const g = game();
    g.act(0).cast(BESEECH.name).pay();
    const pending = g.state.pending;
    expect(pending).toMatchObject({
      kind: 'choosePermanent',
      purpose: 'sacrifice',
      min: 0,
      max: 1,
      bargain: true,
    });
    // Neither the Swamps nor anything else that is no artifact, enchantment or token.
    expect(pending?.kind === 'choosePermanent' ? pending.legal.length : 0).toBe(1);
  });

  test('not bargained: the card goes to the hand and no one is asked to cast it', () => {
    const g = game();
    beseech(g, WALL.name, false);
    g.expect.zone(WALL.name, 'hand', { seat: 0 });
    g.expect.zone('Sol Ring', 'battlefield', { seat: 0 });
    g.expect.zone(BESEECH.name, 'graveyard', { seat: 0 });
  });

  test('with nothing to sacrifice, nothing is asked and the card goes to the hand', () => {
    const g = game({ fodder: false });
    g.act(0).cast(BESEECH.name).pay();
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(WALL.name);
    g.expect.zone(WALL.name, 'hand', { seat: 0 });
  });

  test('bargained: the card is face down to the others, and may be cast without paying', () => {
    const g = game();
    beseech(g, WALL.name, true);
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    g.expect.pending('chooseCards', 0);
    expect(exileSeenBy(g.state, 0)).toEqual([WALL.name]);
    expect(exileSeenBy(g.state, 1)).toEqual(['Face-down card']);
    expect(exileSeenBy(g.state, 2)).toEqual(['Face-down card']);
    g.act(0).chooseCards(WALL.name);
    g.passAll();
    g.expect.zone(WALL.name, 'battlefield', { seat: 0 });
  });

  test('a determinized sample for an opponent does not know the face-down card', () => {
    const g = game();
    beseech(g, WALL.name, true);
    const exiled = g.state.exile[0] as keyof GameState['objects'];
    const card = g.state.objects[exiled]?.card;
    // Some sample deals another card of the same pool to the face-down slot.
    const dealt = [1, 2, 3, 4, 5, 6, 7, 8].map(
      (seed) => determinize(g.state, 1, createRng(seed)).objects[exiled]?.card,
    );
    expect(dealt.some((c) => c !== card)).toBe(true);
  });

  test('bargained and declined: the card goes to the hand', () => {
    const g = game();
    beseech(g, WALL.name, true);
    g.act(0).chooseCards();
    g.expect.zone(WALL.name, 'hand', { seat: 0 });
  });

  test('bargained with a card of mana value 5: it cannot be cast and goes to the hand', () => {
    const g = game();
    beseech(g, ANGEL.name, true);
    g.expect.zone(ANGEL.name, 'hand', { seat: 0 });
  });

  test('a copy of a bargained spell is bargained too: its controller may cast the card found (CR 702.166b, 707.10)', () => {
    for (const bargain of [true, false]) {
      const s = scenario({ seats: 3 }).define(BESEECH).define(WALL).define(REVERSAL);
      s.seat(0)
        .hand(BESEECH.name)
        .library('Island', 'Island')
        .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Sol Ring');
      s.seat(1).hand(REVERSAL.name).library(WALL.name, 'Island').battlefield('Island', 'Island');
      const g = s.seat(2).library('Island', 'Island').build();
      g.act(0).cast(BESEECH.name).pay();
      g.act(0).choosePermanents(...(bargain ? ['Sol Ring'] : []));
      g.act(0).pass();
      g.act(1)
        .cast(REVERSAL.name, { targets: [BESEECH.name] })
        .pay();
      g.passAll();
      g.expect.zone(BESEECH.name, 'hand', { seat: 0 });
      // The copy belongs to seat 1, who searches their own library.
      g.passAll();
      g.expect.pending('chooseCards', 1);
      g.act(1).chooseCards(WALL.name);
      if (!bargain) {
        g.expect.zone(WALL.name, 'hand', { seat: 1 });
        continue;
      }
      g.expect.pending('chooseCards', 1);
      g.act(1).chooseCards(WALL.name);
      g.passAll();
      g.expect.zone(WALL.name, 'battlefield', { seat: 1 });
    }
  });
});
