/**
 * Lowerings of group 3 of the Ahoy Mateys deck (put onto the battlefield tapped and attacking): the look at the defending player's hand with the creature put from it, and the delayed
 * return of that creature. Each sentence is read only where it is about the objects the instruction
 * before it made or put onto the battlefield (`ctx.tokensMade`, `ctx.movedOnto`: the engine's `moved`) and, for the attack, only where the source is the attacker
 * (`ctx.selfAttackTrigger`); after anything else it is not lowered (never guessed).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const MOVED = { kind: 'moved' } as const;

/** "Look at defending player's hand. You may put a creature card from it onto the battlefield under your control tapped and attacking that player ...". */
const LOOK_HAND_PUT_ATTACKING: Lowering<IrClause, Effects> = {
  head: 'lookHandPutAttacking',
  id: 'lower.look-hand-put-attacking',
  needs: [
    'effect:moveToZone',
    'selector:choose',
    'selector:defendingPlayer',
    'ability:chooseFromDefendersHand',
    'effect:enterAttacking',
  ],
  lower(clause, ctx) {
    // CR 508.4: the creature attacks the player the source attacks; only where the source is the attacker, as for a token that enters attacking.
    if (!ctx.selfAttackTrigger) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'hand', types: ['creature'], controller: 'you', card: true },
            optional: true,
            fromHandOf: { kind: 'defendingPlayer' },
          },
          to: 'battlefield',
          tapped: true,
          controller: 'you',
        },
        // CR 508.4: "attacking that player or a planeswalker they control": the controller chooses between the player and their planeswalkers, never a battle.
        { kind: 'enterAttacking', objects: MOVED, thatPlayerOrTheirPlaneswalkers: true },
      ],
      rule: clause.rule,
    };
  },
};

/** "Return that creature to its owner's hand at the beginning of the next end step": the delayed move of the creature the instruction before put onto the battlefield. */
const RETURN_AT_END_STEP: Lowering<IrClause, Effects> = {
  head: 'returnThatCreatureAtEndStep',
  id: 'lower.return-that-creature-at-end-step',
  needs: [
    'effect:delayedTrigger',
    'effect:moveToZone',
    'selector:moved',
    'ability:delayedReturnToHand',
  ],
  lower(clause, ctx) {
    if (ctx.movedOnto === null) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: { kind: 'moveToZone', objects: MOVED, to: 'hand' },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Return ~ to its owner's hand at the beginning of the next end step" (CR 603.7, 603.7c): the delayed move of the source itself. */
const RETURN_SELF_AT_END_STEP: Lowering<IrClause, Effects> = {
  head: 'returnSelfAtEndStep',
  id: 'lower.return-self-at-end-step',
  needs: [
    'effect:delayedTrigger',
    'effect:moveToZone',
    'selector:this',
    'ability:delayedReturnToHand',
  ],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: { kind: 'moveToZone', objects: { kind: 'this' }, to: 'hand' },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Exile all tokens created with it at the beginning of the next end step" (Arcane Artisan, CR 603.7, 607.2a): the delayed exile of the tokens the permanent created with its linked ability. */
const EXILE_CREATED_TOKENS_AT_END_STEP: Lowering<IrClause, Effects> = {
  head: 'exileCreatedTokensAtEndStep',
  id: 'lower.exile-created-tokens-at-end-step',
  needs: ['effect:delayedTrigger', 'effect:exile', 'selector:createdWithThis'],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: { kind: 'exile', objects: { kind: 'createdWithThis' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Exile all other tokens created with ~" (Faerie Artisans, CR 607.2a, 608.2c), after the instruction that made one: the permanent's linked tokens but the new ones. With no token made
 * before it, "other" means nothing, and the sentence is not lowered.
 */
const EXILE_OTHER_CREATED_TOKENS: Lowering<IrClause, Effects> = {
  head: 'exileOtherCreatedTokens',
  id: 'lower.exile-other-created-tokens',
  needs: ['effect:exile', 'selector:createdWithThis', 'selector:createdWithThisOtherThanMoved'],
  lower(clause, ctx) {
    if (!ctx.tokensMade) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'exile', objects: { kind: 'createdWithThis', otherThanMoved: true } }],
      rule: clause.rule,
    };
  },
};

export const AHOY_G3_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  LOOK_HAND_PUT_ATTACKING,
  RETURN_AT_END_STEP,
  RETURN_SELF_AT_END_STEP,
  EXILE_CREATED_TOKENS_AT_END_STEP,
  EXILE_OTHER_CREATED_TOKENS,
];
