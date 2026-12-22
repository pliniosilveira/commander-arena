/**
 * The web side of CR 723.2 and 723.5 (Opposition Agent: the controller of the Agent chooses the cards an opponent finds while searching): the controller's action bar and the title of
 * the picker, and what the searcher and a third seat read while they wait. A real three-seat engine state built with the scenario DSL and the SYNTHETIC cards of the engine's fixtures; no DOM.
 */
import { type ChooseCardsDecision, getView } from '@commander-arena/engine';
import { SYNTHETIC_OPPOSITION_AGENT_LIST, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { questionTitle } from '../src/ui/board/target-zone';
import { waitingText } from '../src/ui/decisions/cards-picker';
import { buildModel, type Controller } from '../src/ui/decisions/model';
import { initialUi } from '../src/ui/decisions/ui-state';

const ctl: Controller = { act: () => {}, update: () => {}, openChooser: () => {} };

/** Seat 0 has the Agent; seat 1 casts a tutor; the question is seat 0's, for seat 1. */
function controlled() {
  const b = scenario({ seats: 3 });
  for (const card of SYNTHETIC_OPPOSITION_AGENT_LIST) b.define(card);
  const g = b
    .seat(0)
    .battlefield('SYNTHETIC Opposition Agent')
    .seat(1)
    .hand('SYNTHETIC Instant Tutor')
    .battlefield('Island')
    .library('Forest', 'Grizzly Bears', 'Plains', 'Plains')
    .seat(2)
    .library('Plains', 'Plains')
    .at('precombatMain', { active: 1, turn: 3 })
    .build();
  g.act(1).cast('SYNTHETIC Instant Tutor', { pay: true });
  g.passAll();
  const pending = g.state.pending;
  if (pending?.kind !== 'chooseCards') throw new Error('expected a search choice');
  return { g, pending: pending as ChooseCardsDecision };
}

describe('the controller of the searching player', () => {
  test('the prompt says whose library is searched and that the player is controlled', () => {
    const { g, pending } = controlled();
    expect(pending.seat).toBe(0);
    expect(pending.onBehalfOf).toBe(1);
    const view = getView(g.state, 0);
    const bar = buildModel(view, pending, initialUi(pending), ctl).bar;
    expect(bar.prompt.startsWith('For Opponent 1, whom you control while they search: ')).toBe(
      true,
    );
    expect(bar.prompt).toContain('exiled');
  });

  test('the picker is titled with the library searched', () => {
    const { g, pending } = controlled();
    expect(questionTitle(pending, getView(g.state, 0))).toBe("Search Opponent 1's library");
    // Without the view (and for a search of the viewer's own library) the title is the plain one.
    expect(questionTitle(pending)).toBe('Search your library');
  });
});

describe('the others wait', () => {
  test('the searcher reads that the other player searches their library for them', () => {
    const { g } = controlled();
    expect(waitingText(getView(g.state, 1))).toBe(
      'Opponent 1 is searching your library for you (SYNTHETIC Instant Tutor).',
    );
  });

  test('a third seat reads whose library is searched, by whom', () => {
    const { g } = controlled();
    expect(waitingText(getView(g.state, 2))).toBe(
      "Opponent 1 is searching Opponent 2's library (SYNTHETIC Instant Tutor).",
    );
  });
});
