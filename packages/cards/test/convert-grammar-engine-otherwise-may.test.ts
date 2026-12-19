// Mistbreath Elder: "At the beginning of your upkeep, return another creature you control to its owner's hand. If you do, put a +1/+1 counter on this creature. Otherwise, you may
// return this creature to its owner's hand." (CR 608.2c: "otherwise" is the case where the instruction before was not done; CR 608.2d: "you may" asks the player as it comes up).
// Ruling: with another creature, you must return one; with none, you may return the Elder or leave it and the ability does nothing.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const ELDER = real('Mistbreath Elder');
const LIB = ['Forest', 'Forest', 'Forest', 'Forest'];

/** Seat 0 at the end of seat 1's turn, with the Elder and `others` on the battlefield, about to walk into its own upkeep. */
function table(others: readonly string[], seats = 2) {
  let b = scenario({ seats })
    .define(ELDER)
    .seat(0)
    .library(...LIB)
    .battlefield(ELDER.name, ...others);
  for (let s = 1; s < seats; s++)
    b = b
      .seat(s)
      .library(...LIB)
      .battlefield('Llanowar Elves');
  const g = b.at('end', { active: seats - 1, turn: 2 }).build();
  g.advanceTo('upkeep');
  return g;
}

describe('Mistbreath Elder', () => {
  test('lowers to a return, a counter if it was done, and otherwise an offer to return itself', () => {
    expect(ELDER.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'upkeep', whose: 'you' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'moveToZone',
            to: 'hand',
            objects: { kind: 'choose', filter: { types: ['creature'], other: true } },
          },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1' },
            else: { kind: 'may', effect: { kind: 'moveToZone', objects: { kind: 'this' } } },
          },
        ],
      },
    });
    expect(ELDER.faces[0]?.abilities[0]).not.toHaveProperty('optional');
  });

  test('with another creature: it is returned and the Elder gets a +1/+1 counter, with no offer', () => {
    const g = table(['Grizzly Bears']);
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.counters(ELDER.name, { '+1/+1': 1 });
    g.expect.zone(ELDER.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with two other creatures you choose the one to return (four players)', () => {
    const g = table(['Grizzly Bears', 'Llanowar Elves'], 4);
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents({ name: 'Llanowar Elves', seat: 0 });
    g.passAll();
    g.expect.zone('Llanowar Elves', 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.counters(ELDER.name, { '+1/+1': 1 });
    // The opponents' creatures are not yours to return.
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 2, count: 1 });
  });

  test('alone, you may return the Elder itself', () => {
    const g = table([]);
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    g.expect.zone(ELDER.name, 'hand', { seat: 0 });
  });

  test('alone, you may leave it: the ability does nothing', () => {
    const g = table([]);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(ELDER.name, 'battlefield', { seat: 0 });
    g.expect.counters(ELDER.name, {});
  });
});

// "Otherwise, you may ..." of any instruction the engine's `may` can tell was done: SYNTHETIC text of the same shape.
describe('"Otherwise, you may" after a test', () => {
  test('the offer is the else of the conditional, not a question of the whole ability', () => {
    const card = parsed(
      'SYNTHETIC Otherwise Drawer',
      'Creature — Frog',
      'At the beginning of your upkeep, draw a card if you control an artifact. Otherwise, you may draw a card.',
      { manaCost: '{1}', power: '1', toughness: '1' },
    );
    const ability = card.faces[0]?.abilities[0];
    expect(ability).toMatchObject({
      effect: {
        kind: 'conditional',
        effect: { kind: 'draw' },
        else: { kind: 'may', effect: { kind: 'draw' } },
      },
    });
    expect(ability).not.toHaveProperty('optional');
  });
});
