// Group H of the Faceless Menace deck (issue 202): "The first face-down creature spell you cast each turn costs {3} less to cast." and "Whenever a face-down creature you control
// enters, draw a card." (CR 118.7a, 601.2f, 601.2i, 708.4, 702.37c, 702.168a). The wording is read by the grammar (`static.first-typed-spell-cost-reduction` with `facing: 'down'`)
// and played through applyAction at three seats. The card is a SYNTHETIC copy of the real one's text; the morph and disguise cards are the engine's SYNTHETIC fixtures.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const TEXT =
  'The first face-down creature spell you cast each turn costs {3} less to cast.\nWhenever a face-down creature you control enters, draw a card.';
const kadena = parsed(
  'SYNTHETIC Parsed Slinker',
  'Legendary Creature — Snake Wizard Sorcerer',
  TEXT,
  {
    manaCost: '{1}{B}{G}{U}',
    colors: ['B', 'G', 'U'],
    power: '3',
    toughness: '3',
  },
);
const BEAR = 'SYNTHETIC Morph Bear'; // {2}{G}{G}, morph {1}{G}; cast face down for {3}
const STUBBORN = 'SYNTHETIC Morph Stubborn'; // {4}{R}, morph {R}; cast face down for {3}
const FLIER = 'SYNTHETIC Morph Flier'; // seat 1's card
const GIVER = 'SYNTHETIC Morph Giver'; // seat 2's card
const DISGUISED = 'SYNTHETIC Disguise Bear'; // {2}{G}{G}, disguise {1}{G}; cast face down for {3}
const BRUTE = 'SYNTHETIC Manifest Brute'; // {3}{G} 4/4, no morph
const MANIFEST = 'SYNTHETIC Manifest Self'; // sorcery: manifest the top card of your library

type Builder = ReturnType<typeof scenario>;

/** Three seats; seat 0 controls the Slinker and has `lands` Forests and `hand`; seats 1 and 2 have `theirHand` each; `active` is in its precombat main phase. */
function game(
  lands: number,
  hand: readonly string[],
  options: {
    top?: readonly string[];
    active?: number;
    theirLands?: number;
    slinker?: boolean;
    colored?: boolean;
  } = {},
) {
  let a: Builder = scenario({ seats: 3 })
    .define(kadena)
    .seat(0)
    .life(20)
    .library(...(options.top ?? []), ...FILLER)
    .hand(...hand);
  if (options.slinker !== false) a = a.battlefield(kadena.name);
  if (lands > 0) a = a.battlefield('Forest', { count: lands });
  if (options.colored === true) a = a.battlefield('Swamp').battlefield('Island');
  let b: Builder = a
    .seat(1)
    .life(20)
    .library(...FILLER)
    .hand(FLIER);
  if ((options.theirLands ?? 0) > 0)
    b = b.battlefield('Forest', { count: options.theirLands ?? 0 });
  return b
    .seat(2)
    .life(20)
    .library(...FILLER)
    .hand(GIVER)
    .at('precombatMain', { active: options.active ?? 0, turn: 3 })
    .build();
}

describe('the grammar reads "the first face-down creature spell you cast each turn"', () => {
  test('it lowers to a cost reduction of the first face-down creature spell', () => {
    expect(kadena.faces[0]?.abilities).toMatchObject([
      {
        kind: 'static',
        static: {
          kind: 'costReduction',
          spells: {
            controller: 'you',
            types: ['creature'],
            facing: 'down',
            firstOfTypeThisTurn: true,
          },
        },
      },
      { kind: 'triggered' },
    ]);
  });
});

describe('Kadena, Slinking Sorcerer (CR 601.2f, 601.2i, 708.4)', () => {
  test('the first creature spell cast face down costs {3} less: nothing to pay', () => {
    const g = game(0, [BEAR]);
    g.expect.legal(0, { cast: BEAR, alternative: 'morph' });
    g.act(0).cast(BEAR, { alternative: 'morph', pay: true });
    g.passAll();
    expect(g.object(BEAR).faceDown?.by).toBe('morph');
    g.expect.invariants();
  });

  test('without the reduction the same face-down cast cannot be paid with no lands', () => {
    const g = game(0, [BEAR], { slinker: false });
    g.expect.illegal(0, { cast: BEAR, alternative: 'morph' });
  });

  test('the second face-down creature spell of the turn costs the full {3}', () => {
    const g = game(3, [BEAR, STUBBORN]);
    g.act(0).cast(BEAR, { alternative: 'morph', pay: true });
    g.passAll();
    g.expect.legal(0, { cast: STUBBORN, alternative: 'morph' });
    g.act(0).cast(STUBBORN, { alternative: 'morph', pay: true });
    g.passAll();
    expect(g.object(STUBBORN).faceDown?.by).toBe('morph');
  });

  test('with only two lands the second face-down spell cannot be cast', () => {
    const g = game(2, [BEAR, STUBBORN]);
    g.act(0).cast(BEAR, { alternative: 'morph', pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: STUBBORN, alternative: 'morph' });
  });

  test('the reduction is back the next turn', () => {
    const g = game(2, [BEAR, STUBBORN]);
    g.act(0).cast(BEAR, { alternative: 'morph', pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: STUBBORN, alternative: 'morph' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0 });
    g.expect.legal(0, { cast: STUBBORN, alternative: 'morph' });
  });

  test('a face-up creature spell is not reduced and leaves the reduction for the face-down one', () => {
    const g = game(4, [BRUTE, BEAR]);
    g.act(0).cast(BRUTE, { pay: true });
    g.passAll();
    // Four Forests paid for the Brute: the face-down Bear is still free.
    g.expect.legal(0, { cast: BEAR, alternative: 'morph' });
    g.act(0).cast(BEAR, { alternative: 'morph', pay: true });
    g.passAll();
    expect(g.object(BEAR).faceDown?.by).toBe('morph');
    g.expect.invariants();
  });

  test('a card cast face down with disguise counts as a face-down spell', () => {
    const g = game(0, [DISGUISED, BEAR]);
    g.expect.legal(0, { cast: DISGUISED, alternative: 'disguise' });
    g.act(0).cast(DISGUISED, { alternative: 'disguise', pay: true });
    g.passAll();
    expect(g.object(DISGUISED).faceDown?.by).toBe('disguise');
    // It used up the reduction: the face-down Bear costs {3}.
    g.expect.illegal(0, { cast: BEAR, alternative: 'morph' });
  });

  test('a face-down spell cast before the Slinker entered uses up the reduction of the turn', () => {
    const g = game(7, [BEAR, STUBBORN, kadena.name], { slinker: false, colored: true });
    g.act(0).cast(BEAR, { alternative: 'morph', pay: true });
    g.passAll();
    g.act(0).cast(kadena.name, { pay: true });
    g.passAll();
    g.expect.zone(kadena.name, 'battlefield', { seat: 0 });
    // Seven of the nine lands are spent ({3} and {4}): two are left, and the second face-down spell would be free only with the reduction.
    g.expect.illegal(0, { cast: STUBBORN, alternative: 'morph' });
  });

  test('a manifested creature draws a card and does not use up the reduction (it was not cast)', () => {
    const g = game(3, [MANIFEST, BEAR], { top: [BRUTE, 'Island'] });
    g.act(0).cast(MANIFEST, { pay: true });
    g.passAll();
    expect(g.object(BRUTE).faceDown?.by).toBe('manifest');
    // Manifest Self left the hand and the face-down creature drew a card: two cards in hand.
    g.expect.handSize(0, 2);
    g.expect.legal(0, { cast: BEAR, alternative: 'morph' });
  });

  test("only its controller's spells are reduced: each opponent pays the full {3}", () => {
    for (const active of [1, 2]) {
      const g = game(0, [], { active, theirLands: 0 });
      g.expect.illegal(active, { cast: active === 1 ? FLIER : GIVER, alternative: 'morph' });
    }
    const g = game(0, [], { active: 1, theirLands: 3 });
    g.expect.legal(1, { cast: FLIER, alternative: 'morph' });
  });

  test("an opponent's face-down spell does not use up the reduction of the Slinker's controller", () => {
    const g = game(0, [BEAR], { active: 1, theirLands: 3 });
    g.act(1).cast(FLIER, { alternative: 'morph', pay: true });
    g.passAll();
    g.expect.invariants();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0 });
    g.expect.legal(0, { cast: BEAR, alternative: 'morph' });
  });
});
