// "When this creature enters, tap up to one target creature and put three stun counters on it. If you control that creature, draw two cards." (Dreamdew Entrancer, issue 1125): a
// `conditional` of `objectMatches` whose filter names the controller "you" of the target (CR 608.2c, 608.2h: the target as it is now). Pins the card's rulings: a target that is already
// tapped still gets the counters, and the cards are drawn only when the controller of the ability controls that creature. Cards are SYNTHETIC but for the real Grizzly Bears and basic
// lands; the test holds with more seats (only "you" is named).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ENTRANCER = 'SYNTHETIC Dew Entrancer';
const BEARS = 'Grizzly Bears';

const entrancer: CardDefinition = singleFace({
  name: ENTRANCER,
  manaCost: ['G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 3,
  toughness: 4,
  oracleText:
    'SYNTHETIC: when this creature enters, tap up to one target creature and put three stun counters on it. If you control that creature, draw two cards.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          min: 0,
          max: 1,
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'tap', objects: { kind: 'target', id: 't1' } },
          { kind: 'addCounters', objects: { kind: 'target', id: 't1' }, counter: 'stun', count: 3 },
          {
            kind: 'conditional',
            condition: {
              kind: 'objectMatches',
              of: { kind: 'target', id: 't1' },
              filter: { controller: 'you' },
            },
            effect: { kind: 'draw', player: { kind: 'you' }, count: 2 },
          },
        ],
      },
    },
  ],
});

const build = () =>
  scenario()
    .define(entrancer)
    .seat(0)
    .hand(ENTRANCER)
    .battlefield(BEARS, 'Forest')
    .library('Island', 'Island', 'Island')
    .seat(1)
    .battlefield(BEARS)
    .library('Island', 'Island')
    .at('precombatMain', { active: 0 })
    .build();

const enter = (seat: 0 | 1) => {
  const g = build();
  g.act(0).cast(ENTRANCER, { pay: true });
  g.pass().pass();
  g.act(0).chooseTargets({ name: BEARS, seat });
  g.pass().pass();
  return g;
};

describe('"If you control that creature": the target of the ability, as it is now', () => {
  test('the SYNTHETIC card passes validateCard', () => {
    expect(validateCard(entrancer)).toEqual([]);
  });

  test('your own creature: it is tapped, gets three stun counters, and you draw two cards', () => {
    const g = enter(0);
    g.expect.handSize(0, 2);
    g.expect.counters({ name: BEARS, seat: 0 }, { stun: 3 });
  });

  test("an opponent's creature: it gets the counters, and you draw nothing", () => {
    const g = enter(1);
    g.expect.handSize(0, 0);
    g.expect.counters({ name: BEARS, seat: 1 }, { stun: 3 });
  });
});
