/**
 * Replacement rule of the Quandrix Unlimited deck, group A: "If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are
 * put on it instead." (CR 614.1a, 122.6, 616.1: a replacement effect of the permanent that makes the counters put on the permanents it names more).
 */
import {
  choice,
  fail,
  literal,
  map,
  type Parser,
  pattern,
  quiet,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAbility, IrClause, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, family, quietly, spanned } from '../registry';
import { replacement } from './shared';

/** "A creature, Spacecraft, or Planet you control" (Loading Zone, CR 205.3): one permanent that is any of the three. */
const CREATURE_SPACECRAFT_OR_PLANET: Parser<IrNoun> = map(
  spanned(literal('a creature, spacecraft, or planet you control')),
  ({ span }): IrNoun => ({
    kind: 'noun',
    det: 'a',
    filter: {
      raw: 'creature, Spacecraft, or Planet you control',
      controller: 'you',
      anyOf: [
        { raw: 'creature', types: ['creature'] },
        { raw: 'Spacecraft', subtypes: ['Spacecraft'] },
        { raw: 'Planet', subtypes: ['Planet'] },
      ],
    },
    upTo: false,
    plural: false,
    other: false,
    span,
    rule: 'replacement.counters-double-each-kind',
  }),
);

/** The kind of counter: +1/+1 or a one-word kind ("charge"); "counters" alone, -1/-1 and kinds of two words are not read. */
const COUNTER_KIND = /(?:\+1\/\+1|[a-z]+)(?= counters)/iu;

/**
 * `replacement.counters-plus`: "If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.", with
 * "another creature you control", "a permanent you control" (then "on that permanent instead") or "an artifact or creature you control" (CR 614.1a, 122.6: every putting
 * of +1/+1 counters on a permanent of the controller that the phrase names, by an effect or as the permanent enters, is more by that number). The permanents are the
 * controller's own. Not read: "counters" alone, a kind that differs between the two mentions, another player's permanents ("an opponent controls"), a group ("creatures you
 * control"), "twice that many", another number format ("plus X"), "plus zero", a missing "instead", a missing period, a condition, or more after the sentence.
 */
export const REPLACEMENT_COUNTERS_PLUS = defineRule<IrAbility>({
  id: 'replacement.counters-plus',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on another creature you control, that many plus one +1/+1 counters are put on it instead.',
    // Conclave Mentor.
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on that creature instead.',
    'If one or more +1/+1 counters would be put on a permanent you control, that many plus one +1/+1 counters are put on that permanent instead.',
    'If one or more +1/+1 counters would be put on an artifact or creature you control, that many plus one +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus two +1/+1 counters are put on it instead.',
    'If one or more charge counters would be put on an artifact you control, that many plus one charge counters are put on it instead.',
  ],
  rejects: [
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it.',
    'If one or more charge counters would be put on an artifact you control, that many plus one +1/+1 counters are put on it instead.',
    'If one or more counters would be put on a creature you control, that many plus one counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature an opponent controls, that many plus one +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature, that many plus one +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on creatures you control, that many plus one +1/+1 counters are put on them instead.',
    'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus X +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus 0 +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one -1/-1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on target creature instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead. Draw a card.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead if you control a Dragon.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.counters-plus';
    const r = sequence(
      literal('if one or more '),
      pattern(COUNTER_KIND),
      literal(' counters would be put on '),
      quiet(family<IrNoun>('noun', { only: ['noun.a-permanent'] })),
      literal(', that many plus '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      literal(' '),
      pattern(COUNTER_KIND),
      literal(' counters are put on '),
      pattern(/(?:it|that (?:permanent|creature))(?![\p{L}\p{N}])/iu),
      pattern(/ instead(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, kind, , what, , extra, , again] = r.value;
    // The permanents are the controller's own and one at a time: "a creature you control", not "a creature" or a count. Both mentions name the same kind.
    if (
      what.filter.controller !== 'you' ||
      what.count !== undefined ||
      what.plural ||
      kind[0].toLowerCase() !== again[0].toLowerCase()
    ) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'countersPlus',
      args: {
        what,
        counter: { kind: 'counterSpec', name: kind[0].toLowerCase(), span, rule: id },
        amount: { kind: 'number', value: extra.value, span: extra.span },
      },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.counters-double`: "If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on that creature instead." (CR 614.1a,
 * 122.6, 614.5: each such effect applies once to one putting of counters, so two make four times as many). The permanents are the controller's own, as in
 * `replacement.counters-plus`, or with no controller named every player's ("on a creature", Primal Vigor). Not read: another kind of counter, an opponent's permanents, a group ("creatures you control"), "three times", another number ("that many plus
 * one"), a missing "instead", a missing period, a condition, or more after the sentence.
 */
export const REPLACEMENT_COUNTERS_DOUBLE = defineRule<IrAbility>({
  id: 'replacement.counters-double',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on that creature instead.',
    'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on another creature you control, twice that many +1/+1 counters are put on that creature instead.',
    'If one or more +1/+1 counters would be put on a permanent you control, twice that many +1/+1 counters are put on that permanent instead.',
    // Primal Vigor: no controller, so every player's.
    'If one or more +1/+1 counters would be put on a creature, twice that many +1/+1 counters are put on that creature instead.',
  ],
  rejects: [
    'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on that creature instead',
    'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on that creature.',
    'If one or more charge counters would be put on a creature you control, twice that many charge counters are put on that creature instead.',
    'If one or more counters would be put on a creature you control, twice that many counters are put on that creature instead.',
    'If one or more +1/+1 counters would be put on a creature an opponent controls, twice that many +1/+1 counters are put on that creature instead.',
    'If one or more +1/+1 counters would be put on another creature, twice that many +1/+1 counters are put on that creature instead.',
    'If one or more +1/+1 counters would be put on creatures you control, twice that many +1/+1 counters are put on them instead.',
    'If one or more +1/+1 counters would be put on a creature you control, three times that many +1/+1 counters are put on that creature instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature you control, twice that many -1/-1 counters are put on that creature instead.',
    'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on target creature instead.',
    'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on that creature instead. Draw a card.',
    'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on that creature instead if you control a Dragon.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.counters-double';
    const r = sequence(
      literal('if one or more +1/+1 counters would be put on '),
      quiet(family<IrNoun>('noun', { only: ['noun.a-permanent'] })),
      literal(', twice that many +1/+1 counters are put on '),
      pattern(/(?:it|that (?:creature|permanent))(?![\p{L}\p{N}])/iu),
      pattern(/ instead(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, what] = r.value;
    // One permanent at a time, the controller's own ("a creature you control") or any player's ("a creature", Primal Vigor), not a count or an opponent's.
    const controller = what.filter.controller;
    if (
      (controller !== 'you' && (controller !== undefined || what.other)) ||
      what.count !== undefined ||
      what.plural
    ) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'countersDouble',
      args: { what },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.counters-plus-each-kind`: "If one or more counters would be put on an artifact or creature you control, that many plus one of each of those kinds of counters are put on
 * that permanent instead." (Winding Constrictor; CR 614.1a, 122.6, 616.1: every putting of counters of any kind on a permanent of the controller that the phrase names, by an effect or
 * as the permanent enters, is `extra` more of each kind it puts). The engine's `countersPlus` with no kind. The permanents are the controller's own and one at a time, as in
 * `replacement.counters-plus`. Not read: a named kind (`replacement.counters-plus`), another player's permanents, a group, "twice that many", "plus X", "plus zero", a missing
 * "instead", a missing period, a condition, or more after the sentence.
 */
export const REPLACEMENT_COUNTERS_PLUS_EACH_KIND = defineRule<IrAbility>({
  id: 'replacement.counters-plus-each-kind',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If one or more counters would be put on an artifact or creature you control, that many plus one of each of those kinds of counters are put on that permanent instead.',
    'If one or more counters would be put on a creature you control, that many plus one of each of those kinds of counters are put on it instead.',
    'If one or more counters would be put on a permanent you control, that many plus two of each of those kinds of counters are put on that permanent instead.',
  ],
  rejects: [
    'If one or more counters would be put on an artifact or creature you control, that many plus one of each of those kinds of counters are put on that permanent instead',
    'If one or more counters would be put on an artifact or creature you control, that many plus one of each of those kinds of counters are put on that permanent.',
    'If one or more counters would be put on an artifact or creature an opponent controls, that many plus one of each of those kinds of counters are put on that permanent instead.',
    'If one or more counters would be put on an artifact or creature, that many plus one of each of those kinds of counters are put on that permanent instead.',
    'If one or more counters would be put on artifacts or creatures you control, that many plus one of each of those kinds of counters are put on them instead.',
    'If one or more counters would be put on a creature you control, that many plus one counters are put on it instead.',
    'If one or more counters would be put on a creature you control, that many plus one of those kinds of counters are put on it instead.',
    'If one or more counters would be put on a creature you control, twice that many of each of those kinds of counters are put on it instead.',
    'If one or more counters would be put on a creature you control, that many plus X of each of those kinds of counters are put on it instead.',
    'If one or more counters would be put on a creature you control, that many plus 0 of each of those kinds of counters are put on it instead.',
    'If one or more counters would be put on a creature you control, that many plus one of each of those kinds of counters are put on target creature instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one of each of those kinds of counters are put on it instead.',
    'If one or more counters would be put on a creature you control, that many plus one of each of those kinds of counters are put on it instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.counters-plus-each-kind';
    const r = sequence(
      literal('if one or more counters would be put on '),
      quiet(family<IrNoun>('noun', { only: ['noun.a-permanent'] })),
      literal(', that many plus '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      literal(' of each of those kinds of counters are put on '),
      pattern(/(?:it|that permanent)(?![\p{L}\p{N}])/iu),
      pattern(/ instead(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, what, , extra] = r.value;
    if (what.filter.controller !== 'you' || what.count !== undefined || what.plural) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'countersPlus',
      args: { what, amount: { kind: 'number', value: extra.value, span: extra.span } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.player-counters-plus`: "If you would get one or more counters, you get that many plus one of each of those kinds of counters instead." (Winding Constrictor; CR 614.1a,
 * 122.1, 614.5, 616.1: every getting of counters by the controller, whatever the kind they are the player's own (energy, experience, rad, poison), is `extra` more of each kind). The
 * engine's `playerCountersPlus`. Not read: another player ("an opponent would get"), a named kind of counter, "twice that many", "plus X", "plus zero", a missing "instead", a missing
 * period, a condition, or more after the sentence.
 */
export const REPLACEMENT_PLAYER_COUNTERS_PLUS = defineRule<IrAbility>({
  id: 'replacement.player-counters-plus',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 122.1 (Counters)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If you would get one or more counters, you get that many plus one of each of those kinds of counters instead.',
    'If you would get one or more counters, you get that many plus two of each of those kinds of counters instead.',
  ],
  rejects: [
    'If you would get one or more counters, you get that many plus one of each of those kinds of counters instead',
    'If you would get one or more counters, you get that many plus one of each of those kinds of counters.',
    'If an opponent would get one or more counters, they get that many plus one of each of those kinds of counters instead.',
    'If you would get one or more poison counters, you get that many plus one of each of those kinds of counters instead.',
    'If you would get one or more counters, you get twice that many of each of those kinds of counters instead.',
    'If you would get one or more counters, you get that many plus X of each of those kinds of counters instead.',
    'If you would get one or more counters, you get that many plus 0 of each of those kinds of counters instead.',
    'If you would get one or more counters, you get that many plus one counters instead.',
    'If you would get one or more counters, you get that many plus one of each of those kinds of counters instead. Draw a card.',
    'If you would get one or more counters, you get that many plus one of each of those kinds of counters instead if you control a Dragon.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.player-counters-plus';
    const r = sequence(
      literal('if you would get one or more counters, you get that many plus '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      literal(' of each of those kinds of counters instead'),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, extra] = r.value;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'playerCountersPlus',
      args: { amount: { kind: 'number', value: extra.value, span: extra.span } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.counters-double-each-kind`: "If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent
 * instead." (Doubling Season; CR 614.1a, 122.6, 614.5, 616.1: every putting of counters of any kind on a permanent of the controller, each kind doubled on its own, and each such effect
 * applies once to one putting). The engine's `countersDouble` with no kind. The permanents are the controller's own and one at a time. Not read: a named kind (the other rule
 * `replacement.counters-double`), another player's permanents, a group, "three times", a missing "instead", a missing period, a condition, or more after the sentence.
 */
export const REPLACEMENT_COUNTERS_DOUBLE_EACH_KIND = defineRule<IrAbility>({
  id: 'replacement.counters-double-each-kind',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead.',
    'If an effect would put one or more counters on a creature you control, it puts twice that many of those counters on that creature instead.',
    // Loading Zone: every putting, not only one by an effect.
    'If one or more counters would be put on a creature, Spacecraft, or Planet you control, twice that many of each of those kinds of counters are put on it instead.',
  ],
  rejects: [
    'If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead',
    'If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent.',
    'If an effect would put one or more counters on a permanent an opponent controls, it puts twice that many of those counters on that permanent instead.',
    'If an effect would put one or more counters on a permanent, it puts twice that many of those counters on that permanent instead.',
    'If an effect would put one or more counters on permanents you control, it puts twice that many of those counters on them instead.',
    'If an effect would put one or more counters on a permanent you control, it puts three times that many of those counters on that permanent instead.',
    'If an effect would put one or more +1/+1 counters on a permanent you control, it puts twice that many of those counters on that permanent instead.',
    'If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on target permanent instead.',
    'If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead. Draw a card.',
    'If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead if you control a Dragon.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.counters-double-each-kind';
    const put = sequence(
      literal('if one or more counters would be put on '),
      choice(
        CREATURE_SPACECRAFT_OR_PLANET,
        quiet(family<IrNoun>('noun', { only: ['noun.a-permanent'] })),
      ),
      literal(', twice that many of each of those kinds of counters are put on '),
      pattern(/(?:it|that (?:permanent|creature))(?![\p{L}\p{N}])/iu),
      pattern(/ instead(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    const r = put.ok
      ? put
      : sequence(
          literal('if an effect would put one or more counters on '),
          quiet(family<IrNoun>('noun', { only: ['noun.a-permanent'] })),
          literal(', it puts twice that many of those counters on '),
          pattern(/that (?:creature|permanent)(?![\p{L}\p{N}])/iu),
          pattern(/ instead(?![\p{L}\p{N}])/iu),
          literal('.'),
        )(ctx, pos);
    if (!r.ok) return r;
    const [, what] = r.value;
    if (what.filter.controller !== 'you' || what.count !== undefined || what.plural) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'countersDoubleEachKind',
      args: { what },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.counters-double-you-put`: "If you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or
 * player instead." (Innkeeper's Talent, Vorinclex, Monstrous Raider; CR 614.1a, 122.6a, 614.5, 616.1): every putting of counters of any kind by the controller, on any permanent or any
 * player, each kind doubled on its own. The engine's `countersDouble` with `byYou` and `players`. Not read: another player who puts them, only permanents or only players, "half" or
 * "three times", a missing "instead", a missing period, or more after the sentence.
 */
export const REPLACEMENT_COUNTERS_DOUBLE_YOU_PUT = defineRule<IrAbility>({
  id: 'replacement.counters-double-you-put',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 122.6a (Counters)',
    'CR 614.5 (Replacement Effects)',
  ],
  examples: [
    'If you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or player instead.',
  ],
  rejects: [
    'If an opponent would put one or more counters on a permanent or player, they put half that many of each of those kinds of counters on that permanent or player instead, rounded down.',
    'If you would put one or more counters on a permanent, put twice that many of each of those kinds of counters on that permanent instead.',
    'If you would put one or more counters on a permanent or player, put three times that many of each of those kinds of counters on that permanent or player instead.',
    'If you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or player.',
    'If you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or player instead',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.counters-double-you-put';
    const r = sequence(
      literal('if you would put one or more counters on a permanent or player, '),
      literal('put twice that many of each of those kinds of counters on that permanent or player'),
      pattern(/ instead\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'countersDoubleYouPut',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.counters-halve`: "If an opponent would put one or more counters on a permanent or player, they put half that many of each of those kinds of counters on that permanent
 * or player instead, rounded down." (Vorinclex, Monstrous Raider; CR 614.1a, 122.6a, 614.5): the engine's `countersHalve`. Not read: another player who puts them, only permanents or
 * only players, "twice", "rounded up", a missing "instead", a missing period.
 */
export const REPLACEMENT_COUNTERS_HALVE = defineRule<IrAbility>({
  id: 'replacement.counters-halve',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 122.6a (Counters)',
    'CR 614.5 (Replacement Effects)',
  ],
  examples: [
    'If an opponent would put one or more counters on a permanent or player, they put half that many of each of those kinds of counters on that permanent or player instead, rounded down.',
  ],
  rejects: [
    'If an opponent would put one or more counters on a permanent or player, they put half that many of each of those kinds of counters on that permanent or player instead.',
    'If an opponent would put one or more counters on a permanent or player, they put half that many of each of those kinds of counters on that permanent or player instead, rounded up.',
    'If an opponent would put one or more counters on a permanent, they put half that many of each of those kinds of counters on that permanent instead, rounded down.',
    'If you would put one or more counters on a permanent or player, put half that many of each of those kinds of counters on that permanent or player instead, rounded down.',
    'If an opponent would put one or more counters on a permanent or player, they put twice that many of each of those kinds of counters on that permanent or player instead, rounded down.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.counters-halve';
    const r = sequence(
      literal('if an opponent would put one or more counters on a permanent or player, '),
      literal(
        'they put half that many of each of those kinds of counters on that permanent or player',
      ),
      pattern(/ instead, rounded down\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'countersHalve',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.counters-plus-you-put`: "If you would put one or more counters on a creature or planeswalker you control or on yourself, put that many plus one of each of those kinds
 * of counters on that permanent or player instead." (Lae'zel, Vlaakith's Champion; CR 614.1a, 122.6a, 614.5): the engine's `countersPlus` of every kind, only for the counters the
 * controller puts, on their creatures, planeswalkers and themselves. Not read: another set of permanents, another number, a missing "or on yourself".
 */
export const REPLACEMENT_COUNTERS_PLUS_YOU_PUT = defineRule<IrAbility>({
  id: 'replacement.counters-plus-you-put',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 122.6a (Counters)',
    'CR 614.5 (Replacement Effects)',
  ],
  examples: [
    'If you would put one or more counters on a creature or planeswalker you control or on yourself, put that many plus one of each of those kinds of counters on that permanent or player instead.',
  ],
  rejects: [
    'If you would put one or more counters on a creature or planeswalker you control, put that many plus one of each of those kinds of counters on that permanent instead.',
    'If you would put one or more counters on a creature or planeswalker you control or on yourself, put that many plus two of each of those kinds of counters on that permanent or player instead.',
    'If an opponent would put one or more counters on a creature or planeswalker you control or on yourself, put that many plus one of each of those kinds of counters on that permanent or player instead.',
    'If you would put one or more counters on a creature you control or on yourself, put that many plus one of each of those kinds of counters on that permanent or player instead.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.counters-plus-you-put';
    const r = sequence(
      literal(
        'if you would put one or more counters on a creature or planeswalker you control or on yourself, ',
      ),
      literal(
        'put that many plus one of each of those kinds of counters on that permanent or player',
      ),
      pattern(/ instead\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'countersPlusYouPut',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const COUNTERS_PLUS_REPLACEMENT_RULES = [
  REPLACEMENT_COUNTERS_HALVE,
  REPLACEMENT_COUNTERS_PLUS_YOU_PUT,
  REPLACEMENT_COUNTERS_PLUS,
  REPLACEMENT_COUNTERS_PLUS_EACH_KIND,
  REPLACEMENT_PLAYER_COUNTERS_PLUS,
  REPLACEMENT_COUNTERS_DOUBLE,
  REPLACEMENT_COUNTERS_DOUBLE_EACH_KIND,
  REPLACEMENT_COUNTERS_DOUBLE_YOU_PUT,
].map(quietly);
