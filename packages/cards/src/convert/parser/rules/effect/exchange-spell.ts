/**
 * Effect rule of the Faceless Menace deck (issue 202, Sudden Substitution): "Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new
 * targets for it." The lowering is in `lower/exchange-spell.ts`.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.exchange-control-spell-retarget';

/** One target spell that is not a creature spell, and one target permanent: not several of them, not "up to one". */
const ONE_SPELL = satisfy(
  family<IrNoun>('noun', { only: ['noun.target-spell'] }),
  (noun) => !noun.plural && !noun.upTo && noun.filter.notTypes?.includes('creature') === true,
);
const ONE_PERMANENT = satisfy(
  family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
  (noun) => !noun.plural && !noun.upTo,
);

/**
 * `effect.exchange-control-spell-retarget`: "exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it" (Sudden
 * Substitution; CR 701.12a, 701.12b: a spell on the stack and a permanent exchange controllers, all or nothing; 110.2b: a permanent spell enters under its controller's control; 115.7d:
 * the player may leave the targets as they are). The engine's `exchangeControl` of the two target slots, then `chooseNewTargets` of the spell, asked of its controller after the
 * exchange. Not read: a creature spell, two or no spells, "up to one", the permanent first, "you may choose", "that spell's", no second sentence, anything after it.
 */
export const EFFECT_EXCHANGE_CONTROL_SPELL_RETARGET = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['exchange'],
  cites: [
    'CR 701.12a (Exchange)',
    'CR 701.12b (Exchange)',
    'CR 110.2b (Permanent Spells)',
    'CR 115.7d (Targets)',
  ],
  examples: [
    "exchange control of target noncreature spell and target creature. then the spell's controller may choose new targets for it",
    'Exchange control of target noncreature spell and target creature. Then the spell’s controller may choose new targets for it',
    "exchange control of target noncreature spell and target permanent. then the spell's controller may choose new targets for it",
  ],
  rejects: [
    'exchange control of target noncreature spell and target creature',
    "exchange control of target noncreature spell and target creature. then the spell's controller may choose new targets for it.",
    'exchange control of target noncreature spell and target creature. then you may choose new targets for it',
    "exchange control of target noncreature spell and target creature. then that spell's controller may choose new targets for it",
    "exchange control of target noncreature spell and target creature. then the spell's controller chooses new targets for it",
    "exchange control of target noncreature spell and target creature. then the spell's controller may choose new targets for it and draw a card",
    "exchange control of target creature spell and target creature. then the spell's controller may choose new targets for it",
    "exchange control of target spell and target creature. then the spell's controller may choose new targets for it",
    "exchange control of two target noncreature spells and target creature. then the spell's controller may choose new targets for it",
    "exchange control of up to one target noncreature spell and target creature. then the spell's controller may choose new targets for it",
    "exchange control of target noncreature spell and up to one target creature. then the spell's controller may choose new targets for it",
    "exchange control of target noncreature spell and target creatures. then the spell's controller may choose new targets for it",
    "exchange control of target creature and target noncreature spell. then the spell's controller may choose new targets for it",
    "exchange control of target noncreature spell and ~. then the spell's controller may choose new targets for it",
  ],
  parse: single(
    RULE,
    sequence(
      literal('exchange control of '),
      ONE_SPELL,
      literal(' and '),
      ONE_PERMANENT,
      pattern(/\. then the spell['’]s controller may choose new targets for it(?![\p{L}\p{N}])/iu),
    ),
    ([, spell, , permanent]) => ({
      verb: 'exchangeControlSpellRetarget',
      args: { spell, permanent },
    }),
  ),
});

/** Quiet: "Exchange control of ..." lines this rule does not read keep the diagnostic they had. */
export const EXCHANGE_SPELL_EFFECT_RULES = [EFFECT_EXCHANGE_CONTROL_SPELL_RETARGET].map(quietly);
