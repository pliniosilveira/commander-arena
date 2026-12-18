// `effect.offering-opponent-choice-pair` (Volcanic Offering, CR 601.2c, 115.1, 109.4): two slots, the second `chosenByAnOpponent` (run in
// packages/engine/test/scenario-xx-target-chosen-by-an-opponent.test.ts and the game test of the Built from Scratch deck).
import { describe, expect, test } from 'vitest';
import { readAll } from './parser-p5-helpers';

const LAND = {
  zone: 'battlefield',
  types: ['land'],
  notSupertypes: ['basic'],
  controller: 'opponent',
};
const CREATURE = { zone: 'battlefield', types: ['creature'], controller: 'opponent' };

describe("target ... of an opponent's choice you don't control", () => {
  test('Volcanic Offering', () => {
    const card = readAll(
      "Destroy target nonbasic land you don't control and target nonbasic land of an opponent's choice you don't control.\n~ deals 7 damage to target creature you don't control and 7 damage to target creature of an opponent's choice you don't control.",
      'instant',
    );
    expect(card.unparsed).toEqual([]);
    expect(card.spell).toEqual({
      targets: [
        { id: 't1', what: { kind: 'object', filter: LAND } },
        { id: 't2', what: { kind: 'object', filter: LAND }, chosenByAnOpponent: true },
        { id: 't3', what: { kind: 'object', filter: CREATURE } },
        { id: 't4', what: { kind: 'object', filter: CREATURE }, chosenByAnOpponent: true },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
          { kind: 'destroy', objects: { kind: 'target', id: 't2' } },
          { kind: 'dealDamage', amount: 7, to: { kind: 'target', id: 't3' } },
          { kind: 'dealDamage', amount: 7, to: { kind: 'target', id: 't4' } },
        ],
      },
    });
  });
});
