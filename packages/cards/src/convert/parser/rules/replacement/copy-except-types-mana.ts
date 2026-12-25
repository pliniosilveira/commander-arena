/**
 * Replacement rule of the Mishra deck (group C, Machine God's Effigy): "You may have ~ enter as a copy of any creature on the battlefield, except it's an artifact and it has \"{T}: Add {U}.\""
 * (CR 614.12, 707.2, 707.9a, 707.9b: the permanent enters as a copy of a permanent of the kind, and the card type and the ability the exception names are part of its copiable values.)
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrNoun, IrTypeList } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { replacement } from './shared';

/**
 * `replacement.enters-as-copy-except-type-activated-quoted`: "You may have ~ enter as a copy of any creature on the battlefield, except it's an artifact and it has \"{T}: Add {U}.\"" The copy
 * lasts for good (no duration is said). The permanents it may copy are any on the battlefield. The exception gives a card type the copy has besides its other types (read as added: the
 * words do not say the copy loses the others) and one activated or mana ability in quotes, which the copy has as its own (the engine's `entersAsCopy` with `addTypes` and `addActivated`),
 * so `~` in it is the copy. Not read: a controller named, a card type besides artifact and enchantment, "in addition to" words (another rule), a triggered or a static ability in quotes,
 * a period after the closing quote, a duration, more text.
 */
export const REPLACEMENT_ENTERS_AS_COPY_EXCEPT_TYPE_ACTIVATED_QUOTED = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-except-type-activated-quoted',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
  ],
  examples: [
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an artifact and it has "{T}: Add {U}."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it’s an artifact and it has “{T}: Add {U}.”',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an enchantment and it has "{2}, {T}: Draw a card."',
  ],
  rejects: [
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an artifact and it has "{T}: Add {U}.".',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an artifact and it has "{T}: Add {U}"',
    "You may have ~ enter as a copy of any creature on the battlefield, except it's an artifact and it has {T}: Add {U}.",
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s a land and it has "{T}: Add {U}."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an artifact in addition to its other types and it has "{T}: Add {U}."',
    'You may have ~ enter as a copy of any creature you control on the battlefield, except it\'s an artifact and it has "{T}: Add {U}."',
    'You may have ~ enter as a copy of a creature on the battlefield, except it\'s an artifact and it has "{T}: Add {U}."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an artifact and it has "Draw a card."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an artifact and it has "When ~ dies, draw a card."',
    'You may have ~ enter as a copy of any creature on the battlefield until end of turn, except it\'s an artifact and it has "{T}: Add {U}."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it\'s an artifact and it has "{T}: Add {U}." Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-except-type-activated-quoted';
    const head = literal('you may have ~ enter as a copy of any ')(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(map(permanentPhrase(false, 'all'), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    // Any on the battlefield: a controller named is another statement.
    if (kind.value.value.controller !== undefined) return fail(ctx, pos);
    const types = sequence(
      literal(' on the battlefield'),
      pattern(/, except it['’]s an? /iu),
      spanned(pattern(/(artifact|enchantment)(?![\p{L}\p{N}])/u)),
      literal(' and it has '),
    )(ctx, kind.pos);
    if (!types.ok) return types;
    const quoted = readQuotedAbility(ctx, types.pos, { mana: true });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'activated') return fail(ctx, pos);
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
    const [, , added] = types.value;
    const addTypes: IrTypeList = {
      kind: 'typeList',
      subtypes: [],
      cardTypes: [added.value[1] ?? ''],
      additive: true,
      span: added.span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: { kind: 'flag', value: false, span, rule: id },
        addTypes,
        addActivated: quoted.value,
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: quoted.pos };
  },
});

/**
 * `replacement.enters-as-copy-except-activated-quoted`: "You may have ~ enter as a copy of any creature on the battlefield, except it has \"{X}: ~ has base power and toughness X/X.\""
 * (Gigantoplasm; CR 614.12, 707.2, 707.9a: the permanent enters as a copy of any permanent of the kind, whoever controls it, and the activated ability is part of its copiable values).
 * The copy lasts for good. The engine's `entersAsCopy` with `addActivated`. Not read: a controller named, an ability besides an activated or mana one, a type or keyword besides,
 * a duration, more text.
 */
export const REPLACEMENT_ENTERS_AS_COPY_EXCEPT_ACTIVATED_QUOTED = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-except-activated-quoted',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
  ],
  examples: [
    'You may have ~ enter as a copy of any creature on the battlefield, except it has "{X}: ~ has base power and toughness X/X."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it has “{T}: Add {U}.”',
  ],
  rejects: [
    'You may have ~ enter as a copy of any creature on the battlefield, except it has "{X}: ~ has base power and toughness X/X"',
    'You may have ~ enter as a copy of any creature on the battlefield, except it has {X}: ~ has base power and toughness X/X.',
    'You may have ~ enter as a copy of any creature you control on the battlefield, except it has "{T}: Add {U}."',
    'You may have ~ enter as a copy of a creature on the battlefield, except it has "{T}: Add {U}."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it has "Draw a card."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it has "When ~ dies, draw a card."',
    'You may have ~ enter as a copy of any creature on the battlefield until end of turn, except it has "{T}: Add {U}."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it has "{T}: Add {U}." Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-except-activated-quoted';
    const head = literal('you may have ~ enter as a copy of any ')(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(map(permanentPhrase(false, 'all'), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    // Any on the battlefield: a controller named is another statement.
    if (kind.value.value.controller !== undefined) return fail(ctx, pos);
    const has = sequence(literal(' on the battlefield'), pattern(/, except it has /iu))(
      ctx,
      kind.pos,
    );
    if (!has.ok) return has;
    const quoted = readQuotedAbility(ctx, has.pos, { mana: true });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'activated') return fail(ctx, pos);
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
        addActivated: quoted.value,
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: quoted.pos };
  },
});

/**
 * `replacement.enters-as-copy-except-subtype-types`: "You may have ~ enter as a copy of any creature on the battlefield, except it's a Synth artifact creature in addition to its other
 * types." (Synth Infiltrator; CR 614.12, 707.2, 707.9b, 205.1b, 205.3: the permanent enters as a copy of any permanent of the kind, whoever controls it, and the creature type and the card
 * types the exception names are part of its copiable values.) The copy lasts for good. The engine's `entersAsCopy` with `addSubtypes` and `addTypes`. Not read: a controller named, a
 * name that is not a creature type, a card type besides artifact, enchantment and creature, a missing "in addition", a keyword or an ability besides, a duration, more text.
 */
export const REPLACEMENT_ENTERS_AS_COPY_EXCEPT_SUBTYPE_TYPES = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-except-subtype-types',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.1b (Type Line)',
  ],
  examples: [
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Synth artifact creature in addition to its other types.",
    'You may have ~ enter as a copy of any creature on the battlefield, except it’s a Synth artifact creature in addition to its other types.',
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Robot artifact in addition to its other types.",
  ],
  rejects: [
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Synth artifact creature in addition to its other types",
    "You may have ~ enter as a copy of any creature you control on the battlefield, except it's a Synth artifact creature in addition to its other types.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Synth artifact creature.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a synth artifact creature in addition to its other types.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Goblinoid artifact creature in addition to its other types.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Synth land creature in addition to its other types.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Synth artifact creature in addition to its other types and it has haste.",
    "You may have ~ enter as a copy of any creature on the battlefield until end of turn, except it's a Synth artifact creature in addition to its other types.",
    "You may have ~ enter as a copy of any creature on the battlefield, except it's a Synth artifact creature in addition to its other types. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-except-subtype-types';
    const head = literal('you may have ~ enter as a copy of any ')(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(map(permanentPhrase(false, 'all'), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    if (kind.value.value.controller !== undefined) return fail(ctx, pos);
    const where = sequence(
      literal(' on the battlefield'),
      pattern(/, except it['’]s an? /iu),
      spanned(pattern(/[A-Z][a-z]+(?: [A-Z][a-z]+)*(?![\p{L}\p{N}])/u)),
      pattern(/ ((?:artifact|enchantment)(?: creature)?|creature)(?![\p{L}\p{N}])/u),
      literal(' in addition to its other types.'),
    )(ctx, kind.pos);
    if (!where.ok) return where;
    const [, , subtypeWords, cardWords] = where.value;
    const subtypes = subtypeWords.value[0].split(' ');
    if (!subtypes.every((s) => CREATURE_TYPES.has(s))) return fail(ctx, pos);
    const span = { start: pos, end: where.pos };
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
      span: subtypeWords.span,
      rule: id,
    };
    const addTypes: IrTypeList = {
      kind: 'typeList',
      subtypes: [],
      cardTypes: (cardWords[1] ?? '').split(' '),
      additive: true,
      span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: { kind: 'flag', value: false, span, rule: id },
        exceptTypes,
        addTypes,
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: where.pos };
  },
});

export const COPY_EXCEPT_TYPES_MANA_REPLACEMENT_RULES = [
  REPLACEMENT_ENTERS_AS_COPY_EXCEPT_TYPE_ACTIVATED_QUOTED,
  REPLACEMENT_ENTERS_AS_COPY_EXCEPT_ACTIVATED_QUOTED,
  REPLACEMENT_ENTERS_AS_COPY_EXCEPT_SUBTYPE_TYPES,
].map(quietly);
