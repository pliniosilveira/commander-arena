/**
 * Effect rule of the Hatsune Miku deck (issue 145, Suture Priest): "you may have that player lose 1 life". The "you may" is the sentence's own prefix
 * (the controller is asked, CR 603.5), so the rule reads what follows it: "have", a player the text names, and the life instruction in the base form.
 */
import { literal, map, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { gainParser } from './gain';
import type { Clauses } from './operands';
import { single } from './operands';
import { lifeAction } from './player';
import { pumpArgs, SINGLE_PUMP_TAIL, SINGLE_SUBJECTS } from './pump';

const ID = 'effect.have-player-lose-life';

/**
 * `effect.have-player-lose-life`: "have that player lose 1 life", "have its controller gain 2 life" after "you may" (CR 119.3 Life, CR 603.5 Triggered Abilities): the
 * controller of the ability chooses whether the player the text names (the player of the event, or the controller of a permanent the text points at) gains or loses life.
 * Not read: "you" or "they" as the player, a verb with an "s" ("have that player loses"), any other instruction after "have".
 */
export const EFFECT_HAVE_PLAYER_LOSE_LIFE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['have'],
  cites: ['CR 119.3 (Life)', 'CR 603.5 (Triggered Abilities)'],
  examples: [
    'have that player lose 1 life',
    'have that player gain 2 life',
    'have its controller lose 3 life',
    'have that player lose life equal to its power',
  ],
  rejects: [
    'have you lose 1 life',
    'have that player loses 1 life',
    'have that player draw a card',
    'have that player lose',
    'that player lose 1 life',
  ],
  parse: (ctx, pos) => {
    const subject = sequence(
      literal('have '),
      family<IrNoun>('noun', { only: ['noun.that-player', 'noun.its-controller'] }),
      literal(' '),
    )(ctx, pos);
    if (!subject.ok) return subject;
    const [, player] = subject.value;
    const action = lifeAction(player, true, ID)(ctx, subject.pos);
    if (!action.ok) return action;
    return { ok: true, value: [action.value], pos: action.pos };
  },
});

/**
 * `effect.have-target-gain-keyword`: "have target attacking creature gain double strike until end of turn" after "you may" (Duelist's Heritage; CR 611.2a, 613.1f, 603.5): the
 * causative of `effect.gain-keyword`, the controller of the ability chooses whether the target gains the keywords. The same keywords, pump and duration as the plain verb, with the
 * bare form of the verb. Not read: "gains" after "have", a source or "it" as the subject (a target is the only thing this "have" is said of), a missing duration.
 */
export const EFFECT_HAVE_TARGET_GAIN_KEYWORD = defineRule<Clauses>({
  id: 'effect.have-target-gain-keyword',
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 603.5 (Handling Triggered Abilities)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'have target creature gain double strike until end of turn',
    'have target attacking creature gain double strike until end of turn',
    'have target creature gain flying and first strike until end of turn',
  ],
  rejects: [
    'have target creature gains double strike until end of turn',
    'have target creature gain double strike',
    'have ~ gain double strike until end of turn',
    'have it gain double strike until end of turn',
    'target creature gain double strike until end of turn',
    'have target creature gain flash until end of turn',
  ],
  parse: gainParser(
    'effect.have-target-gain-keyword',
    [],
    true,
    () => true,
    undefined,
    map(
      sequence(
        literal('have '),
        satisfy(
          family<IrNoun>('noun', { only: SINGLE_SUBJECTS }),
          (n) => n.rule === 'noun.target-permanent',
        ),
      ),
      ([, noun]) => noun,
    ),
  ),
});

/**
 * `effect.have-target-pump`: "have target creature get -1/-1 until end of turn" after "you may" (Fourth Bridge Prowler, Battle-Rattle Shaman; CR 611.2a, 613.4c, 603.5, 115.1): the
 * causative of `effect.pump`, the controller of the ability chooses whether the target gets the change. The same change, duration and count as the plain verb, with the bare form of
 * the verb. Not read: "gets" after "have", a source or "it" as the subject (a target is the only thing this "have" is said of), a missing duration.
 */
export const EFFECT_HAVE_TARGET_PUMP = defineRule<Clauses>({
  id: 'effect.have-target-pump',
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 603.5 (Handling Triggered Abilities)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'have target creature get -1/-1 until end of turn',
    'have target creature get +2/+0 until end of turn',
    'have target creature get +3/-3 until end of turn',
    'have target Vampire get +2/+0 until end of turn',
  ],
  rejects: [
    'have target creature gets -1/-1 until end of turn',
    'have target creature get -1/-1',
    'have ~ get -1/-1 until end of turn',
    'have it get -1/-1 until end of turn',
    'target creature get -1/-1 until end of turn',
    'have target creature get 1/1 until end of turn',
  ],
  parse: single(
    'effect.have-target-pump',
    sequence(
      literal('have '),
      satisfy(
        family<IrNoun>('noun', { only: SINGLE_SUBJECTS }),
        (n) => n.rule === 'noun.target-permanent' && !n.plural,
      ),
      literal(' get '),
      SINGLE_PUMP_TAIL,
    ),
    ([, objects, , [pt, , duration, count]]) => ({
      verb: 'modifyPt',
      args: pumpArgs(objects, pt, count),
      duration,
    }),
  ),
});

export const YOU_MAY_HAVE_EFFECT_RULES = [
  EFFECT_HAVE_PLAYER_LOSE_LIFE,
  EFFECT_HAVE_TARGET_GAIN_KEYWORD,
  EFFECT_HAVE_TARGET_PUMP,
];
