// Landing Party deck, group C: Lieutenant Hikaru Sulu, read from the golden corpus through the grammar with no override and played with the scenario DSL.
// The text calls the card "Lieutenant Sulu" (the rank and the family name of "Lieutenant Hikaru Sulu") and "he".
// Pins: CR 603.2 (the trigger on "becomes tapped": attacking taps it), CR 701.44a (Explore: a land goes to the hand, otherwise a +1/+1 counter), CR 509.1b (target creature can't be blocked).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { selfNames } from '../src/convert/parser/normalize';
import { real } from './agatha-helpers';

const SULU = real('Lieutenant Hikaru Sulu');
const BEARS = 'Grizzly Bears';

const build = (...library: string[]) =>
  scenario({ seats: 3 })
    .define(SULU)
    .seat(0)
    .library(...library)
    .battlefield(SULU.name)
    .battlefield('Island', { count: 3 })
    .seat(1)
    .battlefield(BEARS, { label: 'bear' })
    .seat(2)
    .library('Plains', { count: 3 })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('Lieutenant Hikaru Sulu', () => {
  test('the short name is the rank and the family name', () => {
    expect(selfNames({ name: SULU.name, legendary: true, creature: true })).toContain(
      'Lieutenant Sulu',
    );
  });

  test('attacking taps him: he explores and a land revealed goes to the hand', () => {
    const g = build('Forest', 'Plains', 'Plains');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SULU.name, { player: 1 });
    g.passAll();
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.counters(SULU.name, {});
  });

  test('a nonland card revealed gives him a +1/+1 counter', () => {
    const g = build(BEARS, 'Plains', 'Plains');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SULU.name, { player: 1 });
    g.passAll();
    g.expect.counters(SULU.name, { '+1/+1': 1 });
  });

  test('{2}{U}: a target creature can not be blocked this turn', () => {
    const g = build('Forest', 'Plains');
    g.act(0).activate(SULU.name, { ability: 1, targets: [SULU.name], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SULU.name, { player: 1 });
    g.passAll();
    g.expect.combat({ unblocked: [SULU.name] });
  });
});
