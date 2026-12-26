/**
 * Lowerings of Avatar's Wrath: airbend of every creature but the chosen one (CR 701.65a: exile them, and for as long as each stays exiled its owner may cast it for {2}), and the
 * lock that lets the opponents cast from their hands only, until the controller's next turn (CR 101.2, 611.2a).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

/** Only after "choose up to one target creature": the creature "other" leaves out is that target (none when none was chosen). */
const AIRBEND_OTHERS: Lowering<IrClause, Effects> = {
  head: 'airbendOthers',
  id: 'lower.airbend-others',
  needs: ['effect:exile', 'effect:mayPlay'],
  lower(clause, ctx) {
    const [target, ...more] = ctx.targets;
    if (target === undefined || more.length > 0 || ctx.lastEffectKind !== null) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'exile',
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', types: ['creature'] },
            except: { kind: 'target', id: target.id },
          },
        },
        {
          kind: 'mayPlay',
          objects: { kind: 'moved' },
          byOwner: true,
          castOnly: true,
          airbend: true,
          lasts: 'whileExiled',
        },
      ],
      rule: clause.rule,
    };
  },
};

const OPPONENTS_CAST_ONLY_FROM_HAND: Lowering<IrClause, Effects> = {
  head: 'opponentsCastOnlyFromHand',
  id: 'lower.opponents-cast-only-from-hand',
  needs: ['effect:playerCantCastSpells', 'duration:untilYourNextTurn'],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'playerCantCastSpells',
          player: { kind: 'eachOpponent' },
          duration: 'untilYourNextTurn',
          fromOutsideOwnHand: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const AIRBEND_LOWERINGS = [AIRBEND_OTHERS, OPPONENTS_CAST_ONLY_FROM_HAND];
