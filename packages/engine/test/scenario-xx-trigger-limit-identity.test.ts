// A triggered ability's once-each-turn limit stays with the ability of that object, as an activation limit does (CR 602.5b (Activating Activated Abilities),
// by analogy): "This ability triggers only once each turn" and "Do this only once each turn" (CR 603.2h (Handling Triggered Abilities)) are not reset when
// the object loses an ability that came before it (CR 613.1f: an ability-removing effect is a layer 6 effect), which moves the ability's place in the
// object's list of abilities. The limit still ends with the turn.
// Cards are SYNTHETIC, defined here, with the real Plains and Mountain.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability } from '../src/index';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const ONCE = 'SYNTHETIC Once Gainer';
const PACED = 'SYNTHETIC Paced Gainer';
const MERCY = 'SYNTHETIC Small Mercy';
const MERCY_TOO = 'SYNTHETIC Second Mercy';
const GROUND = 'SYNTHETIC Grounding Gust';

const FLYING: Ability = { kind: 'keyword', keyword: { kind: 'flying' } };

const gainer = (name: string, oracleText: string, ability: Ability) =>
  singleFace({
    name,
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Bird'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 1,
    oracleText,
    abilities: [FLYING, ability],
  });

const mercy = (name: string) =>
  singleFace({
    name,
    manaCost: ['W'],
    types: ['instant'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'You gain 1 life.',
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
  });

const CARDS = [
  gainer(
    ONCE,
    'Flying\nWhenever you gain life, draw a card. This ability triggers only once each turn.',
    {
      kind: 'triggered',
      trigger: { kind: 'lifeGained', who: 'you' },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      oncePerTurn: true,
    },
  ),
  gainer(
    PACED,
    'Flying\nWhenever you gain life, put a +1/+1 counter on this creature. Do this only once each turn.',
    {
      kind: 'triggered',
      trigger: { kind: 'lifeGained', who: 'you' },
      effect: {
        kind: 'addCounters',
        objects: { kind: 'this' },
        counter: '+1/+1',
        count: 1,
      },
      doOnlyOnceEachTurn: true,
    },
  ),
  mercy(MERCY),
  mercy(MERCY_TOO),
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

const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

function game(permanent: string): ScenarioGame {
  let b = scenario();
  for (const card of CARDS) b = b.define(card);
  return b
    .seat(0)
    .life(20)
    .hand(MERCY, GROUND, MERCY_TOO)
    .library(...LIBRARY)
    .battlefield(permanent)
    .battlefield('Plains', { count: 2 })
    .battlefield('Mountain')
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
}

/** Where the first non-keyword ability of the object stands in its list of abilities now. */
const placeOf = (g: ScenarioGame, name: string): number =>
  derive(g.state, g.object(name)).abilities.findIndex((a) => a.kind !== 'keyword');

const handSize = (g: ScenarioGame): number =>
  Object.values(g.state.objects).filter((o) => o.zone === 'hand' && o.zoneOwner === 0).length;

/** Seat 0 casts the instant and everything it caused resolves. */
const castAndResolve = (g: ScenarioGame, name: string): void => {
  g.act(0).cast(name, { pay: true });
  while (g.state.stack.length > 0) g.passAll();
};

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('the limit follows the ability, not its place in the list', () => {
  test('"This ability triggers only once each turn" stays used when flying is lost', () => {
    const g = game(ONCE);
    castAndResolve(g, MERCY);
    // The life gain drew a card: Mercy left the hand and a card came in.
    const afterFirst = handSize(g);
    castAndResolve(g, GROUND);
    expect(placeOf(g, ONCE)).toBe(0);
    castAndResolve(g, MERCY_TOO);
    // Grounding Gust and the second Mercy left the hand, and no card was drawn.
    expect(handSize(g)).toBe(afterFirst - 2);
    g.expect.life(0, 22);
  });

  test('"Do this only once each turn" stays taken when flying is lost (CR 603.2h)', () => {
    const g = game(PACED);
    castAndResolve(g, MERCY);
    g.expect.counters(PACED, { '+1/+1': 1 });
    castAndResolve(g, GROUND);
    expect(placeOf(g, PACED)).toBe(0);
    castAndResolve(g, MERCY_TOO);
    g.expect.counters(PACED, { '+1/+1': 1 });
    g.expect.life(0, 22);
  });
});

describe('the limit still ends with the turn', () => {
  test('"This ability triggers only once each turn" triggers again on the next turn', () => {
    const g = game(ONCE);
    castAndResolve(g, MERCY);
    castAndResolve(g, GROUND);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    const before = handSize(g);
    castAndResolve(g, MERCY_TOO);
    // The second Mercy left the hand and the trigger drew a card.
    expect(handSize(g)).toBe(before);
  });

  test('"Do this only once each turn" can be done again on the next turn (CR 603.2h)', () => {
    const g = game(PACED);
    castAndResolve(g, MERCY);
    castAndResolve(g, GROUND);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    castAndResolve(g, MERCY_TOO);
    g.expect.counters(PACED, { '+1/+1': 2 });
  });
});
