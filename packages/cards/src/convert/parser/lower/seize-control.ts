/** Lowerings of `rules/effect/seize-control.ts` (Aethersnatch, Arjun): see the rules there. */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectSelectorOf, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/** CR 112.2, 115.7d: `gainControl` of the target spell, then new targets for it, chosen by the one who gained it. */
const GAIN_CONTROL_SPELL_RETARGET: Lowering<IrClause, Effects> = {
  head: 'gainControlSpellRetarget',
  id: 'lower.gain-control-spell-retarget',
  needs: [
    'effect:gainControl',
    'effect:chooseNewTargets',
    'selector:target',
    'ability:gainControlOfSpell',
  ],
  lower(clause, ctx) {
    const noun = arg(clause, 'spell');
    if (noun?.kind !== 'noun') return failure(clause);
    const spell = objectSelectorOf(noun, ctx);
    if (!spell.ok) return spell;
    if (spell.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'gainControl', objects: spell.value, duration: 'permanent' },
        { kind: 'chooseNewTargets', spell: spell.value },
      ],
      rule: clause.rule,
    };
  },
};

/** CR 401.4, 121.1: the whole hand on the bottom in the controller's order, then as many cards drawn. */
const HAND_BOTTOM_ALL_DRAW: Lowering<IrClause, Effects> = {
  head: 'putHandBottomAllDrawThatMany',
  id: 'lower.hand-bottom-all-draw-that-many',
  needs: [
    'effect:putFromHandOnBottom',
    'ability:putFromHandOnBottomAll',
    'effect:draw',
    'amount:movedCount',
  ],
  lower: (clause) => ({
    ok: true,
    value: [
      { kind: 'putFromHandOnBottom', all: true },
      { kind: 'draw', player: { kind: 'you' }, count: { kind: 'movedCount' } },
    ],
    rule: clause.rule,
  }),
};

/**
 * "That player puts the cards in their hand on the bottom of their library in any order, then draws that many cards" (Teferi's Puzzle Box): the same two effects, run by the player the
 * trigger is about (the engine's `forEachPlayer` with `runsAs: 'each'`), who orders their own cards.
 */
const THAT_PLAYER_HAND_BOTTOM_ALL_DRAW: Lowering<IrClause, Effects> = {
  head: 'thatPlayerHandBottomAllDrawThatMany',
  id: 'lower.that-player-hand-bottom-all-draw-that-many',
  needs: [
    'effect:forEachPlayer',
    'effect:putFromHandOnBottom',
    'ability:putFromHandOnBottomAll',
    'effect:draw',
    'amount:movedCount',
  ],
  lower(clause, ctx) {
    const player = arg(clause, 'player');
    if (player?.kind !== 'noun') return failure(clause);
    const who = playerSelectorOf(player, ctx);
    if (!who.ok) return who;
    if (who.value.kind !== 'triggerPlayer') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'forEachPlayer',
          players: who.value,
          runsAs: 'each',
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'putFromHandOnBottom', all: true },
              { kind: 'draw', player: { kind: 'you' }, count: { kind: 'movedCount' } },
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const SEIZE_CONTROL_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  GAIN_CONTROL_SPELL_RETARGET,
  HAND_BOTTOM_ALL_DRAW,
  THAT_PLAYER_HAND_BOTTOM_ALL_DRAW,
];
