// Yuriko deck (issue 1120): the anthem of Silver-Fur Master, "Other Ninja and Rogue creatures you control get +1/+1." (CR 205.3m, 611.3a, 613.4c), read through the grammar.
// The card's ninjutsu cost reduction is another group's work, so the line is carried by a SYNTHETIC body here. "Ninja and Rogue creatures" are the creatures that are a Ninja, a Rogue
// or both: each gets +1/+1 once. Three seats: an opponent's Ninja gets nothing.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 14 }, () => 'Island');
const body = (name: string, type: string, text = '') =>
  parsed(name, type, text, { manaCost: '{1}', power: '2', toughness: '2' });

describe('Other Ninja and Rogue creatures you control get +1/+1', () => {
  const MASTER = body(
    'SYNTHETIC Fur Master',
    'Creature — Rat Ninja',
    'Other Ninja and Rogue creatures you control get +1/+1.',
  );
  const NINJA = body('SYNTHETIC Fur Ninja', 'Creature — Human Ninja');
  const ROGUE = body('SYNTHETIC Fur Rogue', 'Creature — Human Rogue');
  const BOTH = body('SYNTHETIC Fur Both', 'Creature — Human Ninja Rogue');
  const BEAR = body('SYNTHETIC Fur Bear', 'Creature — Bear');
  const FOE = body('SYNTHETIC Fur Foe', 'Creature — Human Ninja');

  test('the subject is the creatures you control that are a Ninja or a Rogue, other than the source', () => {
    const ability = MASTER.faces[0]?.abilities[0];
    expect(ability).toMatchObject({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: {
          kind: 'filter',
          other: true,
          filter: {
            types: ['creature'],
            controller: 'you',
            anyOf: [{ subtypes: ['Ninja'] }, { subtypes: ['Rogue'] }],
          },
        },
        power: 1,
        toughness: 1,
      },
    });
  });

  test('each Ninja or Rogue creature you control gets +1/+1 once; the source, a Bear and an opponent’s Ninja do not', () => {
    const g = scenario({ seats: 3 })
      .define(MASTER)
      .define(NINJA)
      .define(ROGUE)
      .define(BOTH)
      .define(BEAR)
      .define(FOE)
      .seat(0)
      .library(...FILLER)
      .battlefield(MASTER.name, NINJA.name, ROGUE.name, BOTH.name, BEAR.name)
      .seat(1)
      .library(...FILLER)
      .battlefield(FOE.name)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const pt = (name: string, seat: 0 | 1) => {
      const o = g.view(seat).battlefield.find((x) => x.name === name);
      return [o?.power, o?.toughness];
    };
    expect(pt(NINJA.name, 0)).toEqual([3, 3]);
    expect(pt(ROGUE.name, 0)).toEqual([3, 3]);
    expect(pt(BOTH.name, 0)).toEqual([3, 3]);
    expect(pt(MASTER.name, 0)).toEqual([2, 2]);
    expect(pt(BEAR.name, 0)).toEqual([2, 2]);
    expect(pt(FOE.name, 1)).toEqual([2, 2]);
    g.expect.invariants();
  });
});
