/**
 * Conditions of the Niv-Mizzet deck (issue 25): "five or more mana was spent to cast that spell" (CR 601.2h), the wording the newer cards use for the
 * test `condition.mana-spent-at-least` reads as "at least four mana was spent to cast it". It leads an "If ..., ... instead" sentence of a trigger
 * that is about a spell that was cast; the lowering reads it there only (`ctx.castTrigger`), for "that spell" is the spell that caused the trigger.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, spanned } from '../registry';
import { TURN_ORDINALS } from '../static/angels';

/**
 * `condition.mana-spent-or-more`: "five or more mana was spent to cast that spell" (CR 601.2h: the mana paid for the spell's cost, which the engine counts
 * as the spell is cast, D-183, D-206; CR 707.10: a copy of a spell was not cast and has none). The engine's `manaSpentAtLeast`, read from the spell that
 * caused the trigger. Not read: "or fewer" and "at most", a mana of a kind ("{R}{R}"), another spell ("this spell"), "it", the plural verb, zero.
 */
export const CONDITION_MANA_SPENT_OR_MORE = defineRule<IrCondition>({
  id: 'condition.mana-spent-or-more',
  family: 'condition',
  leading: [],
  cites: [
    'CR 601.2h (Casting Spells)',
    'CR 707.10 (Copying Objects)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'five or more mana was spent to cast that spell',
    '5 or more mana was spent to cast that spell',
    'two or more mana was spent to cast that spell',
    'seven or more mana was spent to cast that spell',
  ],
  rejects: [
    'five or more mana was spent to cast that spell.',
    'five or fewer mana was spent to cast that spell',
    'at most five mana was spent to cast that spell',
    'at least five mana was spent to cast that spell',
    'five or more mana were spent to cast that spell',
    'five or more {R}{R} was spent to cast that spell',
    'five or more mana was spent to cast this spell',
    'five or more mana was spent to cast it',
    'five or more mana was spent',
    'five or more was spent to cast that spell',
    'zero or more mana was spent to cast that spell',
    'five mana was spent to cast that spell',
    'five or more mana was spent to cast that creature',
  ],
  parse: (ctx, pos) => {
    const lead = quantity(ctx, pos);
    if (!lead.ok) return lead;
    if (lead.value < 1) return fail(ctx, pos);
    const tail = sequence(
      pattern(/ or more mana was spent to cast /iu),
      spanned(pattern(/that spell(?![\p{L}\p{N}])/iu)),
    )(ctx, lead.pos);
    if (!tail.ok) return tail;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'manaSpentAtLeast', count: lead.value, ofTriggerSpell: true },
        span: { start: pos, end: tail.pos },
        rule: 'condition.mana-spent-or-more',
      },
      pos: tail.pos,
    };
  },
});

/**
 * `condition.mana-spent-less-than-mana-value`: "the amount of mana spent to cast it was less than its mana value" (Ancient Cellarspawn, CR 601.2h, 202.3, 603.4): the mana paid for the cost of the
 * spell that caused a cast trigger against that spell's mana value (an X counted as announced, CR 202.3e). The engine's `manaSpentLessThanManaValue`, read as the event happens and again as the
 * ability resolves; the lowering reads it in a trigger about other spells being cast only. Not read: "that spell", "this spell", "fewer", "at most", "no more than", "more than",
 * "equal to", the plural verb, another statistic ("its power"), "mana cost".
 */
export const CONDITION_MANA_SPENT_LESS_THAN_MANA_VALUE = defineRule<IrCondition>({
  id: 'condition.mana-spent-less-than-mana-value',
  family: 'condition',
  leading: ['the'],
  cites: [
    'CR 601.2h (Casting Spells)',
    'CR 202.3 (Mana Value)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: ['the amount of mana spent to cast it was less than its mana value'],
  rejects: [
    'the amount of mana spent to cast it was less than its mana value.',
    'the amount of mana spent to cast that spell was less than its mana value',
    'the amount of mana spent to cast it was less than that spell’s mana value',
    'the amount of mana spent to cast it was greater than its mana value',
    'the amount of mana spent to cast it was less than or equal to its mana value',
    'the amount of mana spent to cast it was less than its power',
    'the amount of mana spent to cast it was less than its mana cost',
    'the amount of mana spent to cast it were less than its mana value',
    'the mana spent to cast it was less than its mana value',
    'mana spent to cast it was less than its mana value',
  ],
  parse: (ctx, pos) => {
    const m = spanned(
      pattern(
        /the amount of mana spent to cast it was less than its mana value(?![\p{L}\p{N}'’])/iu,
      ),
    )(ctx, pos);
    if (!m.ok) return m;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'manaSpentLessThanManaValue' },
        span: { start: pos, end: m.pos },
        rule: 'condition.mana-spent-less-than-mana-value',
      },
      pos: m.pos,
    };
  },
});

/**
 * `condition.no-mana-spent`: "no mana was spent to cast it" (Boromir, Warden of the Tower; Vexing Bauble; CR 601.2h, 603.4): the spell that caused a cast trigger was cast with no mana
 * spent on its total cost, the additional costs (kicker, a tax) included: the engine's `manaSpentAtLeast` of one, negated. A spell cast without paying its mana cost but with mana paid for
 * an additional cost has had mana spent (the rulings of Boromir), and so has a spell cast for an alternative cost that includes mana (flashback). "It" and "that spell" both name the spell
 * of the trigger, so the lowering reads it in such a trigger only (`ofTriggerSpell`). Not read: "no colored mana" (Void Mirror), "this spell", "them", "wasn't cast or".
 */
export const CONDITION_NO_MANA_SPENT = defineRule<IrCondition>({
  id: 'condition.no-mana-spent',
  family: 'condition',
  leading: ['no'],
  cites: ['CR 601.2h (Casting Spells)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: ['no mana was spent to cast it', 'no mana was spent to cast that spell'],
  rejects: [
    'no mana was spent to cast it.',
    'no colored mana was spent to cast it',
    'no mana was spent to cast this spell',
    'no mana was spent to cast them',
    'no mana was spent to cast its',
    'no mana were spent to cast it',
    'no mana was spent',
  ],
  parse: (ctx, pos) => {
    const m = spanned(pattern(/no mana was spent to cast (?:it|that spell)(?![\p{L}\p{N}'’])/iu))(
      ctx,
      pos,
    );
    if (!m.ok) return m;
    const span = { start: pos, end: m.pos };
    const rule = 'condition.no-mana-spent';
    const spent: IrCondition = {
      kind: 'condition',
      test: { kind: 'manaSpentAtLeast', count: 1, ofTriggerSpell: true },
      span,
      rule,
    };
    return {
      ok: true,
      value: { kind: 'condition', test: { kind: 'not', term: spent }, span, rule },
      pos: m.pos,
    };
  },
});

/**
 * `condition.own-early-turn`: "it's your first, second, or third turn of the game" (Starting Town; CR 500.1: a player's turns are counted, the turn in progress included). It is the
 * controller's own turn and one of their first N turns; on an opponent's turn it is false. Not read: "turn" with two or more turns, "turns" with one, a list that skips a turn,
 * "each player's", "the game's".
 */
export const CONDITION_OWN_EARLY_TURN = defineRule<IrCondition>({
  id: 'condition.own-early-turn',
  family: 'condition',
  leading: ["it's", 'it’s'],
  cites: ['CR 500.1 (Beginning of the Turn)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    "it's your first, second, or third turn of the game",
    'it’s your first, second, or third turn of the game',
    "it's your first turn of the game",
  ],
  rejects: [
    "it's your second turn of the game",
    "it's your first, third, or fourth turn of the game",
    "it's your first, second, or third turns of the game",
    "it's your first turn",
    "it's each player's first turn of the game",
  ],
  parse: (ctx, pos) => {
    const id = 'condition.own-early-turn';
    const r = sequence(
      pattern(/it['’]s your /iu),
      TURN_ORDINALS,
      pattern(/ turn of the game(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'ownEarlyTurn', turns: r.value[1] },
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const NIV_CONDITION_RULES = [
  CONDITION_MANA_SPENT_OR_MORE,
  CONDITION_MANA_SPENT_LESS_THAN_MANA_VALUE,
  CONDITION_NO_MANA_SPENT,
  CONDITION_OWN_EARLY_TURN,
];
