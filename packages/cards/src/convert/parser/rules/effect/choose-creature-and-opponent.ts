/**
 * Effect rules of the choice of a creature and an opponent, and of the hand-over to that opponent (Risky Move; CR 608.2d, 102.2, 613.1b): "Choose a creature you control and an opponent." and
 * "that opponent gains control of that creature". What the engine can run is the lowering's business (`lower/choose-creature-and-opponent.ts`).
 */
import { fail, pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.choose-creature-and-opponent`: "Choose a creature you control and an opponent" (Risky Move; CR 608.2d, 102.2): the controller of the effect chooses one creature they control and one
 * opponent, which the instructions after it call "that creature" and "that opponent". Not read: another kind of permanent, "target", other players, a "may", more words.
 */
export const EFFECT_CHOOSE_CREATURE_AND_OPPONENT = defineRule<Clauses>({
  id: 'effect.choose-creature-and-opponent',
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 102.2 (Players)'],
  examples: [
    'choose a creature you control and an opponent',
    'Choose a creature you control and an opponent',
  ],
  rejects: [
    'choose a creature you control and an opponent and draw a card',
    'choose a creature an opponent controls and an opponent',
    'choose an artifact you control and an opponent',
    'choose a creature you control and a player',
    'choose target creature you control and an opponent',
    'you may choose a creature you control and an opponent',
    'choose a creature and an opponent',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.choose-creature-and-opponent';
    const r = spanned(
      pattern(new RegExp(`choose a creature you control and an opponent${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'chooseCreatureAndOpponent', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.chosen-opponent-gains-control-of-chosen`: "that opponent gains control of that creature" (Risky Move; CR 613.1b, 611.2a): the opponent and the creature an earlier instruction of the
 * ability chose; the control change has no duration. Not read: other subjects, another object, a duration, more words.
 */
export const EFFECT_CHOSEN_OPPONENT_GAINS_CONTROL_OF_CHOSEN = defineRule<Clauses>({
  id: 'effect.chosen-opponent-gains-control-of-chosen',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 613.1b (Layer 2)',
    'CR 611.2a (Continuous Effects From Resolving Spells and Abilities)',
  ],
  examples: ['that opponent gains control of that creature'],
  rejects: [
    'that opponent gains control of that creature until end of turn',
    'that opponent gains control of target creature',
    'that player gains control of that creature',
    'that opponent gains control of that artifact',
    'that opponent gains control of that creature and draws a card',
    'an opponent gains control of that creature',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.chosen-opponent-gains-control-of-chosen';
    const r = spanned(
      pattern(new RegExp(`that opponent gains control of that creature${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'chosenOpponentGainsControlOfChosen', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const CHOOSE_CREATURE_AND_OPPONENT_EFFECT_RULES = [
  EFFECT_CHOOSE_CREATURE_AND_OPPONENT,
  EFFECT_CHOSEN_OPPONENT_GAINS_CONTROL_OF_CHOSEN,
].map(quietly);
