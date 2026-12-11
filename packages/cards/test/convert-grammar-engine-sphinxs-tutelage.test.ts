// Sphinx's Tutelage (deck support, Bard): the wording of the REAL card, read through the grammar only (never a fixture), defined in an engine scenario and played through applyAction.
// The names start with "SYNTHETIC"; the Oracle text is that of the golden corpus.
//
// "Whenever you draw a card, target opponent mills two cards. If two nonland cards that share a color were milled this way, repeat this process. / {5}{U}: Draw a card, then discard a card."
// (CR 701.17 mill, 105.1 colors, 608.2c repeat the process; ruling 2015-06-22: the process keeps repeating as long as both cards share a color and neither is a land card; the same
// opponent is milled each time.)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TUTELAGE = parsed(
  "SYNTHETIC Parsed Sphinx's Tutelage",
  'Enchantment',
  'Whenever you draw a card, target opponent mills two cards. If two nonland cards that share a color were milled this way, repeat this process.\n{5}{U}: Draw a card, then discard a card.',
  { manaCost: '{1}{U}', colors: ['U'] },
);
const DRAW = parsed('SYNTHETIC Parsed Draw One', 'Instant', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});

const spell = (name: string, colors: readonly ('W' | 'U' | 'B' | 'R' | 'G')[]) =>
  parsed(name, 'Instant', 'Draw a card.', {
    manaCost: colors.length === 0 ? '{1}' : `{${colors.join('}{')}}`,
    colors: [...colors],
  });
const R1 = spell('SYNTHETIC Red One', ['R']);
const R2 = spell('SYNTHETIC Red Two', ['R']);
const R3 = spell('SYNTHETIC Red Three', ['R']);
const R4 = spell('SYNTHETIC Red Four', ['R']);
const U1 = spell('SYNTHETIC Blue One', ['U']);
const G1 = spell('SYNTHETIC Green One', ['G']);
const RW = spell('SYNTHETIC Red White', ['R', 'W']);
const WU = spell('SYNTHETIC White Blue', ['W', 'U']);
const RG = spell('SYNTHETIC Red Green', ['R', 'G']);
const ROCK1 = parsed('SYNTHETIC Rock One', 'Artifact', '', { manaCost: '{1}' });
const ROCK2 = parsed('SYNTHETIC Rock Two', 'Artifact', '', { manaCost: '{1}' });

const FILLER = Array.from({ length: 12 }, () => 'Forest');

const board = (library: readonly string[], seats: 2 | 3 = 3) => {
  const b = scenario({ seats })
    .define(TUTELAGE)
    .define(DRAW)
    .define(R1)
    .define(R2)
    .define(R3)
    .define(R4)
    .define(U1)
    .define(G1)
    .define(RW)
    .define(WU)
    .define(RG)
    .define(ROCK1)
    .define(ROCK2)
    .seat(0)
    .library(...FILLER)
    .hand(DRAW.name)
    .battlefield('Island', TUTELAGE.name)
    .seat(1)
    .library(...library, ...FILLER);
  if (seats === 3) b.seat(2).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
};

const draw = (g: ReturnType<typeof board>, target?: number) => {
  g.act(0).cast(DRAW.name, { pay: true });
  g.passAll();
  // With one opponent the target is chosen by itself; with three seats the controller chooses.
  if (target !== undefined) {
    g.act(0).chooseTargets({ player: target });
    g.passAll();
  }
};

describe('the card is valid and reads as the Oracle text says', () => {
  test('valid, with a drawn trigger that mills a target opponent and repeats while the cards share a color', () => {
    expect(validateCard(TUTELAGE)).toEqual([]);
    expect(TUTELAGE.faces[0]?.abilities ?? []).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        trigger: { kind: 'drawn', who: 'you' },
        effect: {
          kind: 'repeatWhile',
          effects: [{ kind: 'mill', player: { kind: 'target', id: 't1' }, count: 2 }],
          condition: { kind: 'movedShareColorNonland' },
        },
      }),
    );
  });
});

describe("Sphinx's Tutelage: the process", () => {
  test('two nonland cards that share no color end it after one pass', () => {
    const g = board([R1.name, U1.name, R2.name, R3.name]);
    draw(g, 1);
    g.expect.zone(R1.name, 'graveyard');
    g.expect.zone(U1.name, 'graveyard');
    g.expect.zone(R2.name, 'library');
    g.expect.invariants();
  });

  test('two nonland cards that share a color repeat it, again and again, until a pass does not share', () => {
    const g = board([R1.name, R2.name, R3.name, R4.name, U1.name, G1.name, ROCK1.name]);
    draw(g, 1);
    g.expect.zone(R1.name, 'graveyard');
    g.expect.zone(R2.name, 'graveyard');
    g.expect.zone(U1.name, 'graveyard');
    g.expect.zone(G1.name, 'graveyard');
    g.expect.librarySize(1, 13);
    g.expect.invariants();
  });

  test('a land stops it, even beside a card of a color', () => {
    const g = board([R1.name, 'Mountain', R2.name, R3.name]);
    draw(g, 1);
    g.expect.zone(R1.name, 'graveyard');
    g.expect.zone(R2.name, 'library');
    g.expect.librarySize(1, 14);
  });

  test('colorless cards share no color', () => {
    const g = board([ROCK1.name, ROCK2.name, R1.name, R2.name]);
    draw(g, 1);
    g.expect.zone(ROCK2.name, 'graveyard');
    g.expect.zone(R1.name, 'library');
  });

  test('sharing one color of several is enough, and two cards that share none of theirs are not', () => {
    const g = board([RW.name, WU.name, RG.name, U1.name, R1.name, R2.name]);
    draw(g, 1);
    // Red-white and white-blue share white: again. Red-green and blue share nothing: stop.
    g.expect.zone(RG.name, 'graveyard');
    g.expect.zone(U1.name, 'graveyard');
    g.expect.zone(R1.name, 'library');
  });

  test('the same opponent is milled each time: the other opponent’s library is not touched', () => {
    const g = board([R1.name, R2.name, R3.name, R4.name, U1.name, G1.name]);
    draw(g, 2);
    // The chosen player (seat 2) is milled, and again each time; seat 1 is not.
    g.expect.librarySize(1, 18);
    g.expect.librarySize(2, 12 - 2);
  });

  test('a library that runs out ends it without a loss at once', () => {
    const g = scenario({ seats: 2 })
      .define(TUTELAGE)
      .define(DRAW)
      .define(R1)
      .seat(0)
      .library(...FILLER)
      .hand(DRAW.name)
      .battlefield('Island', TUTELAGE.name)
      .seat(1)
      .library(R1.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    draw(g);
    g.expect.librarySize(1, 0);
    g.expect.zone(R1.name, 'graveyard');
    g.expect.invariants();
  });
});

describe("Sphinx's Tutelage: the second ability", () => {
  test('{5}{U}: draw a card, then discard a card, and the draw triggers the mill', () => {
    const g = scenario({ seats: 2 })
      .define(TUTELAGE)
      .define(R1)
      .define(U1)
      .seat(0)
      .library(...FILLER)
      .hand(R1.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island', TUTELAGE.name)
      .seat(1)
      .library(R1.name, U1.name, ...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).activate(TUTELAGE.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(R1.name);
    g.passAll();
    g.expect.zone(R1.name, 'graveyard', { seat: 0 });
    g.expect.librarySize(0, FILLER.length - 1);
    // The draw triggered the mill: two cards that share a color (R1, U1 do not) end it after one pass.
    g.expect.zone(U1.name, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });
});
