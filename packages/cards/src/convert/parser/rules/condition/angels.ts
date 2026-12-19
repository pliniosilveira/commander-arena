/**
 * Conditions of stage P33 (D-149, D-150): what the engine's Angels slice reads. "It had counters on it" (the permanent that left the
 * battlefield, as it last was, CR 603.10a, 122.1), "none of those creatures attacked you" (the attackers that triggered the ability, CR
 * 508.1b) and "you control three or more lands with the same name" (a count of permanents that share a name, CR 201.2).
 */
import { fail, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrCondition, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY, permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';

function conditionOf(
  rule: string,
  start: number,
  end: number,
  test: IrCondition['test'],
): IrCondition {
  return { kind: 'condition', test, span: { start, end }, rule };
}

/**
 * `condition.had-counters`: "it had counters on it", "it had a +1/+1 counter on it", "it had a page counter on it" (CR 603.10a, 122.1: a
 * permanent that left the battlefield is looked at as it last was). Any kind of counter, or the kind the text names; the lowering reads it
 * as a part of the filter of the trigger about the permanent ("Whenever another permanent you control leaves the battlefield, if it had
 * counters on it, ...").
 */
export const CONDITION_HAD_COUNTERS = defineRule<IrCondition>({
  id: 'condition.had-counters',
  family: 'condition',
  leading: ['it'],
  cites: [
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 122.1 (Counters)',
    'CR 113.7a (Abilities)',
  ],
  examples: [
    'it had counters on it',
    'it had a +1/+1 counter on it',
    'it had a counter on it',
    'it had a page counter on it',
    'it had +1/+1 counters on it',
    'it had an oil counter on it',
    'it had one or more -1/-1 counters on it',
    'it had one or more counters on it',
  ],
  rejects: [
    'it had counters',
    'it had a counter',
    'it had a +1/+1 counters on it',
    'it has counters on it',
    'it had no counters on it',
    'it had two +1/+1 counters on it',
    'it had counters on them',
    'they had counters on them',
    'it had counters on it and',
    'it had one or more -1/-1 counter on it',
    'it had one or more a +1/+1 counters on it',
    'it had one or more',
  ],
  parse: (ctx, pos) => {
    const kind = '([+-]\\d+\\/[+-]\\d+|[a-z]+)';
    const r = pattern(
      new RegExp(
        `it had (?:an? (?:${kind} )?counter|(one or more )?(?:${kind} )?counters) on it${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const counter = (r.value[1] ?? r.value[3])?.toLowerCase();
    // "it had no counters on it" says the opposite.
    if (counter === 'no') return fail(ctx, pos);
    const oneOrMore = r.value[2] !== undefined;
    return {
      ok: true,
      value: conditionOf('condition.had-counters', pos, r.pos, {
        kind: 'hadCounters',
        ...(counter === undefined ? {} : { counter }),
        ...(oneOrMore ? { oneOrMore: true as const } : {}),
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.those-attacked-you`: "none of those creatures attacked you" and "one or more of those creatures attacked you" (CR 508.1b:
 * a creature is declared as attacking a player, a planeswalker or a battle; "you" is the player who controls the ability and a planeswalker
 * they control is not "you"). "Those creatures" are the attackers that triggered the ability (`trigger.attack-batch`), which the lowering
 * checks.
 */
export const CONDITION_THOSE_ATTACKED_YOU = defineRule<IrCondition>({
  id: 'condition.those-attacked-you',
  family: 'condition',
  leading: ['none', 'one'],
  cites: ['CR 508.1b (Declare Attackers Step)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: ['none of those creatures attacked you', 'one or more of those creatures attacked you'],
  rejects: [
    'none of those creatures attacked you or a planeswalker you control',
    'none of those creatures attacked',
    'none of those creatures attacks you',
    'none of those creatures attacked me',
    'none of those creatures attacked an opponent',
    'none of the creatures attacked you',
    'none of those creatures attacked you and',
    'one of those creatures attacked you',
    'all of those creatures attacked you',
    'none of those creatures were attacking you',
  ],
  parse: (ctx, pos) => {
    // "or a planeswalker you control" says the opposite of what the engine reads ("attacked you" is the player alone): not read.
    const r = pattern(
      /(none|one or more) of those creatures attacked you(?![\p{L}\p{N}])(?! or )/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const attacked = conditionOf('condition.those-attacked-you', pos, r.pos, {
      kind: 'attackersAttackedYou',
    });
    const none = (r.value[1] ?? '').toLowerCase() === 'none';
    return {
      ok: true,
      value: none
        ? conditionOf('condition.those-attacked-you', pos, r.pos, { kind: 'not', term: attacked })
        : attacked,
      pos: r.pos,
    };
  },
});

/**
 * `condition.same-name`: "you control three or more lands with the same name", "you control two or more artifacts with the same name"
 * (CR 201.2, 603.4: two objects have the same name when their names are identical; the engine counts the permanents the controller
 * controls that match and share some one name, two basic Plains sharing theirs). A count of two or more of a plural phrase with no
 * controller of its own.
 */
export const CONDITION_SAME_NAME = defineRule<IrCondition>({
  id: 'condition.same-name',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 201.2 (Names)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'you control three or more lands with the same name',
    'you control two or more artifacts with the same name',
    'you control four or more creatures with the same name',
    'you control three or more nonland permanents with the same name',
    'you control eight or more artifacts with the same name as one another',
  ],
  rejects: [
    'you control three or more lands with the same name.',
    'you control three or more lands',
    'you control a land with the same name',
    'you control two lands with the same name',
    'you control three or more lands with the same names',
    'you control three or more lands with the same name as ~',
    'you control three or more lands you control with the same name',
    'you control three or more land with the same name',
    'an opponent controls three or more lands with the same name',
    'you control three or fewer lands with the same name',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('you control '),
      spanned(satisfy(quantity, (n) => n >= 2)),
      literal(' or more '),
      satisfy(
        map(permanentPhrase(true, 'all'), withoutZone),
        (filter) => filter.controller === undefined && filter.anyOf === undefined,
      ),
      // Issue 128 (Mechanized Production): "with the same name as one another" says the same.
      pattern(new RegExp(` with the same name(?: as one another)?${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count, , filter] = r.value;
    const span = { start: pos, end: r.pos };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: 'condition.same-name',
    };
    return {
      ok: true,
      value: conditionOf('condition.same-name', pos, r.pos, {
        kind: 'sameName',
        noun,
        atLeast: count.value,
      }),
      pos: r.pos,
    };
  },
});

const COUNT_WORDS: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, five: 5 };

/**
 * `condition.those-attacking-you`: "two or more of those creatures are attacking you and/or planeswalkers you control" (CR 508.1b: a creature is declared as attacking a
 * player, a planeswalker or a battle; this counts the declaration at "you" and at the planeswalkers "you" control, together; D-643). "Those creatures" are the attackers that
 * triggered the ability (`trigger.attack-batch`), which the lowering checks, and the condition is the intervening "if" of the ability.
 */
export const CONDITION_THOSE_ATTACKING_YOU = defineRule<IrCondition>({
  id: 'condition.those-attacking-you',
  family: 'condition',
  leading: ['two', 'three', 'four', 'five'],
  cites: ['CR 508.1b (Declare Attackers Step)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'two or more of those creatures are attacking you and/or planeswalkers you control',
    'three or more of those creatures are attacking you and/or planeswalkers you control',
  ],
  rejects: [
    'one or more of those creatures are attacking you and/or planeswalkers you control',
    'two or more of those creatures are attacking you',
    'two or more of those creatures are attacking you or planeswalkers you control',
    'two or more of those creatures attack you and/or planeswalkers you control',
    'two or more of the creatures are attacking you and/or planeswalkers you control',
    'two of those creatures are attacking you and/or planeswalkers you control',
    'two or more of those creatures are attacking you and/or planeswalkers you control and',
    'two or more of those creatures are attacking you and/or planeswalkers they control',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /(two|three|four|five) or more of those creatures are attacking you and\/or planeswalkers you control(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: conditionOf('condition.those-attacking-you', pos, r.pos, {
        kind: 'attackersAtYou',
        atLeast: COUNT_WORDS[(r.value[1] ?? '').toLowerCase()] ?? 0,
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.attacked-has-more-life`: "that opponent has more life than another of your opponents" (CR 603.4, 508.6, D-653): the player attacked by the declaration that
 * triggered the ability has more life than another opponent of the controller who is still in the game. The intervening "if" of `trigger.player-attacks-opponent`, which the
 * lowering checks (the engine's `attackedHasMoreLifeThanOtherOpponent`).
 */
export const CONDITION_ATTACKED_HAS_MORE_LIFE = defineRule<IrCondition>({
  id: 'condition.attacked-has-more-life',
  family: 'condition',
  leading: ['that'],
  cites: ['CR 603.4 (Handling Triggered Abilities)', 'CR 508.6 (Declare Attackers Step)'],
  examples: ['that opponent has more life than another of your opponents'],
  rejects: [
    'that opponent has more life than you',
    'that opponent has more life than each of your opponents',
    'that opponent has more life than one of your opponents',
    'that opponent has less life than another of your opponents',
    'that player has more life than another of your opponents',
    'that opponent has more life than another opponent',
    'that opponent has more life than another of your opponents and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /that opponent has more life than another of your opponents(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: conditionOf('condition.attacked-has-more-life', pos, r.pos, {
        kind: 'attackedHasMoreLife',
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.no-opponent-more-life-than-attacked`: "no opponent has more life than that player" (Sword Coast Sailor; CR 603.4, 508.1b, 119.1): no opponent of the controller has a greater
 * life total than the player the attack that triggered the ability was declared at; the controller's own life is not compared. The intervening "if" of an attack trigger at a player,
 * which `validateCard` checks (the engine's `noOpponentHasMoreLifeThanAttacked`). Not read: "less life", "more cards", "than you", "no player".
 */
export const CONDITION_NO_OPPONENT_MORE_LIFE_THAN_ATTACKED = defineRule<IrCondition>({
  id: 'condition.no-opponent-more-life-than-attacked',
  family: 'condition',
  leading: ['no'],
  cites: [
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 508.1b (Declare Attackers Step)',
    'CR 119.1 (Life)',
  ],
  examples: ['no opponent has more life than that player'],
  rejects: [
    'no opponent has more life than you',
    'no opponent has less life than that player',
    'no player has more life than that player',
    'no opponent has more cards in hand than that player',
    'no opponent has more life than that player and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/no opponent has more life than that player(?![\p{L}\p{N}])(?! and\b)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: conditionOf('condition.no-opponent-more-life-than-attacked', pos, r.pos, {
        kind: 'noOpponentHasMoreLifeThanAttacked',
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.attacked-players-poisoned`: "one or more players being attacked are poisoned" (Norn's Decree, CR 508.1b, 603.4; a player is poisoned while they have one or more poison
 * counters): some player the declaration that triggered the ability attacked (as a player, not through a planeswalker or a battle) has a poison counter. The intervening "if" of a
 * `trigger.player-attacks-bare` ability, which the lowering checks (the engine's `attackedPlayerPoisoned`). Not read: "a player being attacked", "you", another count.
 */
export const CONDITION_ATTACKED_PLAYERS_POISONED = defineRule<IrCondition>({
  id: 'condition.attacked-players-poisoned',
  family: 'condition',
  leading: ['one'],
  cites: ['CR 603.4 (Handling Triggered Abilities)', 'CR 508.1b (Declare Attackers Step)'],
  examples: ['one or more players being attacked are poisoned'],
  rejects: [
    'one or more players being attacked is poisoned',
    'one or more players being attacked are not poisoned',
    'two or more players being attacked are poisoned',
    'one or more opponents being attacked are poisoned',
    'one or more players being attacked are poisoned and',
    'each player being attacked is poisoned',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/one or more players being attacked are poisoned(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: conditionOf('condition.attacked-players-poisoned', pos, r.pos, {
        kind: 'attackedPlayerPoisoned',
      }),
      pos: r.pos,
    };
  },
});

/**
 * `condition.other-opponent-controls-targetable`: "another opponent controls one or more nonland permanents that spell could target" (Exterminator Magmarch, CR 603.4, 707.10e, 115.3): the
 * intervening "if" of a cast trigger about a spell that targets only a permanent an opponent controls; true when an opponent other than the one who controls it controls a nonland permanent the
 * spell could be aimed at (the engine's `spellCouldTarget` with `exceptTargetController`, which the lowering checks stands in a `castSpell` trigger of the controller).
 */
export const CONDITION_OTHER_OPPONENT_CONTROLS_TARGETABLE = defineRule<IrCondition>({
  id: 'condition.other-opponent-controls-targetable',
  family: 'condition',
  leading: ['another'],
  cites: [
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 707.10e (Copying Objects)',
    'CR 115.3 (Targets)',
  ],
  examples: ['another opponent controls one or more nonland permanents that spell could target'],
  rejects: [
    'another opponent controls one or more permanents that spell could target',
    'an opponent controls one or more nonland permanents that spell could target',
    'another opponent controls two or more nonland permanents that spell could target',
    'another opponent controls one or more nonland permanents that creature could target',
    'another opponent controls one or more nonland permanents that spell could target and',
    'another player controls one or more nonland permanents that spell could target',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /another opponent controls one or more nonland permanents that spell could target(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: conditionOf('condition.other-opponent-controls-targetable', pos, r.pos, {
        kind: 'spellCouldTargetOtherOpponent',
      }),
      pos: r.pos,
    };
  },
});

export const ANGEL_CONDITION_RULES = [
  CONDITION_SAME_NAME,
  CONDITION_HAD_COUNTERS,
  CONDITION_THOSE_ATTACKED_YOU,
  CONDITION_THOSE_ATTACKING_YOU,
  CONDITION_ATTACKED_HAS_MORE_LIFE,
  CONDITION_NO_OPPONENT_MORE_LIFE_THAN_ATTACKED,
  CONDITION_ATTACKED_PLAYERS_POISONED,
  CONDITION_OTHER_OPPONENT_CONTROLS_TARGETABLE,
].map(quietly);
