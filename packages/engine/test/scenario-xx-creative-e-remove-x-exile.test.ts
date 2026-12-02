// "{T}, Remove X time counters from this artifact and exile it: ..." (Creative Energy deck, issue 114: Hourglass of the Lost). The `removeCounters` cost with a kind and
// `countX` takes X counters of that kind off the permanent with the ability, X announced as it is activated (CR 107.3a, 602.2b); it can't be more than the permanent has
// (CR 118.3). The counters come off with the other costs paid at once, before the permanent is exiled by its own cost, and the effect reads the same X. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type Cost, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const GLASS = 'SYNTHETIC Time Glass';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const glass = (cost: readonly Cost[]): CardDefinition =>
  singleFace({
    name: GLASS,
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '{T}, Remove X time counters from this artifact and exile it: Draw X cards.',
    abilities: [
      {
        kind: 'activated',
        cost,
        effect: { kind: 'draw', player: { kind: 'you' }, count: { kind: 'x' } },
      },
    ],
  });

const REMOVE_X: Cost = { kind: 'removeCounters', counter: 'time', count: 1, countX: true };
const WITH_EXILE = glass([{ kind: 'tap' }, REMOVE_X, { kind: 'exileThis' }]);

const board = (card: CardDefinition, time: number) =>
  scenario({ seats: 3 })
    .define(card)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(GLASS, { counters: { time } })
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('remove X counters of a kind from this permanent, and exile it (CR 107.3a, 602.2b, 118.3)', () => {
  test('the card is valid', () => {
    expect(validateCard(WITH_EXILE)).toEqual([]);
  });

  test('X is asked, at most the time counters it has, even though the permanent is exiled by the same cost', () => {
    const g = board(WITH_EXILE, 3);
    g.act(0).activate(GLASS);
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', min: 0, max: 3 });
  });

  test('X = 2: two counters come off, it is exiled, and the effect reads X', () => {
    const g = board(WITH_EXILE, 3);
    g.act(0).activate(GLASS, { x: 2 });
    g.expect.zone(GLASS, 'exile', { seat: 0 });
    g.passAll();
    g.expect.handSize(0, 2);
  });

  test('X = 0: nothing comes off, it is exiled all the same, the effect reads 0', () => {
    const g = board(WITH_EXILE, 3);
    g.act(0).activate(GLASS, { x: 0 });
    g.expect.zone(GLASS, 'exile', { seat: 0 });
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('without the exile the counters stay counted: X = 2 leaves one', () => {
    const g = board(glass([{ kind: 'tap' }, REMOVE_X]), 3);
    g.act(0).activate(GLASS, { x: 2 });
    g.expect.counters(GLASS, { time: 1 });
  });
});
