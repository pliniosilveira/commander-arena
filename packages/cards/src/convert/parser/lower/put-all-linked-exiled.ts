/**
 * Lowering of "Put all permanent cards exiled with ~ onto the battlefield, then sacrifice it." (Journey to the Lost City, CR 607.2a, 110.2a, 701.21a): a `moveToZone` onto the
 * battlefield of every permanent card in exile that the permanent exiled with its linked ability (`exiledWithSource`), then the engine's `sacrifice` of the permanent itself.
 */
import type { CardType } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

export const PUT_ALL_LINKED_EXILED_THEN_SACRIFICE: Lowering<IrClause, Effects> = {
  head: 'putAllLinkedExiledThenSacrifice',
  id: 'lower.put-all-linked-exiled-then-sacrifice',
  needs: ['effect:moveToZone', 'effect:sacrifice', 'selector:exiledWithSource'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'moveToZone',
        objects: {
          kind: 'each',
          filter: {
            zone: 'exile',
            exiledWithSource: true,
            anyOf: [
              { types: ['artifact'] },
              { types: ['creature'] },
              { types: ['enchantment'] },
              { types: ['land'] },
              { types: ['planeswalker'] },
              { types: ['battle'] },
            ],
          },
        },
        to: 'battlefield',
      },
      { kind: 'sacrifice', objects: { kind: 'this' } },
    ],
    rule: clause.rule,
  }),
};

/** "Return all cards exiled with it to the battlefield under their owners' control." (Admonition Angel, CR 607.2a, 110.2a, 603.10a) */
export const RETURN_ALL_LINKED_EXILED_TO_BATTLEFIELD: Lowering<IrClause, Effects> = {
  head: 'returnAllLinkedExiledToBattlefield',
  id: 'lower.return-all-linked-exiled-to-battlefield',
  needs: ['effect:moveToZone'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'moveToZone',
        objects: { kind: 'linkedExile' },
        to: 'battlefield',
        controller: 'owner',
      },
    ],
    rule: clause.rule,
  }),
};

/**
 * "Return each creature card exiled with ~ to the battlefield under its owner's control." (Endless Sands, CR 607.2a, 110.2a, 400.7): the `linkedExile` cards of that card type, each entering
 * under the control of its owner. A card the permanent exiled that is of another type stays in exile.
 */
export const RETURN_EACH_TYPE_LINKED_EXILED_OWNER: Lowering<IrClause, Effects> = {
  head: 'returnEachTypeLinkedExiledOwner',
  id: 'lower.return-each-type-linked-exiled-owner',
  needs: ['effect:moveToZone'],
  lower: (clause) => {
    const types = arg(clause, 'types');
    if (types?.kind !== 'typeList' || types.cardTypes === undefined) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'linkedExile',
            filter: { types: types.cardTypes as readonly CardType[] },
          },
          to: 'battlefield',
          controller: 'owner',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Return the exiled cards to the battlefield under your control." (Day of the Dragons, CR 607.2a, 110.2a, 603.10a): the `linkedExile` cards, each entering under the control of the controller of the effect. */
export const RETURN_LINKED_EXILED_UNDER_YOUR_CONTROL: Lowering<IrClause, Effects> = {
  head: 'returnLinkedExiledUnderYourControl',
  id: 'lower.return-linked-exiled-under-your-control',
  needs: ['effect:moveToZone'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'moveToZone',
        objects: { kind: 'linkedExile' },
        to: 'battlefield',
        controller: 'you',
      },
    ],
    rule: clause.rule,
  }),
};

/** "Put each permanent card exiled with it onto the battlefield under the control of that card's owner." (Trove Warden, CR 607.2a, 110.2a, 603.10a) */
export const PUT_EACH_LINKED_EXILED_PERMANENT_OWNER: Lowering<IrClause, Effects> = {
  head: 'putEachLinkedExiledPermanentOwner',
  id: 'lower.put-each-linked-exiled-permanent-owner',
  needs: ['effect:moveToZone'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'moveToZone',
        objects: {
          kind: 'linkedExile',
          filter: {
            anyOf: [
              { types: ['artifact'] },
              { types: ['creature'] },
              { types: ['enchantment'] },
              { types: ['land'] },
              { types: ['planeswalker'] },
              { types: ['battle'] },
            ],
          },
        },
        to: 'battlefield',
        controller: 'owner',
      },
    ],
    rule: clause.rule,
  }),
};

/** "Put all cards exiled with it into their owners' hands." (Expert-Level Safe, CR 607.2a, 400.3, 108.3): the `linkedExile` cards, read from last-known information once the permanent has left, to their owners' hands. */
export const PUT_ALL_LINKED_EXILED_INTO_OWNERS_HANDS: Lowering<IrClause, Effects> = {
  head: 'putAllLinkedExiledIntoOwnersHands',
  id: 'lower.put-all-linked-exiled-into-owners-hands',
  needs: ['effect:moveToZone'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'moveToZone', objects: { kind: 'linkedExile' }, to: 'hand' }],
    rule: clause.rule,
  }),
};

/**
 * "Return two cards exiled with ~ to the battlefield under their owners' control and put the rest on the bottom of their owners' libraries." (Vault 13: Dweller's Journey,
 * CR 607.2a, 110.2a, 401.4, 608.2d): the controller chooses that many of the cards the permanent exiled with its linked ability (a `choose` of cards in exile) and they enter under their
 * owners' control; the `linkedExile` cards still in exile then go to the bottom of their owners' libraries, each owner ordering theirs.
 */
export const RETURN_LINKED_EXILED_REST_BOTTOM: Lowering<IrClause, Effects> = {
  head: 'returnLinkedExiledRestBottom',
  id: 'lower.return-linked-exiled-rest-bottom',
  needs: ['effect:moveToZone', 'ability:moveOwnersArrange'],
  lower: (clause) => {
    const count = arg(clause, 'count');
    if (count?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'exile', controller: 'you' },
            count: count.value,
          },
          to: 'battlefield',
          controller: 'owner',
        },
        {
          kind: 'moveToZone',
          objects: { kind: 'linkedExile' },
          to: 'library',
          position: 'bottom',
          ownersArrange: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const PUT_ALL_LINKED_EXILED_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  RETURN_LINKED_EXILED_REST_BOTTOM,
  RETURN_LINKED_EXILED_UNDER_YOUR_CONTROL,
  PUT_ALL_LINKED_EXILED_THEN_SACRIFICE,
  RETURN_ALL_LINKED_EXILED_TO_BATTLEFIELD,
  RETURN_EACH_TYPE_LINKED_EXILED_OWNER,
  PUT_EACH_LINKED_EXILED_PERMANENT_OWNER,
  PUT_ALL_LINKED_EXILED_INTO_OWNERS_HANDS,
];
