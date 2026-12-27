/**
 * Trigger rules of the "triggers" group of the Avengers Assemble deck (issue 82).
 *
 * - `trigger.becomes-tapped-during-your-turn`: "a creature you control becomes tapped during your turn" (Captain America, Living Legend; CR 603.2, 500.1, 701.26a).
 * - `trigger.attack-with-your-commander`: "you attack with your commander" (Jocasta, Automaton Avenger; CR 508.1, 603.2c, 903.3).
 * - `trigger.attack-with-exactly`: "you attack with exactly two creatures" (Love on the Battlefield; CR 508.1, 603.2c).
 */
import { fail, literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, family, quietly } from '../registry';
import { commanderSubject, youNoun } from './subjects';

/**
 * `trigger.becomes-tapped-during-your-turn`: a plain "becomes tapped" trigger of `trigger.becomes-tapped`, then "during your turn" (CR 603.2, 500.1): the engine's `becomesTapped` with
 * `duringTurn: 'you'`, true only while the active player is the controller of the ability, read as the permanent becomes tapped. Not read: another turn ("during their turn", "during an
 * opponent's turn"), a step or phase, a plural "turns", a missing "your".
 */
export const TRIGGER_BECOMES_TAPPED_DURING_YOUR_TURN = defineRule<IrTrigger>({
  id: 'trigger.becomes-tapped-during-your-turn',
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an', 'your', 'equipped', 'enchanted'],
  cites: [
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 701.26a (Tap and Untap)',
    'CR 500.1 (Beginning of the Turn)',
  ],
  examples: [
    'a creature you control becomes tapped during your turn',
    'another creature you control becomes tapped during your turn',
    '~ becomes tapped during your turn',
  ],
  rejects: [
    'a creature you control becomes tapped during their turn',
    "a creature you control becomes tapped during an opponent's turn",
    'a creature you control becomes tapped during your end step',
    'a creature you control becomes tapped during turn',
    'a creature you control becomes tapped during your turns',
    'a creature you control becomes tapped during your turn or',
    'a creature you control becomes tapped',
    'a creature you control becomes untapped during your turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrTrigger>('trigger', { only: ['trigger.becomes-tapped'] }),
      pattern(/ during your turn(?![\p{L}\p{N}'’])(?!\s+or\b)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [tapped] = r.value;
    return {
      ok: true,
      value: {
        ...tapped,
        duringTurn: 'you',
        span: { start: pos, end: r.pos },
        rule: 'trigger.becomes-tapped-during-your-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.combat-damage-during-your-turn`: "equipped creature deals combat damage during your turn" (The Aetherspark; CR 510.2, 603.2, 500.1): the plain combat damage trigger,
 * then "during your turn". Not read: another turn, a following "and" or "or".
 */
export const TRIGGER_COMBAT_DAMAGE_DURING_YOUR_TURN = defineRule<IrTrigger>({
  id: 'trigger.combat-damage-during-your-turn',
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an', 'your', 'equipped', 'enchanted'],
  cites: [
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 510.2 (Combat Damage Step)',
    'CR 500.1 (Beginning of the Turn)',
  ],
  examples: ['equipped creature deals combat damage during your turn'],
  rejects: [
    "equipped creature deals combat damage during an opponent's turn",
    'equipped creature deals combat damage during their turn',
    'equipped creature deals combat damage during your turn or',
    'equipped creature deals combat damage',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrTrigger>('trigger', { only: ['trigger.combat-damage'] }),
      pattern(/ during your turn(?![\p{L}\p{N}'’])(?!\s+or\b)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [dealt] = r.value;
    return {
      ok: true,
      value: {
        ...dealt,
        duringTurn: 'you',
        span: { start: pos, end: r.pos },
        rule: 'trigger.combat-damage-during-your-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.attack-with-your-commander`: "you attack with your commander" (CR 508.1, 603.2c, 903.3): once for the declaration, when at least one of the creatures declared is a commander its
 * controller owns. The engine's `attackBatch` with a filter of `commander: 'yours'`. Not read: "your commanders", another commander, another player's attack, a count ("two or more
 * commanders"), a following "and" or "or".
 */
export const TRIGGER_ATTACK_WITH_YOUR_COMMANDER = defineRule<IrTrigger>({
  id: 'trigger.attack-with-your-commander',
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 508.1 (Declare Attackers Step)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 903.3 (Commander)',
  ],
  examples: ['you attack with your commander'],
  rejects: [
    'you attack with your commanders',
    'you attack with a commander',
    'you attack with your commander and',
    'you attack with your commander or',
    'you attack with ~ and/or your commander',
    'another player attacks with your commander',
    'an opponent attacks with your commander',
    'you attack with two or more of your commander',
    'you attack with commander',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.attack-with-your-commander';
    const r = sequence(youNoun(id), literal(' attack with '), commanderSubject(id))(ctx, pos);
    if (!r.ok) return r;
    const [actor, , subject] = r.value;
    // Only "your commander", as one commander: not a commander of anyone, and nothing joined to it after.
    if (subject.filter.commander !== 'yours') return fail(ctx, pos);
    const tail = pattern(/(?![\p{L}\p{N}'’])(?!\s+(?:and|or)\b)/iu)(ctx, r.pos);
    if (!tail.ok) return tail;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor,
        atLeast: 1,
        subject,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.attack-with-exactly`: "you attack with exactly two creatures" (CR 508.1, 603.2c: the attackers are declared together, once, and the ability triggers once for the declaration): the
 * creatures declared are exactly that many, no more and no fewer. The engine's `attackBatch` with `exactly`. Not read: "exactly one creature" (singular), a group named by a type, another
 * player's attack, a following "and", "or" or "you control".
 */
export const TRIGGER_ATTACK_WITH_EXACTLY = defineRule<IrTrigger>({
  id: 'trigger.attack-with-exactly',
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 508.1 (Declare Attackers Step)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: [
    'you attack with exactly two creatures',
    'you attack with exactly three creatures',
    'you attack with exactly 2 creatures',
  ],
  rejects: [
    'you attack with exactly one creature',
    'you attack with exactly two creature',
    'you attack with exactly two Angels',
    'you attack with exactly two creatures you control',
    'you attack with exactly two creatures and',
    'you attack with exactly two creatures or',
    'you attack with exactly two',
    'you attack with two creatures',
    'another player attacks with exactly two creatures',
    'you attack with exactly creatures',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.attack-with-exactly';
    const r = sequence(
      youNoun(id),
      literal(' attack with exactly '),
      satisfy(quantity, (n) => n >= 2),
      pattern(/ creatures(?![\p{L}\p{N}'’])(?!\s+(?:and|or|you)\b)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, , count] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor,
        atLeast: count,
        exactly: true,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const AVENGERS_TRIGGERS_TRIGGER_RULES = [
  TRIGGER_BECOMES_TAPPED_DURING_YOUR_TURN,
  TRIGGER_COMBAT_DAMAGE_DURING_YOUR_TURN,
  TRIGGER_ATTACK_WITH_YOUR_COMMANDER,
  TRIGGER_ATTACK_WITH_EXACTLY,
].map(quietly);
