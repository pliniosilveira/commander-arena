// "Choose target creature you control. Destroy all creatures with power less than that creature's power." (Mandate of Abaddon, The Ruinous Powers deck): read by
// `noun.all-with-power-below-chosen` and run through applyAction with three seats. Pins: CR 208.1 (power as it is now), CR 608.2c (which creatures are destroyed is worked out as the
// spell resolves), CR 608.2b (a spell whose only target is illegal does not resolve), CR 701.8 (destroy). The spell is SYNTHETIC (named so) with the real Oracle sentences.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  "Choose target creature you control. Destroy all creatures with power less than that creature's power.";
const SPELL = parsed('SYNTHETIC Mandate Below', 'Sorcery', TEXT, { manaCost: '{3}{B}{B}' });
const GOBLIN = 'Raging Goblin'; // 1/1
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4

describe('the lowering of "destroy all creatures with power less than that creature\'s power"', () => {
  test('targets one creature you control and destroys the creatures under its power', () => {
    expect(SPELL.faces[0]?.spell?.targets?.[0]?.what).toMatchObject({
      kind: 'object',
      filter: { types: ['creature'], controller: 'you' },
    });
    expect(SPELL.faces[0]?.spell?.effect).toEqual({
      kind: 'destroy',
      objects: {
        kind: 'each',
        filter: {
          zone: 'battlefield',
          types: ['creature'],
          powerLessThan: { kind: 'target', id: 't1' },
        },
      },
    });
  });
});

function board() {
  return scenario({ seats: 3 })
    .define(SPELL)
    .seat(0)
    .hand(SPELL.name)
    .pool('BBBBB')
    .battlefield(BEARS)
    .battlefield(GOBLIN)
    .seat(1)
    .battlefield(ANGEL)
    .battlefield(BEARS)
    .battlefield(GOBLIN)
    .seat(2)
    .battlefield(GOBLIN)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('Mandate of Abaddon style spell (CR 208.1, 608.2c, 701.8)', () => {
  test('choosing a 2/2 destroys every 1-power creature of every seat; equal power and more stay', () => {
    const g = board();
    g.act(0).cast(SPELL.name, { targets: [{ name: BEARS, seat: 0 }], pay: true });
    g.passAll();
    g.expect.zone(GOBLIN, 'battlefield', { count: 0 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 0 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 1 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('choosing the weakest creature destroys nothing (a creature is not below itself)', () => {
    const g = board();
    g.act(0).cast(SPELL.name, { targets: [{ name: GOBLIN, seat: 0 }], pay: true });
    g.passAll();
    g.expect.zone(GOBLIN, 'battlefield', { count: 3 });
  });
});
