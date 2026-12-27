/**
 * `condition.self-and-others-attacked-this-combat`: "~ and at least two other creatures attacked this combat" (Kytheon, Hero of Akros; CR 508.1, 506.1, 603.4, unchecked): the
 * permanent itself and a number of other creatures were declared as attackers in the combat that is happening. The engine's `thisAndOthersAttackedThisCombat`, read as the event happens
 * and again as the ability resolves (an intervening "if"). Not read: "this turn" (any combat of the turn), another subject than ~, "or fewer", a variable or a zero count, a kind of creature.
 */
import { fail, pattern, satisfy, sequence } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';

export const CONDITION_SELF_AND_OTHERS_ATTACKED_THIS_COMBAT = defineRule<IrCondition>({
  id: 'condition.self-and-others-attacked-this-combat',
  family: 'condition',
  leading: ['~'],
  cites: [
    'CR 508.1 (Declare Attackers Step)',
    'CR 506.1 (Combat Phase)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: [
    '~ and at least two other creatures attacked this combat',
    '~ and at least three other creatures attacked this combat',
    '~ and at least one other creature attacked this combat',
  ],
  rejects: [
    '~ and at least two other creatures attacked this turn',
    '~ and at least two other creatures attacked',
    '~ and two other creatures attacked this combat',
    '~ and at least zero other creatures attacked this combat',
    '~ and at least two other Humans attacked this combat',
    '~ and at least two other creatures attacked this combat and',
    'it and at least two other creatures attacked this combat',
    '~ and at least two creatures attacked this combat',
    '~ and at least X other creatures attacked this combat',
  ],
  parse: (ctx, pos) => {
    const id = 'condition.self-and-others-attacked-this-combat';
    const r = sequence(
      pattern(/~ and at least /iu),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(new RegExp(` other creatures? attacked this combat${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count] = r.value;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thisAndOthersAttackedThisCombat', others: count.value },
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.self-has-dealt-damage-this-turn`: "~ has dealt 3 or more damage this turn" (Chandra, Fire of Kaladesh; CR 120.3, 608.2c, unchecked): the total damage the permanent itself
 * has dealt this turn, to anything, combat or not, after prevention. The engine's `thisDealtDamageThisTurn`. Not read: "this combat", "to a player", another subject than ~, "or less",
 * a zero or a variable count, "has dealt damage" with no count, a trailing word.
 */
export const CONDITION_SELF_HAS_DEALT_DAMAGE_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.self-has-dealt-damage-this-turn',
  family: 'condition',
  leading: ['~'],
  cites: ['CR 120.3 (Damage)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    '~ has dealt 3 or more damage this turn',
    '~ has dealt 5 or more damage this turn',
    '~ has dealt 2 or more damage this turn',
  ],
  rejects: [
    '~ has dealt 3 or more damage',
    '~ has dealt 3 or more damage this combat',
    '~ has dealt 3 damage this turn',
    '~ has dealt 0 or more damage this turn',
    '~ has dealt X or more damage this turn',
    '~ has dealt 3 or more damage to a player this turn',
    '~ has dealt 3 or more damage this turn and',
    'it has dealt 3 or more damage this turn',
    '~ dealt 3 or more damage this turn',
    '~ has dealt damage this turn',
  ],
  parse: (ctx, pos) => {
    const id = 'condition.self-has-dealt-damage-this-turn';
    const r = sequence(
      pattern(/~ has dealt /iu),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(new RegExp(` or more damage this turn${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count] = r.value;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thisDealtDamageThisTurn', atLeast: count.value },
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.self-attacked-this-turn`: "it attacked this turn", "~ attacked this turn" (Agent Frank Horrigan; CR 508.1, 611.3a): the permanent itself was declared as an attacker
 * this turn, any combat. The engine's `thisAttackedThisTurn`. Not read: another subject, "this combat", "didn't attack", a trailing word.
 */
export const CONDITION_SELF_ATTACKED_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.self-attacked-this-turn',
  family: 'condition',
  leading: ['~', 'it'],
  cites: ['CR 508.1 (Declare Attackers Step)', 'CR 611.3a (Continuous Effects)'],
  examples: ['it attacked this turn', '~ attacked this turn'],
  rejects: [
    'it attacked this turn.',
    'it attacked this combat',
    'it attacked',
    'it did not attack this turn',
    'target creature attacked this turn',
    'it attacked this turn and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`(?:it|~) attacked this turn${BOUNDARY}`, 'iu'))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thisAttackedThisTurn' },
        span: { start: pos, end: r.pos },
        rule: 'condition.self-attacked-this-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.self-dealt-combat-damage-to-player-this-turn`: "it dealt combat damage to a player this turn", "~ dealt combat damage to a player this turn" (Wave of Rats; CR 510.2, 603.4,
 * 603.10a): the permanent the ability belongs to dealt combat damage to a player in some combat damage step of this turn, read as it last existed once it has left. The engine's
 * `thisDealtCombatDamageToPlayerThisTurn`. "It" is checked by the lowering to be the permanent itself. Not read: another subject, "to an opponent", "to you", "this combat", "has dealt",
 * "no combat damage", a trailing word.
 */
export const CONDITION_SELF_DEALT_COMBAT_DAMAGE_TO_PLAYER_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.self-dealt-combat-damage-to-player-this-turn',
  family: 'condition',
  leading: ['it', '~'],
  cites: [
    'CR 510.2 (Combat Damage Step)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    'it dealt combat damage to a player this turn',
    '~ dealt combat damage to a player this turn',
  ],
  rejects: [
    'it dealt combat damage to a player',
    'it dealt combat damage to a player this combat',
    'it dealt combat damage to an opponent this turn',
    'it dealt combat damage to you this turn',
    'it dealt damage to a player this turn',
    'it has dealt combat damage to a player this turn',
    'it dealt combat damage to a player this turn and',
    'it dealt combat damage to a creature this turn',
    'they dealt combat damage to a player this turn',
    'it dealt no combat damage to a player this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`(it|~) dealt combat damage to a player this turn${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const itWritten = (r.value[1] ?? '').toLowerCase() === 'it';
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'thisDealtCombatDamageToPlayerThisTurn',
          ...(itWritten ? { itWritten: true as const } : {}),
        },
        span: { start: pos, end: r.pos },
        rule: 'condition.self-dealt-combat-damage-to-player-this-turn',
      },
      pos: r.pos,
    };
  },
});

const COLOR_LETTERS: Readonly<Record<string, 'W' | 'U' | 'B' | 'R' | 'G'>> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
};

/**
 * `condition.your-noncombat-damage-this-turn`: "red sources you controlled dealt 4 or more noncombat damage this turn" (Temple of Power; CR 120.2b, 120.3): the engine's
 * `yourNoncombatDamageThisTurn`. Not read: another player's sources, combat damage, a source of no color, "or less", a zero or variable count.
 */
export const CONDITION_YOUR_NONCOMBAT_DAMAGE_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.your-noncombat-damage-this-turn',
  family: 'condition',
  leading: ['white', 'blue', 'black', 'red', 'green'],
  cites: ['CR 120.2b (Damage)', 'CR 120.3 (Damage)'],
  examples: [
    'red sources you controlled dealt 4 or more noncombat damage this turn',
    'black sources you controlled dealt 2 or more noncombat damage this turn',
  ],
  rejects: [
    'red sources you control dealt 4 or more noncombat damage this turn',
    'red sources you controlled dealt 4 or more damage this turn',
    'red sources you controlled dealt 0 or more noncombat damage this turn',
    'red sources you controlled dealt 4 noncombat damage this turn',
    'sources you controlled dealt 4 or more noncombat damage this turn',
    'red sources an opponent controlled dealt 4 or more noncombat damage this turn',
  ],
  parse: (ctx, pos) => {
    const id = 'condition.your-noncombat-damage-this-turn';
    const r = sequence(
      pattern(/(white|blue|black|red|green) sources you controlled dealt /iu),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(new RegExp(` or more noncombat damage this turn${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [color, count] = r.value;
    const letter = COLOR_LETTERS[(color[1] ?? '').toLowerCase()];
    if (letter === undefined) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'yourNoncombatDamageThisTurn', color: letter, atLeast: count.value },
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const ATTACKED_THIS_COMBAT_CONDITION_RULES = [
  CONDITION_YOUR_NONCOMBAT_DAMAGE_THIS_TURN,
  CONDITION_SELF_ATTACKED_THIS_TURN,
  CONDITION_SELF_AND_OTHERS_ATTACKED_THIS_COMBAT,
  CONDITION_SELF_HAS_DEALT_DAMAGE_THIS_TURN,
  CONDITION_SELF_DEALT_COMBAT_DAMAGE_TO_PLAYER_THIS_TURN,
].map(quietly);
