/**
 * Conditions of the "triggers" group of the Avengers Assemble deck (issue 82). Both are read after the "if" of the intervening "if" that follows a trigger (the segmenter's, CR 603.4), and
 * the lowering of the trigger turns each into a part of the engine's trigger or of its subject, read as the event happens.
 *
 * - `condition.first-time-became-tapped`: "it's the first time that creature has become tapped this turn" (Captain America, Living Legend).
 * - `condition.self-dealt-damage-to-it`: "~ dealt damage to it this turn" (Hawkeye, Avenging Archer).
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

/**
 * `condition.first-time-became-tapped`: "it's the first time that creature has become tapped this turn" (CR 701.26a, 603.4, 400.7): the tap of the event is the first of that permanent in
 * the turn. The engine's `firstTimeEachTurn` of a `becomesTapped` trigger. Not read: another count ("the second time"), another span ("this game"), another event ("has become untapped"),
 * another subject than "that creature", the negative.
 */
export const CONDITION_FIRST_TIME_BECAME_TAPPED = defineRule<IrCondition>({
  id: 'condition.first-time-became-tapped',
  family: 'condition',
  leading: ['it', 'it’s', "it's"],
  cites: [
    'CR 701.26a (Tap and Untap)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 400.7 (Zones)',
  ],
  examples: [
    "it's the first time that creature has become tapped this turn",
    'it’s the first time that creature has become tapped this turn',
    "It's the first time that creature has become tapped this turn",
  ],
  rejects: [
    "it's the second time that creature has become tapped this turn",
    "it's the first time that creature has become tapped this game",
    "it's the first time that creature has become untapped this turn",
    "it's the first time that permanent has become tapped this turn",
    "it's not the first time that creature has become tapped this turn",
    "it's the first time that creature has become tapped this turn or",
    "it's the first time that creature has become tapped",
    "that's the first time that creature has become tapped this turn",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `it['’]s the first time that creature has become tapped this turn${BOUNDARY}(?! or\\b)`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'firstTimeBecameTapped' },
        span: { start: pos, end: r.pos },
        rule: 'condition.first-time-became-tapped',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.self-dealt-damage-to-it`: "~ dealt damage to it this turn" (CR 120.3, 603.4, 603.10a, 400.7): the permanent with the ability dealt damage, combat or not, to the object the
 * trigger is about, at any time this turn. The engine's `dealtDamageBySourceThisTurn` in the subject of a `dies` trigger, read from the turn log with the id the creature had on the
 * battlefield. Not read: another source ("a Vampire dealt damage to it"), "combat damage", another span ("this game"), the negative, another object than "it".
 */
export const CONDITION_SELF_DEALT_DAMAGE_TO_IT = defineRule<IrCondition>({
  id: 'condition.self-dealt-damage-to-it',
  family: 'condition',
  leading: ['~'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 400.7 (Zones)',
  ],
  examples: ['~ dealt damage to it this turn'],
  rejects: [
    '~ dealt combat damage to it this turn',
    '~ dealt damage to it',
    '~ dealt damage to it this game',
    '~ dealt damage to that creature this turn',
    '~ did not deal damage to it this turn',
    '~ deals damage to it this turn',
    'a Vampire dealt damage to it this turn',
    '~ dealt damage to it this turn or',
    '~ dealt damage to you this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`~ dealt damage to it this turn${BOUNDARY}(?! or\\b)`, 'iu'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'sourceDealtDamageToIt' },
        span: { start: pos, end: r.pos },
        rule: 'condition.self-dealt-damage-to-it',
      },
      pos: r.pos,
    };
  },
});

export const AVENGERS_TRIGGERS_CONDITION_RULES = [
  CONDITION_FIRST_TIME_BECAME_TAPPED,
  CONDITION_SELF_DEALT_DAMAGE_TO_IT,
];
