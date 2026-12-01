// The casting rule of the opponents in the play-outs that rank the HeuristicAgent's abilities
// (`heuristic-their-casts.ts`): in its own main phase a seat plays a land, then casts a wipe when it is behind,
// removal at the best creature of another seat, else a creature, the most expensive first; anything the card's
// traits do not name, or a card the engine does not support in full, stays in the hand. Real engine states from
// the scenario DSL; SYNTHETIC cards are marked as such.
import { type Action, type CardDefinition, fixtureCard, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { findObject } from '../src/casual-view';
import { theirCasts } from '../src/heuristic-their-casts';
import { DEFAULT_WEIGHTS } from '../src/weights';

const WRATH = 'SYNTHETIC Wrath'; // sorcery 2WW: "Destroy all creatures."
const V5 = 'SYNTHETIC Vanilla 5/5';
const LIBRARY = { count: 5 } as const;

/** Murder as a card the engine does not support in full: SYNTHETIC. */
const FLAGGED_MURDER = ((murder: CardDefinition): CardDefinition => ({
  ...murder,
  name: 'SYNTHETIC Flagged Murder',
  faces: murder.faces.map((f) => ({ ...f, name: 'SYNTHETIC Flagged Murder' })),
  support: 'unsupported',
}))(fixtureCard('Murder'));

/**
 * Seat 1 holds priority in its own `step` with `hand`, `theirs` and lands that pay for all of it; seat 0 has
 * `mine`. The answer of the rule, and the name of the card it casts.
 */
function answer(
  hand: string[],
  mine: string[],
  theirs: string[] = [],
  opts: {
    step?: 'precombatMain' | 'postcombatMain' | 'beginningOfCombat';
    defs?: CardDefinition[];
  } = {},
): { action: Action | null; name: string | undefined } {
  let b = scenario();
  for (const d of opts.defs ?? []) b = b.define(d);
  b = b.seat(0).library('Island', LIBRARY);
  if (mine.length > 0) b = b.battlefield(...mine);
  b = b
    .seat(1)
    .hand(...hand)
    .battlefield('Swamp', { count: 4 });
  b = b.battlefield('Plains', { count: 4 }).battlefield('Forest', { count: 2 });
  if (theirs.length > 0) b = b.battlefield(...theirs);
  const g = b
    .library('Island', LIBRARY)
    .at(opts.step ?? 'precombatMain', { active: 1 })
    .build();
  const state = g.state;
  const d = state.pending;
  if (d === null || d.seat !== 1) throw new Error('seat 1 should hold priority');
  const action = theirCasts(DEFAULT_WEIGHTS)(state, d, () => getView(state, 1));
  const view = getView(state, 1);
  const name =
    action !== null && (action.kind === 'castSpell' || action.kind === 'playLand')
      ? findObject(view, action.object)?.name
      : undefined;
  return { action, name };
}

describe('what the opponent casts in its main phase', () => {
  test('a land first, in the precombat main phase', () => {
    expect(answer(['Swamp', 'Murder'], ['Grizzly Bears']).name).toBe('Swamp');
  });

  test('removal at a creature of the agent before a creature of its own', () => {
    expect(answer(['Grizzly Bears', 'Murder'], [V5]).name).toBe('Murder');
  });

  test('no removal without a creature to aim at: the creature', () => {
    expect(answer(['Grizzly Bears', 'Murder'], []).name).toBe('Grizzly Bears');
  });

  test('a wipe when it is behind on the board, before removal', () => {
    expect(answer(['Murder', WRATH], [V5, 'Grizzly Bears']).name).toBe(WRATH);
  });

  test('no wipe when it is ahead on the board', () => {
    expect(answer([WRATH], ['Grizzly Bears'], [V5]).action).toBeNull();
  });

  test('a card the engine does not support in full is not cast', () => {
    expect(answer([FLAGGED_MURDER.name], [V5], [], { defs: [FLAGGED_MURDER] }).action).toBeNull();
  });

  test('nothing outside its main phases', () => {
    expect(answer(['Murder'], [V5], [], { step: 'beginningOfCombat' }).action).toBeNull();
  });
});
