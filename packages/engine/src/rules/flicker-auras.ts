/**
 * "Exile enchanted creature and all Auras attached to it. At the beginning of the next end step, return that card to the battlefield under its owner's control. If you do, return
 * the other cards exiled this way to the battlefield under their owners' control attached to that creature." (Flickerform; CR 603.7, 603.7c, 400.7j, 303.4f, 303.4g, 303.4i, 111.8).
 * The instruction runs twice: first it exiles the permanent and its Auras together, remembering which cards are the permanent's; then, the cards being in exile, it creates the
 * one delayed ability. A token is never returned (it ceases to exist in exile, CR 111.8), so its Auras stay exiled, as do the Auras that can't enchant what came back.
 */
import type { Effect } from '../ast/types';
import type { CardId, ObjectId } from '../ids';
import type { ChosenTarget, GameState, ResolutionContext } from '../state/types';
import { derive } from './derive';
import { cardsOf } from './melded';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type Node = Extract<Effect, { kind: 'flickerWithAuras' }>;

export function runFlickerWithAuras(
  state: GameState,
  res: ResolutionContext,
  node: Node,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  return node.hostCards === undefined
    ? exileTogether(state, node, ctx, targets)
    : returnLater(state, res, node.hostCards);
}

/** CR 608.2c, 608.2h: the permanent the reference names, as it is now, and every Aura attached to it leave at once. */
function exileTogether(
  state: GameState,
  node: Node,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const host = resolveObjects(state, node.object, ctx, targets).find(
    (id) => state.objects[id]?.zone === 'battlefield',
  );
  const obj = host === undefined ? undefined : state.objects[host];
  if (host === undefined || obj === undefined) return done(state);
  const auras = state.battlefield.filter((id) => {
    const aura = state.objects[id];
    return aura?.attachedTo === host && derive(state, aura).subtypes.includes('Aura');
  });
  // CR 712.21, 730.3: a melded or merged permanent leaves as several cards, all of them "that card".
  const hostCards = cardsOf(obj);
  const ids: ObjectId[] = [host, ...auras];
  return done(
    state,
    [],
    [
      { kind: 'effect', effect: { kind: 'exile', objects: { kind: 'boundObjects', ids } } },
      { kind: 'effect', effect: { ...node, hostCards } },
    ],
  );
}

/** CR 603.7c: the delayed ability is about the cards as they are now, in exile; one that leaves it is a new object and is not found. */
function returnLater(
  state: GameState,
  res: ResolutionContext,
  hostCards: readonly CardId[],
): StepOutcome {
  const exiled = (res.lastMoved ?? []).filter((id) => {
    const obj = state.objects[id];
    return obj !== undefined && obj.zone === 'exile' && obj.token === null;
  });
  const isHost = (id: ObjectId): boolean => {
    const card = state.objects[id]?.card;
    return card !== null && card !== undefined && hostCards.includes(card);
  };
  const hosts = exiled.filter(isHost);
  // Without the card to return, "if you do" is never true.
  if (hosts.length === 0) return done(state);
  const back = (ids: readonly ObjectId[], attach: boolean): Effect => ({
    kind: 'moveToZone',
    objects: { kind: 'boundObjects', ids, zone: 'exile' },
    to: 'battlefield',
    controller: 'owner',
    ...(attach ? { attachTo: { kind: 'moved' as const } } : {}),
  });
  return done({
    ...state,
    delayedTriggers: [
      ...state.delayedTriggers,
      {
        source: res.source,
        controller: res.controller,
        ability: {
          kind: 'triggered',
          trigger: { kind: 'step', step: 'endStep', whose: 'each' },
          effect: {
            kind: 'sequence',
            effects: [
              back(hosts, false),
              {
                kind: 'conditional',
                condition: { kind: 'didPrevious' },
                effect: back(
                  exiled.filter((id) => !isHost(id)),
                  true,
                ),
              },
            ],
          },
        },
      },
    ],
  });
}
