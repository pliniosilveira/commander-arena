/**
 * Effect rule of the Arcane Maelstrom deck (Decoy Gambit): a creature of each opponent returns to its owner's hand unless that opponent has the controller draw a card.
 */
import { fail, literal, pattern } from '../../combinators';
import { defineRule } from '../registry';
import { perOpponentNoun } from './angels';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.choose-per-opponent-return-unless-draw';

/**
 * `effect.choose-per-opponent-return-unless-draw`: "For each opponent, choose up to one target creature that player controls, then return that creature to its owner's hand unless its
 * controller has you draw a card." (Decoy Gambit; CR 115.1, 601.2c, 101.4, 608.2d, 400.3): one slot that takes at most one creature of each opponent, then, as the spell resolves, each
 * opponent whose creature is still a legal target chooses to have the controller draw a card or lets the creature return. The engine's `returnUnlessDraw` of that slot. The noun must
 * be a creature ("that creature" in the text is the one of the slot). Not read: "each player", a target with no "up to", a permanent that is not a creature, another count, another
 * destination, another way to stop it than drawing one card, a rider.
 */
export const EFFECT_CHOOSE_PER_OPPONENT_RETURN_UNLESS_DRAW = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 101.4 (General)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 400.3 (General)',
  ],
  examples: [
    "for each opponent, choose up to one target creature that player controls, then return that creature to its owner's hand unless its controller has you draw a card",
    'for each opponent, choose up to one target creature that player controls, then return that creature to its owner’s hand unless its controller has you draw a card',
  ],
  rejects: [
    "for each opponent, choose up to one target creature that player controls, then return that creature to its owner's hand",
    "for each opponent, choose up to one target creature that player controls, then return that creature to its owner's hand unless its controller has you draw two cards",
    "for each opponent, choose up to one target creature that player controls, then return that creature to its owner's hand unless its controller pays {2}",
    'for each opponent, choose up to one target creature that player controls, then return that creature to your hand unless its controller has you draw a card',
    'for each opponent, choose up to one target creature that player controls, then exile that creature unless its controller has you draw a card',
    "for each opponent, choose up to one target permanent that player controls, then return that permanent to its owner's hand unless its controller has you draw a card",
    "for each opponent, choose one target creature that player controls, then return that creature to its owner's hand unless its controller has you draw a card",
    "for each player, choose up to one target creature that player controls, then return that creature to its owner's hand unless its controller has you draw a card",
    "for each opponent, choose up to one target creature that player controls, then return that creature to its owner's hand unless its controller has you draw a card and discard a card",
  ],
  parse: (ctx, pos) => {
    const head = literal('for each opponent, choose up to one target ')(ctx, pos);
    if (!head.ok) return head;
    const noun = perOpponentNoun(ctx, pos, 'choose', head.pos, ID);
    if (!noun.ok) return noun;
    // "that creature" is the creature of the slot, so the slot takes creatures only.
    const types = noun.value.filter.types;
    if (types?.length !== 1 || types[0] !== 'creature') return fail(ctx, pos);
    const tail = pattern(
      /, then return that creature to its owner['’]s hand unless its controller has you draw a card(?![\p{L}\p{N}])/iu,
    )(ctx, noun.pos);
    if (!tail.ok) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(ID, 'returnUnlessDraw', { objects: noun.value }, { start: pos, end: tail.pos }),
      ],
      pos: tail.pos,
    };
  },
});

export const DECOY_GAMBIT_EFFECT_RULES = [EFFECT_CHOOSE_PER_OPPONENT_RETURN_UNLESS_DRAW];
