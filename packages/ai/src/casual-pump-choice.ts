/**
 * "Target creature gets +2/-2 or -2/+2 until end of turn" (CR 608.2d): the words of the two changes are the options (`purpose` 'effect') and the ability on the stack names the target. The agent
 * reads both: on an opponent's creature it takes the change that destroys it, else the one that lowers its power most; on its own creature it takes the change that does not destroy it, and
 * among those the one that raises its power most.
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { findObject, isCreature, toughnessOf } from './casual-view';

const CHANGE = /^([+-])(\d+|X)\/([+-])(\d+|X)$/;

/** A change of X is worked out only as it runs, so it counts as a large one: its sign decides. */
const term = (sign: string, amount: string) =>
  (sign === '-' ? -1 : 1) * (amount === 'X' ? 99 : Number(amount));

/** The answer to a choice between changes of power and toughness, or null when the question is another one. */
export function choosePumpChange(view: GameView, d: ChooseOptionDecision): Action | null {
  const changes = d.options.map((option) => {
    const read = CHANGE.exec(option);
    return read === null
      ? null
      : {
          option,
          power: term(read[1] ?? '', read[2] ?? ''),
          toughness: term(read[3] ?? '', read[4] ?? ''),
        };
  });
  if (changes.length === 0 || changes.some((c) => c === null)) return null;
  const target = findObject(view, d.source)?.targets.find((t) => t.kind === 'object');
  const creature = target?.kind === 'object' ? findObject(view, target.id) : undefined;
  if (creature === undefined || !isCreature(creature)) return null;
  const mine = creature.controller === view.viewer;
  const left = toughnessOf(creature) - creature.damage;
  const dies = (toughness: number) => left + toughness <= 0;
  const score = (c: { power: number; toughness: number }) =>
    mine
      ? (dies(c.toughness) ? -1000 : 0) + c.power * 10 + c.toughness
      : (dies(c.toughness) ? 1000 : 0) - c.power * 10 - c.toughness;
  let best: { option: string; value: number } | undefined;
  for (const c of changes) {
    if (c === null) continue;
    const value = score(c);
    if (best === undefined || value > best.value) best = { option: c.option, value };
  }
  return best === undefined ? null : { kind: 'chooseOption', option: best.option };
}
