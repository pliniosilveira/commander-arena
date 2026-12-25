/**
 * Champion (CR 702.72a; Wren's Run Packmaster): "When this creature enters, sacrifice it unless you exile another [object] you control". The agent gives up the permanent it values
 * least, and casts the creature only with something to champion. The question (a `choosePermanent` of purpose `effect`) does not name the keyword, so it is read from the text of the
 * ability on the stack, which is the source's.
 */
import type {
  Action,
  ChoosePermanentDecision,
  GameView,
  ObjectView,
} from '@commander-arena/engine';
import { permanentValue } from './casual-permanents';
import { findObject } from './casual-view';

const CHAMPION = /(?:^|\n)champion an? (creature|\w+(?: or \w+)?)/i;

/** The answer to the champion question, or null when the question is not one. */
export function chooseChampion(view: GameView, d: ChoosePermanentDecision): Action | null {
  const ability = view.stack.find((o) => o.id === d.source);
  if (ability === undefined || !CHAMPION.test(ability.oracleText)) return null;
  const champion =
    ability.abilitySource === undefined ? undefined : findObject(view, ability.abilitySource);
  const [least] = d.legal
    .flatMap((id) => {
      const o = findObject(view, id);
      return o === undefined ? [] : [{ id, value: permanentValue(view, o) }];
    })
    .sort((a, b) => a.value - b.value);
  // A creature that has left already is not kept by exiling anything.
  const keep =
    least !== undefined && champion !== undefined && least.value <= permanentValue(view, champion);
  return { kind: 'choosePermanents', objects: keep ? [least.id] : [] };
}

/** False for a creature with champion when no permanent of the agent can be championed. */
export function championWorthCasting(view: GameView, spell: ObjectView): boolean {
  const named = CHAMPION.exec(spell.oracleText)?.[1];
  if (named === undefined) return true;
  const kinds = named.split(' or ');
  return view.battlefield.some(
    (o) =>
      o.controller === view.viewer &&
      (kinds[0] === 'creature'
        ? o.types.includes('creature')
        : kinds.some((k) => o.subtypes.includes(k))),
  );
}
