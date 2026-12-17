/**
 * Effect rules of the one-shot change of a creature's combat damage (Impulsive Maneuvers; CR 614.1a, 615.8, 510.2): "the next time that creature would deal combat damage this turn, it
 * deals double that damage instead" and "..., prevent that damage". What the engine can run is the lowering's business (`lower/next-combat-damage.ts`).
 */
import { fail, literal, pattern } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause, operands } from './operands';

const END = /^(?:\.|$)/u;

/** The two sentences differ in what is done to the damage; the rest of the words are the same. */
function nextTimeRule(
  id: string,
  head: string,
  tail: RegExp,
  examples: readonly string[],
  rejects: readonly string[],
) {
  return defineRule<Clauses>({
    id,
    family: 'effect',
    leading: ['the'],
    cites: [
      'CR 614.1a (Replacement Effects)',
      'CR 615.8 (Prevention Effects)',
      'CR 510.2 (Combat Damage Step)',
    ],
    examples,
    rejects,
    parse: (ctx, pos) => {
      const open = literal('the next time ')(ctx, pos);
      if (!open.ok) return open;
      const subject = operands(['noun.that-object'], id)(ctx, open.pos);
      if (!subject.ok) return subject;
      if (subject.value.kind !== 'noun' || subject.value.plural) return fail(ctx, pos);
      const words = spanned(pattern(tail))(ctx, subject.pos);
      if (!words.ok) return words;
      if (!END.test(ctx.text.slice(words.pos))) return fail(ctx, pos);
      return {
        ok: true,
        value: [makeClause(id, head, { objects: subject.value }, { start: pos, end: words.pos })],
        pos: words.pos,
      };
    },
  });
}

/**
 * `effect.next-combat-damage-double`: "the next time that creature would deal combat damage this turn, it deals double that damage instead" (Impulsive Maneuvers; CR 614.1a, 615.8, 510.2):
 * the engine's `doubleNextCombatDamage` about the creature the trigger is about. Not read: another object, another time ("each time"), noncombat damage, "this combat", a plus instead
 * of double, more words.
 */
export const EFFECT_NEXT_COMBAT_DAMAGE_DOUBLE = nextTimeRule(
  'effect.next-combat-damage-double',
  'doubleNextCombatDamage',
  / would deal combat damage this turn, it deals double that damage instead(?![\p{L}\p{N}])/iu,
  [
    'the next time that creature would deal combat damage this turn, it deals double that damage instead',
    'The next time that creature would deal combat damage this turn, it deals double that damage instead',
  ],
  [
    'the next time that creature would deal combat damage this turn, it deals double that damage instead and you draw a card',
    'the next time that creature would deal damage this turn, it deals double that damage instead',
    'each time that creature would deal combat damage this turn, it deals double that damage instead',
    'the next time those creatures would deal combat damage this turn, it deals double that damage instead',
    'the next time that creature would deal combat damage this turn, it deals triple that damage instead',
    'the next time that creature would deal combat damage, it deals double that damage instead',
    'the next time target creature would deal combat damage this turn, it deals double that damage instead',
  ],
);

/**
 * `effect.next-combat-damage-prevent`: "the next time that creature would deal combat damage this turn, prevent that damage" (Impulsive Maneuvers; CR 615.1, 615.8, 510.2): the engine's
 * `preventDamage` of combat damage dealt by the creature the trigger is about, used up once it has prevented. Not read: another object, noncombat damage, "this combat", more words.
 */
export const EFFECT_NEXT_COMBAT_DAMAGE_PREVENT = nextTimeRule(
  'effect.next-combat-damage-prevent',
  'preventNextCombatDamage',
  / would deal combat damage this turn, prevent that damage(?![\p{L}\p{N}])/iu,
  [
    'the next time that creature would deal combat damage this turn, prevent that damage',
    'The next time that creature would deal combat damage this turn, prevent that damage',
  ],
  [
    'the next time that creature would deal combat damage this turn, prevent that damage and draw a card',
    'the next time that creature would deal damage this turn, prevent that damage',
    'the next time that creature would deal combat damage, prevent that damage',
    'the next time those creatures would deal combat damage this turn, prevent that damage',
    'the next time that creature would deal combat damage this turn, prevent half that damage',
    'the next time target creature would deal combat damage this turn, prevent that damage',
  ],
);

/**
 * `effect.next-damage-prevent`: "the next time that creature would deal damage this turn, prevent that damage" (issue 1052, Dazzling Reflection; CR 615.1, 615.8): the engine's
 * `preventDamage` of all the damage, combat or not, dealt by the creature the text named, used up once it has prevented one damage event. Which creature "that creature" is (the target
 * of the sentence before, or the subject of a trigger) is the lowering's business. Not read: combat damage (`effect.next-combat-damage-prevent`), "this combat", more words.
 */
export const EFFECT_NEXT_DAMAGE_PREVENT = nextTimeRule(
  'effect.next-damage-prevent',
  'preventNextDamage',
  / would deal damage this turn, prevent that damage(?![\p{L}\p{N}])/iu,
  [
    'the next time that creature would deal damage this turn, prevent that damage',
    'The next time that creature would deal damage this turn, prevent that damage',
  ],
  [
    'the next time that creature would deal damage this turn, prevent that damage and draw a card',
    'the next time that creature would deal combat damage this turn, prevent that damage',
    'the next time that creature would deal damage, prevent that damage',
    'the next time those creatures would deal damage this turn, prevent that damage',
    'the next time that creature would deal damage this turn, prevent half that damage',
    'the next time target creature would deal damage this turn, prevent that damage',
  ],
);

export const NEXT_COMBAT_DAMAGE_EFFECT_RULES = [
  EFFECT_NEXT_COMBAT_DAMAGE_DOUBLE,
  EFFECT_NEXT_COMBAT_DAMAGE_PREVENT,
  EFFECT_NEXT_DAMAGE_PREVENT,
].map(quietly);
