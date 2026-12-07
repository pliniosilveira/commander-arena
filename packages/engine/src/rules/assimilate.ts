/**
 * "Assimilate that card" (`assimilate`): the keyword action of the Star Trek Borg cards. The reminder text of the cards is the rule (no Comprehensive Rules text this repository holds
 * names it): "To assimilate a card, put it onto the battlefield under your control with a +1/+1 counter. It's a Borg artifact creature and loses all other creature types." For a
 * permanent: "Gain control of it and put a +1/+1 counter on it. It's a Borg artifact creature and loses all other creature types."
 *
 * It is made of effects the engine already has, queued as instructions: a card is moved onto the battlefield under the controller's control with the counter (CR 110.2a, 122.6,
 * 614.1c); a permanent is gained control of for good (CR 613.1b, 611.2a) and given the counter (CR 122.1); each is then an artifact in addition to its other types (CR 613.1d, 205.1b)
 * and its creature types become Borg (CR 205.3d: the other kinds of subtype, a land's among them, stay). Both type changes are layer 4 effects with no duration (CR 611.2a), made for
 * the object as it is on the battlefield (CR 611.2c, 400.7). The object remembers what assimilated it (`GameObject.assimilatedBy`, the `assimilatedWithThis` reference: "the Borg
 * assimilated with this Saga"). `moved` names the objects assimilated afterwards.
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import { patchObject } from '../state/ops';
import type { ChosenTarget, GameState, Instruction, ResolutionContext } from '../state/types';
import { moveInstructions } from './effect-support';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

const MOVED = { kind: 'moved' } as const;

/** The effects that make an object a Borg artifact creature (the creature types become Borg; artifact is added), on the objects `moved` names. */
const BORG_TYPES: readonly Effect[] = [
  { kind: 'setTypes', objects: MOVED, types: ['artifact'], additive: true, duration: 'permanent' },
  { kind: 'setTypes', objects: MOVED, subtypes: ['Borg'], duration: 'permanent' },
];

const asEffects = (effects: readonly Effect[], moved?: readonly ObjectId[]): Instruction[] =>
  effects.map((effect) => ({
    kind: 'effect' as const,
    effect,
    ...(moved === undefined ? {} : { moved }),
  }));

export function runAssimilate(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'assimilate' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const ids = resolveObjects(state, effect.what, ctx, targets);
  const permanents = ids.filter((id) => state.objects[id]?.zone === 'battlefield');
  const cards = ids.filter((id) => {
    const zone = state.objects[id]?.zone;
    return zone === 'graveyard' || zone === 'exile' || zone === 'hand' || zone === 'library';
  });
  if (permanents.length === 0 && cards.length === 0) return { ...done(state), lastMoved: [] };
  let next = state;
  if (res.source !== null) {
    for (const id of permanents) next = patchObject(next, id, { assimilatedBy: res.source });
  }
  const front: Instruction[] = [
    // CR 613.1b, 611.2a: control changes for good; CR 122.1: the counter.
    ...(permanents.length === 0
      ? []
      : asEffects(
          [
            { kind: 'gainControl', objects: MOVED, duration: 'permanent' },
            { kind: 'addCounters', objects: MOVED, counter: '+1/+1', count: 1 },
            ...BORG_TYPES,
          ],
          permanents,
        )),
    // CR 110.2a, 122.6: put onto the battlefield under the controller's control with a +1/+1 counter; the new objects are what the type changes that follow name.
    ...moveInstructions(cards, 'battlefield', 'top', false, 'you', {
      counter: '+1/+1',
      count: 1,
    }).map(
      (i): Instruction =>
        i.kind === 'move' && res.source !== null ? { ...i, assimilatedBy: res.source } : i,
    ),
    ...(cards.length === 0 ? [] : asEffects(BORG_TYPES)),
  ];
  return { ...done(next, [], front), lastMoved: permanents };
}
