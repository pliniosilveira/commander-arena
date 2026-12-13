// "Choose up to three target permanent cards in graveyards that were put there from the battlefield this turn. Return them to the battlefield tapped under their owners' control. You draw a
// card for each opponent who controls one or more of those permanents." (deck support issue 178, Sudden Salvation; CR 115.1, 608.2b, 110.2, 109.4, 102.2, 608.2c): the players who control at
// least one of the permanents an earlier effect moved, counted as the instruction runs. The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SALVATION = singleFaceCard({
  name: 'SYNTHETIC Group Salvation',
  manaCost: ['2', 'W', 'W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: describes what the AST does.',
  spell: {
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'graveyard', notTypes: ['instant', 'sorcery'] },
        },
        min: 0,
        max: 3,
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'moveToZone',
          objects: { kind: 'target', id: 't1' },
          to: 'battlefield',
          tapped: true,
          controller: 'owner',
        },
        {
          kind: 'draw',
          player: { kind: 'you' },
          count: {
            kind: 'playerCount',
            of: { kind: 'eachControllerOf', of: { kind: 'moved' }, opponentsOnly: true },
          },
        },
      ],
    },
  },
});

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

function table(seats: 3 | 4): ScenarioGame {
  let b = scenario({ seats }).define(SALVATION);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b.seat(seat).library(...LIBRARY);
    if (seat === 0) {
      b = b.hand(SALVATION.name).battlefield('Plains', { count: 4 }).graveyard('Grizzly Bears');
    }
    if (seat === 1) b = b.graveyard('Giant Spider', 'Sol Ring');
    if (seat === 2) b = b.graveyard('Llanowar Elves');
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('the number of opponents who control one or more of the permanents just moved', () => {
  test('the card is valid', () => expect(validateCard(SALVATION)).toEqual([]));

  test('returns the cards tapped under their owners and draws once for each opponent who controls one (3 seats)', () => {
    const g = table(3);
    g.act(0).cast(SALVATION.name, {
      pay: true,
      targets: [
        { name: 'Grizzly Bears', zone: 'graveyard', seat: 0 },
        { name: 'Giant Spider', zone: 'graveyard', seat: 1 },
        { name: 'Sol Ring', zone: 'graveyard', seat: 1 },
      ],
    });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Giant Spider', 'battlefield', { seat: 1 });
    g.expect.zone('Sol Ring', 'battlefield', { seat: 1 });
    g.expect.tapped('Giant Spider', true);
    // Seat 1 controls two of them but is one opponent: one card, not two.
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('your own permanents draw nothing, and each other opponent adds one (4 seats)', () => {
    const g = table(4);
    g.act(0).cast(SALVATION.name, {
      pay: true,
      targets: [
        { name: 'Grizzly Bears', zone: 'graveyard', seat: 0 },
        { name: 'Giant Spider', zone: 'graveyard', seat: 1 },
        { name: 'Llanowar Elves', zone: 'graveyard', seat: 2 },
      ],
    });
    g.passAll();
    g.expect.handSize(0, 2);
  });

  test('with only your own cards nothing is drawn', () => {
    const g = table(3);
    g.act(0).cast(SALVATION.name, {
      pay: true,
      targets: [{ name: 'Grizzly Bears', zone: 'graveyard', seat: 0 }],
    });
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('is the validator strict about the object', () => {
    const bad = {
      ...SALVATION,
      faces: SALVATION.faces.map((f) => ({
        ...f,
        spell: {
          ...f.spell,
          effect: {
            kind: 'draw',
            player: { kind: 'you' },
            count: { kind: 'playerCount', of: { kind: 'eachControllerOf', opponentsOnly: true } },
          },
        },
      })),
    } as unknown as typeof SALVATION;
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});
