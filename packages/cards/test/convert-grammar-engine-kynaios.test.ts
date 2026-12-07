// Issue 140 (20 Ways to Win), Kynaios and Tiro of Meletis: "At the beginning of your end step, draw a card. Each player may put a land card from their hand onto the battlefield, then each
// opponent who didn't draws a card." goes through the grammar as a card with no override (NO_OVERRIDES), with the Oracle text of the golden corpus, and is played through applyAction with three
// seats. Pins: CR 101.4 (the players choose in turn order), CR 608.2d (each chooses a card of their own hand or none), CR 603.6a (the lands enter together), CR 110.2a (each under its
// owner's control), CR 608.2c (an opponent who put no land draws, one who chose none and one who had none alike).
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type GoldenCard, parseGolden } from '../src/index';
import { parsed } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const real = (name: string): GoldenCard => {
  const card = parseGolden(readFileSync(CORPUS, 'utf8')).find((c) => c.name === name);
  if (card === undefined) throw new Error(`the golden corpus has no ${name}`);
  return card;
};

const GOLDEN = real('Kynaios and Tiro of Meletis');
const face = GOLDEN.faces[0];
if (face === undefined) throw new Error('Kynaios and Tiro of Meletis has no face');

const KYNAIOS = parsed(GOLDEN.name, face.typeLine, face.oracleText, {
  manaCost: face.manaCost,
  power: face.power,
  toughness: face.toughness,
  colors: [...face.colors],
});
const FOREST = 'Forest';
const ISLAND = 'Island';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 6 }, () => 'Swamp');
const NONLAND = Array.from({ length: 6 }, () => BEARS);

/** Kynaios on seat 0's battlefield at its precombat main phase; seats 1 and 2 hold the given hands. */
const board = (hands: readonly (readonly string[])[], top?: readonly string[]) => {
  const b = scenario({ seats: 3 })
    .define(KYNAIOS)
    .seat(0)
    .library(...(top ?? NONLAND))
    .hand(...(hands[0] ?? []))
    .battlefield(KYNAIOS.name);
  b.seat(1)
    .library(...LIBRARY)
    .hand(...(hands[1] ?? []));
  b.seat(2)
    .library(...LIBRARY)
    .hand(...(hands[2] ?? []));
  return b.at('precombatMain', { active: 0 }).build();
};

/** The game at the choice of the second sentence: the end step began and the controller drew. */
const atEndStep = (g: ReturnType<typeof board>) => {
  g.advanceTo('end');
  g.passAll();
  return g;
};

describe('Kynaios and Tiro of Meletis: the lowering', () => {
  test('a draw, a put of a land card from each hand for each player, and a draw for each opponent who did not', () => {
    const trigger = KYNAIOS.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(JSON.stringify(trigger)).toContain('eachPlayerMayPutFromHand');
    expect(JSON.stringify(trigger)).toContain('"didnt":true');
  });
});

describe('Kynaios and Tiro of Meletis: played with three seats', () => {
  test('the controller draws, then every player chooses in turn order and all the lands enter together', () => {
    const g = atEndStep(board([[FOREST], [ISLAND], [FOREST]]));
    // The controller drew a card first (the library is the only source: 1 land + the card drawn).
    g.expect.handSize(0, 2);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: FOREST, seat: 0 });
    g.expect.zone(FOREST, 'hand', { seat: 0 });
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards({ name: ISLAND, seat: 1 });
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards({ name: FOREST, seat: 2 });
    g.expect.zone(FOREST, 'battlefield', { seat: 0 });
    g.expect.zone(ISLAND, 'battlefield', { seat: 1 });
    g.expect.zone(FOREST, 'battlefield', { seat: 2 });
    // Every opponent put a land: neither draws.
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
    g.expect.invariants();
  });

  test('an opponent who chose none and one who had none each draw a card; the one who put a land does not', () => {
    const g = atEndStep(board([[], [ISLAND], [BEARS]]));
    // Seat 0 has no land card in hand: nothing is asked of it; seat 1 is asked first.
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards({ name: ISLAND, seat: 1 });
    g.expect.zone(ISLAND, 'battlefield', { seat: 1 });
    g.expect.handSize(1, 0);
    // Seat 2 had only a nonland card: it draws.
    g.expect.handSize(2, 2);
  });

  test('declining the land makes the opponent draw', () => {
    const g = atEndStep(board([[], [ISLAND], [FOREST]]));
    g.act(1).chooseCards();
    g.act(2).chooseCards({ name: FOREST, seat: 2 });
    g.expect.zone(ISLAND, 'hand', { seat: 1 });
    g.expect.handSize(1, 2);
    g.expect.handSize(2, 0);
    // The controller is not an opponent: it draws only from its own first sentence.
    g.expect.handSize(0, 1);
    expect(g.state.stack).toHaveLength(0);
  });
});

describe('Kynaios and Tiro of Meletis: the card drawn (ruling 2016-11-08)', () => {
  test('a land card the controller just drew may be chosen to be put onto the battlefield', () => {
    const g = atEndStep(board([[], [], []], LIBRARY));
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Swamp');
    g.expect.zone('Swamp', 'battlefield', { seat: 0 });
    g.expect.handSize(0, 0);
    // The opponents had no card in hand to put, so nothing was asked of them and each draws.
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 1);
  });
});
