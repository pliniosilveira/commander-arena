import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "Whenever ~ attacks and isn't blocked, you may [do something]. If you do, ~ assigns no combat damage this turn." (Ophidian, Laccolith Whelp, Farrel's Zealot, Floral Spuzzem and the like; CR 510.1a, 510.1b,
// 603.2, 608.2c): the creature trades its combat damage for the optional effect; it still attacks and stays unblocked, it just assigns no combat damage this turn.
describe('reads the wordings', () => {
  it.each([
    'Whenever ~ attacks and isn’t blocked, you may draw a card. If you do, ~ assigns no combat damage this turn.',
    'Whenever ~ attacks and isn’t blocked, you may have it deal 3 damage to target creature. If you do, ~ assigns no combat damage this turn.',
    'Whenever ~ becomes blocked, you may have it deal damage equal to its power to target creature. If you do, ~ assigns no combat damage this turn.',
    'Whenever ~ attacks and isn’t blocked, you may destroy target artifact defending player controls. If you do, ~ assigns no combat damage this turn.',
    'Whenever ~ attacks and isn’t blocked, you may gain control of target artifact defending player controls. If you do, ~ assigns no combat damage this turn.',
  ])('%s', (text) => {
    const card = parsed('SYNTHETIC Reader', 'Creature — Snake', text, {
      manaCost: '{2}{U}',
      power: '3',
      toughness: '3',
    });
    expect(JSON.stringify(card)).toContain('"assignsNoCombatDamage"');
  });
});

const OPHIDIAN = parsed(
  'SYNTHETIC Ophidian',
  'Creature — Snake',
  'Whenever ~ attacks and isn’t blocked, you may draw a card. If you do, ~ assigns no combat damage this turn.',
  { manaCost: '{2}{U}', power: '3', toughness: '3' },
);

const game = () =>
  scenario()
    .define(OPHIDIAN)
    .seat(0)
    .battlefield(OPHIDIAN.name)
    .library('Island', 'Island', 'Island')
    .seat(1)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('runs it', () => {
  it('draws a card and deals no combat damage when the player accepts', () => {
    const g = game();
    g.advanceTo('declareAttackers');
    g.act(0).attack(OPHIDIAN.name, { player: 1 });
    g.advanceTo('declareBlockers');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  it('deals its combat damage when the player declines', () => {
    const g = game();
    g.advanceTo('declareAttackers');
    g.act(0).attack(OPHIDIAN.name, { player: 1 });
    g.advanceTo('declareBlockers');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.advanceTo('endOfCombat');
    g.expect.life(1, 37);
    g.expect.zone('Island', 'hand', { seat: 0, count: 0 });
    g.expect.invariants();
  });
});

const SPUZZEM = parsed(
  'SYNTHETIC Spuzzem',
  'Creature — Fungus',
  'Whenever ~ attacks and isn’t blocked, you may destroy target artifact defending player controls. If you do, ~ assigns no combat damage this turn.',
  { manaCost: '{3}{G}', power: '3', toughness: '3' },
);
const PIRATE = parsed(
  'SYNTHETIC Pirate',
  'Creature — Pirate',
  'Whenever ~ attacks and isn’t blocked, you may gain control of target artifact defending player controls. If you do, ~ assigns no combat damage this turn.',
  { manaCost: '{3}{U}', power: '3', toughness: '3' },
);
const WHELP = parsed(
  'SYNTHETIC Whelp',
  'Creature — Dragon',
  'Whenever ~ becomes blocked, you may have it deal damage equal to its power to target creature. If you do, ~ assigns no combat damage this turn.',
  { manaCost: '{R}', power: '2', toughness: '2' },
);

describe('the other offers', () => {
  it('destroys the artifact and deals no combat damage', () => {
    const g = scenario()
      .define(SPUZZEM)
      .seat(0)
      .battlefield(SPUZZEM.name)
      .seat(1)
      .battlefield('Sol Ring')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(SPUZZEM.name, { player: 1 });
    g.advanceTo('declareBlockers');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.advanceTo('endOfCombat');
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  it('takes the artifact (the defending player is known under an "isn’t blocked" trigger)', () => {
    const g = scenario()
      .define(PIRATE)
      .seat(0)
      .battlefield(PIRATE.name)
      .seat(1)
      .battlefield('Sol Ring')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(PIRATE.name, { player: 1 });
    g.advanceTo('declareBlockers');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.advanceTo('endOfCombat');
    g.expect.zone('Sol Ring', 'battlefield', { seat: 0 });
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  it('a blocked creature deals its damage to the target and assigns none to its blocker', () => {
    const g = scenario()
      .define(WHELP)
      .seat(0)
      .battlefield(WHELP.name)
      .battlefield('Grizzly Bears', { label: 'ours' })
      .seat(1)
      .battlefield('Grizzly Bears', { label: 'wall' })
      .battlefield('Grizzly Bears', { label: 'victim' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(WHELP.name, { player: 1 });
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'wall', attacker: WHELP.name }]);
    g.passAll();
    g.act(0).chooseTargets('victim');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.advanceTo('endOfCombat');
    // The Whelp dealt 2 to the other Bears (it dies) and assigned nothing to the blocking Bears (it lives).
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1, count: 1 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1, count: 1 });
    g.expect.invariants();
  });
});
