/**
 * The permanent to gain control of (Expropriate, CR 613.1b, `ChoosePermanentDecision.gainsControl`): the most valuable one the agent does not control already.
 */
import type { Action, GameView, PendingDecision } from '@commander-arena/engine';
import { permanentValue } from './casual-permanents';
import { findObject } from './casual-view';

type Taken = Extract<PendingDecision, { kind: 'choosePermanent' }>;

export function chooseTaken(view: GameView, d: Taken): Action | null {
  if (d.gainsControl !== true) return null;
  const ranked = d.legal
    .map((id, index) => {
      const o = findObject(view, id);
      const worth = o === undefined || o.controller === view.viewer ? -1 : permanentValue(view, o);
      return { id, index, worth };
    })
    .sort((a, b) => b.worth - a.worth || a.index - b.index);
  const chosen = ranked.slice(0, d.max).map((r) => r.id);
  return { kind: 'choosePermanents', objects: d.legal.filter((id) => chosen.includes(id)) };
}
