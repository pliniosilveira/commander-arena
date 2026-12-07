/**
 * Lowering of Eerie Ultimatum (issue 140): "Return any number of permanent cards with different names from your graveyard to the battlefield." The engine's `moveToZone` onto the
 * battlefield of a `choose` selector over the controller's graveyard with `anyNumber`, `optional` and `differentNames` (CR 608.2d, 201.2b); the cards chosen enter together under the
 * controller's control (CR 110.2a), an Aura among them choosing what it enchants as it enters (CR 303.4f).
 */

import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

/** A permanent card (CR 110.4a): a card of any of the six permanent types. */
const PERMANENT_CARD = (
  ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'] as const
).map((t) => ({ types: [t] }));

const RETURN_ANY_NUMBER_DIFFERENT_NAMES: Lowering<IrClause, Effects> = {
  head: 'returnAnyNumberDifferentNames',
  id: 'lower.return-any-number-different-names',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:chooseDifferentNames'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: {
            zone: 'graveyard',
            controller: 'you',
            anyOf: PERMANENT_CARD,
          },
          anyNumber: true,
          optional: true,
          differentNames: true,
        },
        to: 'battlefield',
        controller: 'you',
      },
    ],
    rule: clause.rule,
  }),
};

export const EERIE_ULTIMATUM_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  RETURN_ANY_NUMBER_DIFFERENT_NAMES,
];
