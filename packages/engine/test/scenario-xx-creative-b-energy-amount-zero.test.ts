// "Choose up to one target artifact or creature card in your graveyard. You get {E}{E}. Then you may pay an amount of {E} equal to that card's mana value. If you do, return it from
// your graveyard to the battlefield." (Creative Energy deck, issue 114: Jolted Awake). A `mayPay` of an `energyAmount` works the amount out as it resolves (CR 107.14, 608.2c); a
// player with less energy can't pay it (CR 118.3), and an amount of 0 is a cost of no energy that is still offered and, paid by acknowledging it, buys the effect (CR 118.5).
// Cards are SYNTHETIC; Sol Ring, Grizzly Bears and Serra Angel are real fixtures.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SPELL = 'SYNTHETIC Jolt of Return';
const TRINKET = 'SYNTHETIC Zero Trinket'; // an artifact with mana value 0
const BEARS = 'Grizzly Bears'; // mana value 2
const ANGEL = 'Serra Angel'; // mana value 5
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const JOLT: CardDefinition = singleFace({
  name: SPELL,
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    "Choose up to one target artifact or creature card in your graveyard. You get {E}{E}. Then you may pay an amount of {E} equal to that card's mana value. If you do, return it from your graveyard to the battlefield.",
  spell: {
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: {
            zone: 'graveyard',
            controller: 'you',
            anyOf: [{ types: ['artifact'] }, { types: ['creature'] }],
          },
        },
        min: 0,
        max: 1,
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'gainEnergy', player: { kind: 'you' }, amount: 2 },
        {
          kind: 'mayPay',
          cost: [
            {
              kind: 'energyAmount',
              amount: { kind: 'manaValueOf', of: { kind: 'target', id: 't1' } },
            },
          ],
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'target', id: 't1' },
            to: 'battlefield',
            controller: 'you',
          },
        },
      ],
    },
  },
});

const TRINKET_CARD: CardDefinition = singleFace({
  name: TRINKET,
  manaCost: ['0'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: '',
  abilities: [],
});

const board = (energy: number, graveyard: readonly string[], seats: 3 | 4) => {
  let b = scenario({ seats })
    .define(JOLT)
    .define(TRINKET_CARD)
    .seat(0)
    .library(...LIBRARY)
    .energy(energy)
    .hand(SPELL)
    .graveyard(...graveyard)
    .battlefield('Plains');
  for (let s = 1; s < seats; s++) b = b.seat(s).library(...LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
};

describe('pay an amount of energy equal to a mana value (CR 107.14, 118.3, 118.5, 608.2c)', () => {
  test('the card is valid', () => {
    expect(validateCard(JOLT)).toEqual([]);
  });

  test('four seats: two energy, then the mana value is paid and the card returns', () => {
    const g = board(0, [BEARS], 4);
    g.act(0).cast(SPELL, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.energy(0, 2);
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional' });
    g.act(0).accept();
    g.expect.energy(0, 0);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('declining keeps the energy and leaves the card in the graveyard', () => {
    const g = board(0, [BEARS], 3);
    g.act(0).cast(SPELL, { pay: true, targets: [BEARS] });
    g.passAll();
    g.act(0).decline();
    g.expect.energy(0, 2);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('too little energy for the mana value is no offer (CR 118.3)', () => {
    const g = board(1, [ANGEL], 3);
    g.act(0).cast(SPELL, { pay: true, targets: [ANGEL] });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'priority' });
    g.expect.energy(0, 3);
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
  });

  test('mana value 0: the offer of no energy is still made, and accepting it returns the card (CR 118.5)', () => {
    const g = board(0, [TRINKET], 3);
    g.act(0).cast(SPELL, { pay: true, targets: [TRINKET] });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional' });
    g.act(0).accept();
    g.expect.energy(0, 2);
    g.expect.zone(TRINKET, 'battlefield', { seat: 0 });
  });

  test('with no target chosen the player still gets the energy', () => {
    const g = board(0, [BEARS], 3);
    g.act(0).cast(SPELL, { pay: true, targets: [] });
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    g.expect.energy(0, 2);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });
});
