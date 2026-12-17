// Enlightened Confidant (issue 1052, the "flying unicorn" deck), read from its real Oracle text and run by the engine at three seats.
// Pins: CR 603.4 (the trigger checks "if you gained life this turn" when the end step begins and again as it resolves), CR 701.25a (Surveil: the card looked at goes into the
// graveyard or back on top), CR 608.2c (the second sentence asks about the card the surveil put into the graveyard; with none, nothing happens), CR 202.3 (Mana Value) against
// the life gained this turn, counted as the ability resolves.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const CONFIDANT = real('Enlightened Confidant');
const FILLER = Array.from({ length: 10 }, () => 'Island');

/**
 * Seat 0 has the Confidant (2/1 lifelink) and `top` on top of its library. With `attack`, the Confidant hits seat 1 (seat 0 gains 2 life); then the game goes to seat 0's end step,
 * where the trigger resolves and the surveil asks seat 0.
 */
function endStep(top: string, attack: boolean): ScenarioGame {
  const b = scenario({ seats: 3 }).define(CONFIDANT);
  b.seat(0).library(top, ...FILLER);
  b.seat(1).library(...FILLER);
  b.seat(2).library(...FILLER);
  b.seat(0).battlefield(CONFIDANT.name);
  const g = b.at('precombatMain', { active: 0, turn: 4 }).build();
  if (attack) {
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: CONFIDANT.name, target: { player: 1 } }]);
  }
  g.advanceTo('end');
  g.passAll();
  return g;
}

describe('Enlightened Confidant', () => {
  test('after gaining 2 life, a card of mana value 2 put into the graveyard by the surveil goes to your hand', () => {
    const g = endStep('Grizzly Bears', true);
    g.expect.life(0, 42);
    g.expect.pending('arrangeCards', 0);
    g.act(0).arrange({ top: [], other: ['Grizzly Bears'] });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('a card of greater mana value than the life gained stays in the graveyard', () => {
    const g = endStep('Serra Angel', true);
    g.expect.pending('arrangeCards', 0);
    g.act(0).arrange({ top: [], other: ['Serra Angel'] });
    g.expect.zone('Serra Angel', 'graveyard', { seat: 0, count: 1 });
    g.expect.zone('Serra Angel', 'hand', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test('a card kept on top of the library stays there', () => {
    const g = endStep('Grizzly Bears', true);
    g.act(0).arrange({ top: ['Grizzly Bears'] });
    g.expect.zone('Grizzly Bears', 'library', { seat: 0, count: 1 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0, count: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test('without life gained this turn, the ability does not trigger', () => {
    const g = endStep('Grizzly Bears', false);
    g.expect.life(0, 40);
    g.expect.zone('Grizzly Bears', 'library', { seat: 0, count: 1 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0, count: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0, count: 0 });
  });
});
