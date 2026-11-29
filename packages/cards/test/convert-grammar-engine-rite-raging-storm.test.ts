// Rite of the Raging Storm: "Creatures named Lightning Rager can't attack you or planeswalkers you control. At the beginning of each player's upkeep, that player creates a 5/1 red
// Elemental creature token named Lightning Rager. It has trample, haste, and "At the beginning of the end step, sacrifice this token."" Stored SYNTHETIC copy of the printed text.
// Pins: CR 201.2 (a creature is known by its name), CR 508.1a and 506.3 (a creature that can't attack a player), CR 111.4 (the token's name), CR 110.2a (the token enters under its
// creator's control), CR 603.7. Rulings: the tokens are named only Lightning Rager; with the Rite gone the tokens can attack its controller. Built for three seats.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  'Creatures named Lightning Rager can\'t attack you or planeswalkers you control.\nAt the beginning of each player\'s upkeep, that player creates a 5/1 red Elemental creature token named Lightning Rager. It has trample, haste, and "At the beginning of the end step, sacrifice this token."';
const RITE = parsed('SYNTHETIC Rite Storm', 'Enchantment', TEXT, { manaCost: '{3}{R}{R}' });
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const SMASH = parsed('SYNTHETIC Smash', 'Instant', 'Destroy target enchantment.', {
  manaCost: '{W}',
});
const FILLER = Array.from({ length: 12 }, () => 'Island');
const RAGER = 'Lightning Rager';

function board() {
  return scenario({ seats: 3 })
    .define(RITE)
    .define(BEAR)
    .seat(0)
    .battlefield(RITE.name)
    .library(...FILLER)
    .seat(1)
    .battlefield(BEAR.name, { label: 'bear' })
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
}

function settle(g: ReturnType<typeof board>) {
  for (let i = 0; i < 8 && g.state.stack.length > 0; i += 1) g.passAll();
}

describe('Rite of the Raging Storm', () => {
  test('reads as a static cantAttackYou for a name and an upkeep trigger for each player', () => {
    expect(validateCard(RITE)).toEqual([]);
    expect(RITE.faces[0]?.abilities).toMatchObject([
      { kind: 'static', static: { kind: 'cantAttackYou', creatures: { named: RAGER } } },
      { kind: 'triggered', trigger: { kind: 'upkeep', whose: 'each' } },
    ]);
  });

  test('another player upkeep: that player gets the token, with trample and haste, under their control', () => {
    const g = board();
    g.advanceTo('upkeep', { turn: 2 });
    settle(g);
    g.expect.zone(RAGER, 'battlefield', { seat: 1 });
    g.expect.noObject(RAGER, { seat: 0 });
    g.expect.derived(RAGER, { keywords: ['trample', 'haste'] });
    g.expect.pt(RAGER, 5, 1);
    g.expect.invariants();
  });

  test('the token cannot attack the Rite controller but can attack another player; other creatures can attack anyone', () => {
    const g = board();
    g.advanceTo('upkeep', { turn: 2 });
    settle(g);
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.illegal(1, { declareAttackers: [{ attacker: RAGER, target: { player: 0 } }] });
    g.expect.legal(1, { declareAttackers: [{ attacker: RAGER, target: { player: 2 } }] });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'bear', target: { player: 0 } }] });
  });

  test('the token is sacrificed at the beginning of the end step', () => {
    const g = board();
    g.advanceTo('upkeep', { turn: 2 });
    settle(g);
    g.expect.zone(RAGER, 'battlefield', { seat: 1 });
    g.advanceTo('end');
    settle(g);
    g.expect.noObject(RAGER, { zone: 'battlefield' });
  });

  test('with the Rite gone the token can attack its former controller (ruling 2015-11-04)', () => {
    const g = scenario({ seats: 3 })
      .define(RITE)
      .define(SMASH)
      .seat(0)
      .battlefield(RITE.name)
      .library(...FILLER)
      .seat(1)
      .battlefield('Plains')
      .hand(SMASH.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.advanceTo('upkeep', { turn: 2 });
    settle(g);
    g.act(1).cast(SMASH.name, { pay: true, targets: [RITE.name] });
    settle(g);
    g.expect.noObject(RITE.name, { zone: 'battlefield' });
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.legal(1, { declareAttackers: [{ attacker: RAGER, target: { player: 0 } }] });
  });

  test("the Rite controller's own upkeep makes them a token; it can attack the other players", () => {
    const g = board();
    g.advanceTo('upkeep', { turn: 4 });
    settle(g);
    g.expect.zone(RAGER, 'battlefield', { seat: 0 });
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.legal(0, { declareAttackers: [{ attacker: RAGER, target: { player: 1 } }] });
  });
});
