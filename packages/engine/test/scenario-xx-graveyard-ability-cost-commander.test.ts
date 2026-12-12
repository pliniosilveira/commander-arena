// "As long as you control your commander, activated abilities of cards in your graveyard cost {2} less to activate. This effect can't reduce the mana in that ability's activation cost to
// less than one mana." (Convergence of Dominion shape): `abilityCostReduction` `ofObjects` over the graveyard with `minTotal` 1 and the condition `controlCommander`.
// Pins: CR 601.2f and 118.7 (a reduction takes generic mana off the total cost), CR 602.2b (an ability is activated as a spell is cast), CR 113.6b (Unearth works from the graveyard),
// CR 611.3a (the condition is read as the ability is activated), CR 903.3 (control of your commander), CR 109.5 (your graveyard). Cards are SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const NODE = 'SYNTHETIC Command Node';
const node = singleFace({
  name: NODE,
  manaCost: ['3'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText:
    'SYNTHETIC: as long as you control your commander, abilities of cards in your graveyard cost {2} less.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'abilityCostReduction',
        abilities: 'ofObjects',
        objects: { zone: 'graveyard', controller: 'you' },
        amount: 2,
        minTotal: 1,
      },
      condition: { kind: 'controlCommander', yours: true },
    } as Ability,
  ],
});

const SHADE = 'SYNTHETIC Unearth Shade'; // unearth {1}{B}
const GNOLL = 'SYNTHETIC Unearth Gnoll'; // unearth {R}
const COMMANDER = 'Isamaru, Hound of Konda';

const table = (withCommander: boolean) => {
  let b = scenario({ seats: 3 })
    .define(node)
    .seat(0)
    .battlefield(NODE)
    .graveyard(SHADE)
    .battlefield('Swamp');
  if (withCommander) b = b.battlefield(COMMANDER, { commander: true });
  return b.seat(1).graveyard(SHADE).seat(2).at('precombatMain', { active: 0 }).build();
};

test('the probe card is valid', () => {
  expect(validateCard(node)).toEqual([]);
  expect(validateCard(syntheticCard(SHADE))).toEqual([]);
});

describe('the reduction works while you control your commander', () => {
  test('with the commander, unearth {1}{B} costs {B}: one Swamp is enough (3 seats)', () => {
    const g = table(true);
    g.expect.legal(0, { activate: SHADE });
    g.act(0).activate(SHADE, { pay: true });
    g.passAll();
    g.expect.zone(SHADE, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('without the commander the printed cost stands and one Swamp is not enough', () => {
    const g = table(false);
    g.expect.illegal(0, { activate: SHADE });
  });

  test('only your own graveyard: the card of an opponent is not reduced', () => {
    const g = scenario({ seats: 3 })
      .define(node)
      .seat(0)
      .battlefield(NODE)
      .battlefield(COMMANDER, { commander: true })
      .seat(1)
      .graveyard(SHADE)
      .battlefield('Swamp')
      .seat(2)
      .at('precombatMain', { active: 1 })
      .build();
    g.expect.illegal(1, { activate: SHADE });
  });
});
