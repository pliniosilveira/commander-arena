/**
 * Effect rules of the two-sided choice of targets (Mogg Assassin; CR 601.2c, 602.2b, 109.4): "You choose target creature an opponent controls, and that opponent chooses target creature."
 * and the instructions that name what each side chose, "destroy the creature you chose" and "destroy the creature your opponent chose". What the engine can run is the lowering's
 * business (`lower/each-side-targets.ts`).
 */
import { fail, pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.you-and-opponent-choose-target-creature`: "You choose target creature an opponent controls, and that opponent chooses target creature" (Mogg Assassin; CR 601.2c, 602.2b, 109.4):
 * two target slots of the ability, the first chosen by its controller among the creatures an opponent controls, the second by the controller of the creature chosen for the first
 * (the engine's `TargetSpec.chosenByControllerOf`). The sentence has no effect of its own. Not read: another kind of permanent, other players, a "may", more words.
 */
export const EFFECT_YOU_AND_OPPONENT_CHOOSE_TARGET_CREATURE = defineRule<Clauses>({
  id: 'effect.you-and-opponent-choose-target-creature',
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 601.2c (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 109.4 (Objects and Players)',
  ],
  examples: [
    'you choose target creature an opponent controls, and that opponent chooses target creature',
    'You choose target creature an opponent controls, and that opponent chooses target creature',
  ],
  rejects: [
    'you choose target creature an opponent controls, and that opponent chooses target creature and draw a card',
    'you choose target creature an opponent controls, and that opponent chooses target artifact',
    'you choose target creature, and that opponent chooses target creature',
    'you choose target creature an opponent controls, and you choose target creature',
    'you may choose target creature an opponent controls, and that opponent chooses target creature',
    'you choose target creature an opponent controls and that opponent chooses target creature',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.you-and-opponent-choose-target-creature';
    const r = spanned(
      pattern(
        new RegExp(
          `you choose target creature an opponent controls, and that opponent chooses target creature${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'chooseTargetsEachSide', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.destroy-the-creature-chosen`: "destroy the creature you chose" or "destroy the creature your opponent chose" (Mogg Assassin; CR 608.2b, 701.8a): the target of the slot the
 * earlier sentence gave to that side. Not read: other verbs, another noun, other players, more words.
 */
export const EFFECT_DESTROY_THE_CREATURE_CHOSEN = defineRule<Clauses>({
  id: 'effect.destroy-the-creature-chosen',
  family: 'effect',
  leading: ['destroy'],
  cites: ['CR 608.2b (Resolving Spells and Abilities)', 'CR 701.8a (Destroy)'],
  examples: ['destroy the creature you chose', 'Destroy the creature your opponent chose'],
  rejects: [
    'destroy the creature you chose and draw a card',
    'destroy the artifact you chose',
    'destroy the creature that opponent chose',
    'destroy the creature chose',
    'destroy target creature you chose',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.destroy-the-creature-chosen';
    const r = spanned(pattern(/destroy the creature (you|your opponent) chose(?![\p{L}\p{N}])/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const side = (r.value.value[1] ?? '').toLowerCase() === 'you' ? 'you' : 'opponent';
    return {
      ok: true,
      value: [
        makeClause(
          id,
          side === 'you' ? 'destroyCreatureYouChose' : 'destroyCreatureOpponentChose',
          {},
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const EACH_SIDE_TARGET_EFFECT_RULES = [
  EFFECT_YOU_AND_OPPONENT_CHOOSE_TARGET_CREATURE,
  EFFECT_DESTROY_THE_CREATURE_CHOSEN,
].map(quietly);
