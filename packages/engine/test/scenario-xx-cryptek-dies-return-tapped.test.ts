// Cryptek: "{1}{B}, {T}: Choose another target artifact creature you control. When that creature dies this turn, return it to the battlefield tapped under your control."
// Pins: CR 603.7 and 603.7c (a delayed trigger about that creature, this turn), CR 603.10a (it dies), CR 400.7 (a new object), the card returns tapped under the controller of the ability.
// The cards are SYNTHETIC.
import { describe, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const CRYPTEK = singleFace({
  name: 'SYNTHETIC Cryptek',
  manaCost: ['2', 'B'],
  types: ['artifact', 'creature'],
  subtypes: ['Necron'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 2,
  toughness: 2,
  oracleText:
    'SYNTHETIC: {1}{B}, {T}: another target artifact creature you control returns when it dies.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1', 'B'] }, { kind: 'tap' }],
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'battlefield',
              types: ['artifact', 'creature'],
              controller: 'you',
              other: true,
            },
          },
        },
      ],
      effect: {
        kind: 'delayedDies',
        objects: { kind: 'target', id: 't1' },
        effect: {
          kind: 'moveToZone',
          objects: { kind: 'triggerCard' },
          to: 'battlefield',
          tapped: true,
          controller: 'you',
        },
      },
    },
  ],
});

const GOLEM = singleFace({
  name: 'SYNTHETIC Golem',
  manaCost: ['2'],
  types: ['artifact', 'creature'],
  subtypes: ['Golem'],
  colors: [],
  colorIdentity: [],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC vanilla',
  abilities: [],
});

function game(seats: 2 | 3) {
  let b = scenario({ seats }).define(CRYPTEK).define(GOLEM);
  b = b.seat(0).battlefield(CRYPTEK.name).battlefield(GOLEM.name).hand('Murder').pool('BBBBUU');
  b = b.seat(1);
  if (seats === 3) b = b.seat(2);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Cryptek returns the artifact creature when it dies this turn', () => {
  test.each([2, 3] as const)('it returns tapped under its controller (%i seats)', (seats) => {
    const g = game(seats);
    g.act(0).activate(CRYPTEK.name, { targets: [GOLEM.name], pay: true });
    g.passAll();
    g.expect.zone(GOLEM.name, 'battlefield', { seat: 0 });
    g.act(0).cast('Murder', { targets: [GOLEM.name], pay: true });
    g.passAll();
    g.expect.zone(GOLEM.name, 'battlefield', { seat: 0 });
    g.expect.tapped(GOLEM.name);
  });
});
