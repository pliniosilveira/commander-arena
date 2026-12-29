// Saddle (CR 702.171): "Saddle N" is "Tap any number of other untapped creatures you control with total power N or greater: This permanent becomes saddled until end of turn. Activate only
// as a sorcery." Pins: CR 702.171a (the cost is Crew's, the timing is sorcery), CR 702.171b (saddled is a designation that ends with the turn), CR 603.2 ("attacks while saddled" is read
// as the creature attacks), CR 514.2. Cards are SYNTHETIC (src/cards/fixtures/synthetic-keyword-batch.ts).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const HORSE = 'SYNTHETIC Saddle Horse'; // 3/3 Mount, Saddle 2; draws when it attacks while saddled
const BEARS = 'Grizzly Bears'; // 2/2
const FILLER = Array.from({ length: 6 }, () => 'Plains');

const build = () =>
  scenario()
    .seat(0)
    .battlefield(HORSE)
    .battlefield(BEARS)
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('CR 702.171a: the keyword expands into a sorcery-speed ability with the Crew cost', () => {
  test('derive appends it after the printed abilities', () => {
    const g = build();
    const derived = derive(g.state, g.object(HORSE));
    expect(derived.abilities.map((a) => a.kind)).toEqual(['triggered', 'keyword', 'activated']);
    expect(derived.abilities[2]).toEqual({
      kind: 'activated',
      cost: [{ kind: 'tapCreatures', totalPower: 2 }],
      timing: 'sorcery',
      effect: { kind: 'saddle' },
    });
  });

  test('not at instant speed: in combat it is refused', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    expect(g.act(0).try.activate(HORSE).ok).toBe(false);
  });
});

describe('CR 702.171b: saddled until the end of the turn', () => {
  test('tapping a creature with enough power saddles it, and it is saddled this turn only', () => {
    const g = build();
    g.act(0).activate(HORSE);
    g.expect.tapped(BEARS);
    g.passAll();
    expect(g.object(HORSE).saddledTurn).toBe(g.state.turn.number);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.object(HORSE).saddledTurn).not.toBe(g.state.turn.number);
  });

  test('a creature without enough power cannot pay it', () => {
    const g = scenario()
      .seat(0)
      .battlefield(HORSE)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(g.act(0).try.activate(HORSE).ok).toBe(false);
  });
});

describe('"Whenever this creature attacks while saddled" (CR 603.2)', () => {
  const attack = (saddle: boolean) => {
    const g = build();
    if (saddle) {
      g.act(0).activate(HORSE);
      g.passAll();
    }
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: HORSE }]);
    g.passAll();
    return g;
  };

  test('saddled: it draws a card', () => {
    const g = attack(true);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('not saddled: it draws nothing', () => {
    const g = attack(false);
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });
});

describe('"saddles Mounts as though its power were 2 greater" (CR 702.171c, Galadriel group 3)', () => {
  const PILOT = singleFace({
    name: 'SYNTHETIC Saddle Pilot',
    manaCost: null,
    types: ['creature'],
    subtypes: ['Pilot'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText:
      'This creature saddles Mounts and crews Vehicles as though its power were 2 greater.',
    abilities: [{ kind: 'static', static: { kind: 'crewSaddleBonus', amount: 2 } }],
  });
  const withRider = (rider: string) =>
    scenario()
      .define(PILOT)
      .seat(0)
      .battlefield(HORSE)
      .battlefield(rider)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a 1-power creature with it pays Saddle 2 alone', () => {
    const g = withRider(PILOT.name);
    g.act(0).activate(HORSE);
    g.expect.tapped(PILOT.name);
  });

  test('a 1-power creature without it cannot', () => {
    const g = withRider('SYNTHETIC Vanilla 1/1');
    expect(g.act(0).try.activate(HORSE).ok).toBe(false);
  });
});
