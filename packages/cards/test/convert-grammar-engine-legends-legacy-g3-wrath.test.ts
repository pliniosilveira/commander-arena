// Legends' Legacy deck (issue 165), group G3: Kaya's Wrath ("Destroy all creatures. You gain life equal to the number of creatures you controlled that were destroyed this way.",
// CR 608.2c, 701.8, 119.3). The wording is that of the real card read through the grammar only; every card name starts with "SYNTHETIC".
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const wrath = parsed(
  'SYNTHETIC Parsed Kaya Wrath',
  'Sorcery',
  'Destroy all creatures. You gain life equal to the number of creatures you controlled that were destroyed this way.',
  { manaCost: '{W}{W}{B}{B}', colors: ['W', 'B'] },
);
const bear = parsed('SYNTHETIC Parsed Kaya Bear', 'Creature — Bear', 'Vigilance', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const ward = parsed('SYNTHETIC Parsed Kaya Ward', 'Creature — Golem', 'Indestructible', {
  manaCost: '{3}',
  power: '2',
  toughness: '2',
});

describe("Kaya's Wrath: life equal to the creatures you controlled that were destroyed (CR 608.2c, 701.8)", () => {
  const board = () =>
    scenario()
      .define(wrath)
      .define(bear)
      .define(ward)
      .seat(0)
      .library('Island', 'Island')
      .hand(wrath.name)
      .battlefield('Plains')
      .battlefield('Plains')
      .battlefield('Swamp')
      .battlefield('Swamp')
      .battlefield(bear.name)
      .battlefield(bear.name)
      .battlefield(ward.name)
      .seat(1)
      .library('Island', 'Island')
      .battlefield(bear.name)
      .battlefield(bear.name)
      .battlefield(bear.name)
      .at('precombatMain', { active: 0 })
      .build();

  test('counts only the caster’s own creatures that were destroyed; indestructible ones are not', () => {
    const g = board();
    g.act(0).cast(wrath.name, { pay: true });
    g.passAll();
    g.expect.life(0, 42);
    g.expect.life(1, 40);
    g.expect.zone(ward.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('as lowered it is valid, and the gain without a destroy before it is refused', () => {
    expect(validateCard(wrath)).toEqual([]);
    const face = wrath.faces[0];
    const spell = face?.spell;
    if (face === undefined || spell == null || spell.effect?.kind !== 'sequence') {
      throw new Error('expected a sequence');
    }
    const broken: CardDefinition = {
      ...wrath,
      faces: [
        {
          ...face,
          spell: {
            ...spell,
            effect: { ...spell.effect, effects: spell.effect.effects.slice(1) },
          },
        },
      ],
    };
    expect(validateCard(broken)).not.toEqual([]);
  });
});
