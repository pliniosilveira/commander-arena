// Subjective Reality deck (issue 209), the "choose a card name" group: Predict, Conundrum Sphinx and Duskmantle Seer, read from their real Oracle text and run by the engine.
// "Choose a card name, then target player mills a card. If a card with the chosen name was milled this way, you draw two cards. Otherwise, you draw a card."
// "Flying. Whenever this creature attacks, each player chooses a card name. Then each player reveals the top card of their library. If the card a player revealed has the name they chose,
//  that player puts it into their hand. If it doesn't, that player puts it on the bottom of their library."
// "Flying. At the beginning of your upkeep, each player reveals the top card of their library, loses life equal to that card's mana value, then puts it into their hand."
// Pins: CR 201.4 (choosing a card name), CR 101.4 (the active player chooses first), CR 608.2c and 701.17a (what was milled this way), CR 701.20a (Reveal), CR 202.3 (mana value), CR 401.4
// (the bottom of a library), and the rulings of Conundrum Sphinx and Duskmantle Seer.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const PREDICT = real('Predict');
const SPHINX = real('Conundrum Sphinx');
const SEER = real('Duskmantle Seer');
const ISLANDS = ['Island', 'Island', 'Island', 'Island'] as const;

describe('every card is valid', () => {
  test.each([PREDICT, SPHINX, SEER] as readonly CardDefinition[])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('the lowering', () => {
  test('Predict: a name, the mill of a target player, then a draw of two or one', () => {
    expect(PREDICT.faces[0]?.spell).toEqual({
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'chooseCardName' },
          { kind: 'mill', player: { kind: 'target', id: 't1' }, count: 1 },
          {
            kind: 'conditional',
            condition: {
              kind: 'objectMatches',
              of: { kind: 'moved' },
              filter: { chosenName: true },
              any: true,
            },
            effect: { kind: 'draw', player: { kind: 'you' }, count: 2 },
            else: { kind: 'draw', player: { kind: 'you' }, count: 1 },
          },
        ],
      },
    });
  });

  test('Conundrum Sphinx: each player names a card, then each reveals; the hand on a match, the bottom otherwise', () => {
    expect(SPHINX.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'chooseCardName', players: { kind: 'eachPlayer' } },
          {
            kind: 'revealTop',
            player: { kind: 'eachPlayer' },
            ifMatches: { chosenName: true },
            to: 'hand',
            otherwiseTo: 'bottom',
          },
        ],
      },
    });
  });

  test('Duskmantle Seer: each player reveals, loses the mana value, and puts the card into their hand', () => {
    expect(SEER.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'upkeep', whose: 'you' },
      effect: {
        kind: 'revealTopBranches',
        player: { kind: 'eachPlayer' },
        branches: [
          {
            ifMatches: {},
            onMatch: {
              kind: 'loseLife',
              player: { kind: 'you' },
              amount: { kind: 'manaValueOf', of: { kind: 'moved' } },
            },
            to: 'hand',
          },
        ],
      },
    });
  });
});

describe('Predict in a game of three', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(PREDICT)
      .seat(0)
      .hand('Predict')
      .battlefield('Island', 'Island')
      .library('Grizzly Bears', 'Giant Spider', 'Serra Angel')
      .seat(1)
      .library('Sol Ring', 'Lightning Bolt')
      .seat(2)
      .library('Llanowar Elves')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('naming the milled card draws two cards', () => {
    const g = game();
    g.act(0).cast('Predict', { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.act(0).chooseOption('Llanowar Elves');
    g.passAll();
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 2 });
    g.expect.handSize(0, 2);
  });

  test('naming another card draws one', () => {
    const g = game();
    g.act(0).cast('Predict', { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).chooseOption('Lightning Bolt');
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
    g.expect.handSize(0, 1);
  });
});

describe('Conundrum Sphinx in a game of three', () => {
  test('each player names in turn order from the attacker, and only their own name counts', () => {
    const g = scenario({ seats: 3 })
      .define(SPHINX)
      .seat(0)
      .battlefield('Conundrum Sphinx')
      .library('Sol Ring', ...ISLANDS)
      .seat(1)
      .library('Grizzly Bears', ...ISLANDS)
      .seat(2)
      .library('Llanowar Elves', ...ISLANDS)
      .at('precombatMain', { active: 0, turn: 2 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Conundrum Sphinx', { player: 1 });
    g.passAll();
    g.act(0).chooseOption('Sol Ring');
    g.act(1).chooseOption('Llanowar Elves');
    g.act(2).chooseOption('Llanowar Elves');
    g.passAll();
    g.expect.zone('Sol Ring', 'hand', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'hand', { seat: 2 });
    expect(g.state.seats[1]?.library.at(-1)).toBe(g.id('Grizzly Bears'));
  });
});

describe('Duskmantle Seer in a game of three', () => {
  test('every player loses life equal to the mana value of the card they reveal, which goes into their hand', () => {
    const g = scenario({ seats: 3 })
      .define(SEER)
      .seat(0)
      .battlefield('Duskmantle Seer')
      .library('Serra Angel', ...ISLANDS)
      .seat(1)
      .library('Lightning Bolt', ...ISLANDS)
      .seat(2)
      .library('Island', ...ISLANDS)
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.life(0, 35);
    g.expect.life(1, 39);
    g.expect.life(2, 40);
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'hand', { seat: 1 });
  });
});
