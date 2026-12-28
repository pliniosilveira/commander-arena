/**
 * Effect rules of stage P33 (D-149, D-150): what the engine's Angels slice reads. "Proliferate" (CR 701.34), "for each opponent, exile up
 * to one target nonland permanent that player controls until ~ leaves the battlefield" (CR 610.3, 115.1) and the two sentences that say
 * something about the ability before them: "This ability triggers only once each turn." (CR 603.2) and "Spend this mana only to cast an
 * Angel spell." (CR 106.6). The lowering of the ability that holds them reads them; anywhere else they are read and not run.
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type ParseContext,
  pattern,
  quiet,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrFilter, IrFlag, IrNoun, Span } from '../../ir/types';
import {
  BOUNDARY,
  mixedSpellListPhrase,
  permanentPhrase,
  spellPhrase,
  spellTypesAndPhrase,
  subtypeAndOrSpellListPhrase,
  withoutZone,
} from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

/** `effect.proliferate`: "proliferate" (CR 701.34a: choose any number of permanents and/or players, then give each another counter of each kind). */
export const EFFECT_PROLIFERATE = defineRule<Clauses>({
  id: 'effect.proliferate',
  family: 'effect',
  leading: ['proliferate'],
  cites: ['CR 701.34 (Proliferate)', 'CR 701.34a (Proliferate)', 'CR 122.1 (Counters)'],
  examples: ['proliferate', 'Proliferate'],
  rejects: [
    'proliferate twice',
    'proliferate X times',
    'proliferate target creature',
    'proliferates',
    'proliferate it',
    'proliferate and draw a card',
    'proliferating',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`proliferate${BOUNDARY}(?! (?:twice|it|that|target|\\w+ times))`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    // "Proliferate and draw a card" is two instructions, which the sentence's join reads (the clause itself is a whole instruction).
    return {
      ok: true,
      value: [makeClause('effect.proliferate', 'proliferate', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.proliferate-times`: "proliferate X times" (CR 701.34a: the action is done that many times in a row, each with its own choice).
 * The count is a number or the X of the spell or ability.
 */
export const EFFECT_PROLIFERATE_TIMES = defineRule<Clauses>({
  id: 'effect.proliferate-times',
  family: 'effect',
  leading: ['proliferate'],
  cites: ['CR 701.34 (Proliferate)', 'CR 701.34a (Proliferate)', 'CR 107.3 (Variables)'],
  examples: [
    'proliferate X times',
    'Proliferate X times',
    'proliferate three times',
    // Agent Frank Horrigan (CR 701.34a): "twice" is two times.
    'proliferate twice',
  ],
  rejects: [
    'proliferate twice and draw a card',
    'proliferate thrice',
    'proliferate X',
    'proliferate times',
    'proliferate X times and draw a card',
    'proliferate X time',
    'proliferate that many times',
  ],
  parse: single(
    'effect.proliferate-times',
    choice(
      sequence(
        literal('proliferate '),
        family<IrAmount>('amount', { only: ['amount.number', 'amount.x'] }),
        literal(' times'),
      ),
      // "Proliferate twice" (Agent Frank Horrigan): two times, the number said as a word.
      map(
        spanned(pattern(new RegExp(`proliferate twice${BOUNDARY}`, 'iu'))),
        ({ span }): readonly [string, IrAmount, string] => [
          'twice',
          { kind: 'number', value: 2, span },
          '',
        ],
      ),
    ),
    ([, times]) => ({ verb: 'proliferate', args: { times } }),
  ),
});

/**
 * `effect.proliferate-then-again`: "proliferate, then proliferate again" (CR 701.34a: the action is done twice in a row, each with its own choice), the same as "proliferate two
 * times".
 */
export const EFFECT_PROLIFERATE_THEN_AGAIN = defineRule<Clauses>({
  id: 'effect.proliferate-then-again',
  family: 'effect',
  leading: ['proliferate'],
  cites: ['CR 701.34 (Proliferate)', 'CR 701.34a (Proliferate)'],
  examples: ['proliferate, then proliferate again', 'Proliferate, then proliferate again'],
  rejects: [
    'proliferate, then proliferate',
    'proliferate then proliferate again',
    'proliferate, then proliferate again and draw a card',
    'proliferate, then proliferate twice',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`proliferate, then proliferate again${BOUNDARY}`, 'iu')))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = r.value.span;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.proliferate-then-again',
          'proliferate',
          {
            times: { kind: 'number', value: 2, span },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

function flag(rule: string, span: Span): IrFlag {
  return { kind: 'flag', value: true, span, rule };
}

/** " until ~ leaves the battlefield" (CR 610.3): what the effect lasts for. */
export const UNTIL_SOURCE_LEAVES = pattern(
  new RegExp(` until ~ leaves the battlefield${BOUNDARY}`, 'iu'),
);

/**
 * The phrase after "for each opponent, <verb> up to one target " up to and with " that player controls": the noun of the slot with one target
 * for each opponent (CR 115.1, 601.2c). The permanent is whatever phrase of the permanent family names no controller ("that player controls"
 * is the controller). `from` is where the sentence began, for the spans.
 */
export function perOpponentNoun(
  ctx: ParseContext,
  from: number,
  verb: 'exile' | 'destroy' | 'tap' | 'gain control of' | 'return' | 'choose' | 'goad',
  at: number,
  id: string,
  // "for any number of opponents, destroy target ...": nobody has to be chosen and the count is not written, so the text has no "up to one" to point at.
  anyNumberOfOpponents = false,
  // "that opponent controls" (Havoc Eater) names the controller as "that player controls" does.
  controllerWord: 'player' | 'opponent' = 'player',
  // Desecrate Reality (CR 202.3): "... that player controls with an even mana value", read only where the caller asks for it.
  allowParity = false,
  // King Solomon's Frogs (CR 202.3): "... that player controls with mana value 3 or greater", read only where the caller asks for it.
  allowManaValue = false,
) {
  // "that opponent controls" is read by the permanent phrase itself, as the controller of the player the text names (`triggerPlayer`); "that player controls" is left to this function.
  const phrase = spanned(
    satisfy(
      map(permanentPhrase(false, 'all'), withoutZone),
      (filter: IrFilter) =>
        filter.controller === undefined ||
        (controllerWord === 'opponent' && filter.controller === 'triggerPlayer'),
    ),
  )(ctx, at);
  if (!phrase.ok) return phrase;
  const that =
    controllerWord === 'opponent'
      ? phrase.value.value.controller === 'triggerPlayer'
        ? { ok: true as const, pos: phrase.pos }
        : fail(ctx, phrase.pos)
      : pattern(new RegExp(` that ${controllerWord} controls${BOUNDARY}`, 'iu'))(ctx, phrase.pos);
  if (!that.ok) return that;
  const parity = allowParity
    ? optional(
        quiet(pattern(new RegExp(` with an? (odd|even) mana value${BOUNDARY}`, 'iu'))),
        undefined,
      )(ctx, that.pos)
    : null;
  if (parity !== null && !parity.ok) return parity;
  const parityWord = parity?.value?.[1]?.toLowerCase();
  const parityEnd = parity?.ok === true && parity.value !== undefined ? parity.pos : that.pos;
  const manaValue = allowManaValue
    ? pattern(new RegExp(` with mana value (\\d+) or greater${BOUNDARY}`, 'iu'))(ctx, parityEnd)
    : null;
  const end = manaValue?.ok === true ? manaValue.pos : parityEnd;
  const atLeast = manaValue?.ok === true ? Number(manaValue.value[1]) : undefined;
  const filter: IrFilter = {
    ...phrase.value.value,
    zone: 'battlefield',
    controller: 'opponent',
    ...(parityWord === 'odd' || parityWord === 'even' ? { manaValueParity: parityWord } : {}),
    ...(atLeast === undefined ? {} : { manaValue: { cmp: 'atLeast' as const, value: atLeast } }),
  };
  const nounAt =
    from +
    (anyNumberOfOpponents ? `for any number of opponents, ${verb} ` : `for each opponent, ${verb} `)
      .length;
  const oneAt = anyNumberOfOpponents ? nounAt : nounAt + 'up to '.length;
  const noun: IrNoun = {
    kind: 'noun',
    det: 'target',
    filter,
    count: {
      kind: 'number',
      value: 1,
      span: { start: oneAt, end: oneAt + (anyNumberOfOpponents ? 0 : 'one'.length) },
    },
    upTo: true,
    plural: false,
    other: false,
    perOpponent: true,
    span: { start: nounAt, end },
    rule: id,
  };
  return { ok: true as const, value: noun, pos: end };
}

/**
 * `effect.exile-per-opponent`: "for each opponent, exile up to one target nonland permanent that player controls until ~ leaves the
 * battlefield" (CR 115.1, 601.2c, 603.3d: one slot that takes at most one target of each opponent; CR 610.3: the exiled cards return when the
 * source leaves). "Up to one" only, since a player who controls nothing of the kind cannot be chosen; the permanent is whatever
 * phrase of the permanent family names no controller ("that player controls" is the controller), and the "until" is optional.
 */
export const EFFECT_EXILE_PER_OPPONENT = defineRule<Clauses>({
  id: 'effect.exile-per-opponent',
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 610.3 (Duration of Continuous Effects)',
    'CR 603.3d (Handling Triggered Abilities)',
  ],
  examples: [
    'for each opponent, exile up to one target nonland permanent that player controls until ~ leaves the battlefield',
    'for each opponent, exile up to one target creature that player controls',
    'for each opponent, exile up to one target artifact or enchantment that player controls until ~ leaves the battlefield',
    // King Solomon's Frogs (CR 202.3).
    'for each opponent, exile up to one target permanent that player controls with mana value 3 or greater',
  ],
  rejects: [
    'for each opponent, exile up to one target permanent that player controls with mana value 3',
    'for each opponent, exile up to one target permanent that player controls with mana value 3 or less',
    'for each opponent, exile up to one target permanent that player controls with mana value 3 or greater or less',
    'for each opponent, exile up to one target permanent that player controls with mana value x or greater',
    'for each opponent, exile target creature that player controls',
    'for each opponent, exile up to two target creatures that player controls',
    'for each opponent, exile up to one target creature',
    'for each opponent, exile up to one target creature you control',
    'for each opponent, exile up to one target creature an opponent controls',
    'for each opponent, exile up to one target creature that player controls until end of turn',
    'for each opponent, exile up to one target creature that player controls until ~ leaves the battlefield and draw a card',
    'for each player, exile up to one target creature that player controls',
    'for each opponent, destroy up to one target creature that player controls',
    'exile up to one target creature that player controls',
    'for each opponent, exile up to one target card from a graveyard that player controls',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-per-opponent';
    const head = literal('for each opponent, exile up to one target ')(ctx, pos);
    if (!head.ok) return head;
    const noun = perOpponentNoun(ctx, pos, 'exile', head.pos, id, false, 'player', true, true);
    if (!noun.ok) return noun;
    const until = UNTIL_SOURCE_LEAVES(ctx, noun.pos);
    const end = until.ok ? until.pos : noun.pos;
    const span = { start: pos, end };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'exile',
          {
            objects: noun.value,
            ...(until.ok ? { until: flag(id, span) } : {}),
          },
          span,
        ),
      ],
      pos: end,
    };
  },
});

/**
 * `effect.destroy-per-opponent`: "for each opponent, destroy up to one target artifact or enchantment that player controls" (CR 115.1, 601.2c:
 * one slot that takes at most one target of each opponent; CR 701.8a: destroy). The same slot as the exile (D-150), read for destroy (D-273).
 * "Up to one" only: without it each opponent would need a target, and a player who controls nothing of the kind could not be chosen (the engine's
 * slot has no minimum); "up to two" and the other counts are not this slot.
 */
export const EFFECT_DESTROY_PER_OPPONENT = defineRule<Clauses>({
  id: 'effect.destroy-per-opponent',
  family: 'effect',
  leading: ['for'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)', 'CR 701.8a (Destroy)'],
  examples: [
    'for each opponent, destroy up to one target artifact or enchantment that player controls',
    'for each opponent, destroy up to one target creature that player controls',
    'for each opponent, destroy up to one target nonland permanent that player controls',
    'for each opponent, destroy up to one target artifact that player controls',
  ],
  rejects: [
    'for each opponent, destroy target artifact or enchantment that player controls',
    'for each opponent, destroy up to two target artifacts that player controls',
    'for each opponent, destroy up to one target artifact or enchantment',
    'for each opponent, destroy up to one target artifact or enchantment you control',
    'for each opponent, destroy up to one target artifact or enchantment an opponent controls',
    'for each opponent, destroy up to one target artifact or enchantment that player owns',
    'for each opponent, destroy up to one target artifact or enchantment that player controls until end of turn',
    'for each opponent, destroy up to one target artifact or enchantment that player controls and draw a card',
    'for each opponent, destroy up to one target artifact or enchantment that player controls. you draw a card',
    'for each player, destroy up to one target artifact or enchantment that player controls',
    'for each creature, destroy up to one target artifact or enchantment that player controls',
    'for each other opponent, destroy up to one target artifact or enchantment that player controls',
    'for each opponent who controls an artifact, destroy up to one target artifact that player controls',
    "for each opponent, destroy up to one target artifact card in that player's graveyard",
    'for each opponent, destroy up to one target artifact or enchantment that player controls unless they pay {2}',
    'destroy up to one target artifact or enchantment that player controls',
    'for each opponent, destroys up to one target artifact or enchantment that player controls',
    'for each opponent, you may destroy up to one target artifact or enchantment that player controls',
    "for each opponent, destroy up to one target artifact or enchantment that player controls. it can't be regenerated",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.destroy-per-opponent';
    const head = literal('for each opponent, destroy up to one target ')(ctx, pos);
    if (!head.ok) return head;
    const noun = perOpponentNoun(ctx, pos, 'destroy', head.pos, id);
    if (!noun.ok) return noun;
    const span = { start: pos, end: noun.pos };
    return {
      ok: true,
      value: [makeClause(id, 'destroy', { objects: noun.value }, span)],
      pos: noun.pos,
    };
  },
});

/**
 * `effect.destroy-per-player`: "for each player, destroy up to one target creature that player controls" (The Curse of Fenric; CR 115.1, 601.2c): one slot of any number of
 * creatures, no two controlled by the same player (the engine's `differentControllers`), the caster's included. "Up to one" only.
 */
export const EFFECT_DESTROY_PER_PLAYER = defineRule<Clauses>({
  id: 'effect.destroy-per-player',
  family: 'effect',
  leading: ['for'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)', 'CR 701.8a (Destroy)'],
  examples: ['for each player, destroy up to one target creature that player controls'],
  rejects: [
    'for each player, destroy target creature that player controls',
    'for each player, destroy up to one target creature',
    'for each player, destroy up to two target creatures that player controls',
    'for each player, destroy up to one target creature you control',
    'for each player, destroy up to one target artifact or enchantment that player controls',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.destroy-per-player';
    const head = literal('for each player, destroy up to one target creature')(ctx, pos);
    if (!head.ok) return head;
    const that = pattern(new RegExp(` that player controls${BOUNDARY}`, 'iu'))(ctx, head.pos);
    if (!that.ok) return that;
    const span = { start: pos, end: that.pos };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { raw: 'creature', types: ['creature'], zone: 'battlefield' },
      anyNumber: true,
      differentControllers: true,
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos + 'for each player, destroy up to one '.length, end: that.pos },
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'destroy', { objects: noun }, span)],
      pos: that.pos,
    };
  },
});

/**
 * `effect.destroy-any-number-of-opponents`: "for any number of opponents, destroy target nonland permanent that player controls" (Windgrace's Judgment; CR 115.1, 601.2c: one target for
 * each opponent the controller chooses, none for the rest; CR 701.8a: destroy). The same slot as "for each opponent, destroy up to one target ... that player controls" (the engine's
 * `onePerOpponent`: at most one target controlled by each opponent still in the game, and none at all is allowed), read for the words that say the choice of opponents is the
 * caster's. The permanent is whatever phrase of the permanent family names no controller ("that player controls" is the controller). Not read: another verb, a count, "each opponent",
 * "any number of players", a stated controller.
 */
export const EFFECT_DESTROY_ANY_NUMBER_OF_OPPONENTS = defineRule<Clauses>({
  id: 'effect.destroy-any-number-of-opponents',
  family: 'effect',
  leading: ['for'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)', 'CR 701.8a (Destroy)'],
  examples: [
    'for any number of opponents, destroy target nonland permanent that player controls',
    'for any number of opponents, destroy target creature that player controls',
    'for any number of opponents, destroy target artifact or enchantment that player controls',
  ],
  rejects: [
    'for any number of opponents, destroy up to one target creature that player controls',
    'for any number of opponents, destroy target nonland permanent',
    'for any number of opponents, destroy target nonland permanent you control',
    'for any number of opponents, destroy target nonland permanent an opponent controls',
    'for any number of players, destroy target nonland permanent that player controls',
    'for any number of opponents, exile target nonland permanent that player controls',
    'for any number of opponents, destroy two target creatures that player controls',
    'for each opponent, destroy target nonland permanent that player controls',
    'for any number of opponents, destroy target nonland permanent that player controls and draw a card',
    'destroy target nonland permanent that player controls',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.destroy-any-number-of-opponents';
    const head = literal('for any number of opponents, destroy target ')(ctx, pos);
    if (!head.ok) return head;
    const noun = perOpponentNoun(ctx, pos, 'destroy', head.pos, id, true);
    if (!noun.ok) return noun;
    const span = { start: pos, end: noun.pos };
    return {
      ok: true,
      value: [makeClause(id, 'destroy', { objects: noun.value }, span)],
      pos: noun.pos,
    };
  },
});

/**
 * `effect.once-each-turn`: "This ability triggers only once each turn." (CR 603.2, 122.6: a limit on how often the triggered ability before it
 * triggers). It is not an instruction: the lowering of the triggered ability that holds it sets the engine's `oncePerTurn` and drops the
 * sentence; in any other place it is read and not run.
 */
export const EFFECT_ONCE_EACH_TURN = defineRule<Clauses>({
  id: 'effect.once-each-turn',
  family: 'effect',
  leading: ['this'],
  cites: ['CR 603.2 (Handling Triggered Abilities)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'this ability triggers only once each turn',
    'This ability triggers only once each turn',
  ],
  rejects: [
    'this ability triggers only once',
    'this ability triggers only twice each turn',
    'this ability triggers only once each turn and draw a card',
    'this ability triggers once each turn',
    'this ability can be activated only once each turn',
    'this ability triggers only once each combat',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`this ability triggers only once each turn${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.once-each-turn', 'oncePerTurn', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.spend-only`: "Spend this mana only to cast an Angel spell.", "Spend this mana only to cast creature spells.", "Spend this mana
 * only to cast artifact or creature spells." (CR 106.6: a mana ability may restrict what its mana can be spent on; the mana stays in the pool until
 * it empties). It says something about the mana ability before it: the lowering of that ability gives the engine its `spendOnly` (the card
 * types and creature types of the spells it may pay for); anywhere else it is read and not run.
 */
export const EFFECT_SPEND_ONLY = defineRule<Clauses>({
  id: 'effect.spend-only',
  family: 'effect',
  leading: ['spend'],
  cites: ['CR 106.6 (Mana)', 'CR 106.4 (Mana)', 'CR 605.1a (Mana Abilities)'],
  examples: [
    'spend this mana only to cast an Angel spell',
    'spend this mana only to cast a Dragon spell or an Omen spell',
    'spend this mana only to cast creature spells',
    'spend this mana only to cast an artifact or creature spell',
    'spend this mana only to cast a creature spell',
    'spend this mana only to cast Dragon spells',
    // Stage P34 (D-152): the abilities of the permanents of the same kind.
    'spend this mana only to cast Dragon spells or activate abilities of Dragons',
    'spend this mana only to cast artifact spells or activate abilities of artifacts',
    'spend this mana only to cast a Dragon creature spell',
    // Issue 199 (Unclaimed Territory): the creature type the permanent chose as it entered.
    'spend this mana only to cast a creature spell of the chosen type',
    // Issue 151 (Secluded Courtyard): and the abilities of the creatures of that type.
    'spend this mana only to cast a creature spell of the chosen type or activate an ability of a creature source of the chosen type',
    'spend this mana only to cast a spell of the chosen type or activate an ability of a source of the chosen type',
    // D-329: the spells of two card types, joined by "and".
    'spend this mana only to cast instant and sorcery spells',
    // Cormela, Glamour Thief: the same two types joined by "and/or".
    'spend this mana only to cast instant and/or sorcery spells',
    // Séance Board: card types and creature types in one list.
    'spend this mana only to cast instant, sorcery, Demon, and Spirit spells',
    'spend this mana only to cast artifact, Angel, and Demon spells',
    'spend this mana only to cast instant, sorcery, Demon, or Spirit spells',
    'spend this mana only to cast artifact and creature spells',
    // Flamebraider, Primal Beyond: the sources of the spells' creature type, in the plural or with an article.
    'spend this mana only to cast Elemental spells or activate abilities of Elemental sources',
    'spend this mana only to cast an Elemental spell or activate an ability of an Elemental',
    // Ixalli's Lorekeeper: "an ability of a <Type> source", with an article.
    'spend this mana only to cast a Dinosaur spell or activate an ability of a Dinosaur source',
    // Gallifrey Council Chamber: two creature types, said again for the abilities of the permanents.
    'spend this mana only to cast a Time Lord or Alien spell or activate an ability of a Time Lord or Alien',
    // Discreet Retreat (CR 700.12, 106.6): the outlaws, the five creature types.
    'spend this mana only to cast outlaw spells or activate abilities of outlaw sources',
    // Ambulatory Reactor (CR 106.6): one card type and the abilities of the sources of that type.
    'spend this mana only to cast an artifact spell or activate an ability of an artifact source',
    'spend this mana only to cast artifact spells or activate abilities of artifact sources',
    'spend this mana only to cast an outlaw spell',
    // Master of Dark Rites: creature types joined by "and/or".
    'spend this mana only to cast Vampire, Cleric, and/or Demon spells',
    'spend this mana only to cast Vampire and/or Demon spells',
    // Avengers Tower: "or to activate", with the infinitive marker.
    'spend this mana only to cast a Hero spell or to activate an ability of a Hero source',
    'spend this mana only to cast Hero spells or to activate abilities of Hero sources',
    // CR 106.6: card types, then any ability, in either order.
    'spend this mana only to cast an artifact spell or activate an ability',
    'spend this mana only to cast artifact spells or to activate an ability',
    'spend this mana only to activate an ability or cast an artifact spell',
    // Osgood, Operation Double: "an ability of an artifact", as "abilities of artifacts".
    'spend this mana only to cast an artifact spell or activate an ability of an artifact',
  ],
  rejects: [
    'spend this mana only to cast Vampire, Cleric and/or Demon spells',
    'spend this mana only to cast Vampire and/or Vampire spells',
    'spend this mana only to cast Vampire, Cleric, and/or Demon spell',
    'spend this mana only to cast instant and sorcery spell',
    'spend this mana only to cast instant and/or sorcery spell',
    'spend this mana only to cast instant and/or and sorcery spells',
    'spend this mana only to cast instant and sorcery',
    'spend this mana only to cast instant and spells',
    'spend this mana only to cast instant and sorcery and spells',
    'spend this mana only to cast instant, sorcery spells',
    'spend this mana only to cast instant and sorcery spells and draw a card',
    'spend this mana only to cast Demon, Spirit, and Angel spells',
    'spend this mana only to cast instant, sorcery, Demon and Spirit spells',
    'spend this mana only to cast instant, instant, and Demon spells',
    'spend this mana only to cast instant, sorcery, Demon, and Spirit spell',
    'spend this mana only to cast',
    'spend this mana only to cast an Angel',
    'spend this mana only to cast spells',
    'spend this mana only on an Angel spell',
    'spend this mana only to activate abilities',
    'spend this mana only to cast Angel spell',
    'spend this mana only to cast a Dragon spell or an Omen spells',
    'spend this mana only to cast an Angel spells',
    'spend this mana only to cast an Angel spell and draw a card',
    'spend this mana only to cast a spell with flying',
    'spend only this mana to cast an Angel spell',
    'spend this mana only to cast Dragon spells or activate abilities of Elves',
    'spend this mana only to cast Dragon spells or activate abilities of Dragon creatures',
    'spend this mana only to cast Dragon spells or activate abilities',
    'spend this mana only to activate an ability or cast a Dragon spell',
    'spend this mana only to activate an ability or cast spells',
    'spend this mana only to cast an artifact spell or activate an ability you control',
    'spend this mana only to cast Dragon spells or activate abilities of Dragons you control',
    'spend this mana only to cast creature spells or activate abilities of Dragons',
    'spend this mana only to cast a creature spell of the chosen type or activate an ability of a creature source of a chosen type',
    'spend this mana only to cast a creature spell of the chosen type or activate an ability',
    'spend this mana only to cast Elemental spells or activate abilities of Dragon sources',
    'spend this mana only to cast a Hero spell or to activate an ability of a Dragon source',
    'spend this mana only to cast a Hero spell or to activate an ability',
    'spend this mana only to cast a Hero spell or activate to an ability of a Hero source',
    'spend this mana only to cast an Elemental spell or activate an ability of a Dragon',
    'spend this mana only to cast a Time Lord or Alien spell or activate an ability of a Time Lord or Dalek',
    'spend this mana only to cast a Time Lord or Alien spell or activate an ability of a Time Lord',
    'spend this mana only to cast an Elemental spell or activate an ability of an Elemental you control',
    'spend this mana only to cast outlaw spells or activate abilities of Dragon sources',
    'spend this mana only to cast non-outlaw spells',
    'spend this mana only to cast an artifact spell or activate an ability of a creature source',
    'spend this mana only to cast an artifact or creature spell or activate an ability of an artifact source',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.spend-only';
    const forward = literal('spend this mana only to cast ')(ctx, pos);
    // CR 106.6: "activate an ability or cast an artifact spell", the same restriction in the other order.
    const head = forward.ok
      ? forward
      : literal('spend this mana only to activate an ability or cast ')(ctx, pos);
    if (!head.ok) return head;
    const reversed = !forward.ok;
    const article = pattern(/an? /iu)(ctx, head.pos);
    // D-329: "instant and sorcery spells": a list of card types joined by "and", read as the choice "instant or sorcery".
    const andList = article.ok ? null : spanned(spellTypesAndPhrase())(ctx, head.pos);
    // Séance Board: "instant, sorcery, Demon, and Spirit spells", card types and creature types in one list.
    const mixedList = article.ok ? null : spanned(mixedSpellListPhrase())(ctx, head.pos);
    // Master of Dark Rites: "Vampire, Cleric, and/or Demon spells", creature types joined by "and/or".
    const andOrList = article.ok ? null : spanned(subtypeAndOrSpellListPhrase())(ctx, head.pos);
    const phrase =
      andList?.ok === true
        ? andList
        : mixedList?.ok === true
          ? mixedList
          : andOrList?.ok === true
            ? andOrList
            : spanned(spellPhrase(!article.ok))(ctx, article.ok ? article.pos : head.pos);
    if (!phrase.ok) return phrase;
    // "a Dragon spell or an Omen spell" (Maelstrom of the Spirit Dragon): two subtypes, each with its own article and "spell"; the spell is of either.
    const second = article.ok
      ? sequence(pattern(/ or an? /iu), spanned(spellPhrase(false)))(ctx, phrase.pos)
      : null;
    const other = second?.ok === true ? second.value[1].value : null;
    const either = (f: IrFilter): readonly string[] | null =>
      f.types === undefined && f.anyOf === undefined ? (f.subtypes ?? null) : null;
    const first = either(phrase.value.value);
    const rest = other === null ? null : either(other);
    // A spell is named by its card types or its creature types: a color, a quality or a count says more than the engine's restriction.
    const filter: IrFilter =
      first !== null && rest !== null
        ? { ...phrase.value.value, subtypes: [...first, ...rest] }
        : phrase.value.value;
    const phraseEnd =
      first !== null && rest !== null && second?.ok === true ? second.pos : phrase.pos;
    // "spells" with no type says nothing a restriction could use.
    if (
      filter.types === undefined &&
      filter.subtypes === undefined &&
      filter.anyOf === undefined &&
      filter.outlaw !== true &&
      filter.chosen !== 'type'
    ) {
      return fail(ctx, pos);
    }
    // Stage P34 (D-152): "... or activate abilities of Dragons", the abilities of the permanents of the same kind as the spells (CR 106.6).
    // Issue 151 (Secluded Courtyard): "... a creature spell of the chosen type or activate an ability of a creature source of the chosen type": the abilities of the
    // creatures of the type the permanent chose (CR 106.6, 607.2d).
    const chosenAbilities =
      filter.chosen === 'type'
        ? pattern(
            // Eclipsed Realms (CR 106.6, 607.2d): "a spell of the chosen type or activate an ability of a source of the chosen type": any source, a card in another zone too.
            filter.types === undefined
              ? / or activate an ability of a source of the chosen type(?![\p{L}\p{N}])/iu
              : / or activate an ability of a creature source of the chosen type(?![\p{L}\p{N}])/iu,
          )(ctx, phraseEnd)
        : null;
    if (chosenAbilities?.ok === true) {
      const end = chosenAbilities.pos;
      const noun: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter,
        upTo: false,
        plural: true,
        other: false,
        span: phrase.value.span,
        rule: id,
      };
      return {
        ok: true,
        value: [
          makeClause(
            id,
            'spendOnly',
            { spells: noun, alsoAbilities: flag(id, { start: phraseEnd, end }) },
            { start: pos, end },
          ),
        ],
        pos: end,
      };
    }
    // "... or activate abilities of Elemental sources", "... an Elemental spell or activate an ability of an Elemental" (CR 106.6, Flamebraider, Primal Beyond): the
    // sources of the one creature type the spells are of, said as "<Type> sources" or, with an article, "an ability of a <Type>".
    const sourcesEnd = (() => {
      // Discreet Retreat (CR 700.12, 106.6): "outlaw spells or activate abilities of outlaw sources", the sources that are outlaws.
      if (filter.outlaw === true) {
        const o = pattern(
          /(?: or activate abilities of outlaw sources| or activate an ability of an outlaw source)(?![\p{L}\p{N}])/iu,
        )(ctx, phraseEnd);
        return o.ok ? o.pos : null;
      }
      // CR 106.6, 109.2 (Ambulatory Reactor): "an artifact spell or activate an ability of an artifact source": one card type, the ability of any source of that type (a card in
      // another zone too: "source" is not "permanent"), so no `abilitiesOfPermanents`.
      const onlyTypes = filter.subtypes === undefined && filter.types?.length === 1;
      const only = onlyTypes ? filter.types : filter.subtypes;
      if ((filter.types !== undefined && !onlyTypes) || only === undefined || only.length !== 1) {
        return null;
      }
      const m = pattern(
        onlyTypes
          ? /(?: or (?:to )?activate abilities of ([\p{L}]+) sources| or (?:to )?activate an ability of an? ([\p{L}]+) source)(?![\p{L}\p{N}])/iu
          : /(?: or (?:to )?activate abilities of ([\p{L}]+) sources| or (?:to )?activate an ability of an? ([\p{L}]+)(?: source)?)(?![\p{L}\p{N}])/iu,
      )(ctx, phraseEnd);
      if (!m.ok) return null;
      const word = (m.value[1] ?? m.value[2] ?? '').toLowerCase();
      return word === only[0]?.toLowerCase() ? m.pos : null;
    })();
    if (sourcesEnd !== null) {
      const noun: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter,
        upTo: false,
        plural: true,
        other: false,
        span: phrase.value.span,
        rule: id,
      };
      return {
        ok: true,
        value: [
          makeClause(
            id,
            'spendOnly',
            { spells: noun, alsoAbilities: flag(id, { start: phraseEnd, end: sourcesEnd }) },
            { start: pos, end: sourcesEnd },
          ),
        ],
        pos: sourcesEnd,
      };
    }
    // Gallifrey Council Chamber (CR 106.6, 109.2): "a Time Lord or Alien spell or activate an ability of a Time Lord or Alien": the same creature types said again, the
    // permanents that have one of them (no "source", so a permanent).
    if (
      article.ok &&
      filter.types === undefined &&
      filter.outlaw !== true &&
      (filter.anyOf?.length ?? 0) > 1 &&
      filter.anyOf?.every((m) => m.subtypes !== undefined && m.types === undefined) === true
    ) {
      const said = ctx.text.slice(article.pos, phraseEnd).replace(/ spell$/iu, '');
      const again = literal(' or activate an ability of ')(ctx, phraseEnd);
      const second = again.ok ? pattern(/an? /iu)(ctx, again.pos) : again;
      const same = second.ok ? literal(said)(ctx, second.pos) : second;
      if (same.ok && ctx.text.slice(same.pos).trim().replace(/\.$/u, '') === '') {
        const end = same.pos;
        const noun: IrNoun = {
          kind: 'noun',
          det: 'each',
          filter,
          upTo: false,
          plural: true,
          other: false,
          span: phrase.value.span,
          rule: id,
        };
        const at = { start: phraseEnd, end };
        return {
          ok: true,
          value: [
            makeClause(
              id,
              'spendOnly',
              {
                spells: noun,
                alsoAbilities: flag(id, at),
                abilitiesOfPermanents: flag(id, at),
              },
              { start: pos, end },
            ),
          ],
          pos: end,
        };
      }
    }
    // CR 106.6: "an artifact spell or activate an ability": card types alone, then any ability (not "an ability of <something>", read above).
    const typesOnly =
      filter.types !== undefined &&
      filter.subtypes === undefined &&
      filter.anyOf === undefined &&
      filter.chosen === undefined &&
      filter.outlaw !== true;
    const anyAbility = reversed
      ? ({ ok: true, pos: phraseEnd } as const)
      : pattern(/ or (?:to )?activate an ability(?! of )(?![\p{L}\p{N}])/iu)(ctx, phraseEnd);
    if (reversed && !typesOnly) return fail(ctx, pos);
    if (typesOnly && anyAbility.ok) {
      const end = anyAbility.pos;
      const noun: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter,
        upTo: false,
        plural: true,
        other: false,
        span: phrase.value.span,
        rule: id,
      };
      return {
        ok: true,
        value: [
          makeClause(
            id,
            'spendOnly',
            { spells: noun, alsoAnyAbility: flag(id, { start: phraseEnd, end }) },
            { start: pos, end },
          ),
        ],
        pos: end,
      };
    }
    // "... an artifact spell or activate an ability of an artifact": the singular of "abilities of artifacts", for one card type.
    const one =
      filter.subtypes === undefined && filter.types?.length === 1 ? filter.types[0] : null;
    const oneAbility =
      one === null || one === undefined
        ? null
        : pattern(
            new RegExp(` or activate an ability of an? ${one}(?! source)(?![\\p{L}\\p{N}])`, 'iu'),
          )(ctx, phraseEnd);
    if (oneAbility?.ok === true) {
      const end = oneAbility.pos;
      const noun: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter,
        upTo: false,
        plural: true,
        other: false,
        span: phrase.value.span,
        rule: id,
      };
      return {
        ok: true,
        value: [
          makeClause(
            id,
            'spendOnly',
            { spells: noun, alsoAbilities: flag(id, { start: phraseEnd, end }) },
            { start: pos, end },
          ),
        ],
        pos: end,
      };
    }
    const abilities = optional(
      sequence(
        literal(' or activate abilities of '),
        spanned(map(permanentPhrase(true, 'all'), withoutZone)),
      ),
      null,
    )(ctx, phraseEnd);
    if (!abilities.ok) return abilities;
    const named = abilities.value?.[1];
    if (named !== undefined) {
      const same = (a: readonly string[] | undefined, b: readonly string[] | undefined) =>
        JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort());
      const bare = Object.keys(named.value).every((k) => ['types', 'subtypes', 'raw'].includes(k));
      const kinds = Object.keys(filter).every((k) =>
        ['types', 'subtypes', 'raw', 'zone', 'stackKind'].includes(k),
      );
      if (!bare || !kinds || !same(named.value.types, filter.types)) return fail(ctx, pos);
      if (!same(named.value.subtypes, filter.subtypes)) return fail(ctx, pos);
    }
    const end = abilities.pos;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span: phrase.value.span,
      rule: id,
    };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'spendOnly',
          {
            spells: noun,
            ...(named === undefined ? {} : { alsoAbilities: flag(id, { start: phraseEnd, end }) }),
          },
          { start: pos, end },
        ),
      ],
      pos: end,
    };
  },
});

export const ANGEL_EFFECT_RULES = [
  EFFECT_PROLIFERATE_THEN_AGAIN,
  EFFECT_PROLIFERATE,
  EFFECT_PROLIFERATE_TIMES,
  EFFECT_EXILE_PER_OPPONENT,
  EFFECT_DESTROY_PER_OPPONENT,
  EFFECT_DESTROY_PER_PLAYER,
  EFFECT_DESTROY_ANY_NUMBER_OF_OPPONENTS,
  EFFECT_ONCE_EACH_TURN,
  EFFECT_SPEND_ONLY,
].map(quietly);
