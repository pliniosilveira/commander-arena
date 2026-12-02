// "Remove all charge counters from this artifact. Add one mana of any color for each charge counter removed this way." (Creative Energy deck, issue 114: Coalition Relic).
// The effect `removeAllCounters` with a `counter` takes off only the counters of that kind (CR 122.1), and the amount `countersRemoved` reads how many came off (CR 608.2c);
// the mana is a `chooseOne` of the five colors once for each, so each mana may be a different color (the card's ruling). Cards are SYNTHETIC, written here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type Effect, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const RELIC = 'SYNTHETIC Charge Relic';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const ANY_COLOR = (['W', 'U', 'B', 'R', 'G'] as const).map((color) => ({
  label: `{${color}}`,
  effect: { kind: 'addMana', mana: { kind: 'fixed', mana: [color] } } as Effect,
}));

const relic = (counter: unknown): CardDefinition =>
  singleFace({
    name: RELIC,
    manaCost: ['3'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText:
      'At the beginning of your first main phase, remove all charge counters from this artifact. Add one mana of any color for each charge counter removed this way.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'main1', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'removeAllCounters', objects: { kind: 'this' }, counter } as Effect,
            {
              kind: 'chooseOne',
              times: { kind: 'thisWay', what: 'countersRemoved' },
              options: ANY_COLOR,
            },
          ],
        },
      },
    ],
  });

const board = (counters: Record<string, number>) =>
  scenario({ seats: 3 })
    .define(relic('charge'))
    .seat(0)
    .library(...LIBRARY)
    .battlefield(RELIC, { counters })
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('draw', { active: 0 })
    .build();

describe('remove all counters of one kind (CR 122.1, 608.2c)', () => {
  test('the card is valid; the kind is a non-empty name', () => {
    expect(validateCard(relic('charge'))).toEqual([]);
    expect(validateCard(relic('')).length).toBeGreaterThan(0);
  });

  test('two charge counters come off (and only those); two mana, each of a color chosen on its own', () => {
    const g = board({ charge: 2, '+1/+1': 1 });
    // Into the first main phase: the trigger goes on the stack; then it resolves.
    g.passAll();
    g.passAll();
    g.act(0).chooseOption('{R}');
    g.act(0).chooseOption('{G}');
    g.expect.counters(RELIC, { '+1/+1': 1 });
    expect(g.state.seats[0]?.manaPool.map((m) => m.color).sort()).toEqual(['G', 'R']);
  });

  test('no charge counter: nothing is removed and no mana is added', () => {
    const g = board({ '+1/+1': 1 });
    g.passAll();
    g.passAll();
    g.expect.counters(RELIC, { '+1/+1': 1 });
    expect(g.state.seats[0]?.manaPool).toEqual([]);
  });
});
