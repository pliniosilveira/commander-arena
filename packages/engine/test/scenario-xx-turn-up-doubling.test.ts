// "If turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time." (Panoptic Projektor):
// the static `doubleTriggers` with the cause `permanentTurnedFaceUp` (CR 603.2d, 701.40b, 708.8). Pins: a trigger that watches a permanent turning face up (any player's
// watcher of a permanent you control) triggers twice; a trigger of a permanent another player controls does not; another event does not; two doublers make three; the
// ability a permanent has itself as it turns up ("When this creature is turned face up") is doubled too (Scryfall ruling of 2024-02-02). Played with three seats.
// The cards are SYNTHETIC, defined in this file; the watcher and the face-down creature are fixtures of the turn-up tests.
import { describe, expect, test } from 'vitest';
import { checkInvariants, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BRUTE = 'SYNTHETIC Manifest Brute'; // {3}{G} 4/4 Beast, turned face up for its mana cost
const GAIN = 'SYNTHETIC Turn-Up Gain'; // whenever a permanent is turned face up (any player's), you gain 1 life
const SELF_UP = 'SYNTHETIC Turn-Up Self'; // {2}{G} 3/3, when this creature is turned face up, you gain 3 life
const DOUBLER = 'SYNTHETIC Turn-Up Doubler';
const GROWER = 'SYNTHETIC Turn-Up Dies Watcher'; // whenever a creature dies, you gain 1 life (another event)

const doubler = singleFaceCard({
  name: DOUBLER,
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText:
    'If turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'doubleTriggers',
        subject: { kind: 'filter', filter: { controller: 'you' } },
        cause: { kind: 'permanentTurnedFaceUp' },
      },
    },
  ],
});
const dies = singleFaceCard({
  name: GROWER,
  manaCost: ['1'],
  types: ['enchantment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Whenever a creature dies, you gain 1 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { types: ['creature'] } },
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    },
  ],
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards are valid', () => {
  test('the doubler and the watchers', () => {
    expect(validateCard(doubler)).toEqual([]);
    expect(validateCard(dies)).toEqual([]);
    expect(validateCard(syntheticCard(GAIN))).toEqual([]);
  });
});

type Builder = ReturnType<typeof scenario>;

/** Three seats; seat 1 holds a face-down Brute and the mana to turn it up on its own turn; `mine` is seat 0's battlefield, `others` seat 2's. */
function game(mine: readonly string[], others: readonly string[] = [], active: 0 | 1 = 1) {
  const b = (scenario({ seats: 3 }) as Builder)
    .define(doubler)
    .define(dies)
    .seat(0)
    .life(20)
    .library(...FILLER)
    .battlefield(...mine)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .battlefield('Forest', { count: 4 })
    .battlefield(BRUTE, { faceDown: true })
    .seat(2)
    .life(20)
    .library(...FILLER)
    .battlefield(...others);
  return b.at('precombatMain', { active, turn: 4 }).build();
}

describe('a permanent turned face up causes a trigger (CR 603.2d, 701.40b)', () => {
  test('without the doubler the watcher triggers once', () => {
    const g = game([GAIN]);
    g.act(1).turnFaceUp(BRUTE, { pay: true });
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    g.expect.life(0, 21);
  });

  test('the doubler of the watcher makes it trigger twice, whoever turned the permanent up', () => {
    const g = game([GAIN, DOUBLER]);
    g.act(1).turnFaceUp(BRUTE, { pay: true });
    expect(g.state.stack).toHaveLength(2);
    g.passAll();
    g.expect.life(0, 22);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('two doublers make three triggers', () => {
    const g = game([GAIN, DOUBLER, DOUBLER]);
    g.act(1).turnFaceUp(BRUTE, { pay: true });
    expect(g.state.stack).toHaveLength(3);
    g.passAll();
    g.expect.life(0, 23);
  });

  test('the doubler does not double the trigger of a permanent another player controls', () => {
    const g = game([DOUBLER], [GAIN]);
    g.act(1).turnFaceUp(BRUTE, { pay: true });
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    g.expect.life(2, 21);
  });

  test('it does not double a trigger of another event', () => {
    const g = game([GROWER, DOUBLER]);
    g.act(1).turnFaceUp(BRUTE, { pay: true });
    g.expect.stack([]);
    expect(g.state.stack).toHaveLength(0);
  });
});

describe('the ability a permanent has itself as it turns up', () => {
  test('"When this creature is turned face up" triggers twice for the controller of the doubler', () => {
    const g = scenario({ seats: 3 })
      .define(doubler)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(DOUBLER, 'Forest', 'Forest', 'Forest')
      .battlefield(SELF_UP, { faceDown: true })
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).turnFaceUp(SELF_UP, { pay: true });
    expect(g.state.stack).toHaveLength(2);
    g.passAll();
    g.expect.life(0, 26);
  });
});
