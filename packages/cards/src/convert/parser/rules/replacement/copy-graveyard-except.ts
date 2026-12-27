/**
 * Replacement rule of issue 77 (Voq, Torchbearer): "You may have ~ enter as a copy of a creature card in a graveyard, except he's a Klingon Spy in addition to his other types and has
 * menace." (CR 614.12, 707.2, 707.9b, 404.1: the permanent enters as a copy of a card in a graveyard, and the creature types and the keywords the exception names are part of its
 * copiable values.)
 */
import { choice, fail, literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrKeywordList, IrNoun, IrTypeList } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { CREATURE_TYPES } from '../noun/creature-types';
import { graveyardPhrase } from '../noun/phrases';
import { LAND_TYPES } from '../noun/subtypes';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.enters-as-copy-graveyard-except`: "You may have ~ enter as a copy of a creature card in a graveyard, except he's a Klingon Spy in addition to his other types and has
 * menace." The copy lasts for good (no duration is said). "in a graveyard" is any player's graveyard (the engine's `entersAsCopy` with `fromGraveyard` and `anyGraveyard`), "in your
 * graveyard" the controller's. The exception is one or more creature types "in addition to <pronoun> other types" and, optionally, "and has" keywords; the pronouns agree. Not read:
 * another owner, a card type or a name in the exception, keywords without the types.
 */
export const REPLACEMENT_ENTERS_AS_COPY_GRAVEYARD_EXCEPT = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-graveyard-except',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    "You may have ~ enter as a copy of a creature card in a graveyard, except he's a Klingon Spy in addition to his other types and has menace.",
    "You may have ~ enter as a copy of a creature card in your graveyard, except it's a Zombie in addition to its other types.",
    // Echoing Deeps (CR 205.3i): a land card, a land type, entering tapped.
    "You may have ~ enter tapped as a copy of any land card in a graveyard, except it's a Cave in addition to its other types.",
    'You may have ~ enter as a copy of a creature card in a graveyard, except she’s a Vampire in addition to her other types and has flying.',
  ],
  rejects: [
    "You may have ~ enter as a copy of a creature card in a graveyard, except he's a Klingon Spy in addition to his other types and has menace",
    "You may have ~ enter as a copy of a creature card in a graveyard, except he's a Klingon Spy in addition to her other types and has menace.",
    "You may have ~ enter as a copy of a creature card in a graveyard, except he's a Goblinoid in addition to his other types.",
    "You may have ~ enter as a copy of any land card in a graveyard, except it's a Zombie in addition to its other types.",
    "You may have ~ enter as a copy of a creature card in a graveyard, except he's an artifact in addition to his other types.",
    "You may have ~ enter as a copy of a creature card in an opponent's graveyard, except he's a Klingon in addition to his other types.",
    'You may have ~ enter as a copy of a creature card in a graveyard, except he has menace.',
    "You may have ~ enter as a copy of a creature card in a graveyard, except he's a Klingon Spy in addition to his other types and has menace. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-graveyard-except';
    const head = pattern(/you may have ~ enter (tapped )?as a copy of (?:a|any) /iu)(ctx, pos);
    if (!head.ok) return head;
    const tapped = head.value[1] !== undefined;
    // "in a graveyard" (no owner) is every player's graveyard; "in your graveyard" the controller's. Another owner is not read.
    const kind = spanned(choice(graveyardPhrase(false, 'inAny'), graveyardPhrase(false, 'in')))(
      ctx,
      head.pos,
    );
    if (!kind.ok) return kind;
    const owner = kind.value.value.controller;
    if (owner !== undefined && owner !== 'you') return fail(ctx, pos);
    const types = sequence(
      pattern(/, except (he|she|it)['’]s an? /iu),
      spanned(pattern(/[A-Z][a-z]+(?: [A-Z][a-z]+)*(?![\p{L}\p{N}])/u)),
      pattern(/ in addition to (his|her|its) other types/u),
    )(ctx, kind.pos);
    if (!types.ok) return types;
    const pronoun = (types.value[0][1] ?? '').toLowerCase();
    const possessive = types.value[2][1] ?? '';
    const agrees = { he: 'his', she: 'her', it: 'its' } as const;
    if (agrees[pronoun as keyof typeof agrees] !== possessive) return fail(ctx, pos);
    const subtypes = types.value[1].value[0].split(' ');
    // The exception names types of the kind copied: land types for a land card, creature types for a creature card.
    const known = kind.value.value.types?.includes('land') === true ? LAND_TYPES : CREATURE_TYPES;
    if (!subtypes.every((s) => known.has(s))) return fail(ctx, pos);
    const gains = optional(
      map(sequence(literal(' and has '), spanned(KEYWORD_WORDS)), ([, words]) => words),
      null,
    )(ctx, types.pos);
    if (!gains.ok) return gains;
    const end = literal('.')(ctx, gains.pos);
    if (!end.ok) return end;
    const span = { start: pos, end: end.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: kind.value.value,
      upTo: false,
      plural: false,
      other: false,
      span: kind.value.span,
      rule: id,
    };
    const exceptTypes: IrTypeList = {
      kind: 'typeList',
      subtypes,
      additive: true,
      span: types.value[1].span,
      rule: id,
    };
    const gained: IrKeywordList | null =
      gains.value === null
        ? null
        : { kind: 'keywordList', names: gains.value.value, span: gains.value.span, rule: id };
    const flag = { kind: 'flag' as const, value: true, span, rule: id };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: { kind: 'flag', value: false, span, rule: id },
        exceptTypes,
        fromGraveyard: flag,
        ...(tapped ? { tapped: flag } : {}),
        ...(owner === undefined ? { anyGraveyard: flag } : {}),
        ...(gained === null ? {} : { gains: gained }),
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: end.pos };
  },
});

/**
 * `replacement.enters-as-copy-graveyard-plain`: "You may have ~ enter as a copy of any creature card in a graveyard." (Body Double; CR 614.12, 707.2, 404.1): the plain form of the rule
 * above, with no exception. "in a graveyard" is any player's graveyard, "in your graveyard" the controller's; the copy lasts for good.
 */
export const REPLACEMENT_ENTERS_AS_COPY_GRAVEYARD = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-graveyard-plain',
  family: 'replacement',
  leading: ['you'],
  cites: ['CR 614.12 (Replacement Effects)', 'CR 707.2 (Copying Objects)', 'CR 404.1 (Graveyard)'],
  examples: [
    'You may have ~ enter as a copy of any creature card in a graveyard.',
    'You may have ~ enter as a copy of a creature card in a graveyard.',
    'You may have ~ enter as a copy of any creature card in your graveyard.',
  ],
  rejects: [
    'You may have ~ enter as a copy of any creature card in a graveyard',
    "You may have ~ enter as a copy of any creature card in an opponent's graveyard.",
    'You may have ~ enter as a copy of any creature card in a graveyard that was put there from the battlefield this turn.',
    'You may have ~ enter as a copy of any creature card in a graveyard until end of turn.',
    'You may have ~ enter as a copy of any creature card in a graveyard. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-graveyard-plain';
    const head = pattern(/you may have ~ enter as a copy of (?:any|a) /iu)(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(choice(graveyardPhrase(false, 'inAny'), graveyardPhrase(false, 'in')))(
      ctx,
      head.pos,
    );
    if (!kind.ok) return kind;
    const owner = kind.value.value.controller;
    if (owner !== undefined && owner !== 'you') return fail(ctx, pos);
    // "... that was put there from the battlefield this turn" is read only with the exception of `replacement.enters-as-copy-graveyard`.
    if (kind.value.value.putFromBattlefieldThisTurn !== undefined) return fail(ctx, pos);
    const end = literal('.')(ctx, kind.pos);
    if (!end.ok) return end;
    const span = { start: pos, end: end.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: kind.value.value,
      upTo: false,
      plural: false,
      other: false,
      span: kind.value.span,
      rule: id,
    };
    const flag = { kind: 'flag' as const, value: true, span, rule: id };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: { kind: 'flag', value: false, span, rule: id },
        fromGraveyard: flag,
        ...(owner === undefined ? { anyGraveyard: flag } : {}),
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: end.pos };
  },
});

export const COPY_GRAVEYARD_EXCEPT_REPLACEMENT_RULES = [
  REPLACEMENT_ENTERS_AS_COPY_GRAVEYARD_EXCEPT,
  REPLACEMENT_ENTERS_AS_COPY_GRAVEYARD,
].map(quietly);
