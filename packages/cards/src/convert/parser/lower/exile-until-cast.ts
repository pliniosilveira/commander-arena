/**
 * Lowering of Strago and Relm (deck support issue 97): "Target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast
 * that card without paying its mana cost. If you cast a creature spell this way, it gains haste and "At the beginning of the end step, sacrifice this creature."" (CR 701.13, 608.2g,
 * 118.9, 613.1f).
 */
import type { Ability, Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure, operand } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter, playerSelectorOf } from './nouns';
import { lowerTokenAbility } from './tokens';
import type { Lowering } from './types';

/**
 * The engine's `exileUntilFound` of the library of the one player the ability targets, then the `castFree` of the card it exiled (`moved`) that the same filter describes (the cards
 * exiled before it stay in exile and are not offered), asked of the controller. With the rider, `creatureGains` gives the permanent a creature spell cast this way becomes haste and
 * the quoted ability, which must be one the engine runs on a creature.
 */
const EXILE_UNTIL_CAST_FREE: Lowering<IrClause, Effects> = {
  head: 'exileUntilCastFree',
  id: 'lower.exile-until-cast-free',
  needs: ['effect:exileUntilFound', 'effect:castFree', 'selector:moved', 'selector:target'],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    const card = arg(clause, 'card');
    if (player?.kind !== 'noun' || card?.kind !== 'noun') return failure(clause);
    // One player, chosen as the ability is put on the stack.
    // (Sarevok's Tome: the controller's own library, "you". Bismuth Mindrender: "that player", the player the trigger is about, CR 603.2.)
    if (
      (player.det !== 'target' && player.det !== 'you' && player.det !== 'triggerActor') ||
      player.anyNumber === true
    ) {
      return failure(clause);
    }
    const from = playerSelectorOf(player, ctx);
    if (!from.ok) return from;
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const quoted = arg(clause, 'quoted');
    let creatureGains: readonly Ability[] | undefined;
    if (quoted !== undefined) {
      if (quoted.kind !== 'quoted') return failure(clause);
      const blocked = missingFeatures(['ability:castFreeCreatureGains']);
      if (blocked.length > 0) return failure(clause, blocked);
      const ability = lowerTokenAbility(quoted, ['creature'], [], ctx);
      if (!ability.ok) return ability;
      creatureGains = [{ kind: 'keyword', keyword: { kind: 'haste' } }, ability.value];
    }
    // The Infamous Cruelclaw (CR 118.9, 701.9a): "You may cast that card by discarding a card rather than paying its mana cost".
    const discard = arg(clause, 'discardInstead');
    if (discard !== undefined) {
      const blockedDiscard = missingFeatures(['ability:castFreeDiscardInstead']);
      if (discard.kind !== 'flag' || creatureGains !== undefined) return failure(clause);
      if (blockedDiscard.length > 0) return failure(clause, blockedDiscard);
    }
    // Amped Raptor (CR 118.9, 107.14): "You may cast that card by paying an amount of {E} equal to its mana value rather than paying its mana cost".
    const energy = arg(clause, 'energyInstead');
    if (energy !== undefined) {
      const blockedEnergy = missingFeatures(['ability:castFreeEnergyForMana']);
      if (energy.kind !== 'flag' || creatureGains !== undefined || discard !== undefined) {
        return failure(clause);
      }
      if (blockedEnergy.length > 0) return failure(clause, blockedEnergy);
    }
    // Bismuth Mindrender (CR 118.9, 119.4): "You may cast that card by paying life equal to the spell's mana value rather than paying its mana cost".
    const life = arg(clause, 'lifeInstead');
    if (life !== undefined) {
      const blockedLife = missingFeatures(['ability:castFreeLifeForMana']);
      if (
        life.kind !== 'flag' ||
        creatureGains !== undefined ||
        discard !== undefined ||
        energy !== undefined
      ) {
        return failure(clause);
      }
      if (blockedLife.length > 0) return failure(clause, blockedLife);
    }
    const effects: Effect[] = [
      { kind: 'exileUntilFound', players: from.value, filter: filter.value },
      {
        kind: 'castFree',
        objects: { kind: 'moved' },
        filter: filter.value,
        ...(creatureGains === undefined ? {} : { creatureGains }),
        ...(discard === undefined ? {} : { payInstead: [{ kind: 'discard' as const, count: 1 }] }),
        ...(energy === undefined ? {} : { energyForMana: true as const }),
        ...(life === undefined ? {} : { lifeForMana: true as const }),
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * Gríma, Saruman's Footman (CR 701.13, 608.2g, 118.9, 401.4): the engine's `exileUntilFound` of the library of the player the trigger is about ("that player"), the `castFree` of the card
 * found (asked of the controller), and a `moveToZone` of the cards still in exile (`moved`: a card that was cast is a new object on the stack) to the bottom of that player's library in a
 * random order. A library exiled to its end gives those cards back as the library, shuffled, as the rules ask.
 */
const THAT_PLAYER_EXILES_UNTIL_CAST: Lowering<IrClause, Effects> = {
  head: 'thatPlayerExilesUntilCast',
  id: 'lower.that-player-exiles-until-cast',
  needs: ['effect:exileUntilFound', 'effect:castFree', 'effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    const card = arg(clause, 'card');
    if (player?.kind !== 'noun' || card?.kind !== 'noun') return failure(clause);
    const from = playerSelectorOf(player, ctx);
    if (!from.ok) return from;
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const effects: Effect[] = [
      { kind: 'exileUntilFound', players: from.value, filter: filter.value },
      { kind: 'castFree', objects: { kind: 'moved' }, filter: filter.value },
      {
        kind: 'moveToZone',
        objects: { kind: 'moved' },
        to: 'library',
        position: 'bottom',
        random: true,
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Target opponent exiles the top X cards of their library, where X is the number of differently named lands you control. You may cast an instant or sorcery spell from among them without
 * paying its mana cost. Then that player puts the rest on the bottom of their library in a random order." (Lieutenant Nyota Uhura; CR 701.13, 608.2g, 118.9, 401.4): the engine's
 * `exileTop` of the library of the one player the ability targets, the `castFree` of an instant or sorcery among the cards exiled (`moved`), asked of the controller, and the cards still
 * exiled (the others moved to a stack are new objects) put on the bottom of their owner's library in a random order.
 */
const PLAYER_EXILES_TOP_CAST_BOTTOM: Lowering<IrClause, Effects> = {
  head: 'playerExilesTopCastBottom',
  id: 'lower.player-exiles-top-cast-bottom',
  needs: [
    'effect:exileTop',
    'effect:castFree',
    'effect:moveToZone',
    'selector:moved',
    'selector:target',
  ],
  lower(clause, ctx) {
    const player = operand(clause, 'player');
    if (player?.kind !== 'noun') return failure(clause);
    const from = playerSelectorOf(player, ctx);
    if (!from.ok) return from;
    if (from.value.kind !== 'target') return failure(clause);
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const effects: Effect[] = [
      { kind: 'exileTop', count: count.value, from: from.value },
      {
        kind: 'castFree',
        objects: { kind: 'moved' },
        filter: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
      },
      {
        kind: 'moveToZone',
        objects: { kind: 'moved' },
        to: 'library',
        position: 'bottom',
        random: true,
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * Jodah, the Unifier: the engine's `exileUntilCast` of a legendary (or any) nonland card whose mana value is less than that of the triggering spell (`foundBelow`), which may be cast
 * without paying; the card not cast stays in exile and the others go to the bottom in a random order. Only in a cast trigger, whose spell is the one compared with.
 */
const EXILE_UNTIL_LESSER_CAST_FREE: Lowering<IrClause, Effects> = {
  head: 'exileUntilLesserCastFree',
  id: 'lower.exile-until-lesser-cast-free',
  needs: ['effect:exileUntilCast', 'amount:manaValueOf', 'selector:triggerSubject'],
  lower(clause, ctx) {
    const legendary = arg(clause, 'legendary');
    if (legendary?.kind !== 'flag' || !ctx.castTrigger) return failure(clause);
    const effect: Effect = {
      kind: 'exileUntilCast',
      ...(legendary.value ? { filter: { supertypes: ['legendary'] } } : {}),
      foundBelow: { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
      rest: 'bottomRandom',
      notCast: 'exile',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * Powerbalance: the engine's `revealTopCast` of a card whose mana value equals that of the triggering spell, offered ("you may reveal") and staying on top when it is not cast. Only in a cast trigger.
 */
const REVEAL_TOP_MAY_CAST_SAME_VALUE: Lowering<IrClause, Effects> = {
  head: 'revealTopMayCastSameValue',
  id: 'lower.reveal-top-may-cast-same-value',
  needs: ['effect:revealTopCast', 'amount:manaValueOf', 'selector:triggerSubject'],
  lower(clause, ctx) {
    if (!ctx.castTrigger) return failure(clause);
    const effect: Effect = {
      kind: 'revealTopCast',
      manaValueEquals: { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
      otherwiseTo: 'stay',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const EXILE_UNTIL_CAST_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_TOP_MAY_CAST_SAME_VALUE,
  EXILE_UNTIL_LESSER_CAST_FREE,
  EXILE_UNTIL_CAST_FREE,
  THAT_PLAYER_EXILES_UNTIL_CAST,
  PLAYER_EXILES_TOP_CAST_BOTTOM,
];
