// Protection applies to the creature that receives redirected damage. Pins: CR 614.9 (a redirection effect makes the damage dealt to another
// creature instead), CR 616.1 and 616.2 (after a replacement or prevention effect is applied, the effects that now apply to the event are
// considered), CR 702.16e (Protection: damage from a source with the stated quality that would be dealt to it is prevented). The creature is
// SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

/** SYNTHETIC: "Protection from red. All damage that would be dealt to you and other permanents you control is dealt to this creature instead." */
const SHELTER = singleFaceCard({
  name: 'SYNTHETIC Red Shelter 2/6',
  manaCost: ['3', 'W'],
  types: ['creature'],
  subtypes: ['Turtle'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 6,
  oracleText:
    'Protection from red\nAll damage that would be dealt to you and other permanents you control is dealt to this creature instead.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'protection', from: 'color', colors: ['R'] } },
    {
      kind: 'replacement',
      replacement: { kind: 'redirectDamage', you: true, permanents: { controller: 'you' } },
    },
  ],
});

function board() {
  return scenario()
    .define(SHELTER)
    .seat(0)
    .battlefield('Mountain')
    .hand('Lightning Bolt')
    .seat(1)
    .battlefield(SHELTER.name, 'Grizzly Bears')
    .build();
}

describe('CR 702.16e with 614.9: red damage redirected to a creature with protection from red is prevented', () => {
  test('Lightning Bolt at its controller: redirected to the creature, then prevented', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.damage(SHELTER.name, 0);
    expect(g.events.some((e) => e.kind === 'damageDealt')).toBe(false);
  });

  test('Lightning Bolt at another creature of that player: prevented as well', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.damage('Grizzly Bears', 0);
    g.expect.damage(SHELTER.name, 0);
    g.expect.zone(SHELTER.name, 'battlefield');
  });
});
