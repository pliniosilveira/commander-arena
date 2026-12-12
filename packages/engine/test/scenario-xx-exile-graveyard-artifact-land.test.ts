// Canoptek Scarab Swarm: "When this creature enters, exile target player's graveyard. For each artifact or land card exiled this way, create a 1/1 colorless Insect artifact creature token with flying."
// Pins: CR 608.2c (the count is what the exile before it exiled), CR 404.1 (graveyard), CR 101.4 (any player's graveyard, three seats). The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const SWARM = singleFace({
  name: 'SYNTHETIC Scarab Swarm',
  manaCost: ['1'],
  types: ['creature'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC: when this enters, exile target player graveyard, then insects.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'exile',
            objects: {
              kind: 'each',
              filter: { zone: 'graveyard', owner: { kind: 'target', id: 't1' } },
            },
          },
          {
            kind: 'createToken',
            token: {
              kind: 'custom',
              definition: {
                name: 'Insect',
                manaCost: null,
                supertypes: [],
                types: ['artifact', 'creature'],
                subtypes: ['Insect'],
                colors: [],
                power: 1,
                toughness: 1,
                loyalty: null,
                defense: null,
                oracleText: '',
                abilities: [],
              },
            },
            count: { kind: 'thisWay', what: 'exiledArtifactOrLandCards' },
          },
        ],
      },
    },
  ],
});

function game(seats: 2 | 3) {
  let b = scenario({ seats }).define(SWARM).seat(0).hand(SWARM.name).pool('U');
  b = b.seat(1).graveyard('Mountain', 'Sol Ring', 'Grizzly Bears', 'Forest');
  if (seats === 3) b = b.seat(2).graveyard('Mountain');
  return b.at('precombatMain', { active: 0 }).build();
}

const insects = (g: ReturnType<typeof game>) =>
  g.view(0).battlefield.filter((o) => o.name === 'Insect').length;

describe('exile a graveyard, then a token for each artifact or land card exiled', () => {
  test.each([2, 3] as const)('two lands and an artifact: three tokens (%i seats)', (seats) => {
    const g = game(seats);
    g.act(0).cast(SWARM.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    expect(insects(g)).toBe(3);
    g.expect.zone('Grizzly Bears', 'exile', { seat: 1 });
    g.expect.invariants();
  });
});
