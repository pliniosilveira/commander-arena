/** Lowering of the block effects: "each opponent can't block with more than one creature this combat" (CR 509.1b) and "have target creature block it this turn if able" (CR 509.1c). */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

const LIMIT_BLOCKERS: Lowering<IrClause, Effects> = {
  head: 'limitBlockers',
  id: 'lower.limit-blockers',
  needs: ['effect:limitBlockers', 'selector:eachOpponent'],
  lower(clause) {
    const missing = missingFeatures(['effect:limitBlockers', 'selector:eachOpponent']);
    if (missing.length > 0) return failure(clause, missing);
    return {
      ok: true,
      value: [
        {
          kind: 'limitBlockers',
          players: { kind: 'eachOpponent' },
          max: 1,
          duration: 'thisCombat',
        },
      ],
      rule: clause.rule,
    };
  },
};

const REQUIRE_BLOCK_OF: Lowering<IrClause, Effects> = {
  head: 'requireBlockOf',
  id: 'lower.require-block-of',
  needs: ['effect:requireBlockOf', 'selector:triggerSubject'],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    // "It" is the creature the trigger is about: the creature an Equipment or Aura is on, in a trigger about that creature (CR 603.10a).
    if (objects?.kind !== 'noun' || !ctx.attachedTrigger) return failure(clause);
    const missing = missingFeatures(['effect:requireBlockOf', 'selector:triggerSubject']);
    if (missing.length > 0) return failure(clause, missing);
    const blockers = objectRefOf(objects, ctx, {});
    if (!blockers.ok) return blockers;
    if (blockers.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'requireBlockOf',
          objects: blockers.value,
          attacker: { kind: 'triggerSubject' },
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Up to one target creature blocks it this combat if able." (Fighter Class, CR 509.1c): in a trigger of an attack, "it" is the attacking creature the trigger is about.
 */
const BLOCKS_THE_ATTACKER: Lowering<IrClause, Effects> = {
  head: 'blocksTheAttacker',
  id: 'lower.blocks-the-attacker',
  needs: ['effect:requireBlockOf', 'selector:triggerSubject'],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun' || !ctx.attacksTrigger) return failure(clause);
    const missing = missingFeatures(['effect:requireBlockOf', 'selector:triggerSubject']);
    if (missing.length > 0) return failure(clause, missing);
    const blockers = objectRefOf(objects, ctx, {});
    if (!blockers.ok) return blockers;
    if (blockers.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'requireBlockOf',
          objects: blockers.value,
          attacker: { kind: 'triggerSubject' },
          duration: 'thisCombat',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Target creature blocks ~ this turn if able." (CR 509.1c, 611.2a): the permanent with the ability is the creature to block. */
const BLOCKS_SELF: Lowering<IrClause, Effects> = {
  head: 'blocksSelfThisTurn',
  id: 'lower.blocks-self-this-turn',
  needs: ['effect:requireBlockOf'],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun') return failure(clause);
    const missing = missingFeatures(['effect:requireBlockOf']);
    if (missing.length > 0) return failure(clause, missing);
    const blockers = objectRefOf(objects, ctx, {});
    if (!blockers.ok) return blockers;
    if (blockers.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'requireBlockOf',
          objects: blockers.value,
          attacker: { kind: ctx.owner === 'spell' ? 'thisSpell' : 'this' },
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const BLOCK_LIMIT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  LIMIT_BLOCKERS,
  REQUIRE_BLOCK_OF,
  BLOCKS_THE_ATTACKER,
  BLOCKS_SELF,
];
