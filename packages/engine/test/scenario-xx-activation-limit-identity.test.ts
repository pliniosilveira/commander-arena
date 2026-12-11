// An activation limit stays with the ability of that object (CR 602.5b (Activating Activated Abilities)): "Activate only once each turn",
// exhaust (CR 702.177a) and a mana ability's "Activate only once each turn" (CR 605.1a) are not reset when the object loses an ability that came
// before it (CR 613.1f: an ability-removing effect is a layer 6 effect), which moves the ability's place in the object's list of abilities.
// Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability } from '../src/index';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const ONCE = 'SYNTHETIC Once Flier';
const EXHAUST = 'SYNTHETIC Exhaust Flier';
const BLOOM = 'SYNTHETIC Blooming Flier';
const GROUND = 'SYNTHETIC Grounding Gust';

const FLYING: Ability = { kind: 'keyword', keyword: { kind: 'flying' } };
const GAIN_ONE = { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } as const;

const flier = (name: string, oracleText: string, ability: Ability) =>
  singleFace({
    name,
    manaCost: ['1', 'G'],
    types: ['creature'],
    subtypes: ['Bird'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText,
    abilities: [FLYING, ability],
  });

const CARDS = [
  flier(ONCE, 'Flying\n{1}: You gain 1 life. Activate only once each turn.', {
    kind: 'activated',
    cost: [{ kind: 'mana', symbols: ['1'] }],
    effect: GAIN_ONE,
    oncePerTurn: true,
  }),
  flier(EXHAUST, 'Flying\nExhaust — {1}: You gain 1 life.', {
    kind: 'activated',
    cost: [{ kind: 'mana', symbols: ['1'] }],
    effect: GAIN_ONE,
    exhaust: true,
  }),
  flier(
    BLOOM,
    'Flying\nRemove a charge counter from this creature: Add one mana of any color. Activate only once each turn.',
    {
      kind: 'mana',
      cost: [{ kind: 'removeCounters', counter: 'charge', count: 1 }],
      production: { kind: 'anyColor' },
      oncePerTurn: true,
    },
  ),
  singleFace({
    name: GROUND,
    manaCost: ['R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'Creatures you control lose flying until end of turn.',
    spell: {
      effect: {
        kind: 'loseKeywordEffect',
        objects: { kind: 'each', filter: { types: ['creature'], controller: 'you' } },
        keyword: 'flying',
        duration: 'untilEndOfTurn',
      },
    },
  }),
];

type Builder = ReturnType<typeof scenario>;

function game(configure: (b: Builder) => Builder): ScenarioGame {
  let b = scenario();
  for (const card of CARDS) b = b.define(card);
  return configure(b.seat(0).life(20).hand(GROUND).library('Plains', 'Plains', 'Plains'))
    .seat(1)
    .library('Plains', 'Plains', 'Plains')
    .at('precombatMain')
    .build();
}

const offered = (g: ScenarioGame, name: string): boolean =>
  g.legalActions(0).some((a) => a.kind === 'activate' && a.object === g.id(name));

/** Where the first non-keyword ability of the object stands in its list of abilities now. */
const placeOf = (g: ScenarioGame, name: string): number =>
  derive(g.state, g.object(name)).abilities.findIndex((a) => a.kind !== 'keyword');

/** Seat 0 casts the instant that takes flying away, and it resolves. */
const ground = (g: ScenarioGame): void => {
  g.act(0).cast(GROUND, { pay: true });
  g.passAll();
};

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('the limit follows the ability, not its place in the list (CR 602.5b)', () => {
  test('"Activate only once each turn" stays used when flying is lost', () => {
    const g = game((b) =>
      b.battlefield(ONCE).battlefield('Forest', { count: 2 }).battlefield('Mountain'),
    );
    g.act(0).activate(ONCE, { pay: true });
    g.passAll();
    expect(offered(g, ONCE)).toBe(false);
    ground(g);
    // The ability moved up a place: the activation of this turn is still that ability's.
    expect(placeOf(g, ONCE)).toBe(0);
    expect(offered(g, ONCE)).toBe(false);
  });

  test('an exhaust ability that was activated stays used when flying is lost (CR 702.177a)', () => {
    const g = game((b) =>
      b.battlefield(EXHAUST).battlefield('Forest', { count: 2 }).battlefield('Mountain'),
    );
    g.act(0).activate(EXHAUST, { pay: true });
    g.passAll();
    expect(offered(g, EXHAUST)).toBe(false);
    ground(g);
    expect(placeOf(g, EXHAUST)).toBe(0);
    expect(offered(g, EXHAUST)).toBe(false);
  });

  test("a mana ability's once each turn stays used when flying is lost (CR 605.1a)", () => {
    const g = game((b) => b.battlefield(BLOOM, { counters: { charge: 2 } }).battlefield('Island'));
    // The mana pays for the instant that takes flying away.
    g.act(0).tapForMana(BLOOM, { color: 'R' });
    ground(g);
    expect(placeOf(g, BLOOM)).toBe(0);
    const again = g.act(0).try.tapForMana(BLOOM, { color: 'G' });
    expect(again.ok).toBe(false);
    g.expect.counters(BLOOM, { charge: 1 });
  });
});
