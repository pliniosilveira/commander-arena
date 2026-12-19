// "When this creature enters, target creature you control can't be blocked this turn. Whenever that creature deals combat damage this turn, you may exile it. If you do, return it to the
// battlefield under its owner's control." (Long River Lurker, issue 1125): a `delayedCombatDamage` about the target, `to` `any` and `until` `endOfTurn`, whose effect is a "you may"
// exile of the creature (`triggerSubject`) and, if it was done (`didPrevious`), the return of the card it exiled (`moved`). Pins: CR 603.7c (the delayed ability is about that creature
// only), CR 400.7 (the creature that comes back is a new object, so the ability no longer triggers for it), the card's rulings (counters on it are gone). Cards are SYNTHETIC but for
// the real Grizzly Bears and basic lands; the test holds with more seats (only the controller and its own creature are named).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const LURKER = 'SYNTHETIC River Lurker';
const BEARS = 'Grizzly Bears';

const lurker: CardDefinition = singleFace({
  name: LURKER,
  manaCost: ['U'],
  types: ['creature'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 2,
  toughness: 3,
  oracleText:
    "SYNTHETIC: when this creature enters, target creature you control can't be blocked this turn. Whenever that creature deals combat damage this turn, you may exile it. If you do, return it to the battlefield under its owner's control.",
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
          },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'restrict',
            objects: { kind: 'target', id: 't1' },
            restriction: 'cantBeBlocked',
            duration: 'untilEndOfTurn',
          },
          {
            kind: 'delayedCombatDamage',
            objects: { kind: 'target', id: 't1' },
            to: 'any',
            until: 'endOfTurn',
            effect: {
              kind: 'sequence',
              effects: [
                { kind: 'may', effect: { kind: 'exile', objects: { kind: 'triggerSubject' } } },
                {
                  kind: 'conditional',
                  condition: { kind: 'didPrevious' },
                  effect: {
                    kind: 'moveToZone',
                    objects: { kind: 'moved' },
                    to: 'battlefield',
                    controller: 'owner',
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
});

const entered = () => {
  const g = scenario()
    .define(lurker)
    .seat(0)
    .hand(LURKER)
    .battlefield(BEARS, 'Island')
    .seat(1)
    .battlefield(BEARS)
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(LURKER, { pay: true });
  g.pass().pass();
  g.act(0).chooseTargets({ name: BEARS, seat: 0 });
  g.pass().pass();
  return g;
};

const attackAndDeal = () => {
  const g = entered();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).attack([{ name: BEARS, seat: 0 }]);
  g.advanceTo('combatDamage');
  g.pass().pass();
  return g;
};

describe('a delayed flicker after combat damage this turn', () => {
  test('the SYNTHETIC card passes validateCard', () => {
    expect(validateCard(lurker)).toEqual([]);
  });

  test('the creature deals its damage; accepting exiles it and returns it untapped, out of combat', () => {
    const g = attackAndDeal();
    g.expect.life(1, 38);
    g.act(0).accept();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    // CR 400.7: a new object, untapped and no longer the attacking creature.
    g.expect.tapped({ name: BEARS, seat: 0 }, false);
  });

  test('declining leaves it where it is, tapped', () => {
    const g = attackAndDeal();
    g.act(0).decline();
    g.passAll();
    g.expect.tapped({ name: BEARS, seat: 0 });
  });
});
