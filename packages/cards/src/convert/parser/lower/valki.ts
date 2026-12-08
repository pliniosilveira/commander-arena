/**
 * Lowerings of Valki, God of Lies (issue 143; CR 607.2a, 701.20a, 608.2d, 610.3, 707.2): the two instructions that exile a creature card of each opponent's revealed hand until the
 * permanent leaves, and that turn the permanent into a copy of one of the cards it exiled.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

/**
 * "Each opponent reveals their hand. For each opponent, exile a creature card they revealed this way until ~ leaves the battlefield." (CR 701.20a, 402.3, 608.2d, 610.3, 607.2a): the engine's
 * `moveToZone` to exile of a `choose` selector over the creature cards in the hand of each opponent, the hands revealed first (`fromHandOf`, `revealHand`), the cards remembered by the
 * permanent (`linked`) and returned when it leaves the battlefield (`untilSourceLeaves`).
 */
export const REVEAL_HANDS_EXILE_CREATURE_UNTIL_LEAVES: Lowering<IrClause, Effects> = {
  head: 'revealHandsExileCreatureUntilLeaves',
  id: 'lower.reveal-hands-exile-creature-until-leaves',
  needs: ['effect:moveToZone', 'ability:chooseRevealedHand', 'selector:eachOpponent'],
  lower(clause, ctx) {
    // The cards of the opponents' hands are not what a later "that card" names: they are exiled until the permanent leaves, and read as "exiled with ~".
    if (ctx.owner !== 'ability')
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    ctx.exiled = 'cards';
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'hand', types: ['creature'], controller: 'you', card: true },
            fromHandOf: { kind: 'eachOpponent' },
            revealHand: true,
          },
          to: 'exile',
          linked: true,
          untilSourceLeaves: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose a creature card exiled with ~ with mana value X. ~ becomes a copy of that card." (CR 607.2a, 608.2d, 202.3, 107.3a, 707.2, 613.2a): the engine's `opponentChoosesCard` over the
 * creature cards the permanent exiled with its linked ability that have the mana value X (`byController`, `keepChosen`: the controller chooses, and the card chosen is what `moved` names),
 * then a permanent `becomeCopy` of it.
 */
export const CHOOSE_LINKED_EXILE_BECOME_COPY: Lowering<IrClause, Effects> = {
  head: 'chooseLinkedExileBecomeCopy',
  id: 'lower.choose-linked-exile-become-copy',
  needs: ['effect:opponentChoosesCard', 'effect:becomeCopy', 'selector:moved', 'selector:this'],
  lower(clause, ctx) {
    if (ctx.owner !== 'ability')
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    // The X is the X of the ability: its cost shows it (`validateCard`).
    ctx.usesX = true;
    const effects: Effect[] = [
      {
        kind: 'opponentChoosesCard',
        objects: { kind: 'linkedExile' },
        filter: { types: ['creature'], manaValueX: true },
        byController: true,
        keepChosen: true,
      },
      {
        kind: 'becomeCopy',
        objects: { kind: 'this' },
        of: { kind: 'moved' },
        duration: 'permanent',
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const VALKI_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_HANDS_EXILE_CREATURE_UNTIL_LEAVES,
  CHOOSE_LINKED_EXILE_BECOME_COPY,
];
