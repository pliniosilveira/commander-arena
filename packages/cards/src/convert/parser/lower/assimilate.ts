/**
 * Lowering of the keyword action assimilate (We Are The Borg deck, issue 80). The reminder text of the cards is the rule: "To assimilate a card, put it onto the battlefield under your
 * control with a +1/+1 counter. It's a Borg artifact creature and loses all other creature types." The engine's `assimilate` (`rules/assimilate.ts`).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

const CREATURE = { types: ['creature'] } as const;

/** "For each opponent, assimilate up to one target creature card from that player's graveyard that was put there from the battlefield this turn." */
export const ASSIMILATE: Lowering<IrClause, Effects> = {
  head: 'assimilate',
  id: 'lower.assimilate',
  needs: ['effect:assimilate', 'selector:target'],
  lower: (clause, ctx) => eachObject(clause, ctx, (what): Effect => ({ kind: 'assimilate', what })),
};

/** Gift of Perfection: each opponent reveals until a creature card; the controller assimilates one of those cards; the rest of the cards revealed go on the bottom in a random order. */
export const REVEAL_UNTIL_ASSIMILATE: Lowering<IrClause, Effects> = {
  head: 'revealUntilAssimilate',
  id: 'lower.reveal-until-assimilate',
  needs: [
    'effect:revealUntil',
    'effect:opponentChoosesCard',
    'effect:assimilate',
    'effect:bottomRevealed',
    'selector:moved',
  ],
  lower(clause) {
    const effects: Effect[] = [
      {
        kind: 'revealUntil',
        from: { kind: 'eachOpponent' },
        perPlayer: true,
        filter: CREATURE,
        put: 'none',
        rest: 'stay',
      },
      {
        kind: 'opponentChoosesCard',
        objects: { kind: 'moved' },
        filter: CREATURE,
        byController: true,
        keepChosen: true,
        zone: 'library',
      },
      { kind: 'assimilate', what: { kind: 'moved' } },
      { kind: 'bottomRevealed' },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/** The Borg Queen: the target opponent exiles until a creature card; the controller assimilates it; the cards exiled before it go on the bottom in a random order. */
export const EXILE_UNTIL_ASSIMILATE: Lowering<IrClause, Effects> = {
  head: 'exileUntilAssimilate',
  id: 'lower.exile-until-assimilate',
  needs: ['effect:exileUntilFound', 'effect:assimilate', 'selector:moved'],
  lower(clause, ctx) {
    const owner = arg(clause, 'from');
    if (owner?.kind !== 'noun') return failure(clause);
    const players = playerSelectorOf(owner, ctx);
    if (!players.ok) return players;
    const effects: Effect[] = [
      { kind: 'exileUntilFound', players: players.value, filter: CREATURE, restToBottom: true },
      { kind: 'assimilate', what: { kind: 'moved' } },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const ASSIMILATE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  ASSIMILATE,
  REVEAL_UNTIL_ASSIMILATE,
  EXILE_UNTIL_ASSIMILATE,
];
