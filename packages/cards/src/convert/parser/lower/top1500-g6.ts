/**
 * Lowerings of the last cards of the top 1,500 (group 6).
 */
import type { Cost } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerCost } from './costs';
import type { Lowering } from './types';

/**
 * "When ~ is put into a graveyard from anywhere, its owner shuffles their graveyard into their library." (CR 108.3, 404.1, 701.24): every card of the owner's graveyard (the card
 * itself, if it is still there) moves to their library, then that library is shuffled. The owner is read from the source as it last was, so the graveyard is shuffled even if the
 * card left it. Only in an ability about the permanent or card itself ("its" is then that card).
 */
const OWNER_SHUFFLES_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'ownerShufflesGraveyard',
  id: 'lower.owner-shuffles-graveyard',
  needs: ['effect:moveToZone', 'effect:shuffle', 'selector:ownerOf', 'selector:this'],
  lower(clause, ctx) {
    if (ctx.owner !== 'ability' || !ctx.itIsSelf) return failure(clause);
    const owner = { kind: 'ownerOf', of: { kind: 'this' } } as const;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'each', filter: { zone: 'graveyard', owner } },
          to: 'library',
        },
        { kind: 'shuffle', player: owner },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Whenever an opponent casts an instant or sorcery spell, they may pay {2}. If they don't, you may copy that spell." (CR 118.12a, 707.10): the engine's `unlessPays` asks the
 * player who cast the spell; when it is not paid the controller may copy it (`optional`), choosing new targets for the copy when the text says so. Only in a cast trigger.
 */
const THEY_MAY_PAY_ELSE_COPY: Lowering<IrClause, Effects> = {
  head: 'theyMayPayElseCopy',
  id: 'lower.they-may-pay-else-copy',
  needs: ['effect:unlessPays', 'effect:copySpell', 'cost:mana', 'selector:triggerSubject'],
  lower(clause, ctx) {
    const costs = arg(clause, 'cost');
    if (costs?.kind !== 'costList' || !ctx.castTrigger) return failure(clause);
    const cost: Cost[] = [];
    for (const item of costs.costs) {
      const lowered = lowerCost(item);
      if (!lowered.ok) return lowered;
      cost.push(lowered.value);
    }
    const newTargets = arg(clause, 'newTargets') === undefined ? 'no' : 'may';
    return {
      ok: true,
      value: [
        {
          kind: 'unlessPays',
          player: { kind: 'triggerPlayer' },
          cost,
          optional: true,
          effect: { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Each player looks at the top five cards of their library and may reveal a land card and/or an instant or sorcery card ... into their hand and the rest on the bottom" (CR 101.4,
 * 701.20a): the engine's `forEachPlayer` with `runsAs: 'each'` (each player in turn order does it themselves) over `lookAtTop` with one card at most of each kind.
 */
const EACH_PLAYER_REVEALS_LAND_AND_SPELL: Lowering<IrClause, Effects> = {
  head: 'eachPlayerRevealsLandAndSpell',
  id: 'lower.each-player-reveals-land-and-spell',
  needs: ['effect:forEachPlayer', 'effect:lookAtTop'],
  lower(clause) {
    const count = arg(clause, 'count');
    if (count?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'forEachPlayer',
          players: { kind: 'eachPlayer' },
          runsAs: 'each',
          effect: {
            kind: 'lookAtTop',
            count: count.value,
            take: {
              filter: {},
              max: 2,
              kinds: [
                { types: ['land'] },
                { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
              ],
            },
            rest: 'bottomRandom',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const TOP1500_G6_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EACH_PLAYER_REVEALS_LAND_AND_SPELL,
  OWNER_SHUFFLES_GRAVEYARD,
  THEY_MAY_PAY_ELSE_COPY,
];
