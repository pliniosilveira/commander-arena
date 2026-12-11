/**
 * The web side of CR 800.4g (a choice of a player who has left the game is made by another player the controller chooses): the controller's question, the words of its options,
 * the action bar of the player who makes the choice for the one who left, and the log line of the controller's answer. A real four-seat engine state built with the scenario DSL
 * and the SYNTHETIC card of the engine's fixtures; no DOM.
 */
import {
  type ChooseOptionDecision,
  type GameEvent,
  type GameState,
  getView,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { optionText, purposeNoun } from '../src/game/chosen';
import { describeEvent } from '../src/game/describe';
import { buildModel, type Controller } from '../src/ui/decisions/model';
import { optionPrompt } from '../src/ui/decisions/option-picker';
import { initialUi } from '../src/ui/decisions/ui-state';

const READING = 'SYNTHETIC Pile Reading';

/** Seat 0 resolved the card and chose seat 1 to separate; seat 1 has conceded, so seat 0 is asked who separates instead. */
function standInAsked() {
  const b = scenario({ seats: 4 }).seat(0).hand(READING).pool('UUUUUU');
  for (const name of ['Grizzly Bears', 'Giant Spider', 'Serra Angel', 'Plains', 'Plains']) {
    b.library(name);
  }
  for (let seat = 1; seat < 4; seat += 1) b.seat(seat).library('Plains', 'Plains', 'Plains');
  const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
  g.act(0).cast(READING, { pay: true });
  g.passAll();
  g.act(0).chooseOption('seat:1');
  g.act(1).concede();
  return g;
}

const ctl: Controller = { act: () => {}, update: () => {}, openChooser: () => {} };

describe('the controller’s question (CR 800.4g)', () => {
  test('the prompt names the player who left and the spell; the options are players', () => {
    const g = standInAsked();
    const d = g.state.pending as ChooseOptionDecision;
    expect(d.purpose).toBe('standIn');
    expect(optionPrompt(d)).toBe(
      `Player 2 left the game before making a choice for ${READING}. Choose the player who makes it instead.`,
    );
    expect(d.options.map((o) => optionText('standIn', o))).toEqual(['player 3', 'player 4']);
    expect(purposeNoun('standIn')).toBe('player to make the choice');
  });

  test('the log line of the answer says who makes whose choice', () => {
    const g = standInAsked();
    const mark = g.events.length;
    g.act(0).chooseOption('seat:3');
    const event = g
      .eventsSince(mark)
      .find((e): e is Extract<GameEvent, { kind: 'standInChosen' }> => e.kind === 'standInChosen');
    if (event === undefined) throw new Error('no standInChosen event');
    const state: GameState = g.state;
    expect(describeEvent(event, state, state, 3)?.text).toBe(
      `Opponent 1 chooses you to make the choice of Opponent 2, who left the game (${READING}).`,
    );
  });
});

describe('the player who makes the choice for the one who left', () => {
  test('the action bar says for whom the choice is made', () => {
    const g = standInAsked();
    g.act(0).chooseOption('seat:3');
    const pending = g.state.pending;
    if (pending === null) throw new Error('nothing pending');
    expect(pending.seat).toBe(3);
    const view = getView(g.state, 3);
    const bar = buildModel(view, pending, initialUi(pending), ctl).bar;
    expect(bar.prompt.startsWith('For Opponent 2, who left the game: ')).toBe(true);
  });
});
