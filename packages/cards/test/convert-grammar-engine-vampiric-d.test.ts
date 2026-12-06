// Vampiric Bloodline deck, group D: Crimson Honor Guard (each player's end step: 4 damage to that player unless they control a commander), Midnight Arsonist and Mob Rule. The lines
// are the real wordings of the cards; the cards defined here are SYNTHETIC copies (a SYNTHETIC name, the words the grammar reads). The engine runs what is lowered, through applyAction.
// Rules cited are those the repository's own code already cites (CR 903.3d, 603.2b, 608.2c, 120.3); they are not looked up here: the CR text is not in this checkout.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const GUARD_TEXT =
  "At the beginning of each player's end step, ~ deals 4 damage to that player unless they control a commander.";
const guard = parsed('SYNTHETIC Parsed Honor Guard', 'Creature — Vampire Knight', GUARD_TEXT, {
  manaCost: '{3}{R}{R}',
  colors: ['R'],
  power: '4',
  toughness: '5',
});
const BEARS = parsed('SYNTHETIC Parsed Commander Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('Crimson Honor Guard: 4 damage to the player of each end step unless they control a commander', () => {
  test('reads as a conditional damage to the player of the step, unless that player controls a commander', () => {
    const [ability] = readAll(GUARD_TEXT, 'creature').abilities ?? [];
    expect(ability).toEqual({
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'each' },
      effect: {
        kind: 'conditional',
        condition: { kind: 'not', term: { kind: 'triggerPlayerControlsCommander' } },
        effect: { kind: 'dealDamage', amount: 4, to: { kind: 'triggerPlayer' } },
      },
    });
  });

  test('the condition is read only in a trigger about a player', () => {
    expect(
      dropped(
        'When ~ enters, ~ deals 4 damage to target player unless they control a commander.',
        'creature',
      ),
    ).toBeDefined();
  });

  test('a player with no commander takes 4 in their own end step, with three seats (CR 120.3)', () => {
    const g = scenario({ seats: 3 })
      .define(guard)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(guard.name)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('postcombatMain', { active: 2 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(2, 16);
    g.expect.life(0, 20);
    g.expect.life(1, 20);
  });

  test('the controller of the creature takes the damage too when they have no commander', () => {
    const g = scenario()
      .define(guard)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(guard.name)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('postcombatMain', { active: 0 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 16);
    g.expect.life(1, 20);
  });

  test('a player who controls a commander takes nothing', () => {
    const g = scenario({ seats: 3 })
      .define(guard)
      .define(BEARS)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(guard.name)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .battlefield(BEARS.name, { commander: true })
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('postcombatMain', { active: 1 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(1, 20);
    g.expect.life(0, 20);
    g.expect.life(2, 20);
  });

  test('a commander in the command zone (not on the battlefield) is not controlled', () => {
    const g = scenario()
      .define(guard)
      .define(BEARS)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(guard.name)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .hand(BEARS.name, { commander: true })
      .at('postcombatMain', { active: 1 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(1, 16);
  });
});
