/**
 * Trigger rules of the monarch designation: "equipped creature attacks the monarch" (The Spear of Bashenga; CR 725.1, 508.1b, 508.6, 603.2) and "whenever you become the monarch"
 * (Custodi Lich; CR 725.3). What the engine can run is the lowering's business (`lower/triggers.ts`).
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { makeNoun, permanentOrAttachedSubject } from './subjects';

const ID = 'trigger.attacks-the-monarch';

export const TRIGGER_ATTACKS_THE_MONARCH = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an', 'your', 'equipped', 'enchanted'],
  cites: [
    'CR 725.1 (The Monarch)',
    'CR 508.1b (Declare Attackers Step)',
    'CR 508.6 (Declare Attackers Step)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    'equipped creature attacks the monarch',
    'a creature you control attacks the monarch',
    '~ attacks the monarch',
  ],
  rejects: [
    'equipped creature attacks the monarch or',
    'equipped creature attacks the monarch and',
    "equipped creature attacks the monarch's planeswalker",
    'equipped creature attacks a monarch',
    'equipped creature attacks monarch',
    'equipped creature attack the monarch',
    'equipped creature attacks you',
    'equipped creature attacks the initiative',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      permanentOrAttachedSubject(ID),
      pattern(/ attacks the monarch(?![\p{L}\p{N}'’]| (?:and|or)(?![\p{L}\p{N}]))/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attacks',
        subject: r.value[0],
        at: 'player',
        whileCondition: {
          kind: 'condition',
          test: { kind: 'attackedIsMonarch' },
          span,
          rule: ID,
        },
        args: {},
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.become-monarch`: "you become the monarch", "an opponent becomes the monarch", "a player becomes the monarch" (CR 725.3, 603.2: the designation moves to the player; a
 * player who already is the monarch does not become it again). Not read: "ceases to be", the past tense, "the monarch" alone, a verb that does not agree with its subject, "a monarch",
 * "each opponent", another phrase after it.
 */
export const TRIGGER_BECOME_MONARCH = defineRule<IrTrigger>({
  id: 'trigger.become-monarch',
  family: 'trigger',
  leading: ['you', 'an', 'a'],
  cites: ['CR 725.3 (The Monarch)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'you become the monarch',
    'an opponent becomes the monarch',
    'a player becomes the monarch',
  ],
  rejects: [
    'you became the monarch',
    'you becomes the monarch',
    'an opponent become the monarch',
    'you become a monarch',
    'you become the monarch and',
    'you become the monarch or',
    'each opponent becomes the monarch',
    'you cease to be the monarch',
    'you become the initiative',
    'you',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.become-monarch';
    const r = pattern(
      new RegExp(`(you|an opponent|a player) (becomes?) the monarch${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const who = (r.value[1] ?? '').toLowerCase();
    const verb = (r.value[2] ?? '').toLowerCase();
    if (verb !== (who === 'you' ? 'become' : 'becomes')) return fail(ctx, pos);
    if (/^ (?:and|or)\b/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const det = who === 'you' ? 'you' : who === 'a player' ? 'eachPlayer' : 'eachOpponent';
    const actor = makeNoun(id, { start: pos, end: pos + who.length }, det, { raw: who });
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'becomesMonarch',
        actor,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const MONARCH_TRIGGER_RULES = [
  TRIGGER_ATTACKS_THE_MONARCH,
  ...[TRIGGER_BECOME_MONARCH].map(quietly),
];
