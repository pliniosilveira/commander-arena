// Tomb Blade: "Whenever ~ deals combat damage to a player, that player loses life equal to the number of creatures they control unless they sacrifice a creature of their choice."
// Pins: CR 118.12a (unless: the player is asked, and takes the loss when they do not pay), CR 701.21a (sacrifice), CR 608.2c (the count is read as the effect resolves, for that player
// only). The card is SYNTHETIC.
import { describe, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const BLADE = singleFace({
  name: 'SYNTHETIC Tomb Blade',
  manaCost: ['6'],
  types: ['artifact', 'creature'],
  subtypes: ['Necron'],
  colors: [],
  colorIdentity: [],
  power: 3,
  toughness: 3,
  oracleText: 'SYNTHETIC: flying; combat damage to a player: that player loses life unless...',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flying' } },
    {
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
      effect: {
        kind: 'unlessPays',
        player: { kind: 'triggerPlayer' },
        cost: [{ kind: 'sacrifice', what: { types: ['creature'] } }],
        effect: {
          kind: 'loseLife',
          player: { kind: 'triggerPlayer' },
          amount: {
            kind: 'countOf',
            filter: { types: ['creature'], controlledBy: { kind: 'triggerPlayer' } },
          },
        },
      },
    },
  ],
});

function hit(seats: 2 | 3) {
  let b = scenario({ seats }).define(BLADE).seat(0).battlefield(BLADE.name);
  b = b.seat(1).battlefield('Grizzly Bears', 'SYNTHETIC Vanilla 3/3');
  if (seats === 3) b = b.seat(2).battlefield('Grizzly Bears');
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).attack([BLADE.name], { player: 1 });
  g.advanceTo('combatDamage');
  g.passAll();
  return g;
}

describe('"loses life equal to the number of creatures they control unless they sacrifice a creature"', () => {
  test('declining: the player loses life equal to their creatures', () => {
    const g = hit(2);
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.life(1, 40 - 3 - 2);
  });

  test('paying: a creature is sacrificed and no life is lost beyond the damage', () => {
    const g = hit(2);
    g.act(1).accept();
    g.expect.life(1, 40 - 3);
  });

  test('with 3 seats the count is the creatures of the player hit only', () => {
    const g = hit(3);
    g.act(1).decline();
    g.expect.life(1, 40 - 3 - 2);
    g.expect.life(2, 40);
  });
});
