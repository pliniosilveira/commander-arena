/**
 * Condition of Sting, the Glinting Dagger: "it's blocking or blocked by a Goblin or Orc" (CR 506.4, 509.1g, 509.1h, 205.3m): the creature a statement is about is, in the combat in
 * progress, a blocker of a creature of a stated type or an attacker such a creature blocks.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrCondition, IrFilter } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { BOUNDARY } from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, spanned } from '../registry';

/**
 * `condition.blocking-or-blocked-by`: "it's blocking or blocked by a Goblin or Orc", "~ is blocking or blocked by a Goblin" (CR 506.4, 509.1g): the permanent is blocking a creature of
 * one of the creature types, or is blocked by one. One creature type, or two joined by "or", each in the singular. The engine's `blockingOrBlockedBy`. Not read: another creature than
 * "it" or `~`, "blocking" or "blocked by" alone, a plural, a third type, "and", a card type or a word that is no creature type, "a creature", a negative, a period.
 */
export const CONDITION_BLOCKING_OR_BLOCKED_BY = defineRule<IrCondition>({
  id: 'condition.blocking-or-blocked-by',
  family: 'condition',
  leading: ['~', 'it', 'it’s', "it's"],
  cites: [
    'CR 506.4 (Combat Phase)',
    'CR 509.1g (Declare Blockers Step)',
    'CR 205.3m (Subtypes)',
    'CR 611.3a (Continuous Effects)',
  ],
  examples: [
    "it's blocking or blocked by a Goblin or Orc",
    'it’s blocking or blocked by a Goblin or Orc',
    'it is blocking or blocked by a Goblin or an Orc',
    '~ is blocking or blocked by a Goblin',
    "it's blocking or blocked by an Elf or Wizard",
  ],
  rejects: [
    "it's blocking or blocked by a Goblin or Orc.",
    "it's blocking a Goblin or Orc",
    "it's blocked by a Goblin or Orc",
    "it's blocking or blocked by Goblin or Orc",
    "it's blocking or blocked by a Goblins or Orcs",
    "it's blocking or blocked by a Goblin, Orc or Elf",
    "it's blocking or blocked by a Goblin and Orc",
    "it's blocking or blocked by a Goblin or Goblin",
    "it's blocking or blocked by a Goblin or Banana",
    "it's blocking or blocked by a creature",
    "it's blocking or blocked by a Goblin or",
    "that creature's blocking or blocked by a Goblin or Orc",
    "it isn't blocking or blocked by a Goblin or Orc",
    "it's attacking or blocked by a Goblin or Orc",
  ],
  parse: (ctx, pos) => {
    const lead = spanned(pattern(/(~|it)(?: is|['’]s) blocking or blocked by an? /iu))(ctx, pos);
    if (!lead.ok) return lead;
    const who = (lead.value.value[1] ?? '').toLowerCase() === '~' ? 'self' : 'it';
    const first = SUBTYPE_WORD_NUMBERED(ctx, lead.pos);
    if (!first.ok) return first;
    const second = sequence(
      literal(' or '),
      pattern(/(?:an? )?/iu),
      SUBTYPE_WORD_NUMBERED,
    )(ctx, first.pos);
    const end = second.ok ? second.pos : first.pos;
    const done = pattern(new RegExp(BOUNDARY, 'iu'))(ctx, end);
    if (!done.ok) return done;
    const kinds = second.ok ? [first.value, second.value[2]] : [first.value];
    if (
      kinds.some((w) => w.plural === true || !CREATURE_TYPES.has(w.subtype)) ||
      (kinds.length === 2 && kinds[0]?.subtype === kinds[1]?.subtype)
    ) {
      return fail(ctx, pos);
    }
    const raw = ctx.text.slice(lead.pos, done.pos);
    const only = kinds[0];
    if (only === undefined) return fail(ctx, pos);
    const filter: IrFilter =
      kinds.length === 1
        ? { subtypes: [only.subtype], raw }
        : { raw, anyOf: kinds.map((w): IrFilter => ({ subtypes: [w.subtype], raw: w.subtype })) };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'blockingOrBlockedBy', who, filter },
        span: { start: pos, end: done.pos },
        rule: 'condition.blocking-or-blocked-by',
      },
      pos: done.pos,
    };
  },
});

/**
 * `condition.attacking-alone`: "enchanted creature is attacking alone", "equipped creature is attacking alone", "~ is attacking alone", "it's attacking alone" (CR 506.5: a creature is
 * attacking alone if it's attacking but no other creatures are). The engine's `attackingAlone`. Not read: "attacks alone" (the trigger's words), "blocking alone", another creature, a negative.
 */
export const CONDITION_ATTACKING_ALONE = defineRule<IrCondition>({
  id: 'condition.attacking-alone',
  family: 'condition',
  leading: ['~', 'it', 'it’s', "it's", 'enchanted', 'equipped'],
  cites: ['CR 506.5 (Combat Phase)', 'CR 506.4 (Combat Phase)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'enchanted creature is attacking alone',
    'equipped creature is attacking alone',
    '~ is attacking alone',
    "it's attacking alone",
    'it is attacking alone',
  ],
  rejects: [
    'enchanted creature attacks alone',
    'enchanted creature is blocking alone',
    "enchanted creature isn't attacking alone",
    'target creature is attacking alone',
    'enchanted creature is attacking alone with',
    'enchanted creature is attacking',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `(?:(enchanted|equipped) creature is|(~) is|it(?: is|['’]s)) attacking alone${BOUNDARY}(?! with)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const host = (r.value.value[1] ?? '').toLowerCase();
    const test: IrCondition['test'] =
      host === 'enchanted' || host === 'equipped'
        ? { kind: 'attackingAlone', who: 'host', via: host }
        : { kind: 'attackingAlone', who: r.value.value[2] === undefined ? 'it' : 'self' };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test,
        span: r.value.span,
        rule: 'condition.attacking-alone',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.host-is-attacking`: "enchanted creature is attacking", "equipped creature is attacking" (Ace's Baseball Bat; CR 508.1, 303.4b, 301.5a). The engine's `attachedIsAttacking`.
 * Not read: "attacks", "is attacking alone" (`condition.attacking-alone`), "is blocking", "~ is attacking" (`condition.this-attacking`), another creature, a negative.
 */
export const CONDITION_HOST_IS_ATTACKING = defineRule<IrCondition>({
  id: 'condition.host-is-attacking',
  family: 'condition',
  leading: ['enchanted', 'equipped'],
  cites: ['CR 508.1 (Declare Attackers Step)', 'CR 301.5a (Equipment)', 'CR 303.4b (Auras)'],
  examples: ['equipped creature is attacking', 'enchanted creature is attacking'],
  rejects: [
    'equipped creature is attacking alone',
    'equipped creature attacks',
    'equipped creature is blocking',
    'equipped creature is attacking.',
    'target creature is attacking',
    'equipped creature is attacking or blocking',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `(enchanted|equipped) creature is attacking${BOUNDARY}(?! (?:alone|or|and)${BOUNDARY})`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const via = (r.value.value[1] ?? '').toLowerCase() === 'enchanted' ? 'enchanted' : 'equipped';
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'hostAttacking', via },
        span: r.value.span,
        rule: 'condition.host-is-attacking',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.another-player-controls-host`: "another player controls enchanted creature", "another player controls equipped creature" (Dog Umbra; CR 303.4e, 611.3a, 613.1b: the
 * controller of an Aura and the controller of the permanent it enchants may differ). The engine's `attachedControlledByAnother`. Not read: "an opponent controls ...", "you control
 * ...", another permanent than the one attached to.
 */
export const CONDITION_ANOTHER_PLAYER_CONTROLS_HOST = defineRule<IrCondition>({
  id: 'condition.another-player-controls-host',
  family: 'condition',
  leading: ['another'],
  cites: [
    'CR 303.4e (Enchantments)',
    'CR 611.3a (Continuous Effects)',
    'CR 613.1b (Interaction of Continuous Effects)',
  ],
  examples: [
    'another player controls enchanted creature',
    'another player controls equipped creature',
  ],
  rejects: [
    'an opponent controls enchanted creature',
    'you control enchanted creature',
    'another player controls target creature',
    'another player controls enchanted permanent with',
    'another player controls ~',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/another player controls (enchanted|equipped) creature(?![\p{L}\p{N}])(?! with)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const via = (r.value.value[1] ?? '').toLowerCase() === 'equipped' ? 'equipped' : 'enchanted';
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'attachedControlledByAnother', via },
        span: r.value.span,
        rule: 'condition.another-player-controls-host',
      },
      pos: r.pos,
    };
  },
});

export const BLOCKED_BY_CONDITION_RULES = [
  CONDITION_BLOCKING_OR_BLOCKED_BY,
  CONDITION_ATTACKING_ALONE,
  CONDITION_HOST_IS_ATTACKING,
  CONDITION_ANOTHER_PLAYER_CONTROLS_HOST,
];
