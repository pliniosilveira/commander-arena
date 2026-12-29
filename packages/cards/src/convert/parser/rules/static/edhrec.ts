/**
 * Static ability rules of the Vraska EDHREC deck (stage P67, D-220): "If a triggered ability of a Shaman or another Wizard you control triggers, that ability
 * triggers an additional time." and "If a triggered ability of equipped creature triggers, that ability triggers an additional time." (CR 603.2d); and of the
 * Niv-Mizzet deck (D-339): "If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, that
 * ability triggers an additional time."
 */
import { fail, literal, map, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { permanentPhrase, spellPhrase, withoutZone } from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, family, quietly, spanned } from '../registry';
import { makeNoun } from '../trigger/subjects';
import { staticOf } from './angels-words';
import type { StaticUnit } from './grants';

const TAIL = ', that ability triggers an additional time.';

/**
 * `static.triggers-additional-time`: "If a triggered ability of a Shaman or another Wizard you control triggers, that ability triggers an additional time."
 * and "If a triggered ability of equipped creature triggers, that ability triggers an additional time." (CR 603.2d: each time such a triggered ability
 * triggers, it triggers once more, a copy of the trigger). The permanents are one or two creature types of the controller ("a Shaman or another Wizard you control":
 * the second type excludes the permanent itself), the legendary creatures or the creatures with power N or less of the controller (Delney, Streetwise Lookout), or the permanent the source
 * is attached to, every permanent of the controller (Fractured Realm), or those another player owns (Jabs, Mistress of Mockery). Not read: "a creature you control" with no quality, "power N or greater", another number of times,
 * a condition, "or an emblem", a type that is not one, "another" on the first type, "that ability" for another ability.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME = defineRule<IrStatic>({
  id: 'static.triggers-additional-time',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a triggered ability of a Shaman or another Wizard you control triggers, that ability triggers an additional time.',
    'If a triggered ability of equipped creature triggers, that ability triggers an additional time.',
    'If a triggered ability of a Wizard you control triggers, that ability triggers an additional time.',
    // Annie Joins Up (CR 205.4, 603.2d): the legendary creatures of the controller.
    'If a triggered ability of a legendary creature you control triggers, that ability triggers an additional time.',
    // Delney, Streetwise Lookout (CR 603.2d, 208.1): the creatures of the controller with power 2 or less.
    'If a triggered ability of a creature you control with power 2 or less triggers, that ability triggers an additional time.',
    // Fractured Realm, Jabs, Mistress of Mockery (CR 108.3, 603.2d), Splinter, Radical Rat (CR 205.3m).
    'If a triggered ability of a permanent you control triggers, that ability triggers an additional time.',
    "If a triggered ability of a permanent you control but don't own triggers, that ability triggers an additional time.",
    'If a triggered ability of a Ninja creature you control triggers, that ability triggers an additional time.',
  ],
  rejects: [
    'If a triggered ability of a permanent triggers, that ability triggers an additional time.',
    "If a triggered ability of a permanent you don't control triggers, that ability triggers an additional time.",
    "If a triggered ability of a permanent you control but you don't own triggers, that ability triggers an additional time.",
    'If a triggered ability of a Ninja creatures you control triggers, that ability triggers an additional time.',
    'If a triggered ability of a Shaman or another Wizard you control triggers, that ability triggers an additional time',
    'If a triggered ability of a creature you control triggers, that ability triggers an additional time.',
    'If a triggered ability of a creature you control with power 2 or greater triggers, that ability triggers an additional time.',
    'If a triggered ability of a creature you control with power X or less triggers, that ability triggers an additional time.',
    'If a triggered ability of a legendary creature triggers, that ability triggers an additional time.',
    'If a triggered ability of a legendary permanent you control triggers, that ability triggers an additional time.',
    'If a triggered ability of a nonlegendary creature you control triggers, that ability triggers an additional time.',
    'If a triggered ability of another Shaman or a Wizard you control triggers, that ability triggers an additional time.',
    'If a triggered ability of a Shaman or another Wizard you control triggers, that ability triggers two additional times.',
    'If a triggered ability of a Shaman or another Wizard triggers, that ability triggers an additional time.',
    'If a triggered ability of a Shaman or another Wizzard you control triggers, that ability triggers an additional time.',
    'If a triggered ability of enchanted creature triggers, that ability triggers an additional time.',
    'If a triggered ability of equipped creature triggers, that ability triggers an additional time. Draw a card.',
    'If an activated ability of equipped creature triggers, that ability triggers an additional time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time';
    const lead = literal('if a triggered ability of ')(ctx, pos);
    if (!lead.ok) return lead;
    const attached = family<IrNoun>('noun', { only: ['noun.attached-permanent'] })(ctx, lead.pos);
    if (attached.ok) {
      if (attached.value.det !== 'equipped') return fail(ctx, pos);
      const tail = sequence(literal(' triggers'), literal(TAIL))(ctx, attached.pos);
      if (!tail.ok) return tail;
      return {
        ok: true,
        value: staticOf(id, attached.value, [{ kind: 'doubleTriggers' }], pos, tail.pos),
        pos: tail.pos,
      };
    }
    // "a creature you control with power 2 or less" (Delney, Streetwise Lookout, CR 603.2d, 208.1): the creatures of the controller whose power, as the ability triggers, is at most the
    // number (the card's rulings: a creature whose power changes after its ability triggered keeps what it had).
    const small = pattern(/a creature you control with power (\d+) or less(?![\p{L}\p{N}])/iu)(
      ctx,
      lead.pos,
    );
    if (small.ok) {
      const end = sequence(literal(' triggers'), literal(TAIL))(ctx, small.pos);
      if (!end.ok) return end;
      const value = Number(small.value[1]);
      const subject: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter: {
          controller: 'you',
          types: ['creature'],
          power: { cmp: 'atMost', value },
          raw: `creature with power ${value} or less`,
        },
        upTo: false,
        plural: false,
        other: false,
        span: { start: lead.pos, end: small.pos },
        rule: id,
      };
      return {
        ok: true,
        value: staticOf(id, subject, [{ kind: 'doubleTriggers' }], pos, end.pos),
        pos: end.pos,
      };
    }
    // "a legendary creature you control" (Annie Joins Up, CR 205.4, 603.2d): the permanents are the legendary creatures of the controller.
    const legendary = literal('a legendary creature you control')(ctx, lead.pos);
    if (legendary.ok) {
      const end = sequence(literal(' triggers'), literal(TAIL))(ctx, legendary.pos);
      if (!end.ok) return end;
      const subject: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter: {
          controller: 'you',
          supertypes: ['legendary'],
          types: ['creature'],
          raw: 'legendary creature',
        },
        upTo: false,
        plural: false,
        other: false,
        span: { start: lead.pos, end: legendary.pos },
        rule: id,
      };
      return {
        ok: true,
        value: staticOf(id, subject, [{ kind: 'doubleTriggers' }], pos, end.pos),
        pos: end.pos,
      };
    }
    // "a permanent you control" (Fractured Realm) and "a permanent you control but don't own" (Jabs, Mistress of Mockery; CR 108.3, 110.2): every permanent of the controller, or those
    // another player owns.
    const anyPermanent = pattern(/a permanent you control( but don['’]t own)?(?![\p{L}\p{N}'’])/iu)(
      ctx,
      lead.pos,
    );
    if (anyPermanent.ok) {
      const end = sequence(literal(' triggers'), literal(TAIL))(ctx, anyPermanent.pos);
      if (!end.ok) return end;
      const notOwned = anyPermanent.value[1] !== undefined;
      const subject: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter: {
          controller: 'you',
          ...(notOwned ? { notOwnedByYou: true as const } : {}),
          raw: notOwned ? "permanent you control but don't own" : 'permanent',
        },
        upTo: false,
        plural: false,
        other: false,
        span: { start: lead.pos, end: anyPermanent.pos },
        rule: id,
      };
      return {
        ok: true,
        value: staticOf(id, subject, [{ kind: 'doubleTriggers' }], pos, end.pos),
        pos: end.pos,
      };
    }
    // "a Shaman or another Wizard you control" / "a Wizard you control" / "a Ninja creature you control" (Splinter, Radical Rat): creature types of the controller.
    const kinds = spanned(
      pattern(
        /an? ([A-Z][a-z]+)(?: or another ([A-Z][a-z]+))?(?: creature)? you control(?![\p{L}\p{N}])/u,
      ),
    )(ctx, lead.pos);
    if (!kinds.ok) return kinds;
    const [, first, second] = kinds.value.value;
    if (first === undefined || !CREATURE_TYPES.has(first)) return fail(ctx, pos);
    if (second !== undefined && !CREATURE_TYPES.has(second)) return fail(ctx, pos);
    const tail = sequence(literal(' triggers'), literal(TAIL))(ctx, kinds.pos);
    if (!tail.ok) return tail;
    const members = [
      { subtypes: [first], controller: 'you' as const, raw: first },
      ...(second === undefined
        ? []
        : [{ subtypes: [second], controller: 'you' as const, other: true as const, raw: second }]),
    ];
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter:
        members.length === 1
          ? { ...members[0], raw: kinds.value.span.start >= 0 ? first : first }
          : { controller: 'you', anyOf: members, raw: `${first} or another ${second}` },
      upTo: false,
      plural: false,
      other: false,
      span: kinds.value.span,
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(id, subject, [{ kind: 'doubleTriggers' }], pos, tail.pos),
      pos: tail.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-cause`: "If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to
 * trigger, that ability triggers an additional time." (CR 603.2d, 601.2i, 707.10: the cause is the controller casting a spell or putting a copy of one onto the
 * stack; the abilities that trigger on that event trigger once more). The wording is the card's own ("you casting or copying"); the spell is the spell phrase of
 * `trigger.cast-or-copy`, the permanents are "a permanent you control". Not read: another player, "cast or copy" in another form, another kind of permanent,
 * another number of times, "that ability" for another ability, a second sentence.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_CAUSE = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-cause',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 601.2i (Casting Spells)',
    'CR 707.10 (Copying Objects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If you casting or copying a noncreature spell causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time',
    'If you casting or copying an instant or sorcery spell causes a triggered ability of a creature you control to trigger, that ability triggers an additional time.',
    'If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent to trigger, that ability triggers an additional time.',
    'If an opponent casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If you casting an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
    'If you casting or copying an instant or sorcery spell causes an activated ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time. Draw a card.',
    'If you casting or copying spells causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-cause';
    const r = sequence(
      literal('if you casting or copying '),
      spanned(sequence(pattern(/an? /i), map(spellPhrase(), withoutZone))),
      literal(' causes a triggered ability of a permanent you control to trigger'),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, spell] = r.value;
    const cause = makeNoun(id, spell.span, 'a', spell.value[1]);
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(id, subject, [{ kind: 'doubleTriggers', cause }], pos, r.pos),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-attacking` (issue 81, Windcrag Siege, "Mardu"): "If a creature attacking causes a triggered ability of a permanent you control to trigger, that
 * ability triggers an additional time." (CR 603.2d, 508.1m: the cause is a creature attacking, any creature; the abilities that trigger on that attack trigger once more). The
 * permanents are "a permanent you control". Not read: another player's permanents, another kind of permanent, "attacks" as a verb, another number of times, a second sentence.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_ATTACKING = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-attacking',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 508.1m (Declare Attackers Step)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a creature attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature you control attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If a creature you control attacking causes a triggered ability of a creature you control to trigger, that ability triggers an additional time.',
    'If a creature an opponent controls attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time',
    'If a creature attacking causes a triggered ability of a creature you control to trigger, that ability triggers an additional time.',
    'If a creature attacking causes a triggered ability of a permanent to trigger, that ability triggers an additional time.',
    'If a creature attacking causes an activated ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature attacking causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
    'If a creature attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time. Draw a card.',
    'If a creature dying causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If creatures attacking cause a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-attacking';
    // Wulfgar of Icewind Dale: "a creature you control attacking" names only the attackers of the doubler's controller.
    const byYou = literal('if a creature you control attacking causes')(ctx, pos).ok;
    const r = sequence(
      literal(
        byYou
          ? 'if a creature you control attacking causes a triggered ability of a permanent you control to trigger'
          : 'if a creature attacking causes a triggered ability of a permanent you control to trigger',
      ),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(
        id,
        subject,
        [
          {
            kind: 'doubleTriggers',
            causeAttacks: true,
            ...(byYou ? { causeAttacksYou: true as const } : {}),
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-another`: "If a triggered ability of another creature you control of the chosen type triggers, it triggers an additional time."
 * (CR 603.2d, 607.2d: the same doubling as above for the creatures of the controller, other than the source, that have the creature type the source chose as
 * it entered). Not read: no "another", a plural, "that ability" (the other wording is `static.triggers-additional-time`), another number of times.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_ANOTHER = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-another',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 607.2d (Linked Abilities)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a triggered ability of another creature you control of the chosen type triggers, it triggers an additional time.',
    'If a triggered ability of another creature you control triggers, it triggers an additional time.',
  ],
  rejects: [
    'If a triggered ability of a creature you control of the chosen type triggers, it triggers an additional time.',
    'If a triggered ability of another creature you control of the chosen type triggers, it triggers an additional time',
    'If a triggered ability of another creature you control of the chosen type triggers, it triggers two additional times.',
    'If a triggered ability of another creatures you control of the chosen type triggers, it triggers an additional time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-another';
    const lead = literal('if a triggered ability of another ')(ctx, pos);
    if (!lead.ok) return lead;
    const phrase = permanentPhrase(false, 'all')(ctx, lead.pos);
    if (!phrase.ok) return phrase;
    const tail = sequence(literal(' triggers'), literal(', it triggers an additional time.'))(
      ctx,
      phrase.pos,
    );
    if (!tail.ok) return tail;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: phrase.value,
      upTo: false,
      plural: false,
      other: true,
      span: { start: lead.pos, end: phrase.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(id, subject, [{ kind: 'doubleTriggers' }], pos, tail.pos),
      pos: tail.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-entering-types` (Panharmonicon, issue 105): "If an artifact or creature entering causes a triggered ability of a permanent you control to trigger, that
 * ability triggers an additional time." (CR 603.2d, 603.6a: the cause is an artifact or a creature entering the battlefield, whoever controls it; the abilities that trigger on that
 * event trigger once more). Not read: a lone type, another pair, another player's permanents, another number of times, a second sentence.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_ENTERING_TYPES = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-entering-types',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 603.6a (Enters-the-Battlefield Abilities)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If an artifact or creature entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If an artifact or creature entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time',
    'If an artifact entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature or artifact entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If an artifact or creature entering causes a triggered ability of a permanent to trigger, that ability triggers an additional time.',
    'If an artifact or creature entering causes a triggered ability of a creature you control to trigger, that ability triggers an additional time.',
    'If an artifact or creature entering causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
    'If an artifact or creature entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time. Draw a card.',
    'If artifacts or creatures entering cause a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-entering-types';
    const r = sequence(
      literal(
        'if an artifact or creature entering causes a triggered ability of a permanent you control to trigger',
      ),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(
        id,
        subject,
        [{ kind: 'doubleTriggers', causeEnters: true, causeEntersTypes: ['artifact', 'creature'] }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-entering-land` (Ancient Greenwarden): "If a land entering causes a triggered ability of a permanent you control to trigger, that ability triggers an
 * additional time." (CR 603.2d, 603.6a: the cause is a land entering the battlefield, whoever controls it; the abilities that trigger on that event, a landfall ability or an enters
 * ability of the permanent, trigger once more). Not read: another card type, a plural, another player's permanents, another number of times, a second sentence.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_ENTERING_LAND = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-entering-land',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 603.6a (Enters-the-Battlefield Abilities)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a land entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If a land entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time',
    'If a land entering causes a triggered ability of a permanent to trigger, that ability triggers an additional time.',
    'If a land entering causes a triggered ability of a creature you control to trigger, that ability triggers an additional time.',
    'If a land entering causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
    'If a land entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time. Draw a card.',
    'If lands entering cause a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a nonland permanent entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-entering-land';
    const r = sequence(
      literal(
        'if a land entering causes a triggered ability of a permanent you control to trigger',
      ),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(
        id,
        subject,
        [{ kind: 'doubleTriggers', causeEnters: true, causeEntersTypes: ['land'] }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-entering` (Yarok, the Desecrated): "If a permanent entering causes a triggered ability of a permanent you control to trigger, that
 * ability triggers an additional time." (CR 603.2d, 603.6a: the cause is any permanent entering the battlefield; the abilities that trigger on that event trigger once more).
 * The permanents are "a permanent you control". Not read: another kind of entering permanent, another player's permanents, "enters" as a verb, another number of times, a second sentence.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_ENTERING = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-entering',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 603.6a (Enters-the-Battlefield Abilities)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a permanent entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    // Starfield Vocalist (CR 603.6a): the longer printing of the same words.
    'If a permanent entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If a permanent entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time',
    'If a permanent entering causes a triggered ability of a creature you control to trigger, that ability triggers an additional time.',
    'If a permanent entering causes a triggered ability of a permanent to trigger, that ability triggers an additional time.',
    'If a permanent entering causes an activated ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a permanent entering causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
    'If a permanent entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time. Draw a card.',
    'If a creature entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If permanents entering cause a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-entering';
    const r = sequence(
      pattern(
        /if a permanent entering(?: the battlefield)? causes a triggered ability of a permanent you control to trigger/iu,
      ),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(id, subject, [{ kind: 'doubleTriggers', causeEnters: true }], pos, r.pos),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-entering-land-or-type` (Traveling Chocobo): "If a land or Bird you control entering the battlefield causes a triggered ability of a permanent you control to
 * trigger, that ability triggers an additional time." (CR 603.2d, 603.6a: the cause is a permanent of the controller entering that is a land or has the creature type). Not read: another first
 * kind than a land, another player's permanents, more than one creature type, a plural, another number of times, a second sentence.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_ENTERING_LAND_OR_TYPE = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-entering-land-or-type',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 603.6a (Enters-the-Battlefield Abilities)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a land or Bird you control entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a land or Elf you control entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If a land or Bird entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a land or Birds you control entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature or Bird you control entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a land or Bird you control entering causes a triggered ability of a creature you control to trigger, that ability triggers an additional time.',
    'If a land or Bird you control entering causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
    'If a land or Bird you control entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time. Draw a card.',
    'If a land or Wizzard you control entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-entering-land-or-type';
    const r = sequence(
      literal('if a land or '),
      satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
      pattern(
        / you control entering(?: the battlefield)? causes a triggered ability of a permanent you control to trigger/iu,
      ),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(
        id,
        subject,
        [{ kind: 'doubleTriggers', causeEnters: true, causeEntersLandOr: r.value[1].subtype }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-combat-damage` (Felix Five-Boots): "If a creature you control dealing combat damage to a player causes a triggered ability of a permanent you control to
 * trigger, that ability triggers an additional time." (CR 603.2d, 510.2: the cause is a creature of the controller dealing combat damage to a player; the abilities that trigger on that damage
 * trigger once more). Not read: another player's creatures, another kind of damage, another number of times, a second sentence.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_COMBAT_DAMAGE = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-combat-damage',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 510.2 (Combat Damage Step)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a creature you control dealing combat damage to a player causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If a creature you control dealing combat damage to a player causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time',
    'If a creature dealing combat damage to a player causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature you control dealing combat damage to a player causes a triggered ability of a permanent to trigger, that ability triggers an additional time.',
    'If a creature you control dealing damage to a player causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature you control dealing combat damage to a player causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-combat-damage';
    const r = sequence(
      literal(
        'if a creature you control dealing combat damage to a player causes a triggered ability of a permanent you control to trigger',
      ),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(
        id,
        subject,
        [{ kind: 'doubleTriggers', causeCombatDamage: true }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-damaged` (Wayta, Trainer Prodigy): "If a creature you control being dealt damage causes a triggered ability of a permanent you control to trigger, that ability
 * triggers an additional time." (CR 603.2d, 120.3: the cause is a creature of the controller being dealt damage; the abilities that trigger on that damage trigger once more). Not read: another
 * player's creatures, damage dealt by a creature, another number of times, a second sentence.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_DAMAGED = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-damaged',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 120.3 (Damage)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a creature you control being dealt damage causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If a creature you control being dealt damage causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time',
    'If a creature being dealt damage causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature you control being dealt damage causes a triggered ability of a permanent to trigger, that ability triggers an additional time.',
    'If a creature you control dealing damage causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature you control being dealt damage causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-damaged';
    const r = sequence(
      literal(
        'if a creature you control being dealt damage causes a triggered ability of a permanent you control to trigger',
      ),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(
        id,
        subject,
        [{ kind: 'doubleTriggers', causeDealtDamage: true }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-dying` (Teysa Karlov): "If a creature dying causes a triggered ability of a permanent you control to trigger, that ability triggers an additional
 * time." (CR 603.2d, 700.4: the cause is a creature, anyone's, put into a graveyard from the battlefield). Not read: another kind of permanent, "a creature you control dying",
 * another number of times, a second sentence.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_DYING = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-dying',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 700.4 (General)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a creature dying causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If a creature dying causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time',
    'If a permanent dying causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature you control dying causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a creature dying causes a triggered ability of a creature you control to trigger, that ability triggers an additional time.',
    'If a creature dying causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-dying';
    const r = sequence(
      literal(
        'if a creature dying causes a triggered ability of a permanent you control to trigger',
      ),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(id, subject, [{ kind: 'doubleTriggers', causeDies: true }], pos, r.pos),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-legendary-or-artifact` (Gandalf the White; CR 603.2d, 603.6a, 603.6c): "If a legendary permanent or an artifact entering or leaving the battlefield causes a
 * triggered ability of a permanent you control to trigger, that ability triggers an additional time." Not read: another kind of permanent, only entering or only leaving, "two additional times".
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_ENTERS_OR_LEAVES = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-legendary-or-artifact',
  family: 'static',
  leading: ['if'],
  cites: ['CR 603.2d (Handling Triggered Abilities)', 'CR 603.6a (Zone-Change Triggers)'],
  examples: [
    'If a legendary permanent or an artifact entering or leaving the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  rejects: [
    'If a legendary permanent or an artifact entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
    'If a legendary permanent or an artifact entering or leaving the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers two additional times.',
    'If a legendary creature or an artifact entering or leaving the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-legendary-or-artifact';
    const r = sequence(
      literal(
        'if a legendary permanent or an artifact entering or leaving the battlefield causes a triggered ability of a permanent you control to trigger',
      ),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', raw: 'permanent' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(
        id,
        subject,
        [{ kind: 'doubleTriggers', causeEntersOrLeaves: true }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.triggers-additional-time-colorless` (Echoes of Eternity): "If a triggered ability of a colorless spell you control or another colorless permanent you control triggers,
 * that ability triggers an additional time." (CR 603.2d, 105.2c: a spell's own triggered abilities, such as those of casting it, and those of the colorless permanents other than
 * this one). Not read: another color, a spell or a permanent alone, another number of times.
 */
export const STATIC_TRIGGERS_ADDITIONAL_TIME_COLORLESS = defineRule<IrStatic>({
  id: 'static.triggers-additional-time-colorless',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 603.2d (Handling Triggered Abilities)',
    'CR 105.2c (Colors)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a triggered ability of a colorless spell you control or another colorless permanent you control triggers, that ability triggers an additional time.',
  ],
  rejects: [
    'If a triggered ability of a colorless spell you control or another colorless permanent you control triggers, that ability triggers an additional time',
    'If a triggered ability of a colorless permanent you control triggers, that ability triggers an additional time.',
    'If a triggered ability of a red spell you control or another red permanent you control triggers, that ability triggers an additional time.',
    'If a triggered ability of a colorless spell you control or a colorless permanent you control triggers, that ability triggers an additional time.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.triggers-additional-time-colorless';
    const r = sequence(
      literal(
        'if a triggered ability of a colorless spell you control or another colorless permanent you control triggers',
      ),
      literal(TAIL),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'you', colorless: true, raw: 'colorless permanent' },
      upTo: false,
      plural: false,
      other: true,
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return {
      ok: true,
      value: staticOf(id, subject, [{ kind: 'doubleTriggers', spellsToo: true }], pos, r.pos),
      pos: r.pos,
    };
  },
});

export const EDHREC_STATIC_RULES = [
  STATIC_TRIGGERS_ADDITIONAL_TIME_DYING,
  STATIC_TRIGGERS_ADDITIONAL_TIME_ENTERS_OR_LEAVES,
  STATIC_TRIGGERS_ADDITIONAL_TIME_COLORLESS,
  STATIC_TRIGGERS_ADDITIONAL_TIME_DAMAGED,
  STATIC_TRIGGERS_ADDITIONAL_TIME_COMBAT_DAMAGE,
  STATIC_TRIGGERS_ADDITIONAL_TIME_ATTACKING,
  STATIC_TRIGGERS_ADDITIONAL_TIME_ENTERING,
  STATIC_TRIGGERS_ADDITIONAL_TIME_ENTERING_TYPES,
  STATIC_TRIGGERS_ADDITIONAL_TIME_ENTERING_LAND,
  STATIC_TRIGGERS_ADDITIONAL_TIME_ENTERING_LAND_OR_TYPE,
  STATIC_TRIGGERS_ADDITIONAL_TIME,
  STATIC_TRIGGERS_ADDITIONAL_TIME_ANOTHER,
  STATIC_TRIGGERS_ADDITIONAL_TIME_CAUSE,
].map(quietly);

/**
 * "if a triggered ability of ~ or an Equipment attached to it triggers, that ability triggers an additional time" (Cloud, Midgar Mercenary; CR 603.2d, 301.5), read only after a
 * condition ("As long as ~ is equipped, ..."), which `static.conditional-prefix` gives it.
 */
export const EQUIPMENT_TRIGGERS_AGAIN_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const r = sequence(
    literal('if a triggered ability of ~ or an Equipment attached to it triggers'),
    literal(', that ability triggers an additional time'),
  )(ctx, pos);
  if (!r.ok) return r;
  const noun: IrNoun = {
    kind: 'noun',
    det: 'self',
    filter: { raw: '~' },
    upTo: false,
    plural: false,
    other: false,
    span: { start: pos, end: pos + 2 },
    rule: 'static.conditional-prefix',
  };
  return {
    ok: true,
    value: { noun, effects: [{ kind: 'doubleTriggers', equipmentToo: true }] },
    pos: r.pos,
  };
};
