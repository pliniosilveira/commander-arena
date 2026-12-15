/**
 * "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield under its owner's control at the beginning
 * of the next end step." (Cosmic Intervention; CR 614.1a, 611.2a, 700.4, 603.7, 603.7c, 111.8): the replacement effect an effect made for the rest of the turn
 * (`TurnState.exileInsteadOfGraveyard`). `moveObject` (zones.ts) asks `turnExileReplacementFor` for every move from the battlefield to a graveyard, so destruction, lethal damage,
 * a sacrifice and state-based actions are all covered, whatever permanent it is and whenever it entered this turn; it is exiled and never dies. When several apply to one
 * permanent the first made is used and no choice is offered (CR 616.1, `docs/ROADMAP.md`).
 */
import type { ObjectId } from '../ids';
import type {
  DelayedTrigger,
  ExileInsteadOfGraveyard,
  GameObject,
  GameState,
  TriggeredAbility,
} from '../state/types';
import { matchesFilter } from './select';

/** The effect of this turn that exiles `permanent` instead of putting it into a graveyard, or null. */
export function turnExileReplacementFor(
  state: GameState,
  permanent: GameObject,
): ExileInsteadOfGraveyard | null {
  for (const e of state.turn.exileInsteadOfGraveyard ?? []) {
    // "A permanent you control" is read as it is on the battlefield, for the controller of the effect (CR 614.1a, 110.2).
    if (
      matchesFilter(
        state,
        permanent,
        { ...e.what, zone: 'battlefield' },
        { controller: e.seat, source: e.source },
      )
    ) {
      return e;
    }
  }
  return null;
}

/**
 * The delayed triggered ability the replacement creates for the card it exiled (`exiled`: the card in exile as a new object, CR 400.7): "Return it to the battlefield under its
 * owner's control at the beginning of the next end step" (CR 603.7, 603.7c). Nothing for a token, which ceased to exist in exile (CR 111.8), or when the effect returns nothing.
 */
export function returnDelayedFor(
  state: GameState,
  replacement: ExileInsteadOfGraveyard,
  exiled: ObjectId,
): readonly DelayedTrigger[] {
  const card = state.objects[exiled];
  if (replacement.returnAtNextEndStep !== true || card === undefined || card.token !== null) {
    return [];
  }
  const ability: TriggeredAbility = {
    kind: 'triggered',
    trigger: { kind: 'step', step: 'endStep', whose: 'each' },
    effect: {
      kind: 'moveToZone',
      objects: { kind: 'triggerSubject' },
      to: 'battlefield',
      controller: 'owner',
    },
  };
  return [
    {
      source: replacement.source,
      controller: replacement.seat,
      ability,
      subject: exiled,
    },
  ];
}
