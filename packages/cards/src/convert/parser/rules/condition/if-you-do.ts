/**
 * "If you do," at the start of a sentence (stage P21, CR 608.2c): what the sentence says happens only
 * when the player did what the sentence before offered ("You may pay {4}. If you do, untap ~."). It
 * means something only after a `pay` clause, which the lowering checks; read only in the body of a
 * triggered ability (`sentence.ts`), where the offer can be made.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

/** `condition.if-you-do`: "you do", after the "if" the sentence parser reads. */
export const CONDITION_IF_YOU_DO = defineRule<IrCondition>({
  id: 'condition.if-you-do',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 118.3 (Costs)'],
  // Issue 105 (Lightning Runner): "If you pay, ..." after "you may pay eight {E}" says the same.
  examples: ['you do', 'You do', 'you pay'],
  rejects: [
    'you don’t',
    "you don't",
    'you did',
    'you do not',
    'they do',
    'you does',
    'you',
    'you pay {1}',
    'you paid',
    'you payment',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you (?:do|pay)(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'didPrevious' },
        span,
        rule: 'condition.if-you-do',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.if-you-cast-this-way`: "you cast a spell this way", after the "if" the sentence parser reads (Helmut Zemo, Mastermind; CR 608.2c, 608.2g): what the sentence says happens only when the
 * player cast the spell the sentence before it offered ("you may cast target instant or sorcery card from your graveyard"). It means something only after such an offer, which the lowering
 * checks; read only in the body of a triggered ability, where the offer can be made.
 */
export const CONDITION_IF_YOU_CAST_THIS_WAY = defineRule<IrCondition>({
  id: 'condition.if-you-cast-this-way',
  family: 'condition',
  leading: ['you'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2g (Resolving Spells and Abilities)',
  ],
  examples: ['you cast a spell this way', 'You cast a spell this way'],
  rejects: [
    'you do',
    'you cast a spell',
    'you cast a creature spell this way',
    'you cast spells this way',
    'you don’t cast a spell this way',
    'they cast a spell this way',
    'you cast a spell this way twice',
    // The riders of a cast ("If you cast a spell this way, mana of any type can be spent to cast it.") are effect rules of their own.
    'you cast a spell this way, mana of any type can be spent to cast it',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you cast a spell this way(?![\p{L}\p{N}])(?!, (?:mana of any|you may spend mana|pay life))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'castThisWay' },
        span: { start: pos, end: r.pos },
        rule: 'condition.if-you-cast-this-way',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.if-you-paid-energy`: "you paid one or more {E} this way", after the "if" the sentence parser reads (Vault 112: Sadistic Simulation; CR 608.2c, 107.14, 118.3): what the sentence says
 * happens only when the player paid at least one energy counter for the sentence before it ("Pay any amount of {E}."), the same test as "if you do". It means something only after
 * such a payment, which the lowering checks.
 */
export const CONDITION_IF_YOU_PAID_ENERGY = defineRule<IrCondition>({
  id: 'condition.if-you-paid-energy',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 107.14 (Energy)', 'CR 118.3 (Costs)'],
  examples: ['you paid one or more {E} this way', 'You paid one or more {E} this way'],
  rejects: [
    'you paid one or more {R} this way',
    'you paid one or more {E}',
    'you paid {E} this way',
    'you paid two or more {E} this way',
    'they paid one or more {E} this way',
    'you did not pay one or more {E} this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you paid one or more \{E\} this way(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'didPrevious' },
        span: { start: pos, end: r.pos },
        rule: 'condition.if-you-paid-energy',
      },
      pos: r.pos,
    };
  },
});
