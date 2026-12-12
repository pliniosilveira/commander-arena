/**
 * "Creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, first strike, double strike, landwalk, protection, trample, and
 * vigilance." (Concerted Effort, CR 702.9, 702.14, 702.16, 611.2a, 611.2c, 613.1f): the `shareKeywords` effect. The creatures the selector names as the effect resolves are fixed then
 * (CR 611.2c); each instance of a listed keyword that one of them has is given, until end of turn, to all of them. Landwalks of different land types are different abilities (CR 702.14e)
 * and so are protections from different qualities (CR 702.16), so each is shared on its own.
 */
import type { Effect, Keyword } from '../ast/types';
import type { GameEvent } from '../state/events';
import type { ChosenTarget, GameState } from '../state/types';
import { runContinuous } from './continuous';
import { derive } from './derive';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type ShareKeywords = Extract<Effect, { kind: 'shareKeywords' }>;

/** A protection that depends on a choice or a player of the permanent that has it: given to another permanent it would mean something else, so it is not shared. */
function isPersonal(keyword: Keyword): boolean {
  if (keyword.kind !== 'protection') return false;
  return (
    keyword.from === 'chosenColor' ||
    keyword.from === 'chosenCardType' ||
    keyword.from === 'chosenCreatureType' ||
    keyword.from === 'chosenPlayer' ||
    keyword.from === 'colorsNotInCommanderIdentity'
  );
}

export function runShareKeywords(
  state: GameState,
  effect: ShareKeywords,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const affected = resolveObjects(state, effect.objects, ctx, targets).filter(
    (id) => state.objects[id]?.zone === 'battlefield',
  );
  // Every instance is read before any is given, so what is shared does not depend on the order of the keywords.
  const found = new Map<string, Keyword>();
  for (const id of affected) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind !== 'keyword') continue;
      if (!effect.keywords.includes(ability.keyword.kind) || isPersonal(ability.keyword)) continue;
      found.set(JSON.stringify(ability.keyword), ability.keyword);
    }
  }
  let next = state;
  const events: GameEvent[] = [];
  for (const keyword of found.values()) {
    const outcome = runContinuous(
      next,
      { kind: 'grantKeyword', objects: effect.objects, keyword, duration: 'untilEndOfTurn' },
      ctx,
      targets,
    );
    next = outcome.state;
    events.push(...outcome.events);
  }
  return done(next, events);
}
