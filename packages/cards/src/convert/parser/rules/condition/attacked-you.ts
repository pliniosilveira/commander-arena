/**
 * Conditions of Avenge and Heroic Return (Avengers Assemble deck, the cost reductions "if a player attacked you during their last turn" and "if a creature is attacking you"): what the
 * game says about attacks on the controller of the spell, read as its cost is determined (CR 601.2f).
 */

import { pattern } from '../../combinators';
import type { IrAmount, IrCondition, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';

const LAST_TURN = 'condition.player-attacked-you-last-turn';

/**
 * `condition.player-attacked-you-last-turn`: "a player attacked you during their last turn" (Avenge, CR 508.6, 506.3): some other player declared a creature as attacking the
 * controller as a player (a planeswalker or a battle does not make it "attacked you") in the last turn they took. The engine's `playerAttackedYouLastTurn`, which reads
 * `GameState.attackedLastTurn`. Not read: "an opponent", "a player attacked you this turn", "you attacked", "a player attacked you or a planeswalker you control", another turn.
 */
export const CONDITION_PLAYER_ATTACKED_YOU_LAST_TURN = defineRule<IrCondition>({
  id: LAST_TURN,
  family: 'condition',
  leading: ['a'],
  cites: ['CR 508.6 (Declare Attackers Step)', 'CR 506.3 (Combat Phase)'],
  examples: ['a player attacked you during their last turn'],
  rejects: [
    'an opponent attacked you during their last turn',
    'a player attacked you this turn',
    'a player attacked you during your last turn',
    'a player attacked you during their next turn',
    'a player attacked you during their last turn and',
    'a player attacks you during their last turn',
    'a player attacked you or a planeswalker you control during their last turn',
    'a player attacked an opponent during their last turn',
    'players attacked you during their last turn',
    'a creature attacked you during their last turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`a player attacked you during their last turn${BOUNDARY}`, 'iu'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'playerAttackedYouLastTurn' },
        span: { start: pos, end: r.pos },
        rule: LAST_TURN,
      },
      pos: r.pos,
    };
  },
});

const ATTACKING_YOU = 'condition.creature-attacking-you';

/**
 * `condition.creature-attacking-you`: "a creature is attacking you" (Heroic Return, CR 506.4, 508.6, 506.3): a creature of any player is attacking the controller as a player now (a
 * planeswalker or a battle they control does not count). The engine's `amountIs` of the creatures with `ObjectFilter.attackingYou` being at least one, read as the cost is determined.
 * Not read: "attacking you or a planeswalker you control", "a creature you control is attacking", "a creature attacked you", "creatures are attacking you", "no creature is attacking you".
 */
export const CONDITION_CREATURE_ATTACKING_YOU = defineRule<IrCondition>({
  id: ATTACKING_YOU,
  family: 'condition',
  leading: ['a'],
  cites: [
    'CR 506.4 (Combat Phase)',
    'CR 508.6 (Declare Attackers Step)',
    'CR 506.3 (Combat Phase)',
  ],
  examples: ['a creature is attacking you'],
  rejects: [
    'a creature is attacking you or a planeswalker you control',
    'a creature you control is attacking you',
    'a creature attacked you',
    'creatures are attacking you',
    'a creature is attacking an opponent',
    'a creature is attacking you and',
    'a creature is not attacking you',
    'a creature is attacking',
    'an artifact creature is attacking you',
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`a creature is attacking you(?! (?:or|and)\\b)${BOUNDARY}`, 'iu'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const creatures: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        zone: 'battlefield',
        types: ['creature'],
        attackingYou: true,
        raw: 'creatures attacking you',
      },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: ATTACKING_YOU,
    };
    const amount: IrAmount = { kind: 'countOf', of: creatures, span };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'atLeast', value: 1 } },
        span,
        rule: ATTACKING_YOU,
      },
      pos: r.pos,
    };
  },
});

const COLOR_ATTACKING = 'condition.color-creature-attacking';
/**
 * `condition.color-creature-attacking`: "a white creature is attacking" (Nemesis Trap, CR 506.4, 508.1k, 105.2): a creature of that color, of any player, is an attacking creature now,
 * whatever it attacks. The engine's `amountIs` of the attacking creatures of the color being at least one, read as the spell is cast.
 */
export const CONDITION_COLOR_CREATURE_ATTACKING = defineRule<IrCondition>({
  id: COLOR_ATTACKING,
  family: 'condition',
  leading: ['a'],
  cites: ['CR 506.4 (Combat Phase)', 'CR 508.1k (Declare Attackers Step)', 'CR 105.2 (Colors)'],
  examples: ['a white creature is attacking', 'a red creature is attacking'],
  rejects: [
    'a creature is attacking',
    'a white creature is attacking you',
    'a white creature you control is attacking',
    'a white creature is blocking',
    'a white creature is not attacking',
    'a nonwhite creature is attacking',
    'two white creatures are attacking',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `a (white|blue|black|red|green) creature is attacking(?! (?:you|a|an|or|and)\\b)${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const creatures: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        zone: 'battlefield',
        types: ['creature'],
        colors: [(r.value[1] ?? '').toLowerCase()],
        attacking: true,
        raw: 'attacking creatures',
      },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: COLOR_ATTACKING,
    };
    const amount: IrAmount = { kind: 'countOf', of: creatures, span };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'atLeast', value: 1 } },
        span,
        rule: COLOR_ATTACKING,
      },
      pos: r.pos,
    };
  },
});

/** Quiet: both start like other conditions ("a"), and must leave the diagnostics of the lines they do not read where they were. */
export const ATTACKED_YOU_CONDITION_RULES = [
  CONDITION_PLAYER_ATTACKED_YOU_LAST_TURN,
  CONDITION_CREATURE_ATTACKING_YOU,
  CONDITION_COLOR_CREATURE_ATTACKING,
].map(quietly);
