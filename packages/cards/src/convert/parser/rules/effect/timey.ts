/**
 * Effect rules of the phasing cards of Doctor Who (CR 702.26). Each rule is one phrase; the lowerings are in `lower/timey.ts`.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrArg, IrNoun, IrToken } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { number } from './dragons';
import { type Clauses, makeClause, operands, single } from './operands';

/**
 * `effect.phase-out-until-source-leaves`: "it phases out until ~ leaves the battlefield", "those creatures phase out until ~ leaves the battlefield" (The Moment, Out of Time;
 * CR 702.26a, 610.3): the permanents stay phased out until the permanent with the ability leaves the battlefield. The engine's `phaseOut` with `until`. Not read: a target of
 * its own ("target creature phases out until ...", Oubliette's rule), another duration, a tap rider.
 */
export const EFFECT_PHASE_OUT_UNTIL_SOURCE_LEAVES = defineRule<Clauses>({
  id: 'effect.phase-out-until-source-leaves',
  family: 'effect',
  leading: ['it', 'those'],
  cites: ['CR 702.26a (Phasing)', 'CR 610.3 (Continuous Effects)'],
  examples: [
    'it phases out until ~ leaves the battlefield',
    'those creatures phase out until ~ leaves the battlefield',
  ],
  rejects: [
    'it phases out until end of turn',
    'it phases out until ~ leaves',
    'those creatures phase out until ~ leaves the battlefield and draw a card',
    'it phases in until ~ leaves the battlefield',
  ],
  parse: single(
    'effect.phase-out-until-source-leaves',
    satisfy(
      sequence(
        operands(['noun.it', 'noun.those-creatures'], 'effect.phase-out-until-source-leaves'),
        pattern(/ phases? out until ~ leaves the battlefield(?![\p{L}\p{N}])/iu),
      ),
      ([noun]) => noun.kind === 'noun',
    ),
    ([objects]) => ({ verb: 'phaseOutUntilSourceLeaves', args: { objects } }),
  ),
});

/**
 * `effect.untap-all-then-phase-out`: "untap all creatures, then those creatures phase out until ~ leaves the battlefield" (Out of Time; CR 702.26a, 610.3). One rule, because
 * "those creatures" are the ones just untapped, which are all of them (no time passes between the two instructions). Not read: another group, another duration.
 */
export const EFFECT_UNTAP_ALL_THEN_PHASE_OUT = defineRule<Clauses>({
  id: 'effect.untap-all-then-phase-out',
  family: 'effect',
  leading: ['untap'],
  cites: ['CR 702.26a (Phasing)', 'CR 610.3 (Continuous Effects)'],
  examples: ['untap all creatures, then those creatures phase out until ~ leaves the battlefield'],
  rejects: [
    'untap all creatures',
    'untap all permanents, then those permanents phase out until ~ leaves the battlefield',
    'untap all creatures, then those creatures phase out until end of turn',
    'tap all creatures, then those creatures phase out until ~ leaves the battlefield',
  ],
  parse: single(
    'effect.untap-all-then-phase-out',
    spanned(
      pattern(
        /untap all creatures, then those creatures phase out until ~ leaves the battlefield(?![\p{L}\p{N}])/iu,
      ),
    ),
    () => ({ verb: 'untapAllThenPhaseOut', args: {} }),
  ),
});

/**
 * `effect.create-token-emerge-instead`: "create a 2/2 white Alien creature token. If ~'s emerge cost was paid, instead create X of those tokens, where X is the sacrificed
 * creature's toughness" (Adipose Offspring; CR 702.119a, 608.2c, 111.2). Two sentences that `splitSentences` keeps together. Not read: another cost, another amount.
 */
export const EFFECT_CREATE_TOKEN_EMERGE_INSTEAD = defineRule<Clauses>({
  id: 'effect.create-token-emerge-instead',
  family: 'effect',
  leading: ['create'],
  cites: [
    'CR 702.119a (Emerge)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 111.2 (Tokens)',
  ],
  examples: [
    "create a 2/2 white Alien creature token. if ~'s emerge cost was paid, instead create x of those tokens, where x is the sacrificed creature's toughness",
  ],
  rejects: [
    'create a 2/2 white Alien creature token',
    "create a 2/2 white Alien creature token. if ~'s emerge cost was paid, instead create x of those tokens, where x is the sacrificed creature's power",
    "create a 2/2 white Alien creature token. if ~'s kicker cost was paid, instead create x of those tokens, where x is the sacrificed creature's toughness",
  ],
  parse: single(
    'effect.create-token-emerge-instead',
    sequence(
      literal('create '),
      family<IrToken>('token', { only: ['token.custom'] }),
      pattern(
        /\. if ~['’]s emerge cost was paid, instead create x of those tokens, where x is the sacrificed creature['’]s toughness(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, token]) => ({ verb: 'createTokenEmergeInstead', args: { token } }),
  ),
});

/**
 * `effect.players-gain-hexproof`: "players gain hexproof until end of turn" (Everybody Lives!; CR 702.11b, 611.2, 514.2): every player. Not read: another keyword or duration.
 */
export const EFFECT_PLAYERS_GAIN_HEXPROOF = defineRule<Clauses>({
  id: 'effect.players-gain-hexproof',
  family: 'effect',
  leading: ['players'],
  cites: ['CR 702.11b (Hexproof)', 'CR 514.2 (Cleanup Step)'],
  examples: ['players gain hexproof until end of turn'],
  rejects: ['players gain hexproof', 'players gain shroud until end of turn'],
  parse: single(
    'effect.players-gain-hexproof',
    pattern(/players gain hexproof until end of turn(?![\p{L}\p{N}])/iu),
    () => ({ verb: 'playersGainHexproof', args: {} }),
  ),
});

/**
 * `effect.players-cant-lose`: "players can't lose life this turn and players can't lose the game or win the game this turn" (Everybody Lives!; CR 101.2, 104.2b, 104.3,
 * 119.8). One instruction with all three. Not read: a part of it alone, or other players.
 */
export const EFFECT_PLAYERS_CANT_LOSE = defineRule<Clauses>({
  id: 'effect.players-cant-lose',
  family: 'effect',
  leading: ['players'],
  cites: [
    'CR 101.2 (the "can\'t" effect takes precedence)',
    'CR 104.2b (winning by an effect)',
    'CR 119.8 (losing life)',
  ],
  examples: [
    "players can't lose life this turn and players can't lose the game or win the game this turn",
  ],
  rejects: [
    "players can't lose life this turn",
    "players can't lose the game this turn",
    "your opponents can't lose life this turn and players can't lose the game or win the game this turn",
  ],
  parse: single(
    'effect.players-cant-lose',
    pattern(
      /players can['’]t lose life this turn and players can['’]t lose the game or win the game this turn(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'playersCantLose', args: {} }),
  ),
});

/**
 * `effect.delayed-combat-time-travel`: "whenever a creature you control deals combat damage to a player this turn, time travel" (The Girl in the Fireplace; CR 603.7, 510.2,
 * 701.56a). Not read: another body, another creature or no "this turn".
 */
export const EFFECT_DELAYED_COMBAT_TIME_TRAVEL = defineRule<Clauses>({
  id: 'effect.delayed-combat-time-travel',
  family: 'effect',
  leading: ['whenever'],
  cites: ['CR 603.7 (Delayed Triggered Abilities)', 'CR 510.2 (Combat Damage)'],
  examples: [
    'whenever a creature you control deals combat damage to a player this turn, time travel',
  ],
  rejects: [
    'whenever a creature you control deals combat damage to a player, time travel',
    'whenever a creature you control deals damage to a player this turn, time travel',
  ],
  parse: single(
    'effect.delayed-combat-time-travel',
    pattern(
      /whenever a creature you control deals combat damage to a player this turn, time travel(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'delayedCombatTimeTravel', args: {} }),
  ),
});

/**
 * `effect.additional-upkeep-after-step`: "you get an additional upkeep step after this step" (The Ninth Doctor; CR 500.9, 500.10a). Not read: another step, or a count.
 */
export const EFFECT_ADDITIONAL_UPKEEP_AFTER_STEP = defineRule<Clauses>({
  id: 'effect.additional-upkeep-after-step',
  family: 'effect',
  leading: ['you', 'that'],
  cites: ['CR 500.9 (Turn Structure)', 'CR 500.10a (Turn Structure)'],
  examples: [
    'you get an additional upkeep step after this step',
    // Paradox Haze: the player of the trigger's event.
    'that player gets an additional upkeep step after this step',
  ],
  rejects: [
    'you get an additional upkeep step after this phase',
    'you get an additional draw step after this step',
  ],
  parse: single(
    'effect.additional-upkeep-after-step',
    pattern(
      /(you get|that player gets) an additional upkeep step after this step(?![\p{L}\p{N}])/iu,
    ),
    (m): { verb: string; args: Record<string, IrArg> } => {
      const span = { start: m.index ?? 0, end: (m.index ?? 0) + m[0].length };
      const flag = {
        kind: 'flag' as const,
        value: true,
        span,
        rule: 'effect.additional-upkeep-after-step',
      };
      return {
        verb: 'additionalUpkeepAfterStep',
        args: (m[1] ?? '').toLowerCase() === 'that player gets' ? { thatPlayer: flag } : {},
      };
    },
  ),
});

/**
 * `effect.exile-until-legendary-play-while-remains`: "exile cards from the top of your library until you exile a legendary card. You may play that card for as long as ~ remains on
 * the battlefield. Put the rest of those exiled cards on the bottom of your library in a random order" (The Day of the Doctor; CR 701.13, 611.2b, 401.4). Three sentences that
 * `splitSentences` keeps together. Not read: another kind of card, another duration, another order.
 */
export const EFFECT_EXILE_UNTIL_LEGENDARY_PLAY = defineRule<Clauses>({
  id: 'effect.exile-until-legendary-play-while-remains',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 611.2b (Continuous Effects)', 'CR 401.4 (Library)'],
  examples: [
    'exile cards from the top of your library until you exile a legendary card. You may play that card for as long as ~ remains on the battlefield. Put the rest of those exiled cards on the bottom of your library in a random order',
  ],
  rejects: [
    'exile cards from the top of your library until you exile a legendary card. You may play that card for as long as it remains exiled. Put the rest of those exiled cards on the bottom of your library in a random order',
    'exile cards from the top of your library until you exile a nonland card. You may play that card for as long as ~ remains on the battlefield. Put the rest of those exiled cards on the bottom of your library in a random order',
  ],
  parse: single(
    'effect.exile-until-legendary-play-while-remains',
    pattern(
      /exile cards from the top of your library until you exile a legendary card\. you may play that card for as long as ~ remains on the battlefield\. put the rest of those exiled cards on the bottom of your library in a random order(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'exileUntilLegendaryPlay', args: {} }),
  ),
});

/**
 * `effect.choose-up-to-then-exile-others`: "choose up to three Doctors. You may exile all other creatures. If you do, ~ deals 13 damage to you" (The Day of the Doctor; CR 608.2c,
 * 608.2d). The creatures not chosen are exiled when the player says yes, even with nothing chosen. Three sentences that `splitSentences` keeps together.
 */
export const EFFECT_CHOOSE_THEN_EXILE_OTHERS = defineRule<Clauses>({
  id: 'effect.choose-up-to-then-exile-others',
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 608.2d (Choices)'],
  examples: [
    'choose up to three Doctors. You may exile all other creatures. If you do, ~ deals 13 damage to you',
  ],
  rejects: [
    'choose up to three Doctors. Exile all other creatures. If you do, ~ deals 13 damage to you',
    'choose up to three Doctors. You may destroy all other creatures. If you do, ~ deals 13 damage to you',
    'choose up to three Doctors. You may exile all other creatures',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.choose-up-to-then-exile-others';
    const r = spanned(
      pattern(
        /choose up to (one|two|three|four|five) (\p{Lu}[\p{L}]+)s\. you may exile all other creatures\. if you do, ~ deals (\d+) damage to you(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const m = r.value.value;
    const count = ['one', 'two', 'three', 'four', 'five'].indexOf(m[1]?.toLowerCase() ?? '') + 1;
    const span = r.value.span;
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'chooseThenExileOthers',
          {
            count: number(count, span),
            damage: number(Number(m[3]), span),
            chosen: {
              kind: 'noun',
              det: 'each',
              filter: { subtypes: [m[2] ?? ''], raw: `${m[2]}s` },
              upTo: true,
              plural: true,
              other: false,
              span,
              rule: id,
            },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.untap-phase-out-while-tapped`: "untap another target nonland permanent, then it phases out. It can't phase in for as long as ~ remains tapped. When ~ becomes untapped
 * or leaves the battlefield, that permanent phases in" (The Pandorica; CR 702.26, 611.2b, 603.7). Three sentences that `splitSentences` keeps together. Not read: another
 * target, another condition.
 */
export const EFFECT_UNTAP_PHASE_OUT_WHILE_TAPPED = defineRule<Clauses>({
  id: 'effect.untap-phase-out-while-tapped',
  family: 'effect',
  leading: ['untap'],
  cites: [
    'CR 702.26a (Phasing)',
    'CR 611.2b (Continuous Effects)',
    'CR 603.7 (Delayed Triggered Abilities)',
  ],
  examples: [
    "untap another target nonland permanent, then it phases out. It can't phase in for as long as ~ remains tapped. When ~ becomes untapped or leaves the battlefield, that permanent phases in",
  ],
  rejects: [
    'untap another target nonland permanent, then it phases out',
    "untap another target permanent, then it phases out. It can't phase in for as long as ~ remains tapped. When ~ becomes untapped or leaves the battlefield, that permanent phases in",
    "untap another target nonland permanent, then it phases out. It can't phase in for as long as ~ remains tapped. When ~ leaves the battlefield, that permanent phases in",
  ],
  parse: single(
    'effect.untap-phase-out-while-tapped',
    satisfy(
      sequence(
        literal('untap '),
        family<IrNoun>('noun'),
        pattern(
          /, then it phases out\. it can['’]t phase in for as long as ~ remains tapped\. when ~ becomes untapped or leaves the battlefield, that permanent phases in(?![\p{L}\p{N}])/iu,
        ),
      ),
      ([, objects]) =>
        objects.kind === 'noun' && objects.filter.raw.toLowerCase() === 'nonland permanent',
    ),
    ([, objects]) => ({ verb: 'untapThenPhaseOutWhileTapped', args: { objects } }),
  ),
});

export const TIMEY_EFFECT_RULES = [
  quietly(EFFECT_UNTAP_PHASE_OUT_WHILE_TAPPED),
  EFFECT_EXILE_UNTIL_LEGENDARY_PLAY,
  EFFECT_CHOOSE_THEN_EXILE_OTHERS,
  EFFECT_ADDITIONAL_UPKEEP_AFTER_STEP,
  EFFECT_DELAYED_COMBAT_TIME_TRAVEL,
  EFFECT_PLAYERS_GAIN_HEXPROOF,
  EFFECT_PLAYERS_CANT_LOSE,
  EFFECT_CREATE_TOKEN_EMERGE_INSTEAD,
  EFFECT_PHASE_OUT_UNTIL_SOURCE_LEAVES,
  EFFECT_UNTAP_ALL_THEN_PHASE_OUT,
];
