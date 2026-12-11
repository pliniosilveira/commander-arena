/**
 * Effect rules of Turf War (CR 115.1, 601.2c, 603.3d, 613.1b, 701.26a, 122.1): "for each player, put a contested counter on target land that player controls" and
 * "that creature's controller gains control of one of those lands of their choice and untaps it". What the engine can run is the lowering's business (`lower/turf-war.ts`).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrCounterSpec, IrNoun } from '../../ir/types';
import { BOUNDARY, permanentPhrase } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { COUNTER_NAME } from './counters';
import { type Clauses, makeClause } from './operands';

const COUNTER_ID = 'effect.for-each-player-put-counter-on-target';

/**
 * `effect.for-each-player-put-counter-on-target`: "For each player, put a contested counter on target land that player controls." (Turf War; CR 115.1, 601.2c, 603.3d, 122.1): one
 * slot with a target for each player who controls a legal one, each controlled by that player (the engine's `differentControllers` with `everyController`), and a counter of the
 * named kind on each target. Not read: "each opponent", "up to one", a plural, a controller stated otherwise, a number of counters other than "a", a rider.
 */
export const EFFECT_FOR_EACH_PLAYER_PUT_COUNTER_ON_TARGET = defineRule<Clauses>({
  id: COUNTER_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 603.3d (Handling Triggered Abilities)',
    'CR 122.1 (Counters)',
  ],
  examples: [
    'for each player, put a contested counter on target land that player controls',
    'for each player, put a contested counter on target creature that player controls',
  ],
  rejects: [
    'for each player, put a +1/+1 counter on target creature that player controls',
    'for each opponent, put a contested counter on target land that player controls',
    'for each player, put a contested counter on up to one target land that player controls',
    'for each player, put two contested counters on target land that player controls',
    'for each player, put a contested counter on target lands that player controls',
    'for each player, put a contested counter on target land you control',
    'for each player, put a contested counter on a land that player controls',
    'for each player, put a contested counter on target land that player controls and draw a card',
    'for each player, put contested counter on target land that player controls',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('for each player, put a '),
      spanned(pattern(COUNTER_NAME)),
      pattern(/ counter on target /i),
      spanned(permanentPhrase(false, 'all')),
      pattern(new RegExp(` that player controls${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, name, , what] = r.value;
    // A +1/+1 or -1/-1 counter is the wording of a line read elsewhere (an "up to one" slot): not this rule's.
    if (/^[+-]/.test(name.value[0])) return fail(ctx, pos);
    if (what.value.controller !== undefined || what.value.anyOf !== undefined) {
      return fail(ctx, pos);
    }
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: what.value,
      upTo: false,
      plural: true,
      other: false,
      anyNumber: true,
      differentControllers: true,
      everyController: true,
      span: what.span,
      rule: COUNTER_ID,
    };
    const count: IrAmount = { kind: 'number', value: 1, span: name.span };
    const counter: IrCounterSpec = {
      kind: 'counterSpec',
      name: name.value[0].toLowerCase(),
      span: name.span,
      rule: COUNTER_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          COUNTER_ID,
          'addCounters',
          { count, counter, objects: noun },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

const CONTROL_ID = 'effect.subject-controller-gains-control-of-one-of-those-and-untaps';

/**
 * `effect.subject-controller-gains-control-of-one-of-those-and-untaps`: "That creature's controller gains control of one of those lands of their choice and untaps it." (Turf War; CR 108.4,
 * 110.2, 608.2d, 613.1b, 611.2a, 701.26a, 603.4): after an intervening "if" that counted a kind of permanent the player of the event controls, the controller of the creature the trigger
 * is about chooses one of those permanents as this resolves, gains control of it with no duration and untaps it. Not read: another noun than "those <kind>", "you gain control", no
 * "of their choice", no untap, a duration, a rider.
 */
export const EFFECT_SUBJECT_CONTROLLER_GAINS_CONTROL_OF_ONE_OF_THOSE = defineRule<Clauses>({
  id: CONTROL_ID,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 108.4 (Owners and Controllers)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 613.1b (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 701.26a (Tap and Untap)',
  ],
  examples: [
    "that creature's controller gains control of one of those lands of their choice and untaps it",
    'that creature’s controller gains control of one of those lands of their choice and untaps it',
  ],
  rejects: [
    "that creature's controller gains control of one of those lands and untaps it",
    "that creature's controller gains control of one of those lands of their choice",
    "that creature's controller gains control of one of those lands of their choice and untaps them",
    "that creature's controller gains control of all of those lands of their choice and untaps it",
    "that creature's controller gains control of one of those lands of their choice until end of turn and untaps it",
    "that creature's controller gains control of one of those lands of their choice and untaps it and draws a card",
    "that permanent's controller gains control of one of those lands of their choice and untaps it",
    'you gain control of one of those lands of your choice and untap it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /that creature['’]s controller gains control of one of those lands of their choice and untaps it(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(CONTROL_ID, 'subjectControllerGainsOneOfThose', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const TURF_WAR_EFFECT_RULES = [
  EFFECT_FOR_EACH_PLAYER_PUT_COUNTER_ON_TARGET,
  EFFECT_SUBJECT_CONTROLLER_GAINS_CONTROL_OF_ONE_OF_THOSE,
].map(quietly);
