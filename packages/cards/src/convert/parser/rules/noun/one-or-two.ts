/**
 * Noun rule of the Niv-Mizzet deck, group B (D-295): "each of one or two targets" (CR 115.1, 601.2c: the targets of any kind are chosen as the spell is
 * cast, at least one and at most two; CR 115.3: the same target can't be chosen twice for one instance of the word "target"). The creature form,
 * "one or two target creatures", is part of `targetOf` (`noun.target-permanent`).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { NUMBER_WORDS } from '../amount/number-words';
import { defineRule, quietly, spanned } from '../registry';

const END = '(?![\\p{L}\\p{N}])';

/**
 * `noun.one-or-two-targets`: "each of one or two targets", the recipient of "~ deals 1 damage to each of one or two targets" (Prismari Charm). One slot of
 * any target (a creature, player, planeswalker or battle, CR 115.4) with one to two targets, each dealt the damage. "Other targets" (a slot that differs
 * from the slot before it), "target" in the singular and a number other than "one or two" are other phrases and stay unread.
 */
export const NOUN_ONE_OR_TWO_TARGETS = defineRule<IrNoun>({
  id: 'noun.one-or-two-targets',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 115.3 (Targets)',
    'CR 115.4 (Targets)',
    'CR 601.2c (Casting Spells)',
  ],
  examples: ['each of one or two targets', 'Each of one or two targets'],
  rejects: [
    'each of one or two other targets',
    'each of one or two target',
    'each of one or three targets',
    'each of up to two targets',
    'each of two targets',
    'each of one or two targets you control',
    'each of one or two creatures',
    'one or two targets',
    'each of one or two',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`each of one or two targets${END}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: { anyTarget: true, raw: 'any target' },
        count: { kind: 'number', value: 2, span: r.value.span },
        minTargets: 1,
        upTo: false,
        plural: true,
        other: false,
        span: r.value.span,
        rule: 'noun.one-or-two-targets',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.one-or-two-targets-bare`: "one or two targets", the targets of "~ deals 2 damage divided as you choose among one or two targets" (CR 601.2c, 601.2d):
 * one slot of any target with one to two targets. Read only where the instruction that names it takes it (`effect.damage-divided`); "each of" has its own
 * rule above.
 */
export const NOUN_ONE_OR_TWO_TARGETS_BARE = defineRule<IrNoun>({
  id: 'noun.one-or-two-targets-bare',
  family: 'noun',
  leading: ['one'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)', 'CR 601.2d (Casting Spells)'],
  examples: ['one or two targets'],
  rejects: [
    'one or two target',
    'one or two other targets',
    'one or three targets',
    'one or two creatures',
    'two targets',
    'each of one or two targets',
    'one or two targets you control',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`one or two targets${END}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: { anyTarget: true, raw: 'any target' },
        count: { kind: 'number', value: 2, span: r.value.span },
        minTargets: 1,
        upTo: false,
        plural: true,
        other: false,
        span: r.value.span,
        rule: 'noun.one-or-two-targets-bare',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.one-two-or-three-targets-bare`: "one, two, or three targets", the targets of "~ deals 3 damage divided as you choose among one, two, or three targets" (Inferno Titan, CR 601.2c,
 * 601.2d, 603.3d): one slot of any target with one to three targets, as `noun.one-or-two-targets-bare` is for one or two. Read only where the instruction that names it takes it
 * (`effect.damage-divided`).
 */
export const NOUN_ONE_TWO_OR_THREE_TARGETS_BARE = defineRule<IrNoun>({
  id: 'noun.one-two-or-three-targets-bare',
  family: 'noun',
  leading: ['one'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)', 'CR 601.2d (Casting Spells)'],
  examples: ['one, two, or three targets'],
  rejects: [
    'one, two, or three target',
    'one, two, or three other targets',
    'one, two, or four targets',
    'one, two or three targets',
    'one or two targets',
    'one, two, or three creatures',
    'two or three targets',
    'one, two, or three targets you control',
    'each of one, two, or three targets',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`one, two, or three targets${END}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: { anyTarget: true, raw: 'any target' },
        count: { kind: 'number', value: 3, span: r.value.span },
        minTargets: 1,
        upTo: false,
        plural: true,
        other: false,
        span: r.value.span,
        rule: 'noun.one-two-or-three-targets-bare',
      },
      pos: r.pos,
    };
  },
});

/** "Up to two" to "up to twenty": the number words after "up to" of a plural count of targets. */
const UP_TO_COUNT = NUMBER_WORDS.slice(1).join('|');

/**
 * `noun.up-to-n-targets-bare`: "up to eight targets", the targets of "~ deals 8 damage divided as you choose among up to eight targets" (Blaster Hulk, CR 115.1, 115.4,
 * 601.2c, 601.2d): one slot of any target (a creature, player, planeswalker or battle) with none to that many targets. Read only where the instruction that names it takes it
 * (`effect.damage-divided`, where each target chosen gets at least 1). Not read: "up to one target" (the singular), a kind ("target creatures"), "other", a controller.
 */
export const NOUN_UP_TO_N_TARGETS_BARE = defineRule<IrNoun>({
  id: 'noun.up-to-n-targets-bare',
  family: 'noun',
  leading: ['up'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 115.4 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 601.2d (Casting Spells)',
  ],
  examples: ['up to eight targets', 'up to two targets'],
  rejects: [
    'up to one target',
    'up to one targets',
    'up to eight target',
    'up to eight target creatures',
    'up to eight other targets',
    'up to eight targets you control',
    'up to X targets',
    'up to 8 targets',
    'eight targets',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`up to (${UP_TO_COUNT}) targets${END}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value.value[1] ?? '').toLowerCase();
    const count = NUMBER_WORDS.indexOf(word as (typeof NUMBER_WORDS)[number]) + 1;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: { anyTarget: true, raw: 'any target' },
        count: { kind: 'number', value: count, span: r.value.span },
        upTo: true,
        plural: true,
        other: false,
        span: r.value.span,
        rule: 'noun.up-to-n-targets-bare',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.each-of-up-to-x-targets`: "each of up to X targets", the recipients of "he deals damage equal to his power to each of up to X targets, where X is the number of times he was kicked" (Batroc
 * the Leaper, CR 115.1, 115.4, 107.3c, 601.2c, 603.3d): one slot of any target (a creature, player, planeswalker or battle) with none to X targets, X being what the sentence defines as the ability
 * goes on the stack. The lowering reads it only in a triggered ability whose sentence says what X is. Not read: a number instead of X, "other", a kind, a controller, "target" in the singular.
 */
export const NOUN_EACH_OF_UP_TO_X_TARGETS = defineRule<IrNoun>({
  id: 'noun.each-of-up-to-x-targets',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 115.4 (Targets)',
    'CR 107.3c (Variables)',
    'CR 601.2c (Casting Spells)',
    'CR 603.3d (Handling Triggered Abilities)',
  ],
  examples: ['each of up to X targets', 'Each of up to X targets'],
  rejects: [
    'each of up to two targets',
    'each of up to X other targets',
    'each of up to X target',
    'each of up to X creatures',
    'each of up to X targets you control',
    'up to X targets',
    'each of X targets',
    'each of up to x targets',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`[Ee]ach of up to X targets${END}`, 'u')))(ctx, pos);
    if (!r.ok) return r;
    const xAt = pos + 'each of up to '.length;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: { anyTarget: true, raw: 'any target' },
        count: { kind: 'x', span: { start: xAt, end: xAt + 1 } },
        upTo: true,
        plural: true,
        other: false,
        span: r.value.span,
        rule: 'noun.each-of-up-to-x-targets',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.each-of-x-targets`: "each of X targets", the recipients of "~ deals 4 damage to each of X targets" (Meteor Blast, CR 115.1, 115.3, 115.4, 601.2c, 107.3a): one slot of exactly X targets
 * of any kind, X being the X announced for the spell. The lowering reads it only in a spell's own text. Not read: "up to" (`noun.each-of-up-to-x-targets`), a number instead of X, "other", a
 * kind, a controller, "target" in the singular.
 */
export const NOUN_EACH_OF_X_TARGETS = defineRule<IrNoun>({
  id: 'noun.each-of-x-targets',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 115.4 (Targets)',
    'CR 107.3a (Numbers and Symbols)',
    'CR 601.2c (Casting Spells)',
  ],
  examples: ['each of X targets', 'Each of X targets'],
  rejects: [
    'each of up to X targets',
    'each of three targets',
    'each of X other targets',
    'each of X target',
    'each of X creatures',
    'each of X targets you control',
    'X targets',
    'each of x targets',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`[Ee]ach of X targets${END}`, 'u')))(ctx, pos);
    if (!r.ok) return r;
    const xAt = pos + 'each of '.length;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: { anyTarget: true, raw: 'any target' },
        count: { kind: 'x', span: { start: xAt, end: xAt + 1 } },
        upTo: false,
        plural: true,
        other: false,
        span: r.value.span,
        rule: 'noun.each-of-x-targets',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.each-of-up-to-n-targets`: "each of up to three targets", the recipients of "~ deals X damage to each of up to three targets" (Jaya's Immolating Inferno, CR 115.1, 115.4, 601.2c):
 * one slot of any target (a creature, player, planeswalker or battle) with none to that many targets, each dealt the damage; a target is chosen once (CR 115.3). Two to twenty. Not read: "up to
 * one" (the singular), "other" (`noun.other-targets`), a kind ("creatures"), a controller, "target" in the singular, X (`noun.each-of-up-to-x-targets`).
 */
export const NOUN_EACH_OF_UP_TO_N_TARGETS = defineRule<IrNoun>({
  id: 'noun.each-of-up-to-n-targets',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 115.3 (Targets)',
    'CR 115.4 (Targets)',
    'CR 601.2c (Casting Spells)',
  ],
  examples: ['each of up to three targets', 'Each of up to two targets'],
  rejects: [
    'each of up to one target',
    'each of up to one targets',
    'each of up to three target',
    'each of up to three other targets',
    'each of up to three creatures',
    'each of up to three targets you control',
    'each of up to X targets',
    'each of three targets',
    'up to three targets',
    'each of up to 3 targets',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`each of up to (${UP_TO_COUNT}) targets${END}`, 'iu')))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const word = (r.value.value[1] ?? '').toLowerCase();
    const count = NUMBER_WORDS.indexOf(word as (typeof NUMBER_WORDS)[number]) + 1;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: { anyTarget: true, raw: 'any target' },
        count: { kind: 'number', value: count, span: r.value.span },
        upTo: true,
        plural: true,
        other: false,
        span: r.value.span,
        rule: 'noun.each-of-up-to-n-targets',
      },
      pos: r.pos,
    };
  },
});

export const ONE_OR_TWO_NOUN_RULES = [
  NOUN_ONE_OR_TWO_TARGETS,
  NOUN_ONE_OR_TWO_TARGETS_BARE,
  NOUN_ONE_TWO_OR_THREE_TARGETS_BARE,
  NOUN_UP_TO_N_TARGETS_BARE,
  NOUN_EACH_OF_UP_TO_X_TARGETS,
  NOUN_EACH_OF_X_TARGETS,
  NOUN_EACH_OF_UP_TO_N_TARGETS,
].map(quietly);
