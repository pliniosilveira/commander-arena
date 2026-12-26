/**
 * Effect rules of the Blame Game deck (Murders at Karlov Manor): suspect (CR 701.60), goad for as long as a permanent remains (CR 701.15, 611.2b), goad for each opponent, and the draw of a
 * trigger about the combat damage opponents' creatures dealt (CR 603.2c).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { perOpponentNoun } from './angels';
import { flag } from './dragons';
import { type Clauses, makeClause, operands, single } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

/** Whether the noun names creatures and only creatures (suspect is an action on creatures, CR 701.60a). */
const creaturesOnly = (n: IrNoun): boolean =>
  n.filter.types?.length === 1 && n.filter.types[0] === 'creature';

/**
 * `effect.suspect`: "suspect target creature", "suspect up to one target creature an opponent controls", "suspect it", "suspect that creature" (CR 701.60a: the creature becomes suspected,
 * which gives it menace and "this creature can't block" until it leaves the battlefield or stops being suspected; CR 701.60d: it can't become suspected again). One creature: a target or
 * the pronoun an earlier sentence chose. The engine's `suspect`. Not read: a permanent that is not a creature, a group ("suspect each creature"), "suspect them", "suspect target player",
 * "suspects", a duration.
 */
export const EFFECT_SUSPECT = defineRule<Clauses>({
  id: 'effect.suspect',
  family: 'effect',
  leading: ['suspect'],
  cites: ['CR 701.60a (Suspect)', 'CR 701.60d (Suspect)'],
  examples: [
    'suspect target creature',
    'suspect up to one target creature',
    'suspect target creature an opponent controls',
    'suspect target creature you control',
    'suspect it',
    'suspect that creature',
    'Suspect target creature',
  ],
  rejects: [
    'suspect target permanent',
    'suspect target artifact',
    'suspect each creature',
    'suspect all creatures',
    'suspect them',
    'suspect target player',
    'suspects target creature',
    'suspect',
    'suspect target creature until end of turn',
    'suspect that permanent',
  ],
  parse: single(
    'effect.suspect',
    sequence(
      literal('suspect '),
      operands(['noun.target-permanent', 'noun.it', 'noun.that-object'], 'effect.suspect', {
        accept: (n) =>
          n.rule === 'noun.it' ||
          (n.rule === 'noun.that-object'
            ? /^that creature$/iu.test(n.filter.raw)
            : creaturesOnly(n) && !(n.plural && !n.upTo)),
        locate: (n) => n.span.start,
      }),
    ),
    ([, objects]) => ({ verb: 'suspect', args: { objects } }),
  ),
});

/**
 * `effect.goaded-while-source-remains`: "as long as ~ remains on the battlefield, that creature is also goaded" (Hot Pursuit; CR 701.15a: goad, 611.2b: a duration that stops as the
 * permanent leaves). The creature the sentence before it chose (a target) is goaded by the controller of the ability for as long as the permanent with the ability is on the
 * battlefield; the goad that would end at the controller's next turn is replaced by that. The engine's `goad` with `whileSourceRemains`. Not read: another subject ("those creatures",
 * "target creature"), another duration, "is goaded" without "also", the permanent named in other words.
 */
export const EFFECT_GOADED_WHILE_SOURCE = defineRule<Clauses>({
  id: 'effect.goaded-while-source-remains',
  family: 'effect',
  leading: ['as'],
  cites: [
    'CR 701.15a (Goad)',
    'CR 701.15b (Goad)',
    'CR 611.2b (Continuous Effects)',
    'CR 400.7 (General)',
  ],
  examples: [
    'as long as ~ remains on the battlefield, that creature is also goaded',
    'As long as ~ remains on the battlefield, that creature is also goaded',
  ],
  rejects: [
    'as long as ~ remains on the battlefield, that creature is goaded',
    'as long as ~ remains on the battlefield, those creatures are also goaded',
    'as long as ~ remains on the battlefield, target creature is also goaded',
    'as long as ~ remains tapped, that creature is also goaded',
    'as long as you control ~, that creature is also goaded',
    'as long as ~ remains on the battlefield, that permanent is also goaded',
    'as long as ~ remains on the battlefield, that creature is also goaded and',
    'as long as ~ remains on the battlefield that creature is also goaded',
  ],
  parse: single(
    'effect.goaded-while-source-remains',
    sequence(
      spanned(pattern(/as long as ~ remains on the battlefield, /iu)),
      operands(['noun.that-object'], 'effect.goaded-while-source-remains', {
        accept: (n) => /^that creature$/iu.test(n.filter.raw),
        locate: (n) => n.span.start,
      }),
      pattern(new RegExp(` is also goaded${BOUNDARY}`, 'iu')),
    ),
    ([lead, objects]) => ({
      verb: 'goad',
      args: {
        objects,
        whileSourceRemains: flag('effect.goaded-while-source-remains', true, lead.span),
      },
    }),
  ),
});

/**
 * `effect.goaded-while-you-control`: "~ and that creature are goaded for as long as you control ~" (Kang; CR 701.15a: goad, 611.2b: a duration that stops as the permanent leaves or
 * another player controls it). The creature the sentence before it chose (a target) and the permanent with the ability are goaded by the controller of the ability for as long as
 * they control that permanent. The engine's `goad` with `whileYouControlSource`, once for the creature and once for the permanent. Not read: another subject ("target creature", "those
 * creatures"), another duration, "is goaded" for one, the permanent named in other words.
 */
export const EFFECT_GOADED_WHILE_YOU_CONTROL = defineRule<Clauses>({
  id: 'effect.goaded-while-you-control',
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 701.15a (Goad)',
    'CR 701.15b (Goad)',
    'CR 611.2b (Continuous Effects)',
    'CR 400.7 (General)',
  ],
  examples: [
    '~ and that creature are goaded for as long as you control ~',
    '~ and that creature are Goaded for as long as you control ~',
  ],
  rejects: [
    '~ and that creature are goaded',
    '~ and that creature are goaded for as long as ~ remains on the battlefield',
    '~ and target creature are goaded for as long as you control ~',
    '~ and those creatures are goaded for as long as you control ~',
    '~ and that permanent are goaded for as long as you control ~',
    '~ and that creature are goaded until your next turn',
    'that creature is goaded for as long as you control ~',
    '~ and that creature are goaded for as long as you control it',
    '~ and that creature are goaded for as long as you control ~ and',
  ],
  parse: single(
    'effect.goaded-while-you-control',
    sequence(
      spanned(pattern(/~ and /iu)),
      operands(['noun.that-object'], 'effect.goaded-while-you-control', {
        accept: (n) => /^that creature$/iu.test(n.filter.raw),
        locate: (n) => n.span.start,
      }),
      pattern(new RegExp(` are goaded for as long as you control ~${BOUNDARY}`, 'iu')),
    ),
    ([lead, objects]) => ({
      verb: 'goad',
      args: {
        objects,
        whileYouControlSource: flag('effect.goaded-while-you-control', true, lead.span),
      },
    }),
  ),
});

/**
 * `effect.goad-per-opponent`: "for each opponent, goad up to one target creature that opponent controls" (Havoc Eater; CR 115.1, 601.2c: one slot that takes at most one target of
 * each opponent; CR 701.15a: goad). The same slot as the exile and destroy of "for each opponent" (the engine's `onePerOpponent`), read for goad. "Up to one" only, since an opponent
 * who controls no creature cannot be chosen. "That player controls" reads the same. Not read: a count other than "up to one", "for each player", a stated controller, a duration.
 */
export const EFFECT_GOAD_PER_OPPONENT = defineRule<Clauses>({
  id: 'effect.goad-per-opponent',
  family: 'effect',
  leading: ['for'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)', 'CR 701.15a (Goad)'],
  examples: [
    'for each opponent, goad up to one target creature that opponent controls',
    'For each opponent, goad up to one target creature that opponent controls',
    'for each opponent, goad up to one target creature that player controls',
  ],
  rejects: [
    'for each opponent, goad target creature that opponent controls',
    'for each opponent, goad up to two target creatures that opponent controls',
    'for each opponent, goad up to one target creature',
    'for each opponent, goad up to one target creature you control',
    'for each opponent, goad up to one target creature an opponent controls',
    'for each player, goad up to one target creature that opponent controls',
    'for each opponent, goad up to one target creature that opponent controls until end of turn',
    'for each opponent, goad up to one target creature that opponent controls and draw a card',
    'for each opponent, suspect up to one target creature that opponent controls',
    'goad up to one target creature that opponent controls',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.goad-per-opponent';
    const head = literal('for each opponent, goad up to one target ')(ctx, pos);
    if (!head.ok) return head;
    // Sontaran General writes "that player controls" for "that opponent controls".
    const byOpponent = perOpponentNoun(ctx, pos, 'goad', head.pos, id, false, 'opponent');
    const noun = byOpponent.ok
      ? byOpponent
      : perOpponentNoun(ctx, pos, 'goad', head.pos, id, false, 'player');
    if (!noun.ok) return noun;
    if (noun.value.filter.types?.length !== 1 || noun.value.filter.types[0] !== 'creature') {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: noun.pos };
    return {
      ok: true,
      value: [makeClause(id, 'goad', { objects: noun.value }, span)],
      pos: noun.pos,
    };
  },
});

/**
 * `effect.draw-you-and-controllers-of-those-creatures`: "you and the controller of those creatures each draw a card" (Nelly Borca, Impulsive Accuser; CR 603.2c, 510.2, 121.1): in the
 * effect of a trigger about the combat damage a group of creatures dealt, you and the controller of each of those creatures (each player once, in the order of CR 101.4) draw a card.
 * The engine's `draw` of `all` of you and `triggerSourceControllers`. Read in the effect of a combat damage batch trigger only and refused anywhere else ("those creatures" names nothing
 * there). Not read: another number of cards, "the controllers", another group, "each of you".
 */
export const EFFECT_DRAW_YOU_AND_THOSE_CONTROLLERS = defineRule<Clauses>({
  id: 'effect.draw-you-and-controllers-of-those-creatures',
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 510.2 (Combat Damage Step)',
    'CR 121.1 (Drawing a Card)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    'you and the controller of those creatures each draw a card',
    'You and the controller of those creatures each draw a card',
  ],
  rejects: [
    'you and the controller of those creatures each draw two cards',
    'you and the controllers of those creatures each draw a card',
    'you and the controller of those creatures draw a card',
    'you and the controller of that creature each draw a card',
    'you and the controller of those permanents each draw a card',
    'you and the controller of those creatures each draw a card and',
    'you and the controller of those creatures each discard a card',
    'the controller of those creatures draws a card',
  ],
  parse: single(
    'effect.draw-you-and-controllers-of-those-creatures',
    pattern(
      new RegExp(`you and the controller of those creatures each draw a card${BOUNDARY}`, 'iu'),
    ),
    () => ({ verb: 'drawYouAndSourceControllers', args: {} }),
  ),
});

export const SUSPECT_EFFECT_RULES = [
  EFFECT_SUSPECT,
  EFFECT_GOADED_WHILE_SOURCE,
  EFFECT_GOADED_WHILE_YOU_CONTROL,
  EFFECT_GOAD_PER_OPPONENT,
  EFFECT_DRAW_YOU_AND_THOSE_CONTROLLERS,
];
