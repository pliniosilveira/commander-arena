/**
 * Lowerings of group 3 of the Maestros Massacre deck (issue 173).
 */
import type { Effect, ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/** "for each creature target player controls, create a token that's a copy of that creature" (Clone Legion; CR 707.2): the engine's `createCopies` of the group. */
const CREATE_COPIES_EACH: Lowering<IrClause, Effects> = {
  head: 'createCopiesEach',
  id: 'lower.create-copies-each',
  needs: ['effect:createCopies'],
  lower: (clause, ctx) => {
    const group = operand(clause, 'objects');
    if (group?.kind !== 'noun' || group.det !== 'each') return failure(clause);
    const objects = objectSelectorOf(group, ctx);
    if (!objects.ok) return objects;
    return {
      ok: true,
      value: [{ kind: 'createCopies', objects: objects.value }],
      rule: clause.rule,
    };
  },
};

/**
 * "return each other card exiled with ~ to its owner's graveyard" (Mimic Vat; CR 607.2a): every card the permanent remembers other than the one the instruction before it exiled
 * (`moved`). Only in an ability of a permanent, where the link exists; `linkImprintExiles` links the exile before it.
 */
const RETURN_OTHER_LINKED: Lowering<IrClause, Effects> = {
  head: 'returnOtherLinkedToGraveyard',
  id: 'lower.return-other-linked-to-graveyard',
  needs: ['effect:moveToZone', 'selector:each', 'selector:exiledWithSource', 'selector:moved'],
  lower: (clause, ctx) => {
    if (ctx.owner !== 'ability') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'each',
            filter: { zone: 'exile', exiledWithSource: true },
            except: { kind: 'moved' },
          },
          to: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "return an instant or sorcery card exiled with ~ to its owner's hand" (Ethereal Forager; CR 607.2a, 702.66a, 400.3): the player the instruction belongs to chooses one card in exile
 * of the types that the permanent exiled (with its linked ability, or its Delve ability), which goes to its owner's hand.
 */
const RETURN_TYPED_LINKED_TO_HAND: Lowering<IrClause, Effects> = {
  head: 'returnTypedLinkedToHand',
  id: 'lower.return-typed-linked-to-hand',
  needs: ['effect:moveToZone', 'selector:choose', 'selector:exiledWithSource'],
  lower: (clause, ctx) => {
    if (ctx.owner !== 'ability') return failure(clause);
    const what = operand(clause, 'objects');
    if (what?.kind !== 'noun' || what.filter.types === undefined) return failure(clause);
    const types = what.filter.types as NonNullable<ObjectFilter['types']>;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: {
              zone: 'exile',
              controller: 'you',
              exiledWithSource: true,
              // CR 205.2: "an instant or sorcery card" is a card with either type; an ObjectFilter's `types` all belong to the card, so each type is an alternative.
              ...(types.length === 1
                ? { types }
                : { anyOf: types.map((t): ObjectFilter => ({ types: [t] })) }),
            },
          },
          to: 'hand',
        },
      ],
      rule: clause.rule,
    };
  },
};

const returnsOthers = (e: Effect): boolean =>
  e.kind === 'conditional'
    ? returnsOthers(e.effect)
    : e.kind === 'moveToZone' &&
      e.objects.kind === 'each' &&
      e.objects.filter.exiledWithSource === true &&
      e.objects.except?.kind === 'moved';

/**
 * Imprint (CR 607.2a, 702.1 analogue): an `exile` before an instruction that returns "each other card exiled with ~" is the exile that links the card to the permanent, so it carries
 * `linked`. Nothing else is changed.
 */
export function linkImprintExiles(effects: readonly Effect[]): readonly Effect[] {
  if (!effects.some(returnsOthers)) return effects;
  const link = (e: Effect): Effect =>
    e.kind === 'may'
      ? { ...e, effect: link(e.effect) }
      : e.kind === 'exile' && e.linked !== true
        ? { ...e, linked: true }
        : e;
  return effects.map((e) => (returnsOthers(e) ? e : link(e)));
}

export const MAESTROS_G3_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CREATE_COPIES_EACH,
  RETURN_OTHER_LINKED,
  RETURN_TYPED_LINKED_TO_HAND,
];
