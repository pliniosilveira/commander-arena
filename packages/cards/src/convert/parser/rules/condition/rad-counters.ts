/**
 * Conditions about rad counters (CR 122.1i, 728.1; the Fallout Commander decks): "defending player has a rad counter" (Nightkin Ambusher) and "they don't have any rad counters" (Vexing Radgull,
 * the player of the combat damage trigger as the instruction comes up, CR 608.2c).
 */
import { choice, literal, map, pattern, sequence } from '../../combinators';
import type { IrCondition, IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';

function player(
  rule: string,
  det: IrNoun['det'],
  raw: string,
  span: { readonly start: number; readonly end: number },
): IrNoun {
  return {
    kind: 'noun',
    det,
    filter: { raw },
    upTo: false,
    plural: false,
    other: false,
    span,
    rule,
  };
}

const ONE_OR_MORE = pattern(/(?:a rad counter|one or more rad counters)(?![\p{L}\p{N}])/iu);

/**
 * `condition.has-rad-counter`: "defending player has a rad counter", "you have a rad counter", "an opponent has one or more rad counters" (CR 122.1i, 728.1, 508.5): the player has one or more
 * rad counters; "defending player" is the player the permanent of the ability attacks (CR 508.5). The engine's `playerHasRadCounters`. Not read: another player ("each opponent", "that player"),
 * a count ("two rad counters"), another kind of counter, a negative.
 */
export const CONDITION_HAS_RAD_COUNTER = defineRule<IrCondition>({
  id: 'condition.has-rad-counter',
  family: 'condition',
  leading: ['defending', 'you', 'an', 'a'],
  cites: [
    'CR 122.1i (Counters)',
    'CR 728.1 (Rad Counters)',
    'CR 508.5 (Declare Attackers Step)',
    'CR 611.3a (Continuous Effects)',
  ],
  examples: [
    'defending player has a rad counter',
    'you have a rad counter',
    'an opponent has a rad counter',
    'a player has one or more rad counters',
    'defending player has one or more rad counters',
  ],
  rejects: [
    'defending player has two rad counters',
    'defending player has a rad counters',
    'defending player has one or more rad counter',
    'defending player has a poison counter',
    'defending player has rad counter',
    'defending player have a rad counter',
    'you has a rad counter',
    'each opponent has a rad counter',
    'that player has a rad counter',
    "defending player doesn't have a rad counter",
    'defending player has a rad counter.',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        choice(
          map(literal('defending player has '), () => 'defendingPlayer' as const),
          map(literal('you have '), () => 'you' as const),
          map(literal('an opponent has '), () => 'eachOpponent' as const),
          map(literal('a player has '), () => 'eachPlayer' as const),
        ),
        ONE_OR_MORE,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const det = r.value.value[0];
    const raw =
      det === 'defendingPlayer'
        ? 'defending player'
        : det === 'you'
          ? 'you'
          : det === 'eachOpponent'
            ? 'an opponent'
            : 'a player';
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'hasRadCounter',
          who: player('condition.has-rad-counter', det, raw, r.value.span),
        },
        span: r.value.span,
        rule: 'condition.has-rad-counter',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.they-have-no-rad-counters`: "they don't have any rad counters", "that player doesn't have any rad counters" (Vexing Radgull, CR 122.1i, 728.1, 608.2c): the player the event of
 * the trigger is about has none as the instruction comes up, which only a lowering that has such a player reads: the engine's `triggerPlayerStat` of the rad counters. Not read: "you",
 * "an opponent", a number, "some", the singular, another counter.
 */
export const CONDITION_THEY_HAVE_NO_RAD_COUNTERS = defineRule<IrCondition>({
  id: 'condition.they-have-no-rad-counters',
  family: 'condition',
  leading: ['they', 'that'],
  cites: [
    'CR 122.1i (Counters)',
    'CR 728.1 (Rad Counters)',
    'CR 603.2b (Triggered Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ["they don't have any rad counters", 'they don’t have any rad counters'],
  rejects: [
    "you don't have any rad counters",
    "they don't have any rad counter",
    "they don't have rad counters",
    "they don't have any poison counters",
    "they don't have any rad counters.",
    'they have no rad counters',
    "that player doesn't have any rad counters and",
    "an opponent doesn't have any rad counters",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/(?:they don['’]t|that player doesn['’]t) have any rad counters(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thePlayerIs', radCounters: { cmp: 'equal', value: 0 } },
        span: r.value.span,
        rule: 'condition.they-have-no-rad-counters',
      },
      pos: r.pos,
    };
  },
});

export const RAD_COUNTER_CONDITION_RULES = [
  CONDITION_HAS_RAD_COUNTER,
  CONDITION_THEY_HAVE_NO_RAD_COUNTERS,
];
