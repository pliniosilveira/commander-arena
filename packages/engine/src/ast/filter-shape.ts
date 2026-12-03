/**
 * Small questions about the shape of an `ObjectFilter` that both the validator and the rules ask, so they cannot disagree.
 */
import type { ObjectFilter } from './types';

/**
 * Whether a filter names nothing of a permanent but who controls it ("a permanent you control", "a permanent an opponent controls") and, if it says so, that it is on the battlefield
 * (CR 109.4, 302.6; Umbra Mystic: "Auras attached to permanents you control"). Such a filter needs no view of the permanent (no layer 1, 4 or 5 effect changes who controls it besides
 * layer 2, which `controllerOf` reads), so it may name the permanent an Aura is attached to in the group of a static ability, which `derive` reads before the layers with the view of
 * each permanent alone (D-422).
 */
export function readsOnlyController(filter: ObjectFilter): boolean {
  let controller = false;
  for (const [key, value] of Object.entries(filter)) {
    if (value === undefined) continue;
    if (key === 'controller' && (value === 'you' || value === 'opponent')) controller = true;
    else if (key === 'zone' && value === 'battlefield') continue;
    else return false;
  }
  return controller;
}
