// A card with no mana cost has an unpayable cost (CR 118.6 (Costs)): casting it by paying its mana cost is never offered and is refused,
// however much mana its caster has. An alternative cost, such as the free cast of suspend, may still be paid (CR 118.6a).
// Pins: CR 118.6, 118.6a, 601.2f (the total cost starts from the mana cost unless an alternative cost is chosen), 702.62a (suspend's free cast).
// Cards are SYNTHETIC, defined here: the shape of a sorcery with no mana cost and suspend.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const VISION = 'SYNTHETIC Distant Vision';
const DISTANT_VISION = singleFace({
  name: VISION,
  manaCost: null,
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Suspend 4—{U}\nDraw three cards.',
  abilities: [
    {
      kind: 'keyword',
      keyword: { kind: 'suspend', count: 4, cost: [{ kind: 'mana', symbols: ['U'] }] },
    },
  ],
  spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 3 } },
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

type Builder = ReturnType<typeof scenario>;

function game(configure: (b: Builder) => Builder): ScenarioGame {
  return configure(
    scenario()
      .define(DISTANT_VISION)
      .seat(0)
      .library(...FILLER),
  )
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const castOptions = (g: ScenarioGame) =>
  g.legalActions(0).filter((a) => a.kind === 'castSpell' && a.object === g.id(VISION));

test('the card is valid', () => {
  expect(validateCard(DISTANT_VISION)).toEqual([]);
});

describe('no mana cost is an unpayable cost (CR 118.6)', () => {
  test('with no mana at all the card is not offered for its mana cost, and casting it is refused', () => {
    const g = game((b) => b.hand(VISION));
    expect(castOptions(g)).toEqual([]);
    g.expect.illegal(0, { cast: VISION });
    g.expect.zone(VISION, 'hand', { seat: 0 });
  });

  test('plenty of mana does not help: there is nothing it could pay', () => {
    const g = game((b) => b.hand(VISION).battlefield('Island', { count: 6 }));
    expect(castOptions(g)).toEqual([]);
    g.expect.illegal(0, { cast: VISION });
  });

  test('the suspend special action is still offered: it is not a cast (CR 116.2f)', () => {
    const g = game((b) => b.hand(VISION).battlefield('Island'));
    g.expect.legal(0, { suspend: VISION });
  });
});

describe('an alternative cost may be paid (CR 118.6a)', () => {
  test('suspend casts it without paying its mana cost when the last time counter is removed', () => {
    const g = game((b) => b.hand(VISION).battlefield('Island'));
    g.act(0).suspend(VISION, { pay: true });
    for (let i = 0; i < 4; i += 1) {
      g.advanceTo('upkeep', { turn: 'next' });
      g.advanceTo('upkeep', { turn: 'next' });
      g.pass();
      g.pass();
    }
    // The cast ability is on the stack: it asks whether to cast the card for free.
    g.pass();
    g.pass();
    g.act(0).accept();
    g.expect.stack([VISION]);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.pass();
    g.pass();
    g.expect.handSize(0, hand + 3);
    g.expect.invariants();
  });
});
