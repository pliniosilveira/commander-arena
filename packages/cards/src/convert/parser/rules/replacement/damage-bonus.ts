/**
 * Replacement rule of the Tannuk deck (issue 347): "If a red source you control would deal damage to an opponent or a permanent an opponent controls, it
 * deals that much damage plus 2 instead." (CR 614.1a: "instead" makes it a replacement effect of the permanent; CR 120.3: the same source deals more damage).
 */
import { fail, literal, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrFilter, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { readCreatureType } from '../noun/creature-types';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

const COLOR_WORDS = ['white', 'blue', 'black', 'red', 'green'];
const TYPE_WORDS = ['artifact', 'creature', 'enchantment', 'land', 'planeswalker'];
const WORD = new RegExp(`(${[...COLOR_WORDS, ...TYPE_WORDS].join('|')})(?![\\p{L}\\p{N}])`, 'iu');

/** "red", "red or artifact": a color or a card type of the source, one or more joined by " or " (any one of them is enough, CR 105.2, 205.2a). */
const SOURCE_WORDS: Parser<readonly string[]> = (ctx, pos) => {
  const words: string[] = [];
  let at = pos;
  for (;;) {
    const word = pattern(WORD)(ctx, at);
    if (!word.ok) return word;
    words.push(word.value[1]?.toLowerCase() ?? '');
    at = word.pos;
    const more = literal(' or ')(ctx, at);
    if (!more.ok) break;
    at = more.pos;
  }
  return { ok: true as const, value: words, pos: at };
};

/** The filter of the source: one color or type is the filter itself, several are a disjunction (`anyOf`); the sources are the controller's own. */
function sourceFilter(words: readonly string[]): IrFilter {
  const one = (w: string): IrFilter =>
    COLOR_WORDS.includes(w) ? { raw: w, colors: [w] } : { raw: w, types: [w] };
  const [first] = words;
  if (words.length === 1 && first !== undefined) return { ...one(first), controller: 'you' };
  return { raw: words.join(' or '), anyOf: words.map(one), controller: 'you' };
}

/**
 * `replacement.damage-bonus`: "If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage
 * plus 2 instead.", "If a red or artifact source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much
 * damage plus 1 instead." (CR 614.1a, 120.3, 616.1: combat or not, by a permanent or a spell; the source is a color or a card type, or several joined by "or").
 * The engine's `damageBonus`. Not read: a source of another player or of no player ("a red source"), a source of no color or type ("a source you control"),
 * other recipients ("to a creature", "to any target", "to you"), only combat or noncombat damage, another amount form ("plus X", "twice that much", "double"),
 * "minus", and a missing period.
 */
export const REPLACEMENT_DAMAGE_BONUS = defineRule<IrAbility>({
  id: 'replacement.damage-bonus',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.3 (Damage)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
    'CR 105.2 (Colors)',
  ],
  examples: [
    'If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.',
    'If a red or artifact source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.',
    'If a green source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus three instead.',
    'If an artifact source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.',
  ],
  rejects: [
    'If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead',
    'If a red source would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.',
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.',
    'If a red source an opponent controls would deal damage to you or a permanent you control, it deals that much damage plus 2 instead.',
    'If a red source you control would deal damage to a creature an opponent controls, it deals that much damage plus 2 instead.',
    'If a red source you control would deal damage to an opponent, it deals that much damage plus 2 instead.',
    'If a red source you control would deal damage to any target, it deals that much damage plus 2 instead.',
    'If a red source you control would deal combat damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.',
    'If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus X instead.',
    'If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 0 instead.',
    'If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals twice that much damage instead.',
    'If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage minus 1 instead.',
    'If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead. Draw a card.',
    'If a red or source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-bonus';
    const head = literal('if a')(ctx, pos);
    if (!head.ok) return head;
    // "an artifact source": the article before a vowel.
    const article = pattern(/n? /iu)(ctx, head.pos);
    if (!article.ok) return article;
    const words = spanned(SOURCE_WORDS)(ctx, article.pos);
    if (!words.ok) return words;
    const body = sequence(
      literal(
        ' source you control would deal damage to an opponent or a permanent an opponent controls, ',
      ),
      literal('it deals that much damage plus '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(/ instead(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, words.pos);
    if (!body.ok) return body;
    const [, , amount] = body.value;
    const span = { start: pos, end: body.pos };
    const sources: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: sourceFilter(words.value.value),
      upTo: false,
      plural: false,
      other: false,
      span: words.value.span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageBonus',
      args: { sources, amount: { kind: 'number', value: amount.value, span: amount.span } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: body.pos };
  },
});

/**
 * `replacement.damage-bonus-noncombat`: "If a source you control would deal noncombat damage to an opponent, it deals that much damage plus 2 instead." (Spiked Corridor; CR 614.1a,
 * 120.2b, 120.3, 616.1): the engine's `damageBonus` of every source the controller controls, only for damage that is not combat damage and only for damage dealt to an opponent
 * (not to a permanent an opponent controls). Not read: a source of a color or type ("a red source"), another player's or no player's source, combat damage, damage "to an opponent or
 * a permanent an opponent controls" (`replacement.damage-bonus`), another amount form ("plus X", "twice that much", "minus"), and a missing period.
 */
export const REPLACEMENT_DAMAGE_BONUS_NONCOMBAT = defineRule<IrAbility>({
  id: 'replacement.damage-bonus-noncombat',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.2b (Damage)',
    'CR 120.3 (Damage)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If a source you control would deal noncombat damage to an opponent, it deals that much damage plus 2 instead.',
    'If a source you control would deal noncombat damage to an opponent, it deals that much damage plus 1 instead.',
  ],
  rejects: [
    'If a source you control would deal noncombat damage to an opponent, it deals that much damage plus 2 instead',
    'If a red source you control would deal noncombat damage to an opponent, it deals that much damage plus 2 instead.',
    'If a source would deal noncombat damage to an opponent, it deals that much damage plus 2 instead.',
    'If a source an opponent controls would deal noncombat damage to you, it deals that much damage plus 2 instead.',
    'If a source you control would deal combat damage to an opponent, it deals that much damage plus 2 instead.',
    'If a source you control would deal damage to an opponent, it deals that much damage plus 2 instead.',
    'If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.',
    'If a source you control would deal noncombat damage to a creature, it deals that much damage plus 2 instead.',
    'If a source you control would deal noncombat damage to an opponent, it deals that much damage plus X instead.',
    'If a source you control would deal noncombat damage to an opponent, it deals that much damage plus 0 instead.',
    'If a source you control would deal noncombat damage to an opponent, it deals twice that much damage instead.',
    'If a source you control would deal noncombat damage to an opponent, it deals that much damage plus 2 instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-bonus-noncombat';
    const body = sequence(
      literal('if a source you control would deal noncombat damage to an opponent, '),
      literal('it deals that much damage plus '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(/ instead(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    if (!body.ok) return body;
    const [, , amount] = body.value;
    const span = { start: pos, end: body.pos };
    const sources: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'source', controller: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageBonus',
      args: {
        sources,
        amount: { kind: 'number', value: amount.value, span: amount.span },
        noncombatOnly: { kind: 'flag', value: true, span, rule: id },
        opponentPlayersOnly: { kind: 'flag', value: true, span, rule: id },
      },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: body.pos };
  },
});

/**
 * `replacement.damage-bonus-raise-to-power`: "If a red source you control would deal an amount of noncombat damage less than ~'s power to an opponent, that source deals damage
 * equal to ~'s power instead." (Ojer Axonil, Deepest Might; CR 614.1a, 120.2b, 120.3, 616.1): the engine's `damageBonus` of `atLeastThisPower`. Not read: another color word
 * order, combat damage, another recipient, "greater than".
 */
export const REPLACEMENT_DAMAGE_BONUS_RAISE_TO_POWER = defineRule<IrAbility>({
  id: 'replacement.damage-bonus-raise-to-power',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.2b (Damage)',
    'CR 120.3 (Damage)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    "If a red source you control would deal an amount of noncombat damage less than ~'s power to an opponent, that source deals damage equal to ~'s power instead.",
  ],
  rejects: [
    "If a red source you control would deal an amount of combat damage less than ~'s power to an opponent, that source deals damage equal to ~'s power instead.",
    "If a red source you control would deal an amount of noncombat damage less than ~'s power to a creature, that source deals damage equal to ~'s power instead.",
    "If a red source you control would deal an amount of noncombat damage less than ~'s toughness to an opponent, that source deals damage equal to ~'s toughness instead.",
    "If a red source an opponent controls would deal an amount of noncombat damage less than ~'s power to an opponent, that source deals damage equal to ~'s power instead.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-bonus-raise-to-power';
    const body = pattern(
      /if a (white|blue|black|red|green) source you control would deal an amount of noncombat damage less than ~['’]s power to an opponent, that source deals damage equal to ~['’]s power instead\./iu,
    )(ctx, pos);
    if (!body.ok) return body;
    const span = { start: pos, end: body.pos };
    const color = (body.value[1] ?? '').toLowerCase();
    const sources: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'source', controller: 'you', colors: [color as 'red'] },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    const flag = { kind: 'flag' as const, value: true, span, rule: id };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageBonus',
      args: { sources, atLeastPower: flag, noncombatOnly: flag, opponentPlayersOnly: flag },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: body.pos };
  },
});

/**
 * `replacement.damage-bonus-another`: "If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1
 * instead." (Thor, Asgard's Avenger; CR 614.1a, 120.3, 616.1, 102.2): the engine's `damageBonus` of every source the controller controls except the permanent with the
 * ability (the filter's `other`). Not read: "a source" (`replacement.damage-bonus` words), another player's source, other recipients, only combat or noncombat damage, another amount
 * form ("plus X", "twice that much", "minus"), and a missing period.
 */
export const REPLACEMENT_DAMAGE_BONUS_ANOTHER = defineRule<IrAbility>({
  id: 'replacement.damage-bonus-another',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.3 (Damage)',
    'CR 102.2 (Players)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.',
    'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.',
  ],
  rejects: [
    'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead',
    'If another source would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.',
    'If another source an opponent controls would deal damage to you or a permanent you control, it deals that much damage plus 1 instead.',
    'If another red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.',
    'If another source you control would deal damage to a creature an opponent controls, it deals that much damage plus 1 instead.',
    'If another source you control would deal damage to an opponent, it deals that much damage plus 1 instead.',
    'If another source you control would deal combat damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.',
    'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus X instead.',
    'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 0 instead.',
    'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals twice that much damage instead.',
    'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage minus 1 instead.',
    'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-bonus-another';
    const body = sequence(
      literal(
        'if another source you control would deal damage to an opponent or a permanent an opponent controls, ',
      ),
      literal('it deals that much damage plus '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(/ instead(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    if (!body.ok) return body;
    const [, , amount] = body.value;
    const span = { start: pos, end: body.pos };
    const sources: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'source', controller: 'you' },
      upTo: false,
      plural: false,
      other: true,
      span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageBonus',
      args: { sources, amount: { kind: 'number', value: amount.value, span: amount.span } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: body.pos };
  },
});

/**
 * `replacement.damage-bonus-power`: "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X,
 * where X is ~'s power." (Hawkeye, Young Avenger; CR 614.1a, 120.2b, 120.3, 102.2, 616.1): the engine's `damageBonus` of every source the controller controls, only for damage that is
 * not combat damage, whose extra damage is the power of the permanent with the ability as the replacement applies (`amount: { kind: 'thisPower' }`). Not read: a source of a color,
 * type or another player, other recipients, combat damage, another X, and a missing period.
 */
export const REPLACEMENT_DAMAGE_BONUS_POWER = defineRule<IrAbility>({
  id: 'replacement.damage-bonus-power',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.2b (Damage)',
    'CR 120.3 (Damage)',
    'CR 102.2 (Players)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X, where X is ~'s power.",
  ],
  rejects: [
    "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X, where X is ~'s power",
    "If a source would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X, where X is ~'s power.",
    "If a red source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X, where X is ~'s power.",
    "If a source you control would deal damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X, where X is ~'s power.",
    "If a source you control would deal noncombat damage to an opponent, instead it deals that much damage plus X, where X is ~'s power.",
    "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X, where X is ~'s toughness.",
    "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus 2, where X is ~'s power.",
    "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X, where X is ~'s power. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-bonus-power';
    const body = literal(
      "if a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus x, where x is ~'s power.",
    )(ctx, pos);
    if (!body.ok) return body;
    const span = { start: pos, end: body.pos };
    const flag = { kind: 'flag' as const, value: true, span, rule: id };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageBonus',
      args: {
        sources: damageSources({ raw: 'source', controller: 'you' }, span, id),
        plusPower: flag,
        noncombatOnly: flag,
      },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: body.pos };
  },
});

/**
 * `replacement.damage-double`: "If a source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player
 * instead." (Angrath's Marauders; CR 614.1a, 120.3, 616.1), and the same for a source of a color or card type ("a red source you control"). The engine's
 * `damageDouble`. "If a creature you control would deal damage to a permanent or player, it deals double that damage instead." (Gratuitous Violence) is the same
 * effect for the creatures the controller controls: a permanent on the battlefield (CR 109.2: a card type alone means a permanent), so a spell is not one, and the
 * `permanents` flag keeps that in the lowering. Not read: a source of another player or of no player ("a source", "a creature"), other recipients ("to an
 * opponent", "to a creature"), only combat damage, another amount form ("plus 2", "triple"), and a missing period.
 */
export const REPLACEMENT_DAMAGE_DOUBLE = defineRule<IrAbility>({
  id: 'replacement.damage-double',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.3 (Damage)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
    'CR 109.2 (Objects)',
  ],
  examples: [
    'If a source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.',
    'If a red source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.',
    'If a creature you control would deal damage to a permanent or player, it deals double that damage instead.',
    'If a Wizard you control would deal damage to a permanent or player, it deals double that damage instead.',
    'If a creature you control with a +1/+1 counter on it would deal damage to a permanent or player, it deals double that damage instead.',
  ],
  rejects: [
    'If a creature you control with a -1/-1 counter on it would deal damage to a permanent or player, it deals double that damage instead.',
    'If a Wizard would deal damage to a permanent or player, it deals double that damage instead.',
    'If a Wizard you control would deal combat damage to a permanent or player, it deals double that damage instead.',
    'If a Wizards you control would deal damage to a permanent or player, it deals double that damage instead.',
    'If a Wizard you control would deal damage to a permanent or player, it deals double that damage instead',
    'If a Wizard an opponent controls would deal damage to a permanent or player, it deals double that damage instead.',
    'If a creature you control would deal damage to a permanent or player, it deals double that damage instead',
    'If a creature would deal damage to a permanent or player, it deals double that damage instead.',
    'If a creature an opponent controls would deal damage to a permanent or player, it deals double that damage instead.',
    'If a creature you control would deal combat damage to a permanent or player, it deals double that damage instead.',
    'If a creature you control would deal damage to a player, it deals double that damage instead.',
    'If a creature you control would deal damage to a permanent or player, it deals triple that damage instead.',
    'If a creature you control would deal damage to a permanent or player, it deals double that damage instead. Draw a card.',
    'If a source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player instead',
    'If a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.',
    'If a source you control would deal damage to an opponent, it deals double that damage to that player instead.',
    'If a source you control would deal damage to a creature, it deals double that damage to that creature instead.',
    'If a source you control would deal damage to a permanent or player, it deals triple that damage to that permanent or player instead.',
    'If a source you control would deal damage to a permanent or player, it deals that much damage plus 2 instead.',
    'If a source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-double';
    const head = literal('if a')(ctx, pos);
    if (!head.ok) return head;
    // "a source you control" (any color or type), or "a red source you control" / "an artifact source you control".
    const sourceStart = head.pos + 1;
    // "a creature you control with a +1/+1 counter on it" (Uncivil Unrest, CR 122.1): only those with such a counter as they deal the damage.
    const counted = literal(' creature you control with a +1/+1 counter on it')(ctx, head.pos);
    const creature = literal(
      `${counted.ok ? '' : ' creature you control'} would deal damage to a permanent or player, it deals double that damage instead.`,
    )(ctx, counted.ok ? counted.pos : head.pos);
    if (creature.ok) {
      const span = { start: pos, end: creature.pos };
      const noun = { start: sourceStart, end: sourceStart + 'creature you control'.length };
      const filter: IrFilter = {
        raw: 'creature',
        types: ['creature'],
        controller: 'you',
        ...(counted.ok ? { hasCounter: '+1/+1' } : {}),
      };
      const event: IrClause = {
        kind: 'clause',
        verb: 'damageDouble',
        args: {
          sources: damageSources(filter, noun, id),
          permanents: { kind: 'flag', value: true, span: noun, rule: id },
        },
        optional: false,
        span,
        rule: id,
      };
      return { ok: true, value: replacement(id, span, event), pos: creature.pos };
    }
    // "a Wizard you control" (Trance Kuja, CR 205.3m, 109.2): a creature type is a permanent on the battlefield, as "a creature you control" is.
    const typed = pattern(
      /n? ([A-Z][\p{L}'’-]*) you control would deal damage to a permanent or player, it deals double that damage instead\./u,
    )(ctx, head.pos);
    if (typed.ok) {
      const reading = readCreatureType(typed.value[1] ?? '');
      if (reading === undefined || reading.plural === true) return fail(ctx, pos);
      const span = { start: pos, end: typed.pos };
      const noun = { start: sourceStart, end: typed.pos };
      const filter: IrFilter = {
        raw: reading.type,
        subtypes: [reading.type],
        controller: 'you',
      };
      const event: IrClause = {
        kind: 'clause',
        verb: 'damageDouble',
        args: {
          sources: damageSources(filter, noun, id),
          permanents: { kind: 'flag', value: true, span: noun, rule: id },
        },
        optional: false,
        span,
        rule: id,
      };
      return { ok: true, value: replacement(id, span, event), pos: typed.pos };
    }
    const plain = literal(' source you control')(ctx, head.pos);
    let sources: IrNoun;
    let at: number;
    if (plain.ok) {
      const span = { start: sourceStart, end: plain.pos };
      sources = damageSources({ raw: 'source', controller: 'you' }, span, id);
      at = plain.pos;
    } else {
      const article = pattern(/n? /iu)(ctx, head.pos);
      if (!article.ok) return article;
      const words = spanned(SOURCE_WORDS)(ctx, article.pos);
      if (!words.ok) return words;
      const source = literal(' source you control')(ctx, words.pos);
      if (!source.ok) return source;
      sources = damageSources(sourceFilter(words.value.value), words.value.span, id);
      at = source.pos;
    }
    const body = literal(
      ' would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.',
    )(ctx, at);
    if (!body.ok) return body;
    const span = { start: pos, end: body.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageDouble',
      args: { sources },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: body.pos };
  },
});

/**
 * `replacement.damage-double-any`: "If a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead." (Dictate of the Twin Gods;
 * CR 614.1a, 120.3, 616.1). The engine's `damageDouble` of any source, whoever controls it, to any permanent or player (no recipients, no controller). Not read: a source of a controller,
 * color or type, other recipients, other multipliers, only combat damage, and a missing period.
 */
export const REPLACEMENT_DAMAGE_DOUBLE_ANY = defineRule<IrAbility>({
  id: 'replacement.damage-double-any',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.3 (Damage)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.',
  ],
  rejects: [
    'If a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead',
    'If a source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.',
    'If a red source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.',
    'If a source would deal damage to a player, it deals double that damage to that player instead.',
    'If a source would deal combat damage to a permanent or player, it deals double that damage to that permanent or player instead.',
    'If a source would deal damage to a permanent or player, it deals triple that damage to that permanent or player instead.',
    'If a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-double-any';
    const body = literal(
      'if a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.',
    )(ctx, pos);
    if (!body.ok) return body;
    const span = { start: pos, end: body.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageDouble',
      args: { sources: damageSources({ raw: 'source' }, span, id) },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: body.pos };
  },
});

/**
 * `replacement.damage-double-opponents`: "If a source would deal damage to an opponent, it deals double that damage to that player instead." (Fiendish Duo) and "If a source would deal
 * damage to an opponent or a permanent an opponent controls, that source deals double that damage to that player or permanent instead." (Gisela, Blade of Goldnight; CR 614.1a, 102.2,
 * 120.3, 616.1). The engine's `damageDouble` with `recipients`: any source, whoever controls it, doubled for every opponent of the controller (and, in the second form, for the
 * creatures, planeswalkers and battles they control). Not read: a source of a color, type or controller, other recipients, other multipliers, and a missing period.
 */
export const REPLACEMENT_DAMAGE_DOUBLE_OPPONENTS = defineRule<IrAbility>({
  id: 'replacement.damage-double-opponents',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 102.2 (Players)',
    'CR 120.3 (Damage)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If a source would deal damage to an opponent, it deals double that damage to that player instead.',
    'If a source would deal damage to an opponent or a permanent an opponent controls, that source deals double that damage to that player or permanent instead.',
    'If a source would deal damage to the chosen player or a permanent they control, it deals double that damage instead.',
    // Bitter Feud (CR 607.2d, 614.1a): a source of one of the two chosen players, to the other one or their permanents.
    'If a source controlled by one of the chosen players would deal damage to the other chosen player or a permanent that player controls, that source deals double that damage to that player or permanent instead.',
  ],
  rejects: [
    'If a source controlled by one of the chosen players would deal damage to the other chosen player, that source deals double that damage to that player instead.',
    'If a source controlled by one of the chosen players would deal damage to the other chosen player or a permanent that player controls, that source deals triple that damage to that player or permanent instead.',
    'If a source would deal damage to an opponent, it deals double that damage to that player instead',
    'If a source you control would deal damage to an opponent, it deals double that damage to that player instead.',
    'If a red source would deal damage to an opponent, it deals double that damage to that player instead.',
    'If a source would deal damage to you, it deals double that damage to that player instead.',
    'If a source would deal damage to an opponent, it deals triple that damage to that player instead.',
    'If a source would deal damage to an opponent or a permanent an opponent controls, that source deals double that damage to that player instead.',
    'If a source would deal damage to an opponent, it deals double that damage to that player instead. Draw a card.',
    'If a source would deal combat damage to an opponent, it deals double that damage to that player instead.',
    'If a source would deal damage to the chosen player or a permanent they control, it deals triple that damage instead.',
    'If a source would deal damage to the chosen player, it deals double that damage instead.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-double-opponents';
    const players = literal(
      'if a source would deal damage to an opponent, it deals double that damage to that player instead.',
    )(ctx, pos);
    // Sawhorn Nemesis (CR 607.2d, 614.1a): "the chosen player or a permanent they control", the player the permanent chose as it entered.
    const chosen = literal(
      'if a source would deal damage to the chosen player or a permanent they control, it deals double that damage instead.',
    )(ctx, pos);
    // Bitter Feud (CR 607.2d, 614.1a): the two players the permanent chose as it entered.
    const feud = literal(
      'if a source controlled by one of the chosen players would deal damage to the other chosen player or a permanent that player controls, that source deals double that damage to that player or permanent instead.',
    )(ctx, pos);
    if (feud.ok) {
      const span = { start: pos, end: feud.pos };
      const event: IrClause = {
        kind: 'clause',
        verb: 'damageDouble',
        args: {
          sources: damageSources({ raw: 'source' }, span, id),
          betweenChosenPlayers: { kind: 'flag', value: true, span, rule: id },
        },
        optional: false,
        span,
        rule: id,
      };
      return { ok: true, value: replacement(id, span, event), pos: feud.pos };
    }
    const both = players.ok
      ? players
      : chosen.ok
        ? chosen
        : literal(
            'if a source would deal damage to an opponent or a permanent an opponent controls, that source deals double that damage to that player or permanent instead.',
          )(ctx, pos);
    if (!both.ok) return both;
    const span = { start: pos, end: both.pos };
    const flag = { kind: 'flag' as const, value: true, span, rule: id };
    if (chosen.ok) {
      const event: IrClause = {
        kind: 'clause',
        verb: 'damageDouble',
        args: {
          sources: damageSources({ raw: 'source' }, span, id),
          toChosenPlayer: flag,
        },
        optional: false,
        span,
        rule: id,
      };
      return { ok: true, value: replacement(id, span, event), pos: both.pos };
    }
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageDouble',
      args: {
        sources: damageSources({ raw: 'source' }, span, id),
        toOpponents: flag,
        ...(players.ok ? { opponentPlayersOnly: flag } : {}),
      },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: both.pos };
  },
});

/** The noun of the sources of a damage replacement: each source the filter matches. */
function damageSources(
  filter: IrFilter,
  span: { start: number; end: number },
  rule: string,
): IrNoun {
  return {
    kind: 'noun',
    det: 'each',
    filter,
    upTo: false,
    plural: false,
    other: false,
    span,
    rule,
  };
}

/**
 * `replacement.damage-bonus-counters`: "If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus an
 * amount of damage equal to the number of fire counters on ~ instead." (Fated Firepower; CR 614.1a, 120.3, 616.1, 122.1): the engine's `damageBonus` of that many counters,
 * read as it applies. Not read: another recipient, another amount, counters on something else, only combat or noncombat damage, and a missing period.
 */
export const REPLACEMENT_DAMAGE_BONUS_COUNTERS = defineRule<IrAbility>({
  id: 'replacement.damage-bonus-counters',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.3 (Damage)',
    'CR 122.1 (Counters)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus an amount of damage equal to the number of fire counters on ~ instead.',
  ],
  rejects: [
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus an amount of damage equal to the number of fire counters on ~ instead',
    'If a source you control would deal damage to an opponent, it deals that much damage plus an amount of damage equal to the number of fire counters on ~ instead.',
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus an amount of damage equal to the number of creatures you control instead.',
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus an amount of damage equal to the number of fire counters on it instead.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-bonus-counters';
    const body = pattern(
      /if a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus an amount of damage equal to the number of ([a-z]+) counters on ~ instead\./iu,
    )(ctx, pos);
    if (!body.ok) return body;
    const span = { start: pos, end: body.pos };
    const counter = (body.value[1] ?? '').toLowerCase();
    const sources: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'source', controller: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageBonus',
      args: { sources, plusCounters: { kind: 'counterSpec', name: counter, span, rule: id } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: body.pos };
  },
});

/**
 * `replacement.damage-double-chosen-type`: "Double all damage that sources you control of the chosen type would deal." (Collective Inferno; CR 614.1a, 701.10g, 607.2d,
 * 120.3): the engine's `damageDouble` of the sources of the creature type chosen as it entered, to any recipient. Not read: "triple", another controller, "half", a
 * recipient, only combat or noncombat damage.
 */
export const REPLACEMENT_DAMAGE_DOUBLE_CHOSEN_TYPE = defineRule<IrAbility>({
  id: 'replacement.damage-double-chosen-type',
  family: 'replacement',
  leading: ['double'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 701.10g (Double)',
    'CR 607.2d (Linked Abilities)',
    'CR 120.3 (Damage)',
  ],
  examples: ['Double all damage that sources you control of the chosen type would deal.'],
  rejects: [
    'Double all damage that sources you control of the chosen type would deal',
    'Double all damage that sources you control would deal.',
    'Double all combat damage that sources you control of the chosen type would deal.',
    'Double all damage that sources of the chosen type would deal.',
    'Double all damage that sources you control of the chosen color would deal.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-double-chosen-type';
    const body = literal(
      'double all damage that sources you control of the chosen type would deal.',
    )(ctx, pos);
    if (!body.ok) return body;
    const span = { start: pos, end: body.pos };
    const sources: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'source', controller: 'you', chosen: 'type' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageDouble',
      args: { sources },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: body.pos };
  },
});

export const DAMAGE_BONUS_REPLACEMENT_RULES = [
  REPLACEMENT_DAMAGE_BONUS_COUNTERS,
  REPLACEMENT_DAMAGE_DOUBLE_CHOSEN_TYPE,
  REPLACEMENT_DAMAGE_BONUS,
  REPLACEMENT_DAMAGE_BONUS_NONCOMBAT,
  REPLACEMENT_DAMAGE_BONUS_RAISE_TO_POWER,
  REPLACEMENT_DAMAGE_BONUS_ANOTHER,
  REPLACEMENT_DAMAGE_BONUS_POWER,
  REPLACEMENT_DAMAGE_DOUBLE,
  REPLACEMENT_DAMAGE_DOUBLE_ANY,
  REPLACEMENT_DAMAGE_DOUBLE_OPPONENTS,
].map(quietly);
