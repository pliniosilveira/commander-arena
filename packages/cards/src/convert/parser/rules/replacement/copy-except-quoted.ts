/**
 * Replacement rule of issue 167 (Mocking Doppelganger): "You may have ~ enter as a copy of a creature an opponent controls, except it has \"Other creatures with the same name as ~ are
 * goaded.\"" (CR 614.12, 707.2, 707.9a, 707.9b: the permanent enters as a copy of a permanent of the kind, and the ability the exception names is part of its copiable values.)
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrNoun, IrTypeList } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { replacement } from './shared';

/**
 * `replacement.enters-as-copy-except-quoted`: "You may have ~ enter as a copy of a creature an opponent controls, except it has \"Other creatures with the same name as ~ are goaded.\"" The
 * copy lasts for good (no duration is said). The permanents it may copy are those of the phrase, which names whose they are; the word "any" belongs to the Embalm rule. The exception is
 * one static ability in quotes (the engine's `entersAsCopy` with `addStatics`), which the copy has as its own, so `~` in it is the copy. Not read: no owner named, an ability that is not a
 * static ability, other exceptions besides it, a period after the closing quote, a duration.
 */
export const REPLACEMENT_ENTERS_AS_COPY_EXCEPT_QUOTED = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-except-quoted',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
  ],
  examples: [
    'You may have ~ enter as a copy of a creature an opponent controls, except it has "Other creatures with the same name as ~ are goaded."',
    'You may have ~ enter as a copy of a creature you control, except it has "Other creatures with the same name as ~ are goaded."',
  ],
  rejects: [
    'You may have ~ enter as a copy of a creature an opponent controls, except it has "Other creatures with the same name as ~ are goaded.".',
    'You may have ~ enter as a copy of a creature an opponent controls, except it has "Other creatures with the same name as ~ are goaded"',
    'You may have ~ enter as a copy of a creature an opponent controls, except it has Other creatures with the same name as ~ are goaded.',
    'You may have ~ enter as a copy of a creature, except it has "Other creatures with the same name as ~ are goaded."',
    'You may have ~ enter as a copy of any creature an opponent controls, except it has "Other creatures with the same name as ~ are goaded."',
    'You may have ~ enter as a copy of a creature an opponent controls, except it has "Draw a card."',
    'You may have ~ enter as a copy of a creature an opponent controls, except it has "Whenever ~ attacks, draw a card."',
    'You may have ~ enter as a copy of a creature an opponent controls until end of turn, except it has "Other creatures with the same name as ~ are goaded."',
    'You may have ~ enter as a copy of a creature an opponent controls, except it has "Other creatures with the same name as ~ are goaded." Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-except-quoted';
    const head = pattern(/you may have ~ enter as a copy of an? /iu)(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(map(permanentPhrase(false, false), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    // "of a creature" with no owner named is any creature on the battlefield: another statement.
    if (kind.value.value.controller === undefined) return fail(ctx, pos);
    const lead = sequence(literal(', except it has '))(ctx, kind.pos);
    if (!lead.ok) return lead;
    const quoted = readQuotedAbility(ctx, lead.pos, { mana: false, statics: true });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'static') return fail(ctx, pos);
    const span = { start: pos, end: quoted.pos };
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
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: { kind: 'flag', value: false, span, rule: id },
        addStatic: quoted.value,
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: quoted.pos };
  },
});

/**
 * `replacement.enters-as-copy-except-type-quoted`: "You may have ~ enter as a copy of any creature on the battlefield, except it's an Illusion in addition to its other types and it has
 * \"When ~ becomes the target of a spell or ability, sacrifice it.\"" (Phantasmal Image; CR 614.12, 707.2, 707.9a, 707.9b: the permanent enters as a copy of a permanent of the kind, and
 * the creature type and the ability the exception names are part of its copiable values, so a copy of it has them too). The copy lasts for good. The permanents it may copy are any on
 * the battlefield ("any ... on the battlefield") or those of the phrase, which names whose they are ("a creature you control"). The ability in quotes is a triggered or a static ability
 * (the engine's `entersAsCopy` with `addSubtypes` and `addTriggered` or `addStatics`), and `~` in it is the copy. Not read: a card type or a word that is not a creature type, no "in
 * addition to its other types", a keyword besides, an activated ability, a period after the closing quote, a duration, more text.
 */
export const REPLACEMENT_ENTERS_AS_COPY_EXCEPT_TYPE_QUOTED = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-except-type-quoted',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
  ],
  examples: [
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an Illusion in addition to its other types and it has "When ~ becomes the target of a spell or ability, sacrifice it."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it’s an Illusion in addition to its other types and it has “When ~ becomes the target of a spell or ability, sacrifice it.”',
    'You may have ~ enter as a copy of a creature you control, except it\'s an Illusion in addition to its other types and it has "When ~ becomes the target of a spell or ability, sacrifice it."',
  ],
  rejects: [
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an Illusion in addition to its other types and it has "When ~ becomes the target of a spell or ability, sacrifice it.".',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an Illusion and it has "When ~ becomes the target of a spell or ability, sacrifice it."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an illusion in addition to its other types and it has "When ~ becomes the target of a spell or ability, sacrifice it."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an artifact in addition to its other types and it has "When ~ becomes the target of a spell or ability, sacrifice it."',
    'You may have ~ enter as a copy of any creature, except it\'s an Illusion in addition to its other types and it has "When ~ becomes the target of a spell or ability, sacrifice it."',
    'You may have ~ enter as a copy of a creature, except it\'s an Illusion in addition to its other types and it has "When ~ becomes the target of a spell or ability, sacrifice it."',
    'You may have ~ enter as a copy of any creature you control on the battlefield, except it\'s an Illusion in addition to its other types and it has "When ~ becomes the target of a spell or ability, sacrifice it."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an Illusion in addition to its other types and it has "{T}: Draw a card."',
    'You may have ~ enter as a copy of any creature on the battlefield until end of turn, except it\'s an Illusion in addition to its other types and it has "When ~ becomes the target of a spell or ability, sacrifice it."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an Illusion in addition to its other types and it has "When ~ becomes the target of a spell or ability, sacrifice it." Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-except-type-quoted';
    const head = pattern(/you may have ~ enter as a copy of /iu)(ctx, pos);
    if (!head.ok) return head;
    // "any creature on the battlefield" (no controller named), or "a creature you control" (a controller named).
    const kind = choice(
      map(
        sequence(
          literal('any '),
          spanned(map(permanentPhrase(false, 'all'), withoutZone)),
          literal(' on the battlefield'),
        ),
        ([, k]) => ({ k, any: true }),
      ),
      map(
        sequence(pattern(/an? /iu), spanned(map(permanentPhrase(false, false), withoutZone))),
        ([, k]) => ({ k, any: false }),
      ),
    )(ctx, head.pos);
    if (!kind.ok) return kind;
    const named = kind.value.k.value.controller !== undefined;
    if (kind.value.any === named) return fail(ctx, pos);
    const types = sequence(
      pattern(/, except it['’]s an? /iu),
      spanned(pattern(/[A-Z][a-z]+(?: [A-Z][a-z]+)*(?![\p{L}\p{N}])/u)),
      literal(' in addition to its other types and it has '),
    )(ctx, kind.pos);
    if (!types.ok) return types;
    const subtypes = types.value[1].value[0].split(' ');
    if (!subtypes.every((s) => CREATURE_TYPES.has(s))) return fail(ctx, pos);
    const quoted = readQuotedAbility(ctx, types.pos, { mana: false, statics: true });
    if (!quoted.ok) return quoted;
    const inner = quoted.value.ability.kind;
    if (inner !== 'static' && inner !== 'triggered') return fail(ctx, pos);
    const span = { start: pos, end: quoted.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: kind.value.k.value,
      upTo: false,
      plural: false,
      other: false,
      span: kind.value.k.span,
      rule: id,
    };
    const exceptTypes: IrTypeList = {
      kind: 'typeList',
      subtypes,
      additive: true,
      span: types.value[1].span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: { kind: 'flag', value: false, span, rule: id },
        exceptTypes,
        ...(inner === 'static' ? { addStatic: quoted.value } : { addTriggered: quoted.value }),
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: quoted.pos };
  },
});

export const COPY_EXCEPT_QUOTED_REPLACEMENT_RULES = [
  REPLACEMENT_ENTERS_AS_COPY_EXCEPT_QUOTED,
  REPLACEMENT_ENTERS_AS_COPY_EXCEPT_TYPE_QUOTED,
].map(quietly);
