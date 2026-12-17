/**
 * Replacement rule of issue 204 (Wall of Stolen Identity): "You may have ~ enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types and has
 * defender. When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control ~." (CR 614.12, 707.2, 707.9b, 603.12, 502.3,
 * 611.2b: the permanent enters as a copy of any creature, with the creature types and keywords of the exception among its copiable values; entering as the copy creates a reflexive
 * triggered ability that taps the creature copied and keeps it from untapping in its controller's untap steps for as long as the controller of the ability controls the permanent.)
 */
import { fail, literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrKeywordList, IrNoun, IrTypeList } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { CREATURE_TYPES } from '../noun/creature-types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.enters-as-copy-except-when-you-do-tap`: the copy of any permanent of the kind on the battlefield, "except it's a <creature types> in addition to its other types and
 * has <keywords>", then the reflexive "When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control ~." The engine's
 * `entersAsCopy` with `addSubtypes`, `gains` and `whenYouDo`. The copy lasts for good. Not read: a controller named, another exception, another reflexive instruction, no reflexive
 * sentence (another rule's statement), a duration.
 */
export const REPLACEMENT_ENTERS_AS_COPY_WHEN_YOU_DO_TAP = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-except-when-you-do-tap',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 603.12 (Handling Triggered Abilities)',
    'CR 502.3 (Untap Step)',
    'CR 611.2b (Continuous Effects)',
  ],
  examples: [
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types and has defender. When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control ~.",
    'You may have ~ enter as a copy of any creature on the battlefield, except it’s a Wall in addition to its other types and has defender. When you do, tap the copied creature and it doesn’t untap during its controller’s untap step for as long as you control ~.',
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types. When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control ~.",
  ],
  rejects: [
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types and has defender.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types and has defender. When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control ~",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types and has defender. When you do, tap the copied creature.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types and has defender. When you do, tap the copied creature and it doesn't untap during its controller's next untap step.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types and has defender. When you do, tap target creature and it doesn't untap during its controller's untap step for as long as you control ~.",
    "You may have ~ enter as a copy of any creature an opponent controls, except it's a Wall in addition to its other types and has defender. When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control ~.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a wall in addition to its other types and has defender. When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control ~.",
    "You may have ~ enter as a copy of any creature on the battlefield until end of turn, except it's a Wall in addition to its other types and has defender. When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control ~.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Wall in addition to its other types and has defender. When you do, tap the copied creature and it doesn't untap during its controller's untap step for as long as you control ~. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-except-when-you-do-tap';
    const head = pattern(/you may have ~ enter as a copy of any /iu)(ctx, pos);
    if (!head.ok) return head;
    const kind = sequence(
      spanned(map(permanentPhrase(false, 'all'), withoutZone)),
      literal(' on the battlefield'),
    )(ctx, head.pos);
    if (!kind.ok) return kind;
    const [phrase] = kind.value;
    if (phrase.value.controller !== undefined) return fail(ctx, pos);
    const types = sequence(
      pattern(/, except it['’]s an? /iu),
      spanned(pattern(/[A-Z][a-z]+(?: [A-Z][a-z]+)*(?![\p{L}\p{N}])/u)),
      literal(' in addition to its other types'),
    )(ctx, kind.pos);
    if (!types.ok) return types;
    const subtypes = types.value[1].value[0].split(' ');
    if (!subtypes.every((s) => CREATURE_TYPES.has(s))) return fail(ctx, pos);
    const gains = optional(
      map(sequence(pattern(/ and (?:it )?has /iu), spanned(KEYWORD_WORDS)), ([, words]) => words),
      null,
    )(ctx, types.pos);
    if (!gains.ok) return gains;
    const reflexive = pattern(
      /\. When you do, tap the copied creature and it doesn['’]t untap during its controller['’]s untap step for as long as you control ~\./iu,
    )(ctx, gains.pos);
    if (!reflexive.ok) return reflexive;
    const span = { start: pos, end: reflexive.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: phrase.value,
      upTo: false,
      plural: false,
      other: false,
      span: phrase.span,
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
    const flag = (value: boolean) => ({ kind: 'flag' as const, value, span, rule: id });
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: flag(false),
        exceptTypes,
        ...(gained === null ? {} : { gains: gained }),
        tapCopiedWhileYouControl: flag(true),
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: reflexive.pos };
  },
});

export const COPY_EXCEPT_WHEN_YOU_DO_RULES = [REPLACEMENT_ENTERS_AS_COPY_WHEN_YOU_DO_TAP].map(
  quietly,
);
