// "Target creature and all other creatures with the same name as that creature get -3/-3 until end of turn." (Bile Blight, The Ruinous Powers deck): read by
// `effect.pump-namesakes` and run through applyAction with three seats. Pins: CR 201.2 (the same name), CR 608.2c (which creatures have the name is worked out as the spell
// resolves), CR 611.2c (only those creatures are affected), CR 704.5f (toughness 0 or less puts a creature into the graveyard). The spell is SYNTHETIC (named so) with the real sentence.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  'Target creature and all other creatures with the same name as that creature get -3/-3 until end of turn.';
const SPELL = parsed('SYNTHETIC Blight Same Name', 'Instant', TEXT, { manaCost: '{B}{B}' });
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';

describe('the lowering of "target creature and all other creatures with the same name ... get -3/-3"', () => {
  test('is a modifyPt of the target plus every other creature with its name', () => {
    expect(SPELL.faces[0]?.spell?.effect).toMatchObject({
      kind: 'modifyPt',
      objects: {
        kind: 'each',
        filter: { zone: 'battlefield', sameNameAs: { kind: 'target', id: 't1' } },
        plus: { kind: 'target', id: 't1' },
      },
    });
  });
});

describe('Bile Blight style spell (CR 201.2, 608.2c, 611.2c)', () => {
  test('every creature with the name, of any seat, gets -3/-3; the others are untouched', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .pool('BB')
      .battlefield(BEARS)
      .seat(1)
      .battlefield(BEARS)
      .battlefield(ANGEL)
      .seat(2)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { targets: [{ name: BEARS, seat: 1 }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { count: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.pt(ANGEL, 4, 4);
    g.expect.invariants();
  });

  test('a creature that is the only one with its name gets the change alone', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .pool('BB')
      .seat(1)
      .battlefield(ANGEL)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { targets: [{ name: ANGEL, seat: 1 }], pay: true });
    g.passAll();
    g.expect.pt(ANGEL, 1, 1);
  });
});
