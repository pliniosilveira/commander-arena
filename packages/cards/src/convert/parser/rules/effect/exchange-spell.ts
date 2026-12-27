/**
 * Effect rule of the Faceless Menace deck (issue 202, Sudden Substitution): "Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new
 * targets for it." The lowering is in `lower/exchange-spell.ts`.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, makeClause, single } from './operands';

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

const ENERGY_OF_EXCHANGE_RULE = 'effect.exchange-control-energy-or-sacrifice';
/**
 * `effect.exchange-control-energy-or-sacrifice`: "exchange control of ~ and target creature an opponent controls. If you do, you get {E}{E}{E}{E}, then sacrifice that creature unless
 * you pay an amount of {E} equal to its mana value" (Volatile Stormdrake; CR 701.12a, 608.2c, 118.12a, 107.14). Not read: another number of {E}, another creature, other words.
 */
export const EFFECT_EXCHANGE_CONTROL_ENERGY_OR_SACRIFICE = defineRule<Clauses>({
  id: ENERGY_OF_EXCHANGE_RULE,
  family: 'effect',
  leading: ['exchange'],
  cites: ['CR 701.12a (Exchange)', 'CR 118.12a (Costs)', 'CR 107.14 (Numbers and Symbols)'],
  examples: [
    'exchange control of ~ and target creature an opponent controls. If you do, you get {E}{E}{E}{E}, then sacrifice that creature unless you pay an amount of {E} equal to its mana value',
  ],
  rejects: [
    'exchange control of ~ and target creature an opponent controls',
    'exchange control of ~ and target creature. If you do, you get {E}{E}{E}{E}, then sacrifice that creature unless you pay an amount of {E} equal to its mana value',
    'exchange control of ~ and target creature an opponent controls. If you do, you get {E}{E}{E}{E}, then sacrifice ~ unless you pay an amount of {E} equal to its mana value',
    'exchange control of ~ and target creature an opponent controls. If you do, you get {E}{E}{E}{E}, then sacrifice that creature unless you pay an amount of {E} equal to its power',
    'exchange control of ~ and target creature an opponent controls. You get {E}{E}{E}{E}, then sacrifice that creature unless you pay an amount of {E} equal to its mana value',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exchange control of ~ and '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
        (noun) =>
          !noun.plural &&
          !noun.upTo &&
          noun.filter.controller === 'opponent' &&
          noun.filter.types?.join() === 'creature',
      ),
      pattern(
        /\. if you do, you get ((?:\{E\})+), then sacrifice that creature unless you pay an amount of \{E\} equal to its mana value(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, creature, rest] = r.value;
    const span = { start: pos, end: r.pos };
    const count = (rest[1] ?? '').length / '{E}'.length;
    return {
      ok: true,
      value: [
        makeClause(
          ENERGY_OF_EXCHANGE_RULE,
          'exchangeControlEnergyOrSacrifice',
          {
            creature,
            energy: { kind: 'number', value: count, span },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const OR_SACRIFICE_RULE = 'effect.exchange-control-or-sacrifice';

/**
 * `effect.exchange-control-or-sacrifice` (Gilded Drake; CR 701.12a, 701.12b, 608.2b): "exchange control of ~ and up to one target creature an opponent controls. If you don't or can't make
 * an exchange, sacrifice ~. This ability still resolves if its target becomes illegal." The whole of the three sentences: the exchange, the sacrifice when it was not made, and the
 * ability resolving even when its one target is illegal then (an exception to CR 608.2b that the text itself states).
 */
export const EFFECT_EXCHANGE_CONTROL_OR_SACRIFICE = defineRule<Clauses>({
  id: OR_SACRIFICE_RULE,
  family: 'effect',
  leading: ['exchange'],
  cites: [
    'CR 701.12a (Exchange)',
    'CR 701.12b (Exchange)',
    'CR 608.2b (Resolving Spells and Abilities)',
  ],
  examples: [
    "exchange control of ~ and up to one target creature an opponent controls. If you don't or can't make an exchange, sacrifice ~. This ability still resolves if its target becomes illegal",
  ],
  rejects: [
    'exchange control of ~ and up to one target creature an opponent controls',
    "exchange control of ~ and up to one target creature an opponent controls. If you don't or can't make an exchange, sacrifice ~",
    'exchange control of ~ and up to one target creature an opponent controls. This ability still resolves if its target becomes illegal',
    "exchange control of ~ and up to one target creature an opponent controls. If you don't or can't make an exchange, sacrifice that creature. This ability still resolves if its target becomes illegal",
    "exchange control of ~ and up to two target creatures. If you don't or can't make an exchange, sacrifice ~. This ability still resolves if its target becomes illegal",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exchange control of ~ and '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
        (noun) => noun.upTo && !noun.plural && noun.filter.types?.join() === 'creature',
      ),
      pattern(
        /\. if you don['’]t or can['’]t make an exchange, sacrifice ~\. this ability still resolves if its target becomes illegal(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, creature] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(OR_SACRIFICE_RULE, 'exchangeControlOrSacrifice', { creature }, span)],
      pos: r.pos,
    };
  },
});

/** Quiet: "Exchange control of ..." lines this rule does not read keep the diagnostic they had. */
export const EXCHANGE_SPELL_EFFECT_RULES = [
  EFFECT_EXCHANGE_CONTROL_SPELL_RETARGET,
  EFFECT_EXCHANGE_CONTROL_ENERGY_OR_SACRIFICE,
  EFFECT_EXCHANGE_CONTROL_OR_SACRIFICE,
].map(quietly);
