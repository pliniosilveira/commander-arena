/**
 * Lowering of Tibalt's Trickery (CR 701.17a, 701.13, 608.2g, 608.2h, 118.9, 401.4): the engine's `chooseNumber` at random, the `mill` of that many by the controller of the spell
 * the sentence before countered (as it last was), the `exileUntilFound` of a nonland card with another name than that spell, the `castFree` that controller may make of it, and the
 * cards still exiled (a card cast is a new object on the stack) put on the bottom of their library in a random order.
 */
import type { Effect, ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { objectRefOf, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

const RANDOM_NUMBER_MILL_EXILE_CAST: Lowering<IrClause, Effects> = {
  head: 'randomNumberMillExileCast',
  id: 'lower.random-number-mill-exile-cast',
  needs: [
    'effect:chooseNumber',
    'effect:mill',
    'effect:exileUntilFound',
    'effect:castFree',
    'effect:moveToZone',
    'selector:moved',
    'selector:controllerOf',
  ],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    const spell = operand(clause, 'spell');
    if (player?.kind !== 'noun' || spell?.kind !== 'noun') return failure(clause);
    const who = playerSelectorOf(player, ctx);
    if (!who.ok) return who;
    const of = objectRefOf(spell, ctx);
    if (!of.ok) return of;
    // Only the spell this spell targets: a pronoun that names anything else is not this wording.
    if (of.value.kind !== 'target') return failure(clause);
    const filter: ObjectFilter = { notTypes: ['land'], differentNameFrom: of.value };
    const effects: Effect[] = [
      { kind: 'chooseNumber', min: 1, max: 3, atRandom: true },
      { kind: 'mill', player: who.value, count: { kind: 'chosenNumber' } },
      { kind: 'exileUntilFound', players: who.value, filter },
      { kind: 'castFree', objects: { kind: 'moved' }, filter, player: who.value },
      {
        kind: 'moveToZone',
        objects: { kind: 'moved' },
        to: 'library',
        position: 'bottom',
        random: true,
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const RANDOM_NUMBER_MILL_CAST_LOWERINGS = [RANDOM_NUMBER_MILL_EXILE_CAST];
