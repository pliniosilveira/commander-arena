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
 * `replacement.enters-as-copy-except-not-legendary-quoted`: "You may have ~ enter as a copy of any creature on the battlefield, except it isn't legendary and it has \"~'s power and
 * toughness are each equal to the number of differently named lands you control.\"" (CR 614.12, 707.2, 707.9b, 707.9a, 205.4a: the permanent enters as a copy of any creature, it lacks
 * the supertype legendary, and the static ability in quotes is part of its copiable values). The engine's `entersAsCopy` with `notLegendary` and `addStatics`. The copy lasts for good.
 * Not read: a controller named, another exception, a quoted ability that is not a static one, a period after the closing quote, a duration, more text.
 */
export const REPLACEMENT_ENTERS_AS_COPY_NOT_LEGENDARY_QUOTED = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-except-not-legendary-quoted',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.4a (Supertypes)',
  ],
  examples: [
    'You may have ~ enter as a copy of any creature on the battlefield, except it isn\'t legendary and it has "~\'s power and toughness are each equal to the number of differently named lands you control."',
  ],
  rejects: [
    'You may have ~ enter as a copy of any creature on the battlefield, except it isn\'t legendary and it has "~\'s power and toughness are each equal to the number of differently named lands you control.".',
    'You may have ~ enter as a copy of any creature on the battlefield, except it isn\'t legendary and it has "Draw a card."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it has "~\'s power and toughness are each equal to the number of differently named lands you control."',
    'You may have ~ enter as a copy of any creature an opponent controls, except it isn\'t legendary and it has "~\'s power and toughness are each equal to the number of differently named lands you control."',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-except-not-legendary-quoted';
    const head = pattern(/you may have ~ enter as a copy of any /iu)(ctx, pos);
    if (!head.ok) return head;
    const kind = sequence(
      spanned(map(permanentPhrase(false, 'all'), withoutZone)),
      literal(' on the battlefield'),
    )(ctx, head.pos);
    if (!kind.ok) return kind;
    if (kind.value[0].value.controller !== undefined) return fail(ctx, pos);
    const lead = pattern(/, except it (?:isn['’]t|is not) legendary and it has /iu)(ctx, kind.pos);
    if (!lead.ok) return lead;
    const quoted = readQuotedAbility(ctx, lead.pos, { mana: false, statics: true });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'static') return fail(ctx, pos);
    const span = { start: pos, end: quoted.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: kind.value[0].value,
      upTo: false,
      plural: false,
      other: false,
      span: kind.value[0].span,
      rule: id,
    };
    const flag = (value: boolean) => ({ kind: 'flag' as const, value, span, rule: id });
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: { what, duration: flag(false), notLegendary: flag(true), addStatic: quoted.value },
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

/**
 * `replacement.enters-as-copy-impostor`: "You may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it's legendary in addition to its other types, and it
 * has \"{2}{U}{U}: Return ~ to its owner's hand at the beginning of the next end step.\"" (Sakashima the Impostor; CR 614.12, 707.2, 707.9a, 707.9b, 205.4a: it enters as a copy of any
 * creature, keeps its own name, is also legendary, and has the activated ability in quotes as part of its copiable values.) The engine's `entersAsCopy` with `keepName`, `addSupertypes`
 * and `addActivated`. The copy lasts for good. Not read: a name that is not the card's own, no "legendary", a quoted ability that is not an activated one, a period after the closing
 * quote, more text.
 */
export const REPLACEMENT_ENTERS_AS_COPY_IMPOSTOR = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-impostor',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.4a (Supertypes)',
  ],
  examples: [
    'You may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it\'s legendary in addition to its other types, and it has "{2}{U}{U}: Return ~ to its owner\'s hand at the beginning of the next end step."',
    'You may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it’s legendary in addition to its other types, and it has “{2}{U}{U}: Return ~ to its owner’s hand at the beginning of the next end step.”',
  ],
  rejects: [
    'You may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it\'s legendary in addition to its other types, and it has "{2}{U}{U}: Return ~ to its owner\'s hand at the beginning of the next end step.".',
    'You may have ~ enter as a copy of any creature on the battlefield, except its name is Bob, it\'s legendary in addition to its other types, and it has "{2}{U}{U}: Return ~ to its owner\'s hand at the beginning of the next end step."',
    'You may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it\'s a legend in addition to its other types, and it has "{2}{U}{U}: Return ~ to its owner\'s hand at the beginning of the next end step."',
    'You may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it\'s legendary in addition to its other types, and it has "When ~ becomes the target of a spell or ability, sacrifice it."',
    'You may have ~ enter as a copy of a creature you control, except its name is ~, it\'s legendary in addition to its other types, and it has "{2}{U}{U}: Return ~ to its owner\'s hand at the beginning of the next end step."',
    'You may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it\'s legendary in addition to its other types, and it has "{2}{U}{U}: Return ~ to its owner\'s hand at the beginning of the next end step." Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-impostor';
    const head = pattern(/you may have ~ enter as a copy of any /iu)(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(map(permanentPhrase(false, 'all'), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    if (kind.value.value.controller !== undefined) return fail(ctx, pos);
    const lead = literal(
      " on the battlefield, except its name is ~, it's legendary in addition to its other types, and it has ",
    )(ctx, kind.pos);
    const lead2 = lead.ok
      ? lead
      : literal(
          ' on the battlefield, except its name is ~, it’s legendary in addition to its other types, and it has ',
        )(ctx, kind.pos);
    if (!lead2.ok) return lead2;
    const quoted = readQuotedAbility(ctx, lead2.pos, { mana: false });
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
    const flag = { kind: 'flag' as const, value: true, span, rule: id };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: { kind: 'flag', value: false, span, rule: id },
        keepName: flag,
        addLegendary: flag,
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
 * `replacement.enters-as-copy-except-triggered`: "You may have ~ enter tapped as a copy of any creature on the battlefield, except it has \"When ~ enters, destroy up to one other target
 * creature with the same name as ~.\"" (Callidus Assassin; CR 614.1c, 614.12, 707.2, 707.9a, 707.9b: the permanent enters as a copy of any permanent of the kind, tapped when it is a copy,
 * and the triggered ability the exception names is part of its copiable values). The engine's `entersAsCopy` with `entersTapped` and `addTriggered`. The copy lasts for good. Not read: a
 * controller named, "a" for "any", a quoted ability that is not a triggered one, a period after the closing quote, a duration, more text.
 */
export const REPLACEMENT_ENTERS_AS_COPY_EXCEPT_TRIGGERED = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-except-triggered',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
  ],
  examples: [
    'You may have ~ enter tapped as a copy of any creature on the battlefield, except it has "When ~ enters, destroy up to one other target creature with the same name as ~."',
    'You may have ~ enter as a copy of any creature on the battlefield, except it has "When ~ enters, destroy up to one other target creature with the same name as ~."',
  ],
  rejects: [
    'You may have ~ enter tapped as a copy of any creature on the battlefield, except it has "When ~ enters, destroy up to one other target creature with the same name as ~.".',
    'You may have ~ enter tapped as a copy of a creature on the battlefield, except it has "When ~ enters, destroy up to one other target creature with the same name as ~."',
    'You may have ~ enter tapped as a copy of any creature you control on the battlefield, except it has "When ~ enters, destroy up to one other target creature with the same name as ~."',
    'You may have ~ enter tapped as a copy of any creature on the battlefield, except it has "Draw a card."',
    'You may have ~ enter tapped as a copy of any creature on the battlefield, except it has "{T}: Draw a card."',
    'You may have ~ enter tapped as a copy of any creature on the battlefield until end of turn, except it has "When ~ enters, destroy up to one other target creature with the same name as ~."',
    'You may have ~ enter tapped as a copy of any creature on the battlefield, except it has "When ~ enters, destroy up to one other target creature with the same name as ~." Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-except-triggered';
    const head = pattern(/you may have ~ enter (tapped )?as a copy of any /iu)(ctx, pos);
    if (!head.ok) return head;
    const tapped = /tapped/iu.test(ctx.text.slice(pos, head.pos));
    const kind = spanned(map(permanentPhrase(false, 'all'), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    if (kind.value.value.controller !== undefined) return fail(ctx, pos);
    const lead = literal(' on the battlefield, except it has ')(ctx, kind.pos);
    if (!lead.ok) return lead;
    const quoted = readQuotedAbility(ctx, lead.pos, { mana: false, statics: true });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'triggered') return fail(ctx, pos);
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
        ...(tapped ? { tapped: { kind: 'flag' as const, value: true, span, rule: id } } : {}),
        addTriggered: quoted.value,
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: quoted.pos };
  },
});

/**
 * `replacement.enters-as-copy-except-triggered-controlled`: "You may have ~ enter as a copy of an enchantment you control, except it has \"At the beginning of your upkeep, you may exile ~. If you
 * do, return it to the battlefield under its owner's control.\"" (Estrid's Invocation; CR 614.12, 707.2, 707.9a, 707.9b: the permanent enters as a copy of a permanent of the kind whose
 * controller the phrase names, and the triggered ability the exception names is part of its copiable values, so `~` in it is the copy). The engine's `entersAsCopy` with `addTriggered`. The
 * copy lasts for good. Not read: no controller named, "any" for "a", a quoted ability that is not a triggered one, a period after the closing quote, a duration, more text.
 */
export const REPLACEMENT_ENTERS_AS_COPY_EXCEPT_TRIGGERED_CONTROLLED = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-except-triggered-controlled',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
  ],
  examples: [
    'You may have ~ enter as a copy of an enchantment you control, except it has "At the beginning of your upkeep, you may exile ~. If you do, return it to the battlefield under its owner\'s control."',
  ],
  rejects: [
    'You may have ~ enter as a copy of an enchantment you control, except it has "At the beginning of your upkeep, you may exile ~. If you do, return it to the battlefield under its owner\'s control.".',
    'You may have ~ enter as a copy of an enchantment, except it has "At the beginning of your upkeep, you may exile ~. If you do, return it to the battlefield under its owner\'s control."',
    'You may have ~ enter as a copy of any enchantment you control, except it has "At the beginning of your upkeep, you may exile ~. If you do, return it to the battlefield under its owner\'s control."',
    'You may have ~ enter as a copy of an enchantment you control, except it has "Draw a card."',
    'You may have ~ enter as a copy of an enchantment you control until end of turn, except it has "At the beginning of your upkeep, you may exile ~. If you do, return it to the battlefield under its owner\'s control."',
    'You may have ~ enter as a copy of an enchantment you control, except it has "At the beginning of your upkeep, you may exile ~. If you do, return it to the battlefield under its owner\'s control." Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-except-triggered-controlled';
    const head = pattern(/you may have ~ enter as a copy of an? /iu)(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(map(permanentPhrase(false, false), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    if (kind.value.value.controller === undefined) return fail(ctx, pos);
    const lead = literal(', except it has ')(ctx, kind.pos);
    if (!lead.ok) return lead;
    const quoted = readQuotedAbility(ctx, lead.pos, { mana: false, statics: true });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'triggered') return fail(ctx, pos);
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
        addTriggered: quoted.value,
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
  REPLACEMENT_ENTERS_AS_COPY_NOT_LEGENDARY_QUOTED,
  REPLACEMENT_ENTERS_AS_COPY_IMPOSTOR,
  REPLACEMENT_ENTERS_AS_COPY_EXCEPT_TRIGGERED,
  REPLACEMENT_ENTERS_AS_COPY_EXCEPT_TRIGGERED_CONTROLLED,
].map(quietly);
