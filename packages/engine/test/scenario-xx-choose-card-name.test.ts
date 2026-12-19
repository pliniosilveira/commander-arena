// "Choose a card name" as an effect resolves (the effect `chooseCardName`, the filter `chosenName`): Predict ("Choose a card name, then target player mills a card. If a card with the
// chosen name was milled this way, you draw two cards. Otherwise, you draw a card."), Conundrum Sphinx ("each player chooses a card name. Then each player reveals the top card of
// their library. If the card a player revealed has the name they chose, that player puts it into their hand. If it doesn't, that player puts it on the bottom of their library.") and
// Duskmantle Seer ("each player reveals the top card of their library, loses life equal to that card's mana value, then puts it into their hand").
// Pins: CR 201.4 (any card name may be chosen; the options are only suggestions), CR 101.4 (each player chooses in turn, the active player first), CR 608.2c and 701.17a (what was
// milled this way), CR 701.20a (reveal), the Conundrum Sphinx rulings (each player's own name decides where their own card goes; it never stays on top) and the Duskmantle Seer
// rulings (cards put into hands are not drawn; the life is lost before any player could lose the game).
// The cards are SYNTHETIC (defined below); the real cards are read in packages/cards/test.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseOptionDecision } from './pending-helpers';

const PREDICTION: CardDefinition = singleFace({
  name: 'SYNTHETIC Name Prediction',
  manaCost: ['1', 'U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'Choose a card name, then target player mills a card. If a card with the chosen name was milled this way, you draw two cards. Otherwise, you draw a card.',
  spell: {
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
  },
});

const RIDDLER: CardDefinition = singleFace({
  name: 'SYNTHETIC Riddle Sphinx',
  manaCost: ['2', 'U', 'U'],
  types: ['creature'],
  subtypes: ['Sphinx'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 4,
  toughness: 4,
  oracleText:
    "Whenever this creature attacks, each player chooses a card name. Then each player reveals the top card of their library. If the card a player revealed has the name they chose, that player puts it into their hand. If it doesn't, that player puts it on the bottom of their library.",
  abilities: [
    {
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
    },
  ],
});

const SEER: CardDefinition = singleFace({
  name: 'SYNTHETIC Mantle Seer',
  manaCost: ['2', 'U', 'B'],
  types: ['creature'],
  subtypes: ['Vampire', 'Wizard'],
  colors: ['U', 'B'],
  colorIdentity: ['U', 'B'],
  power: 4,
  toughness: 4,
  oracleText:
    "At the beginning of your upkeep, each player reveals the top card of their library, loses life equal to that card's mana value, then puts it into their hand.",
  abilities: [
    {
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
    },
  ],
});

const ISLANDS = ['Island', 'Island', 'Island', 'Island'] as const;

describe('the cards are valid', () => {
  test('validateCard is clean', () => {
    expect(validateCard(PREDICTION)).toEqual([]);
    expect(validateCard(RIDDLER)).toEqual([]);
    expect(validateCard(SEER)).toEqual([]);
  });
});

describe('Choose a card name, then target player mills a card (Predict)', () => {
  /** Seat 0 holds the spell and two Islands; seat 1's library has Sol Ring on top. */
  function game(): ScenarioGame {
    return scenario({ seats: 3 })
      .define(PREDICTION)
      .seat(0)
      .hand(PREDICTION.name)
      .battlefield('Island', 'Island')
      .library('Grizzly Bears', 'Giant Spider', 'Serra Angel')
      .seat(1)
      .library('Sol Ring', 'Lightning Bolt')
      .seat(2)
      .library('Llanowar Elves')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  }

  function castAt(g: ScenarioGame, seat: number): void {
    g.act(0).cast(PREDICTION.name, { pay: true, targets: [{ player: seat }] });
    g.passAll();
  }

  test('the controller is asked for a name; the suggestions are the names of the cards they own (CR 201.4)', () => {
    const g = game();
    castAt(g, 1);
    const d = chooseOptionDecision(g);
    expect(d.seat).toBe(0);
    expect(d.purpose).toBe('resolvingCardName');
    // Islands are the most of seat 0's cards (two on the battlefield), then the rest by name; no card of another player is suggested.
    expect(d.options[0]).toBe('Island');
    expect(d.options).toContain('Grizzly Bears');
    expect(d.options).not.toContain('Sol Ring');
    expect(d.options).not.toContain('Llanowar Elves');
  });

  test('a name not suggested may be chosen: the right guess draws two cards', () => {
    const g = game();
    castAt(g, 1);
    g.act(0).chooseOption('Sol Ring');
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
    g.expect.handSize(0, 2);
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone('Giant Spider', 'hand', { seat: 0 });
  });

  test('a wrong guess draws one card', () => {
    const g = game();
    castAt(g, 1);
    g.act(0).chooseOption('Lightning Bolt');
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
    g.expect.handSize(0, 1);
    g.expect.zone('Giant Spider', 'library', { seat: 0 });
  });

  test('an empty answer is no card name and is refused', () => {
    const g = game();
    castAt(g, 1);
    expect(g.act(0).try.action({ kind: 'chooseOption', option: '' }).ok).toBe(false);
    expect(g.act(0).try.action({ kind: 'chooseOption', option: ' Sol Ring' }).ok).toBe(false);
  });

  test('it may target the controller (their own library)', () => {
    const g = game();
    castAt(g, 0);
    g.act(0).chooseOption('Grizzly Bears');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.handSize(0, 2);
  });
});

describe('each player chooses a card name, then reveals the top card of their library (Conundrum Sphinx)', () => {
  /** Three players, seat 1 active and attacking with the Sphinx: the order is seat 1, seat 2, seat 0 (CR 101.4). */
  function game(): ScenarioGame {
    return scenario({ seats: 3 })
      .define(RIDDLER)
      .seat(0)
      .library('Sol Ring', ...ISLANDS)
      .seat(1)
      .battlefield(RIDDLER.name)
      .library('Grizzly Bears', ...ISLANDS)
      .seat(2)
      .library('Llanowar Elves', ...ISLANDS)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
  }

  function attack(g: ScenarioGame): void {
    g.advanceTo('declareAttackers');
    g.act(1).attack(RIDDLER.name, { player: 0 });
    g.passAll();
  }

  test('the players choose in turn order, the active player first (CR 101.4)', () => {
    const g = game();
    attack(g);
    expect(chooseOptionDecision(g).seat).toBe(1);
    expect(chooseOptionDecision(g).purpose).toBe('resolvingCardName');
    g.act(1).chooseOption('Grizzly Bears');
    expect(chooseOptionDecision(g).seat).toBe(2);
    g.act(2).chooseOption('Sol Ring');
    expect(chooseOptionDecision(g).seat).toBe(0);
  });

  test("each player's own name decides where their own card goes; it never stays on top (rulings)", () => {
    const g = game();
    attack(g);
    // Seat 1 names its own top card; seat 2 names seat 0's top card, not its own; seat 0 names its own.
    g.act(1).chooseOption('Grizzly Bears');
    g.act(2).chooseOption('Sol Ring');
    g.act(0).chooseOption('Sol Ring');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    g.expect.zone('Sol Ring', 'hand', { seat: 0 });
    // Seat 2 guessed another player's card: its own goes to the bottom.
    g.expect.zone('Llanowar Elves', 'library', { seat: 2 });
    expect(g.state.seats[2]?.library.at(-1)).toBe(g.id('Llanowar Elves'));
  });

  test('a wrong name puts the card on the bottom of its owner library', () => {
    const g = game();
    attack(g);
    g.act(1).chooseOption('Island');
    g.act(2).chooseOption('Island');
    g.act(0).chooseOption('Island');
    g.passAll();
    expect(g.state.seats[0]?.library.at(-1)).toBe(g.id('Sol Ring'));
    expect(g.state.seats[1]?.library.at(-1)).toBe(g.id('Grizzly Bears'));
    expect(g.state.seats[2]?.library.at(-1)).toBe(g.id('Llanowar Elves'));
    g.expect.handSize(0, 0);
  });
});

describe('each player reveals the top card, loses life equal to its mana value, then puts it into their hand (Duskmantle Seer)', () => {
  /** Three players; seat 0 controls the Seer, and its upkeep comes next. */
  function game(): ScenarioGame {
    return scenario({ seats: 3 })
      .define(SEER)
      .seat(0)
      .battlefield(SEER.name)
      .library('Serra Angel', ...ISLANDS)
      .seat(1)
      .library('Island', ...ISLANDS)
      .seat(2)
      .library('Sol Ring', ...ISLANDS)
      .at('end', { active: 2, turn: 3 })
      .build();
  }

  test('every player loses life equal to the mana value of their own card and puts it into their hand', () => {
    const g = game();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.life(0, 40 - 5);
    g.expect.life(1, 40);
    g.expect.life(2, 40 - 1);
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
    g.expect.zone('Sol Ring', 'hand', { seat: 2 });
    g.expect.handSize(1, 1);
  });

  test('a player with an empty library reveals nothing and loses no life', () => {
    const g = scenario({ seats: 3 })
      .define(SEER)
      .seat(0)
      .battlefield(SEER.name)
      .library('Serra Angel', ...ISLANDS)
      .seat(1)
      .seat(2)
      .library('Sol Ring', ...ISLANDS)
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(2, 39);
  });
});
