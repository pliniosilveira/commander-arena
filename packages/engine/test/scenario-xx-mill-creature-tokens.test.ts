// Necron Monolith: "Whenever this Vehicle attacks, mill three cards. For each creature card milled this way, create a 2/2 black Necron Warrior artifact creature token."
// Pins: CR 701.17a (mill), CR 608.2c (the count is what the mill before it put into the graveyard). The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const GATE = singleFace({
  name: 'SYNTHETIC Eternity Gate',
  manaCost: ['7'],
  types: ['artifact', 'creature'],
  subtypes: ['Necron'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC: whenever this attacks, mill three cards, then a token for each creature.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'mill', player: { kind: 'you' }, count: 3 },
          {
            kind: 'createToken',
            token: {
              kind: 'custom',
              definition: {
                name: 'Necron Warrior',
                manaCost: null,
                supertypes: [],
                types: ['artifact', 'creature'],
                subtypes: ['Necron', 'Warrior'],
                colors: ['B'],
                power: 2,
                toughness: 2,
                loyalty: null,
                defense: null,
                oracleText: '',
                abilities: [],
              },
            },
            count: { kind: 'thisWay', what: 'milledCreature' },
          },
        ],
      },
    },
  ],
});

function attack(library: string[]) {
  const g = scenario()
    .define(GATE)
    .seat(0)
    .library(...library)
    .battlefield(GATE.name)
    .seat(1)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(0).attack([GATE.name]);
  g.passAll();
  return g;
}

const warriors = (g: ReturnType<typeof attack>) =>
  g.view(0).battlefield.filter((o) => o.name === 'Necron Warrior').length;

describe('mill three, then a token for each creature card milled', () => {
  test('two creature cards among three milled: two tokens', () => {
    const g = attack(['Grizzly Bears', 'Mountain', 'Grizzly Bears', 'Mountain']);
    expect(warriors(g)).toBe(2);
    g.expect.invariants();
  });

  test('no creature card milled: no token', () => {
    const g = attack(['Mountain', 'Mountain', 'Mountain', 'Grizzly Bears']);
    expect(warriors(g)).toBe(0);
  });
});
