// "If ~ is your commander, choose a color before the game begins. ~ is the chosen color." (`chosenCommanderColor`), the question before the opening hands and what it leaves in the state.
// Pins: CR 103.2c and 103.5 (the choice comes before the hands), 607.2p (the choice stays with the card), 702.124c (two commanders have one combined identity), 800.4a (a player who leaves),
// 903.4b (the choice applies during deck construction, so only a color that keeps the deck legal is offered) and 903.5c. All the commanders with the ability are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import {
  applyAction,
  type CardDefinition,
  type Color,
  createGame,
  type DeckConfig,
  deckOf,
  getLegalActions,
  getView,
  stateHash,
  validateCard,
} from '../src/index';
import { checkInvariants } from '../src/invariants';
import { type ScenarioGame, startGame } from '../src/testing/index';

const chooser = (name: string) =>
  singleFace({
    name,
    manaCost: ['3'],
    supertypes: ['legendary'],
    types: ['creature'],
    subtypes: ['Shapeshifter'],
    colors: [],
    colorIdentity: [],
    power: 3,
    toughness: 3,
    oracleText:
      'If this creature is your commander, choose a color before the game begins. This creature is the chosen color.',
    abilities: [{ kind: 'static', static: { kind: 'chosenCommanderColor' } }],
  });

const PIPER = chooser('SYNTHETIC Color Piper');
const TWIN = chooser('SYNTHETIC Color Twin');

const card = (name: string, colorIdentity: readonly Color[]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [...colorIdentity],
    oracleText: '',
  });
const GRAY = card('SYNTHETIC Gray Relic', []);

const deck = (
  commanders: readonly CardDefinition[],
  main: readonly CardDefinition[] = [],
): DeckConfig => ({
  cards: [
    ...commanders,
    ...main,
    ...Array.from({ length: 100 - commanders.length - main.length }, () => GRAY),
  ],
  commanders: commanders.map((_, i) => i),
});
const PLAIN = deck([...deckOf([['Isamaru, Hound of Konda', 1]])]);

const pending = (g: ScenarioGame) => {
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption' || d.purpose !== 'commanderColor') {
    throw new Error(`no color question but ${d?.kind}`);
  }
  return d;
};
const hands = (g: ScenarioGame) => g.state.seats.map((s) => s.hand.length);
const chosen = (g: ScenarioGame) =>
  Object.values(g.state.cards).flatMap((c) =>
    c.chosenColor === undefined ? [] : [`${c.owner}${c.chosenColor}`],
  );

test('the card is valid', () => {
  expect(validateCard(PIPER)).toEqual([]);
});

describe('CR 903.4b, 103.2c: the color is chosen before the opening hands are drawn', () => {
  test('the question comes first, with no hand dealt; the answer deals the hands and starts the mulligans', () => {
    const g = startGame({ seed: 1, decks: [deck([PIPER]), PLAIN] });
    const d = pending(g);
    expect(d.seat).toBe(0);
    expect(d.options).toEqual(['W', 'U', 'B', 'R', 'G']);
    expect(d.sourceName).toBe(PIPER.name);
    expect(g.state.objects[d.source]?.zone).toBe('command');
    expect(hands(g)).toEqual([0, 0]);
    g.act(0).chooseOption('G');
    expect(hands(g)).toEqual([7, 7]);
    g.expect.pending('mulligan', g.state.turn.activeSeat);
    expect(chosen(g)).toEqual(['0G']);
    g.expect.eventLog([{ kind: 'optionChosen', seat: 0, purpose: 'commanderColor', option: 'G' }]);
    g.expect.invariants();
    g.act(g.state.turn.activeSeat).keep();
    g.act(g.state.pending?.seat ?? 0).keep();
    g.expect.step('upkeep', { turn: 1 });
    // The choice is public: the opponent sees the color of the commander.
    const seen = getView(g.state, 1).seats[0]?.command[0];
    expect(seen?.colors).toEqual(['G']);
    expect(seen?.commanderColor).toBe('G');
  });

  test('the legal actions are the colors offered, and nothing else is accepted', () => {
    const g = startGame({ seed: 1, decks: [deck([PIPER], [card('Blue', ['U'])]), PLAIN] });
    expect(getLegalActions(g.state, 0)).toEqual([
      { kind: 'chooseOption', option: 'U' },
      { kind: 'concede' },
    ]);
    for (const option of ['W', 'blue', '']) {
      const r = applyAction(g.state, 0, { kind: 'chooseOption', option });
      expect(r.ok).toBe(false);
    }
    expect(applyAction(g.state, 0, { kind: 'keepHand' }).ok).toBe(false);
    expect(applyAction(g.state, 1, { kind: 'chooseOption', option: 'U' }).ok).toBe(false);
  });

  test('the same choice gives the same game, and another color the same hands', () => {
    const play = (color: string) => {
      const g = startGame({ seed: 9, decks: [deck([PIPER]), PLAIN] });
      g.act(0).chooseOption(color);
      return g.state;
    };
    expect(stateHash(play('R'))).toBe(stateHash(play('R')));
    expect(stateHash(play('R'))).not.toBe(stateHash(play('W')));
    expect(play('R').seats.map((s) => s.hand)).toEqual(play('W').seats.map((s) => s.hand));
    expect(stateHash(JSON.parse(JSON.stringify(play('R'))))).toBe(stateHash(play('R')));
  });
});

describe('CR 903.4b, 903.5c: only a color that keeps the deck legal', () => {
  const options = (config: DeckConfig) => pending(startGame({ seed: 1, decks: [config, PLAIN] }));

  test('one missing color is the only one offered, with what the deck needs', () => {
    const d = options(deck([PIPER], [card('A', ['B']), card('B', ['B'])]));
    expect(d.options).toEqual(['B']);
    expect(d.deckColors).toEqual({ W: 0, U: 0, B: 2, R: 0, G: 0 });
  });

  test('a color the other commander already gives leaves all five open', () => {
    const [isamaru] = deckOf([['Isamaru, Hound of Konda', 1]]);
    if (isamaru === undefined) throw new Error('no card');
    expect(options(deck([PIPER, isamaru], [card('A', ['W'])])).options).toHaveLength(5);
    expect(options(deck([PIPER, isamaru], [card('A', ['W', 'R'])])).options).toEqual(['R']);
  });

  test('the companion counts too', () => {
    const d = options({ ...deck([PIPER]), companion: card('Friend', ['R']) });
    expect(d.options).toEqual(['R']);
  });

  test('a deck no color makes legal is not judged here: all five are offered', () => {
    expect(options(deck([PIPER], [card('A', ['B']), card('B', ['G'])])).options).toHaveLength(5);
  });

  test('two such commanders are asked one after the other, and the second fills what the first left', () => {
    const g = startGame({
      seed: 1,
      decks: [deck([PIPER, TWIN], [card('A', ['B']), card('B', ['G'])]), PLAIN],
    });
    expect(pending(g).options).toEqual(['B', 'G']);
    g.act(0).chooseOption('G');
    expect(pending(g).sourceName).toBe(TWIN.name);
    expect(pending(g).options).toEqual(['B']);
    g.act(0).chooseOption('B');
    g.expect.pending('mulligan', g.state.turn.activeSeat);
    g.expect.invariants();
  });
});

describe('several players', () => {
  const three = (seed: number) => startGame({ seed, decks: [deck([PIPER]), PLAIN, deck([PIPER])] });

  test('three seats: in turn order from the starting player, and only those who have such a commander', () => {
    const starters = new Set<number>();
    for (let seed = 1; seed <= 12; seed += 1) {
      const g = three(seed);
      const start = g.state.turn.activeSeat;
      starters.add(start);
      const order = [0, 1, 2].map((i) => (start + i) % 3).filter((s) => s !== 1);
      expect(pending(g).seat).toBe(order[0]);
      g.act(order[0] ?? 0).chooseOption('W');
      expect(pending(g).seat).toBe(order[1]);
      expect(hands(g)).toEqual([0, 0, 0]);
      g.act(order[1] ?? 0).chooseOption('B');
      g.expect.pending('mulligan', start);
      expect(chosen(g).sort()).toEqual([`${order[0]}W`, `${order[1]}B`].sort());
    }
    expect(starters.size).toBe(3);
  });

  test('CR 800.4a: a player who leaves at the question is skipped, the others go on', () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const g = three(seed);
      const first = pending(g).seat;
      g.act(first).concede();
      const second = pending(g).seat;
      expect(second).not.toBe(first);
      g.act(second).chooseOption('R');
      const next = g.state.pending;
      expect(next?.kind).toBe('mulligan');
      expect(next?.seat).not.toBe(first);
      g.act(next?.seat ?? 0).keep();
      g.act(g.state.pending?.seat ?? 0).keep();
      g.expect.step('upkeep', { turn: 1 });
      g.expect.invariants();
    }
  });
});

describe('a game without such a commander is unchanged', () => {
  test('no question, no decision number used, nothing in the state', () => {
    // The card is in the deck but is not the commander.
    const { state } = createGame({
      seed: 4,
      decks: [deck([...PLAIN.cards.slice(0, 1)], [PIPER]), PLAIN],
    });
    expect(state.pending?.kind).toBe('mulligan');
    expect(state.pending?.id).toBe('d0');
    expect(state.nextDecisionNumber).toBe(1);
    expect(JSON.stringify(Object.values(state.cards))).not.toContain('chosenColor');
  });
});

test('the invariants refuse a chosen color on a card that cannot have one', () => {
  const { state } = createGame({ seed: 4, decks: [PLAIN, PLAIN] });
  const [first] = Object.values(state.cards);
  if (first === undefined) throw new Error('no card');
  const bad = {
    ...state,
    cards: { ...state.cards, [first.id]: { ...first, chosenColor: 'U' as const } },
  };
  expect(checkInvariants(bad).join()).toContain('chosen color U');
});
