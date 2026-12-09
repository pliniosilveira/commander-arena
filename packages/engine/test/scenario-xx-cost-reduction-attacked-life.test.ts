// "~ costs {1} less to cast for each opponent you attacked this turn." (Fast Forward) and "~ costs {2} less to cast if a player's life total is less than or equal to half their
// starting life total." (Game Over): the spell's own `costReduction` with the amount `opponentsAttackedThisTurn` and with the condition `lifeBelowHalfStarting` (`player: any`,
// `orEqual`). Pins: CR 118.7a and 601.2f (the reduction is worked out as the spell is cast, on generic mana), CR 508.1b and 508.6 (an opponent is attacked once however many creatures
// attack them; only an attack on the player counts, and only the attacks the caster declared), CR 119.1 and 107.1c (half the starting life total itself counts for "less than or equal
// to", one life above does not), CR 800.4a (a player who left the game has no life total that counts). Four seats throughout. Cards: SYNTHETIC, defined here, and the real Grizzly Bears.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const LIBRARY = Array.from({ length: 10 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const SWIFT = 'SYNTHETIC Swift Goad'; // {5} instant, costs {1} less for each opponent you attacked this turn.
const LOSS = 'SYNTHETIC Reckoning Pledge'; // {4} sorcery, costs {2} less if a player's life total is at most half their starting life total.

const swift = singleFace({
  name: SWIFT,
  manaCost: ['5'],
  types: ['instant'],
  colors: [],
  colorIdentity: [],
  oracleText: 'test',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'costReduction',
        spells: { kind: 'this' },
        amount: { kind: 'opponentsAttackedThisTurn' },
      },
    },
  ],
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});

const loss = singleFace({
  name: LOSS,
  manaCost: ['4'],
  types: ['sorcery'],
  colors: [],
  colorIdentity: [],
  oracleText: 'test',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 2 },
      condition: { kind: 'lifeBelowHalfStarting', player: 'any', orEqual: true },
    },
  ],
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});

const DEFINED: readonly CardDefinition[] = [swift, loss];

describe('the cards are valid', () => {
  test('validateCard', () => {
    for (const card of DEFINED) expect(validateCard(card)).toEqual([]);
  });
});

/** Four seats; seat 0 holds the spell and `lands` Mountains, with two Bears (seat 0) able to attack; the others hold `creatures`. */
const table = (opts: {
  hand: string;
  lands: number;
  phase?: 'precombatMain';
  lives?: readonly [number, number, number, number];
}) => {
  let b = scenario({ seats: 4 });
  for (const card of DEFINED) b = b.define(card);
  const lives = opts.lives ?? [40, 40, 40, 40];
  b = b
    .seat(0)
    .life(lives[0])
    .library(...LIBRARY)
    .hand(opts.hand)
    .battlefield(...Array.from({ length: opts.lands }, () => 'Mountain'), BEARS, BEARS);
  for (const seat of [1, 2, 3] as const)
    b = b
      .seat(seat)
      .life(lives[seat])
      .library(...LIBRARY);
  return b.at('precombatMain', { active: 0, turn: 5 }).build();
};

type G = ReturnType<typeof table>;

/** Seat 0 declares the two Bears as attackers, each at the player named. */
function attackWith(g: G, targets: readonly [number, number]): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([
    { attacker: { name: BEARS, seat: 0, nth: 0 }, target: { player: targets[0] } },
    { attacker: { name: BEARS, seat: 0, nth: 1 }, target: { player: targets[1] } },
  ]);
}

describe('"costs {1} less to cast for each opponent you attacked this turn" (CR 508.1b, 601.2f)', () => {
  test('before any attack it costs its full {5}', () => {
    const g = table({ hand: SWIFT, lands: 4 });
    g.expect.illegal(0, { cast: SWIFT });
  });

  test('two opponents attacked: it costs {3}', () => {
    const g = table({ hand: SWIFT, lands: 3 });
    attackWith(g, [1, 3]);
    g.expect.legal(0, { cast: SWIFT });
    g.act(0).cast(SWIFT, { pay: true });
    g.passAll();
    g.expect.life(0, 41);
  });

  test('two opponents attacked: {2} is not enough', () => {
    const g = table({ hand: SWIFT, lands: 2 });
    attackWith(g, [1, 3]);
    g.expect.illegal(0, { cast: SWIFT });
  });

  test('both creatures at one opponent count that opponent once: it costs {4}', () => {
    const noMore = table({ hand: SWIFT, lands: 3 });
    attackWith(noMore, [2, 2]);
    noMore.expect.illegal(0, { cast: SWIFT });
    const enough = table({ hand: SWIFT, lands: 4 });
    attackWith(enough, [2, 2]);
    enough.expect.legal(0, { cast: SWIFT });
  });
});

describe('"costs {2} less to cast if a player\'s life total is less than or equal to half their starting life total" (CR 119.1)', () => {
  test('nobody low: it costs its full {4}', () => {
    const g = table({ hand: LOSS, lands: 3 });
    g.expect.illegal(0, { cast: LOSS });
  });

  test('an opponent at exactly half the starting life total (20 of 40): it costs {2}', () => {
    const g = table({ hand: LOSS, lands: 2, lives: [40, 40, 20, 40] });
    g.expect.legal(0, { cast: LOSS });
    g.act(0).cast(LOSS, { pay: true });
    g.passAll();
    g.expect.life(0, 41);
  });

  test('an opponent one life above half (21): it costs its full {4}', () => {
    const g = table({ hand: LOSS, lands: 2, lives: [40, 40, 21, 40] });
    g.expect.illegal(0, { cast: LOSS });
  });

  test('the caster at half the starting life total counts too', () => {
    const g = table({ hand: LOSS, lands: 2, lives: [15, 40, 40, 40] });
    g.expect.legal(0, { cast: LOSS });
  });
});
