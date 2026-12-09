// Elminster deck (issue 870): `Planeswalkers you control have "No more than one creature can attack ~ each combat."` (Tomik, Orzhov Lawmage).
// Pins: CR 508.1c (a restriction on the declaration), CR 604.1; the limit is each planeswalker its controller has, counting only the creatures attacking that planeswalker, and holds with more
// than one opponent (three seats).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LAWMAGE = parsed(
  'SYNTHETIC Walker Warden',
  'Legendary Creature — Human Advisor',
  'Planeswalkers you control have "No more than one creature can attack this planeswalker each combat."',
  { manaCost: '{1}{W}', power: '2', toughness: '1' },
);
const WALKER = parsed('SYNTHETIC Plain Walker', 'Planeswalker — Test', '+1: You gain 1 life.', {
  manaCost: '{4}',
  loyalty: '4',
});
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('an attack limit on every planeswalker of the controller', () => {
  const build = (warden: boolean) =>
    scenario({ seats: 3 })
      .define(LAWMAGE)
      .define(WALKER)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(WALKER.name, { label: 'mine' })
      .battlefield(WALKER.name, { label: 'mine2' })
      .battlefield(...(warden ? [LAWMAGE.name] : []))
      .seat(2)
      .library(...LIBRARY)
      .battlefield(WALKER.name, { label: 'theirs' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('two attackers on one limited planeswalker are refused, one on each is accepted', () => {
    const g = build(true);
    g.advanceTo('declareAttackers', { attack: false });
    expect(
      g.act(0).try.declareAttackers([
        { attacker: 'a', target: 'mine' },
        { attacker: 'b', target: 'mine' },
      ]).ok,
    ).toBe(false);
    expect(
      g.act(0).try.declareAttackers([
        { attacker: 'a', target: 'mine' },
        { attacker: 'b', target: 'mine2' },
      ]).ok,
    ).toBe(true);
  });

  test('a planeswalker of a player without the creature is not limited', () => {
    const g = build(true);
    g.advanceTo('declareAttackers', { attack: false });
    expect(
      g.act(0).try.declareAttackers([
        { attacker: 'a', target: 'theirs' },
        { attacker: 'b', target: 'theirs' },
      ]).ok,
    ).toBe(true);
  });

  test('without the creature nothing is limited', () => {
    const g = build(false);
    g.advanceTo('declareAttackers', { attack: false });
    expect(
      g.act(0).try.declareAttackers([
        { attacker: 'a', target: 'mine' },
        { attacker: 'b', target: 'mine' },
      ]).ok,
    ).toBe(true);
  });
});
