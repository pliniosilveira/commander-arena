/**
 * Effect rules of the Obscura Operation deck, group 2 (issue 174): a creature that becomes a copy of another with a fixed size and a quoted ability, and "each unblocked creature has
 * base power and toughness 4/1".
 */
import { fail, literal, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrBasePt, IrDuration, IrNoun, IrQuotedAbility, IrZoneSpec } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { BASE_PT } from './becomes';
import { type Clauses, makeClause, UNDER_CONTROL } from './operands';

/** A static ability in quotes (the period of the sentence is inside the quotes). */
const QUOTED_STATIC: Parser<IrQuotedAbility> = satisfy(
  (ctx, pos) => readQuotedAbility(ctx, pos, { mana: false, statics: true }),
  (quoted) => quoted.ability.kind === 'static',
);

const COPY_ID = 'effect.have-become-copy-except-size-and-ability';

/**
 * `effect.have-become-copy-except-size-and-ability`: "have ~ become a copy of another target creature until end of turn, except it's 1/4 and has \"~ can't be blocked.\"" (Cephalid
 * Facetaker; CR 707.2, 707.9b, 611.2a, 613.2a: this permanent gets the copiable values of the target as they are when the instruction runs, with the printed power and toughness of the
 * exception and the quoted static ability as one more ability of the copy). The text after "you may" of the sentence; the engine's `becomeCopy` with `setPt` and `abilities`. Not read:
 * another subject, no duration or another one than until end of turn, an exception besides the size and one quoted static ability, a copied object that is not a target.
 */
export const EFFECT_HAVE_BECOME_COPY_EXCEPT_SIZE_AND_ABILITY = defineRule<Clauses>({
  id: COPY_ID,
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 707.9d (Copying Objects)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.2a (Interaction of Continuous Effects)',
  ],
  examples: [
    'have ~ become a copy of another target creature until end of turn, except it\'s 1/4 and has "~ can\'t be blocked."',
  ],
  rejects: [
    'have ~ become a copy of another target creature until end of turn, except it\'s 1/4 and has "~ can\'t be blocked"',
    'have ~ become a copy of another target creature, except it\'s 1/4 and has "~ can\'t be blocked."',
    'have ~ become a copy of another target creature until your next turn, except it\'s 1/4 and has "~ can\'t be blocked."',
    'have ~ become a copy of another target creature until end of turn, except it has "~ can\'t be blocked."',
    "have ~ become a copy of another target creature until end of turn, except it's 1/4",
    'have ~ become a copy of another target creature until end of turn, except it\'s 1/4 and has "{T}: You gain 1 life."',
    "have ~ become a copy of another target creature until end of turn, except it's 1/4 and has flying",
    'have it become a copy of another target creature until end of turn, except it\'s 1/4 and has "~ can\'t be blocked."',
    'have ~ become a copy of that creature until end of turn, except it\'s 1/4 and has "~ can\'t be blocked."',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('have '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' become a copy of '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' '),
      family<IrDuration>('duration'),
      literal(", except it's "),
      spanned(pattern(/(\d+)\/(\d+)(?![\p{L}\p{N}/])/u)),
      literal(' and has '),
      QUOTED_STATIC,
    )(ctx, pos);
    if (!r.ok) return r;
    const [, objects, , of, , duration, , size, , ability] = r.value;
    if (duration.scope !== 'untilEndOfTurn' || of.det !== 'target') return fail(ctx, pos);
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: Number(size.value[1]),
      toughness: Number(size.value[2]),
      span: size.span,
      rule: COPY_ID,
    };
    const clause = makeClause(
      COPY_ID,
      'becomeCopyExceptSizeAbility',
      { objects, of, basePt, ability },
      { start: pos, end: r.pos },
    );
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

const EACH_ID = 'effect.each-has-base-pt';

/**
 * `effect.each-has-base-pt`: "Each unblocked creature has base power and toughness 4/1 until end of turn." (Inkfathom Witch; CR 613.4b, 611.2c, 509.1h: the creatures the selector
 * names as the effect begins have the base power and toughness for the turn). The engine's `setPt` over `each`. Not read: the plural verb, a duration other than until end of turn, none,
 * "+N/+N", "X".
 */
export const EFFECT_EACH_HAS_BASE_PT = defineRule<Clauses>({
  id: EACH_ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 509.1h (Declare Blockers Step)',
  ],
  examples: [
    'each unblocked creature has base power and toughness 4/1 until end of turn',
    'each creature you control has base power and toughness 2/2 until end of turn',
  ],
  rejects: [
    'each unblocked creature has base power and toughness 4/1',
    'each unblocked creature have base power and toughness 4/1 until end of turn',
    'each unblocked creature has base power and toughness +4/+1 until end of turn',
    'each unblocked creature has base power and toughness X/X until end of turn',
    'each unblocked creature has base power and toughness 4/1 until your next turn',
    'creatures you control has base power and toughness 4/1 until end of turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.each-permanent'] }),
      literal(' has '),
      BASE_PT(EACH_ID),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [objects, , basePt, , duration] = r.value;
    if (duration.scope !== 'untilEndOfTurn' || objects.det !== 'each' || objects.plural === true) {
      return fail(ctx, pos);
    }
    const clause = makeClause(EACH_ID, 'setPt', { objects, basePt }, basePt.span);
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

const THAT_ID = 'effect.becomes-copy-of-that-creature';

/**
 * `effect.becomes-copy-of-that-creature`: "~ becomes a copy of that creature until end of turn" (Identity Thief; CR 707.2, 707.9b, 611.2a, 613.2a, 608.2h: this permanent gets the
 * copiable values of the creature the instruction before it named, as it last existed when that creature is gone, with no exception). The engine's `becomeCopy`; the lowering
 * reads "that creature" only as the target an exile of the same text sent away. Not read: another subject, no duration or another one than until end of turn, an exception,
 * a copied object that is not "that creature".
 */
export const EFFECT_BECOMES_COPY_OF_THAT_CREATURE = defineRule<Clauses>({
  id: THAT_ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: ['~ becomes a copy of that creature until end of turn'],
  rejects: [
    '~ becomes a copy of that creature',
    '~ becomes a copy of that creature until your next turn',
    '~ becomes a copy of target creature until end of turn',
    '~ becomes a copy of that card until end of turn',
    '~ becomes a copy of that creature until end of turn, except it has flying',
    '~ become a copy of that creature until end of turn',
    'it becomes a copy of that creature until end of turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      // The permanent itself is not a noun of the clause: "~" would be the nearest thing "that creature" could name for the binding pass, and the exiled one is what is meant.
      literal('~ becomes a copy of '),
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, of, , duration] = r.value;
    if (duration.scope !== 'untilEndOfTurn' || of.det !== 'anaphor') return fail(ctx, pos);
    // Not followed by an exception or anything else: the sentence ends here.
    if (/^\s*[,;]/u.test(ctx.text.slice(r.pos, r.pos + 3))) return fail(ctx, pos);
    const clause = makeClause(THAT_ID, 'becomeCopyOfThat', { of }, { start: pos, end: r.pos });
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

const RETURN_ID = 'effect.return-exiled-card-delayed';

/**
 * `effect.return-exiled-card-delayed`: "return the exiled card to the battlefield under its owner's control at the beginning of the next end step" (Identity Thief; CR 603.7, 603.7c,
 * 400.7j, 110.2a): the card the instruction before it exiled, brought back by a delayed triggered ability the instruction creates, as `effect.return-delayed` reads "it" and "that
 * card". "The exiled card" is the antecedent the binding pass finds; the lowering accepts it only for a target an exile of the same text sent away. Not read: "the exiled cards",
 * "your" control, "tapped", another step, "that player's" end step.
 */
export const EFFECT_RETURN_EXILED_CARD_DELAYED = defineRule<Clauses>({
  id: RETURN_ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 400.7j (General)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    "return the exiled card to the battlefield under its owner's control at the beginning of the next end step",
  ],
  rejects: [
    "return the exiled card to the battlefield under its owner's control",
    "return the exiled card to the battlefield under its owner's control at the beginning of your next end step",
    'return the exiled card to the battlefield under your control at the beginning of the next end step',
    "return the exiled cards to the battlefield under their owners' control at the beginning of the next end step",
    "return the exiled card to the battlefield tapped under its owner's control at the beginning of the next end step",
    "return the exiled card to its owner's hand at the beginning of the next end step",
    "return the exiled card to the battlefield under its owner's control at the beginning of the next end step and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('return the exiled card')),
      literal(' to the battlefield'),
      UNDER_CONTROL,
      pattern(/ at the beginning of the next end step(?![\p{L}\p{N}])(?!\s+and(?![\p{L}\p{N}]))/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [what, , whose] = r.value;
    if (whose !== 'owner') return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const objects: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'the exiled card' },
      upTo: false,
      plural: false,
      other: false,
      span: what.span,
      rule: RETURN_ID,
    };
    const to: IrZoneSpec = { kind: 'zoneSpec', zone: 'battlefield', whose, span, rule: RETURN_ID };
    return {
      ok: true,
      value: [makeClause(RETURN_ID, 'delayedReturn', { objects, to }, span)],
      pos: r.pos,
    };
  },
});

/** After the rules that read "have ~ ...": a diagnostic names the closest rule by the order of the registry, so this one must not come before them. */
export const OBSCURA_G2_LATE_EFFECT_RULES = [EFFECT_HAVE_BECOME_COPY_EXCEPT_SIZE_AND_ABILITY];

export const OBSCURA_G2_EFFECT_RULES = [
  EFFECT_EACH_HAS_BASE_PT,
  EFFECT_BECOMES_COPY_OF_THAT_CREATURE,
  EFFECT_RETURN_EXILED_CARD_DELAYED,
];
