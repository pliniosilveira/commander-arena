/**
 * Lowerings of group D of the Landing Party deck (U.S.S. Farragut, Bold Explorer; The Guardian of Forever; T'Pring, Never Parted; S.S. Botany Bay).
 */
import type { ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * "Put it on the bottom of your library." (U.S.S. Farragut, CR 401.3, 400.3): the engine's `moveToZone` of the card the instruction before it put onto the battlefield from the
 * controller's own hand (`moved`), to the top or the bottom of its owner's library, which is the controller's. Refused after any other instruction.
 */
const PUT_IT_YOUR_LIBRARY: Lowering<IrClause, Effects> = {
  head: 'putItYourLibrary',
  id: 'lower.put-it-your-library',
  needs: ['effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    const to = arg(clause, 'to');
    if (to?.kind !== 'zoneSpec' || to.zone !== 'library' || to.position === undefined) {
      return failure(clause);
    }
    const position = to.position;
    if (ctx.putFromHandRef === null || ctx.putFromHandRef !== ctx.searched) return failure(clause);
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'moveToZone', objects, to: 'library', position }),
      'objects',
      { moved: true },
    );
    if (!lowered.ok) return lowered;
    return lowered.value.every((e) => e.kind === 'moveToZone' && e.objects.kind === 'moved')
      ? lowered
      : failure(clause);
  },
};

/**
 * "Have the chosen creatures fight each other." (T'Pring, Never Parted, CR 701.14): the engine's `fight` of the two creatures the targets declared before it name, the first fighting the
 * second. Refused unless exactly two targets, both a creature on the battlefield, were declared.
 */
const FIGHT_CHOSEN: Lowering<IrClause, Effects> = {
  head: 'fightChosen',
  id: 'lower.fight-chosen',
  needs: ['effect:fight'],
  lower(clause, ctx) {
    const [first, second, ...more] = ctx.targets;
    if (
      first === undefined ||
      second === undefined ||
      more.length > 0 ||
      first.what.kind !== 'object' ||
      second.what.kind !== 'object'
    ) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'fight',
          fighters: { kind: 'target', id: first.id },
          against: { kind: 'target', id: second.id },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "You may exile a card from your graveyard." (S.S. Botany Bay, CR 701.13, 608.2d): the engine's `may` of `exileOwnGraveyardCard` of the controller.
 */
const MAY_EXILE_OWN_GRAVEYARD_CARD: Lowering<IrClause, Effects> = {
  head: 'mayExileOwnGraveyardCard',
  id: 'lower.may-exile-own-graveyard-card',
  needs: ['effect:may', 'effect:exileOwnGraveyardCard'],
  lower(clause) {
    return {
      ok: true,
      value: [{ kind: 'may', effect: { kind: 'exileOwnGraveyardCard', players: { kind: 'you' } } }],
      rule: clause.rule,
    };
  },
};

/**
 * "Return each creature card you own exiled with it to the battlefield." (S.S. Botany Bay, CR 607.2a, 108.3, 110.2a): the engine's `moveToZone` of the `linkedExile` cards of the kind that
 * the controller owns, to the battlefield under their owner's control. "It" must be the permanent with the ability (a trigger whose every event is about `~`).
 */
const RETURN_OWNED_LINKED_EXILE: Lowering<IrClause, Effects> = {
  head: 'returnOwnedLinkedExile',
  id: 'lower.return-owned-linked-exile',
  needs: ['effect:moveToZone'],
  lower(clause, ctx) {
    const what = operand(clause, 'objects');
    if (what?.kind !== 'noun' || what.det !== 'linkedExile' || !ctx.itIsSelf) {
      return failure(clause);
    }
    const filter = lowerFilter(what);
    if (!filter.ok) return filter;
    const { zone: _zone, controller: _controller, ...card } = filter.value as ObjectFilter;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'linkedExile', filter: { ...card, owner: { kind: 'you' } } },
          to: 'battlefield',
          controller: 'owner',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const LANDING_PARTY_D_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_IT_YOUR_LIBRARY,
  FIGHT_CHOSEN,
  MAY_EXILE_OWN_GRAVEYARD_CARD,
  RETURN_OWNED_LINKED_EXILE,
];
