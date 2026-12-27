/**
 * Lowerings of the Nature of the Beast deck (issue 240).
 */

import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, type Effects, failure, operand } from './clauses';
import { type FeatureRef, missingFeatures } from './features';
import { recipientOf } from './nouns';
import type { Lowering } from './types';

/**
 * "~ deals X damage divided evenly, rounded down, among any number of targets" (Fireball; CR 608.2b, 107.1a): the slot of any number of any targets and the engine's `dealDamage` to it
 * with `dividedEvenly`.
 */
const DEAL_DAMAGE_EVENLY: Lowering<IrClause, Effects> = {
  head: 'dealDamageEvenly',
  id: 'lower.deal-damage-evenly',
  needs: ['effect:dealDamage', 'selector:target'],
  lower(clause, ctx) {
    const to = operand(clause, 'to');
    if (to?.kind !== 'noun' || to.det !== 'target' || to.anyNumber !== true) return failure(clause);
    const amount = amountArg(clause, 'amount', ctx);
    if (!amount.ok) return amount;
    const recipient = recipientOf(to, ctx);
    if (!recipient.ok) return recipient;
    if (recipient.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'dealDamage', amount: amount.value, to: recipient.value, dividedEvenly: true },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Each player reveals the top card of their library. ~ enters with X +1/+1 counters on it, where X is the total mana value of all cards revealed this way." (Naya Soulbeast; CR 701.20a,
 * 614.1c): the engine's `revealTopCard` of every player, then `spellEntersWithCounters` on the spell the cast trigger is about, of the total mana value of the cards revealed (`moved`).
 */
const REVEAL_TOP_ENTERS_WITH_TOTAL_MANA_VALUE: Lowering<IrClause, Effects> = {
  head: 'revealTopEntersWithTotalManaValue',
  id: 'lower.reveal-top-enters-with-total-mana-value',
  needs: ['effect:revealTopCard', 'effect:spellEntersWithCounters'],
  lower(clause) {
    return {
      ok: true,
      value: [
        { kind: 'revealTopCard', player: { kind: 'eachPlayer' } },
        {
          kind: 'spellEntersWithCounters',
          counter: '+1/+1',
          count: { kind: 'manaValueOf', of: { kind: 'moved' }, total: true },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "For each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then each player who searched their library this way
 * shuffles." (From the Ashes; CR 701.23, 608.2c): the engine's `search` of every player with `perDestroyedLand`, after the `destroy` of the sentence before it; "sacrificed this way"
 * (Wave of Vitriol, CR 701.21a) is `perSacrificedLand` after a `sacrifice`, and "tapped" enters the card tapped.
 */
const EACH_DESTROYED_LAND_CONTROLLER_SEARCHES: Lowering<IrClause, Effects> = {
  head: 'eachDestroyedLandControllerSearches',
  id: 'lower.each-destroyed-land-controller-searches',
  needs: ['effect:search'],
  lower(clause, ctx) {
    // Only after an instruction that destroyed or sacrificed the lands it counts.
    const { sacrificed, tapped } = clause.args;
    if (sacrificed?.kind !== 'flag' || tapped?.kind !== 'flag') return failure(clause);
    if (ctx.lastEffectKind !== (sacrificed.value ? 'sacrifice' : 'destroy')) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'search',
          player: { kind: 'eachPlayer' },
          optional: true,
          filter: { types: ['land'], supertypes: ['basic'] },
          max: 1,
          ...(sacrificed.value
            ? { perSacrificedLand: true as const }
            : { perDestroyedLand: true as const }),
          destinations: [
            {
              zone: 'battlefield',
              ...(tapped.value ? { tapped: true } : {}),
              count: 'rest',
            },
          ],
          reveal: false,
          shuffle: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "For each creature exiled this way, its controller searches their library for a basic land card. Those players put those cards onto the battlefield tapped, then shuffle." (Winds of
 * Abandon; CR 701.23, 608.2c): the engine's `search` of every player with `perExiledCreature`, after the `exile` of the sentence before it.
 */
const EACH_EXILED_CREATURE_CONTROLLER_SEARCHES: Lowering<IrClause, Effects> = {
  head: 'eachExiledCreatureControllerSearches',
  id: 'lower.each-exiled-creature-controller-searches',
  needs: ['effect:search'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'exile') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'search',
          player: { kind: 'eachPlayer' },
          filter: { types: ['land'], supertypes: ['basic'] },
          max: 1,
          perExiledCreature: true,
          destinations: [{ zone: 'battlefield', tapped: true, count: 'rest' }],
          reveal: false,
          shuffle: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Tap target creature you control and target creature of an opponent's choice they control. Those creatures fight each other." (Magus of the Arena; CR 701.26a, 701.14a, 601.2c): two
 * slots, the second `chosenByOpponentControlling`, the engine's `tap` of each and their `fight`. Only an activated ability.
 */
const TAP_FIGHT_OPPONENT_CHOICE: Lowering<IrClause, Effects> = {
  head: 'tapFightOpponentChoice',
  id: 'lower.tap-fight-opponent-choice',
  needs: ['effect:tap', 'effect:fight', 'selector:target'],
  lower(clause, ctx) {
    if (ctx.owner !== 'ability' || ctx.triggeredBody || ctx.targets.length > 0) {
      return failure(clause);
    }
    const mine = 't1';
    const theirs = 't2';
    ctx.targets.push(
      {
        id: mine,
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
        },
      },
      {
        id: theirs,
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
        },
        chosenByOpponentControlling: true,
      },
    );
    return {
      ok: true,
      value: [
        { kind: 'tap', objects: { kind: 'target', id: mine } },
        { kind: 'tap', objects: { kind: 'target', id: theirs } },
        {
          kind: 'fight',
          fighters: { kind: 'target', id: mine },
          against: { kind: 'target', id: theirs },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose target artifact a player controls and target artifact card in that player's graveyard. If both targets are still legal as this ability resolves, that player simultaneously
 * sacrifices the artifact and returns the artifact card to the battlefield." (Goblin Welder; CR 115.1, 109.4, 608.2b, 701.21a): two slots, the card's in the graveyard of the
 * artifact's controller (`sameControllerAs`); when both are still legal (`allTargetsLegal`), that player sacrifices the artifact and the card returns under its owner's control (that
 * player's). Only an activated ability. The two moves are one after the other in the same resolution (`docs/ROADMAP.md`).
 */
const SWAP_ARTIFACT_WITH_GRAVEYARD_CARD: Lowering<IrClause, Effects> = {
  head: 'swapArtifactWithGraveyardCard',
  id: 'lower.swap-artifact-with-graveyard-card',
  needs: ['effect:sacrifice', 'effect:moveToZone', 'selector:target', 'condition:allTargetsLegal'],
  lower(clause, ctx) {
    if (ctx.owner !== 'ability' || ctx.triggeredBody || ctx.targets.length > 0) {
      return failure(clause);
    }
    ctx.targets.push(
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['artifact'] } },
      },
      {
        id: 't2',
        what: { kind: 'object', filter: { zone: 'graveyard', types: ['artifact'] } },
        sameControllerAs: 't1',
      },
    );
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: { kind: 'allTargetsLegal' },
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'sacrifice', objects: { kind: 'target', id: 't1' }, byController: true },
              {
                kind: 'moveToZone',
                objects: { kind: 'target', id: 't2' },
                to: 'battlefield',
                controller: 'owner',
              },
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Destroy target nonbasic land you don't control and target nonbasic land of an opponent's choice you don't control." and "~ deals 7 damage to target creature you don't control and 7
 * damage to target creature of an opponent's choice you don't control." (Volcanic Offering; CR 601.2c, 115.1, 109.4): two slots of the same permanents the caster doesn't control, the
 * second `chosenByAnOpponent`; the engine's `destroy` of each, or `dealDamage` of the amount to each. Only a spell's own text, its first instruction with targets.
 */
const OFFERING_OPPONENT_CHOICE_PAIR: Lowering<IrClause, Effects> = {
  head: 'offeringOpponentChoicePair',
  id: 'lower.offering-opponent-choice-pair',
  needs: ['selector:target', 'ability:targetChosenByAnOpponent'],
  lower(clause, ctx) {
    if (ctx.owner !== 'spell' || ctx.triggeredBody) return failure(clause);
    const land = clause.args.land;
    const amount = clause.args.amount;
    if (land?.kind !== 'flag' || (amount !== undefined && amount.kind !== 'number')) {
      return failure(clause);
    }
    const blocked = missingFeatures([
      amount === undefined ? 'effect:destroy' : 'effect:dealDamage',
      'ability:targetChosenByAnOpponent',
    ]);
    if (blocked.length > 0) return failure(clause, blocked);
    const filter = land.value
      ? {
          zone: 'battlefield' as const,
          types: ['land' as const],
          notSupertypes: ['basic' as const],
          controller: 'opponent' as const,
        }
      : {
          zone: 'battlefield' as const,
          types: ['creature' as const],
          controller: 'opponent' as const,
        };
    // The two slots are numbered with the other targets of the face (`bind`).
    const a = operand(clause, 'mine');
    const b = operand(clause, 'theirs');
    const mine = a?.kind === 'noun' ? a.ref : undefined;
    const theirs = b?.kind === 'noun' ? b.ref : undefined;
    if (mine === undefined || theirs === undefined) return failure(clause);
    ctx.targets.push(
      { id: mine, what: { kind: 'object', filter } },
      { id: theirs, what: { kind: 'object', filter }, chosenByAnOpponent: true },
    );
    const act = (id: string): Effect =>
      amount?.kind === 'number'
        ? { kind: 'dealDamage', amount: amount.value, to: { kind: 'target', id } }
        : { kind: 'destroy', objects: { kind: 'target', id } };
    return { ok: true, value: [act(mine), act(theirs)], rule: clause.rule };
  },
};

/**
 * "Choose left or right." (Mystic Barrier; CR 101.4, 607.2a): the engine's `chooseOne` of the two directions, each a `rememberDirection` on the permanent. Only in an ability of a permanent.
 */
const CHOOSE_DIRECTION: Lowering<IrClause, Effects> = {
  head: 'chooseDirection',
  id: 'lower.choose-direction',
  needs: ['effect:chooseOne', 'effect:rememberDirection'],
  lower(clause, ctx) {
    if (ctx.owner !== 'ability') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'chooseOne',
          options: (['left', 'right'] as const).map((direction) => ({
            label: direction === 'left' ? 'Left' : 'Right',
            effect: { kind: 'rememberDirection' as const, direction },
          })),
        },
      ],
      rule: clause.rule,
    };
  },
};

/** Features the lowerings of this file can name, for the dimension test. */
export const NATURE_BEAST_NEEDS: readonly FeatureRef[] = [
  'effect:dealDamage',
  'selector:target',
  'effect:revealTopCard',
  'effect:spellEntersWithCounters',
  'effect:search',
  'effect:tap',
  'effect:fight',
  'effect:chooseOne',
  'effect:rememberDirection',
  'effect:destroy',
  'ability:targetChosenByAnOpponent',
];

export const NATURE_BEAST_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DEAL_DAMAGE_EVENLY,
  REVEAL_TOP_ENTERS_WITH_TOTAL_MANA_VALUE,
  EACH_DESTROYED_LAND_CONTROLLER_SEARCHES,
  EACH_EXILED_CREATURE_CONTROLLER_SEARCHES,
  TAP_FIGHT_OPPONENT_CHOICE,
  SWAP_ARTIFACT_WITH_GRAVEYARD_CARD,
  OFFERING_OPPONENT_CHOICE_PAIR,
  CHOOSE_DIRECTION,
];
