// "You get {E}, then you may pay one or more {E}. If you do, each creature you control with power equal to the amount of {E} paid this way gains indestructible until end of
// turn. Destroy all creatures." (Creative Energy deck, issue 114: Localized Destruction). The filter `powerX` matches an object whose power, as the effect resolves, is the X of
// the resolving spell or ability (CR 107.3a, 208.1, 608.2c): after "you may pay one or more {E}" that X is the number of energy counters paid (CR 107.3f, 107.14). The set of
// creatures that gain indestructible is fixed as the effect resolves (CR 611.2c). Cards are SYNTHETIC; the creatures are real vanilla cards.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type Effect, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SPELL = 'SYNTHETIC Measured Ruin';
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const ruin = (ifPaid: Effect): CardDefinition =>
  singleFace({
    name: SPELL,
    manaCost: ['W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      'You get {E}, then you may pay one or more {E}. If you do, each creature you control with power equal to the amount of {E} paid this way gains indestructible until end of turn.\nDestroy all creatures.',
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'gainEnergy', player: { kind: 'you' }, amount: 1 },
          { kind: 'payAnyAmount', symbol: 'E', ifPaid },
          { kind: 'destroy', objects: { kind: 'each', filter: { types: ['creature'] } } },
        ],
      },
    },
  });

const INDESTRUCTIBLE_X: Effect = {
  kind: 'grantKeyword',
  objects: { kind: 'each', filter: { types: ['creature'], controller: 'you', powerX: true } },
  keyword: { kind: 'indestructible' },
  duration: 'untilEndOfTurn',
};
const RUIN = ruin(INDESTRUCTIBLE_X);

const board = (energy: number, seats: 3 | 4) => {
  let b = scenario({ seats })
    .define(RUIN)
    .seat(0)
    .library(...LIBRARY)
    .energy(energy)
    .hand(SPELL)
    .battlefield('Plains', BEARS, ANGEL);
  b = b
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, ANGEL);
  for (let s = 2; s < seats; s++)
    b = b
      .seat(s)
      .library(...LIBRARY)
      .battlefield(BEARS);
  return b.at('precombatMain', { active: 0 }).build();
};

const cast = (g: ReturnType<typeof board>) => {
  g.act(0).cast(SPELL, { pay: true });
  g.passAll();
};

describe('"with power equal to the amount of {E} paid this way" (powerX, CR 107.3f, 208.1, 608.2c)', () => {
  test('the card is valid', () => {
    expect(validateCard(RUIN)).toEqual([]);
  });

  test('the energy is got first, so the payment is up to one more than the player had', () => {
    const g = board(2, 3);
    cast(g);
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', purpose: 'payAnyAmount', max: 3 });
  });

  test('three seats: paying 4 saves only my 4-power creature; every other creature is destroyed', () => {
    const g = board(3, 3);
    cast(g);
    g.act(0).chooseX(4);
    g.expect.energy(0, 0);
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
  });

  test('four seats: paying 2 saves my 2-power creature, not an opponent’s', () => {
    const g = board(1, 4);
    cast(g);
    g.act(0).chooseX(2);
    g.expect.energy(0, 0);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 3 });
  });

  test('paying none keeps the energy and saves nothing', () => {
    const g = board(0, 3);
    cast(g);
    g.act(0).chooseX(0);
    g.expect.energy(0, 1);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
  });

  test('powerX is refused where nothing defines an X', () => {
    const plain: CardDefinition = singleFace({
      name: 'SYNTHETIC Unanchored Ruin',
      manaCost: ['W'],
      types: ['sorcery'],
      colors: ['W'],
      colorIdentity: ['W'],
      oracleText: 'Each creature you control with power X gains indestructible until end of turn.',
      spell: { effect: INDESTRUCTIBLE_X },
    });
    expect(validateCard(plain).length).toBeGreaterThan(0);
  });
});
