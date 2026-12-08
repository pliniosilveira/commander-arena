/**
 * `trigger.opponent-attacks-bare`: "an opponent attacks" (Ever-Watching Threshold, CR 508.1, 603.2, 603.2c): the attackers are declared together and the ability triggers once for
 * the declaration, however many creatures it holds. One or more creatures, so `atLeast` 1 and every creature declared counts: the engine's `attackBatch` of an opponent. What the
 * declaration attacked is the intervening "if" of the ability (`condition.they-attacked-you`). The words that say with which creatures ("with creatures", "with two or more
 * creatures") belong to `trigger.opponent-attacks` and `trigger.attack-batch`.
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

export const TRIGGER_OPPONENT_ATTACKS_BARE = defineRule<IrTrigger>({
  id: 'trigger.opponent-attacks-bare',
  family: 'trigger',
  leading: ['an'],
  cites: [
    'CR 508.1 (Declare Attackers Step)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: ['an opponent attacks'],
  rejects: [
    'an opponent attacks with creatures',
    'an opponent attacks with two or more creatures',
    'an opponent attacks you',
    'an opponent attacks alone',
    'an opponent attacks another one of your opponents',
    'an opponent attacks one or more planeswalkers you control',
    'an opponent attacks or',
    'an opponent attacks and',
    'an opponent attack',
    'an opponent attacked',
    'a player attacks',
    'you attack',
    'each opponent attacks',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.opponent-attacks-bare';
    // What follows ("with ...", "you", "alone", "or ...") belongs to another trigger rule: a rule that reads a prefix would hide it.
    const r = pattern(
      /an opponent attacks(?![\p{L}\p{N}'’])(?!\s+(?:with|alone|you|or|and|another|one)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor: makeNoun(id, span, 'eachOpponent', { raw: 'an opponent' }),
        atLeast: 1,
        args: {},
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.opponent-attacks-another-opponent`: "an opponent attacks another one of your opponents" (Karazikar, the Eye Tyrant; CR 508.1b, 508.6, 603.2, 603.2c): once for the declaration
 * of attackers in which at least one creature was declared as attacking, as a player, an opponent of the controller of the ability other than the attacking player (an attack on the
 * controller, or on a planeswalker or battle, does not count), however many creatures attack. The engine's `attackBatch` of an opponent with `attackedOtherOpponent`; "that player" and
 * "the attacking player" in the body is the attacking opponent.
 */
export const TRIGGER_OPPONENT_ATTACKS_ANOTHER_OPPONENT = defineRule<IrTrigger>({
  id: 'trigger.opponent-attacks-another-opponent',
  family: 'trigger',
  leading: ['an'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 508.6 (Declare Attackers Step)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: ['an opponent attacks another one of your opponents'],
  rejects: [
    'an opponent attacks',
    'an opponent attacks you',
    'an opponent attacks another one of your opponents with two or more creatures',
    'an opponent attacks another one of your opponents or',
    'an opponent attacks another one of your opponents and',
    'an opponent attacks another one of you opponents',
    'an opponent attacks another one of your opponent',
    'an opponent attacks another of your opponents',
    'a player attacks another one of your opponents',
    'you attack another one of your opponents',
    'an opponent attacked another one of your opponents',
    'each opponent attacks another one of your opponents',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.opponent-attacks-another-opponent';
    const r = pattern(
      /an opponent attacks another one of your opponents(?![\p{L}\p{N}'’])(?!\s+(?:with|alone|or|and)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor: makeNoun(id, span, 'eachOpponent', { raw: 'an opponent' }),
        atLeast: 1,
        attackedOtherOpponent: true,
        args: {},
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.opponent-attacks-planeswalkers`: "an opponent attacks one or more planeswalkers you control" (Mila, Crafty Companion; CR 508.1b, 508.6, 603.2, 603.2c, unchecked): once for
 * the declaration of attackers in which at least one creature was declared as attacking a planeswalker the controller controls, however many creatures attack. The engine's `attackBatch`
 * of an opponent with `attackedPlaneswalkers`; "that player" in the body is the attacking opponent.
 */
export const TRIGGER_OPPONENT_ATTACKS_PLANESWALKERS = defineRule<IrTrigger>({
  id: 'trigger.opponent-attacks-planeswalkers',
  family: 'trigger',
  leading: ['an'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 508.6 (Declare Attackers Step)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: ['an opponent attacks one or more planeswalkers you control'],
  rejects: [
    'an opponent attacks a planeswalker you control',
    'an opponent attacks one or more planeswalkers',
    'an opponent attacks one or more planeswalkers you control with two or more creatures',
    'an opponent attacks one or more planeswalkers you control and',
    'an opponent attacks one or more planeswalkers you control or',
    'an opponent attacks you and/or one or more planeswalkers you control',
    'a player attacks one or more planeswalkers you control',
    'an opponent attack one or more planeswalkers you control',
    'you attack one or more planeswalkers you control',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.opponent-attacks-planeswalkers';
    const r = pattern(
      /an opponent attacks one or more planeswalkers you control(?![\p{L}\p{N}'’])(?!\s+(?:with|and|or)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor: makeNoun(id, span, 'eachOpponent', { raw: 'an opponent' }),
        atLeast: 1,
        attackedPlaneswalkers: true,
        args: {},
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const OPPONENT_ATTACKS_TRIGGER_RULES = [
  TRIGGER_OPPONENT_ATTACKS_BARE,
  TRIGGER_OPPONENT_ATTACKS_ANOTHER_OPPONENT,
  TRIGGER_OPPONENT_ATTACKS_PLANESWALKERS,
].map(quietly);
