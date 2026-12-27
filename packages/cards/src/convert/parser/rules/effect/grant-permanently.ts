/**
 * Effect rule of the Blood Rites deck (Clavileño, First of the Blessed): "It gains \"When ~ dies, ...\"" with no duration, a triggered ability given to the object for the rest of the game.
 */
import { fail, literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrArg, IrDuration, IrNoun, IrQuotedAbility } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause, single } from './operands';

const ID = 'effect.gains-triggered-ability-permanently';

/** A quoted triggered ability: an activated or a mana ability given for good is not read. */
const TRIGGERED_QUOTE: Parser<IrQuotedAbility> = (ctx, pos) => {
  const read = readQuotedAbility(ctx, pos, { mana: false });
  if (!read.ok) return read;
  return read.value.ability.kind === 'triggered' ? read : fail(ctx, pos);
};

/**
 * `effect.gains-triggered-ability-permanently`: "it gains \"When ~ dies, draw a card.\"" (CR 611.2a, 613.1f, 611.2c: an effect of a resolving ability with no duration lasts for the rest
 * of the game, and the permanent is the one named as the effect resolves; the abilities it has are read in layer 6). The subject is "it", the permanent an earlier sentence of the ability
 * named, or "~" (Summon: Primal Odin's second chapter); the words in quotes are one triggered ability, read as an ability of the permanent that has it. The engine's `grantAbility` with the duration `permanent`. Not read: a duration, a
 * keyword with it, a target or a group as the subject, an activated or a mana ability, "has", two abilities.
 */
export const EFFECT_GAINS_TRIGGERED_ABILITY_PERMANENTLY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['it', '~'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'it gains "When ~ dies, draw a card."',
    'it gains "When ~ dies, draw a card and create a tapped 4/3 white and black Vampire Demon creature token with flying."',
    'it gains "Whenever ~ attacks, you gain 1 life."',
    '~ gains "Whenever ~ deals combat damage to a player, that player loses the game."',
  ],
  rejects: [
    'it gains "When ~ dies, draw a card." until end of turn',
    'it gains flying and "When ~ dies, draw a card."',
    'it gains "{T}: Add {G}."',
    'it gains "{T}: Draw a card."',
    'it has "When ~ dies, draw a card."',
    'it gains "When ~ dies, draw a card',
    'it gains flying',
    'they gain "When ~ dies, draw a card."',
    'target creature gains "When ~ dies, draw a card."',
  ],
  parse: single(
    ID,
    sequence(
      family<IrNoun>('noun', { only: ['noun.it', 'noun.self'] }),
      literal(' gains '),
      TRIGGERED_QUOTE,
    ),
    ([objects, , ability]) => ({ verb: 'grantAbilityPermanently', args: { objects, ability } }),
  ),
});

const WITH_HASTE_ID = 'effect.it-gains-haste-and-triggered-ability';

/**
 * `effect.it-gains-haste-and-triggered-ability`: "It gains haste and \"When ~ dies, draw a card.\"" after the instruction that made a token (Jaxis, the Troublemaker; CR 608.2c, 611.2a,
 * 613.1f, 702.10, 111.1): the token made gets haste and the one triggered ability for good. Both are read only as about the token made (the lowering of "it gains haste" after a token);
 * "it" elsewhere is not lowered. Not read: another keyword, a duration, an activated or a mana ability, another subject, the ability first.
 */
export const EFFECT_IT_GAINS_HASTE_AND_TRIGGERED_ABILITY = defineRule<Clauses>({
  id: WITH_HASTE_ID,
  family: 'effect',
  leading: ['it'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 702.10 (Haste)',
  ],
  examples: ['it gains haste and "When ~ dies, draw a card."'],
  rejects: [
    'it gains haste and "When ~ dies, draw a card." until end of turn',
    'it gains flying and "When ~ dies, draw a card."',
    'it gains haste and "{T}: Add {G}."',
    'it gains haste and "{T}: Draw a card."',
    'it has haste and "When ~ dies, draw a card."',
    'it gains haste and "When ~ dies, draw a card',
    'they gain haste and "When ~ dies, draw a card."',
    'target creature gains haste and "When ~ dies, draw a card."',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.it'] }),
      literal(' gains '),
      spanned(literal('haste')),
      literal(' and '),
      TRIGGERED_QUOTE,
    )(ctx, pos);
    if (!r.ok) return r;
    const [objects, , haste, , ability] = r.value;
    const keyword: IrArg = {
      kind: 'keywordName',
      name: 'haste',
      span: haste.span,
      rule: WITH_HASTE_ID,
    };
    return {
      ok: true,
      value: [
        {
          ...makeClause(WITH_HASTE_ID, 'grantKeywordToMade', { keyword }, haste.span),
          connector: 'and' as const,
        },
        makeClause(WITH_HASTE_ID, 'grantAbilityPermanently', { objects, ability }, ability.span),
      ],
      pos: r.pos,
    };
  },
});

/** A quoted activated or mana ability: a triggered one is `effect.gains-triggered-ability-permanently`'s. */
const ACTIVATED_QUOTE: Parser<IrQuotedAbility> = (ctx, pos) => {
  const read = readQuotedAbility(ctx, pos, { mana: true });
  if (!read.ok) return read;
  return read.value.ability.kind === 'activated' ? read : fail(ctx, pos);
};

const ACTIVATED_ID = 'effect.gains-activated-ability-permanently';

/**
 * `effect.gains-activated-ability-permanently`: "~ gains \"{T}: Add {C}.\"", "~ gains \"{2}, {T}: Create a 0/0 colorless Construct artifact creature token with '~ gets +1/+1 for each
 * artifact you control.'\"" (Urza's Saga chapters I and II; CR 611.2a, 613.1f, 602.1, 605.1a: an effect of a resolving ability with no duration lasts for the rest of the game, and the
 * permanent has the ability as its own, read in layer 6). The subject is the permanent with the ability ("~"); the words in quotes are one activated or mana ability. The
 * engine's `grantAbility` with the duration `permanent`. Not read: a duration, a keyword with it, "it" (the rule of a returned card reads its mana ability) or a target or a group as the subject,
 * a triggered ability (the other rule), a static one, "has", two abilities.
 */
export const EFFECT_GAINS_ACTIVATED_ABILITY_PERMANENTLY = defineRule<Clauses>({
  id: ACTIVATED_ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 602.1 (Activating Activated Abilities)',
    'CR 605.1a (Mana Abilities)',
  ],
  examples: [
    '~ gains "{T}: Add {C}."',
    '~ gains "{T}: Add {G}."',
    '~ gains "{1}, {T}: Draw a card."',
    '~ gains "{2}, {T}: Create a 0/0 colorless Construct artifact creature token with \'~ gets +1/+1 for each artifact you control.\'"',
  ],
  rejects: [
    '~ gains "{T}: Add {C}." until end of turn',
    '~ gains flying and "{T}: Add {C}."',
    '~ gains "When ~ dies, draw a card."',
    '~ gains "{T}: Add {C}',
    '~ gains flying',
    '~ has "{T}: Add {C}."',
    'it gains "{1}, {T}: Draw a card."',
    'they gain "{T}: Add {C}."',
    'target creature gains "{T}: Add {C}."',
    '~ gains "{T}: Add {C}." and "{1}, {T}: Draw a card."',
  ],
  parse: single(
    ACTIVATED_ID,
    sequence(family<IrNoun>('noun', { only: ['noun.self'] }), literal(' gains '), ACTIVATED_QUOTE),
    ([objects, , ability]) => ({ verb: 'grantAbilityPermanently', args: { objects, ability } }),
  ),
});

/** A quoted static ability that says only "~ can't be sacrificed" (no period inside the quotes, as Stilt-Man writes it). */
const CANT_BE_SACRIFICED_QUOTE: Parser<IrQuotedAbility> = (ctx, pos) => {
  const read = readQuotedAbility(ctx, pos, { mana: false, statics: true, unpunctuated: true });
  if (!read.ok) return read;
  const ability = read.value.ability;
  if (ability.kind !== 'static') return fail(ctx, pos);
  const statement = ability.statement;
  return statement.effects.length === 1 &&
    statement.effects[0]?.kind === 'cantBeSacrificed' &&
    statement.also === undefined &&
    statement.condition === undefined
    ? read
    : fail(ctx, pos);
};

/**
 * `effect.gains-cant-be-sacrificed`: "it gains \"~ can't be sacrificed\" until the end of your next turn" (Stilt-Man, Towering Terror; CR 611.2a, 613.1f, 701.21a, 101.2, 500.1): the permanent an
 * earlier sentence named (the one it gained control of) has the static ability `cantBeSacrificed` through the end of the next turn of the controller. The engine's `grantAbility` with the duration
 * `untilEndOfYourNextTurn`. Not read: another duration or none, another quoted ability or two, a keyword with it, a target or a group as the subject.
 */
export const EFFECT_GAINS_CANT_BE_SACRIFICED = defineRule<Clauses>({
  id: 'effect.gains-cant-be-sacrificed',
  family: 'effect',
  leading: ['it'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 701.21a (Sacrifice)',
    'CR 101.2 (Golden Rules)',
    'CR 500.1 (Beginning of the Turn)',
  ],
  examples: [
    'it gains "~ can\'t be sacrificed" until the end of your next turn',
    'it gains "~ can\'t be sacrificed." until the end of your next turn',
  ],
  rejects: [
    'it gains "~ can\'t be sacrificed"',
    'it gains "~ can\'t be sacrificed" until end of turn',
    'it gains "~ can\'t be sacrificed" until your next turn',
    'it gains "~ can\'t be sacrificed or exiled" until the end of your next turn',
    'it gains "~ can\'t be sacrificed" and flying until the end of your next turn',
    'it gains flying until the end of your next turn',
    'it gains "Draw a card" until the end of your next turn',
    'they gain "~ can\'t be sacrificed" until the end of your next turn',
    'target creature gains "~ can\'t be sacrificed" until the end of your next turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.it'] }),
      literal(' gains '),
      CANT_BE_SACRIFICED_QUOTE,
      spanned(literal(' until the end of your next turn')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [objects, , ability, ended] = r.value;
    const id = 'effect.gains-cant-be-sacrificed';
    const duration: IrDuration = {
      kind: 'duration',
      scope: 'untilEndOfNextTurn',
      span: ended.span,
      rule: id,
    };
    return {
      ok: true,
      value: [
        { ...makeClause(id, 'grantCantBeSacrificed', { objects, ability }, ended.span), duration },
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.return-exiled-card-tapped`: "return the exiled card to the battlefield tapped" (Timothar, Baron of Bats; CR 400.7, 110.2a, 608.2c, 603.7c): in the ability an effect gives a
 * token, "the exiled card" is the card the resolution that gave the ability exiled; if it is still in exile it enters tapped under the control of the player performing the effect. The
 * engine's `moveToZone` of `exiledThisResolution`. Not read: more than one card, another zone, "untapped" or no state, a control ("under its owner's control", "under your control"), a
 * card exiled with a permanent (`effect.return-exiled-card` reads that one), an effect that goes on after the word "tapped".
 */
export const EFFECT_RETURN_EXILED_CARD_TAPPED = defineRule<Clauses>({
  id: 'effect.return-exiled-card-tapped',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 400.7 (General)',
    'CR 110.2a (Permanents)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
  ],
  examples: ['return the exiled card to the battlefield tapped'],
  rejects: [
    'return the exiled cards to the battlefield tapped',
    "return the exiled card to its owner's hand",
    'return the exiled card to the battlefield',
    'return the exiled card to the battlefield untapped',
    "return the exiled card to the battlefield tapped under its owner's control",
    'return the exiled card to the battlefield tapped and draw a card',
    'return a card exiled with ~ to the battlefield tapped',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /return the exiled card to the battlefield tapped(?![\p{L}\p{N}])(?!\s+(?:and|under))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'effect.return-exiled-card-tapped';
    const span = r.value.span;
    const objects: IrNoun = {
      kind: 'noun',
      det: 'resolutionExiled',
      filter: { raw: 'the exiled card' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    const to: IrArg = { kind: 'zoneSpec', zone: 'battlefield', tapped: true, span, rule: id };
    return { ok: true, value: [makeClause(id, 'return', { objects, to }, span)], pos: r.pos };
  },
});

/**
 * `effect.lead-grants-it-triggered-ability`: "Until end of turn, it gains \"Whenever ~ deals combat damage to a player, draw a card.\"" (Family's Favor; CR 611.2a, 613.1f, 611.2c): the
 * permanent an earlier sentence named (a target of the ability) has a triggered ability for the turn. The engine's `grantAbility` with the duration `untilEndOfTurn`, as for a target. Not
 * read: another duration or none, a keyword or a pump with it, a target or a group as the subject, an activated or a mana ability, "has".
 */
export const EFFECT_LEAD_GRANTS_IT_TRIGGERED_ABILITY = defineRule<Clauses>({
  id: 'effect.lead-grants-it-triggered-ability',
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Until end of turn, it gains "When ~ dies, draw a card."',
    'Until end of turn, it gains "Whenever ~ deals combat damage to a player, remove a shield counter from it. If you do, draw a card."',
  ],
  rejects: [
    'Until end of turn, it gains "When ~ dies, draw a card',
    'Until end of turn, it gains flying',
    'Until end of turn, it gains "{T}: Add {G}."',
    'Until end of turn, it has "When ~ dies, draw a card."',
    'Until your next turn, it gains "When ~ dies, draw a card."',
    'Until end of turn, they gain "When ~ dies, draw a card."',
    'Until end of turn, target creature gains "When ~ dies, draw a card."',
    'it gains "When ~ dies, draw a card." until end of turn',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.lead-grants-it-triggered-ability';
    const duration = family<IrDuration>('duration')(ctx, pos);
    if (!duration.ok) return duration;
    if (duration.value.scope !== 'untilEndOfTurn') return fail(ctx, pos);
    const head = sequence(
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.it'] }),
      literal(' gains '),
    )(ctx, duration.pos);
    if (!head.ok) return head;
    const quoted = TRIGGERED_QUOTE(ctx, head.pos);
    if (!quoted.ok) return quoted;
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            id,
            'grantAbility',
            { objects: head.value[1], ability: quoted.value },
            quoted.value.span,
          ),
          duration: duration.value,
        },
      ],
      pos: quoted.pos,
    };
  },
});

export const GRANT_PERMANENTLY_EFFECT_RULES = [
  EFFECT_GAINS_TRIGGERED_ABILITY_PERMANENTLY,
  EFFECT_IT_GAINS_HASTE_AND_TRIGGERED_ABILITY,
  EFFECT_GAINS_ACTIVATED_ABILITY_PERMANENTLY,
  EFFECT_LEAD_GRANTS_IT_TRIGGERED_ABILITY,
  EFFECT_GAINS_CANT_BE_SACRIFICED,
  EFFECT_RETURN_EXILED_CARD_TAPPED,
];
