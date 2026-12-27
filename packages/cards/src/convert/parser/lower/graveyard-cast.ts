/**
 * Lowerings of the casting of a card an earlier sentence chose from your graveyard (Conduit of Worlds): "you may cast that card" and "you can't cast additional spells this turn".
 * The sentences that join them ("If you haven't cast a spell this turn, ... If you do, ...") are in `sentences.ts`.
 */

import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import { graveyardCardTarget } from './danitha-g1b';
import { missingFeatures } from './features';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "You may cast that card" (CR 608.2g, 608.2c, 601.2): the engine's `castCard` on the target card of the controller's own graveyard that "that card" names, paying its mana cost.
 * The effect asks the controller whether to cast the card, so the "you may" is that question and no `may` of its own (`acceptsOptional`). A card that is not a target of your
 * own graveyard (the engine casts a card from a graveyard it is in) is not lowered.
 */
export const CAST_THAT_CARD: Lowering<IrClause, Effects> = {
  head: 'castThatCard',
  id: 'lower.cast-that-card',
  needs: ['effect:castCard', 'selector:target'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const may = arg(clause, 'may');
    if (may?.kind !== 'flag' || !may.value) return failure(clause);
    const id = graveyardCardTarget(operand(clause, 'objects'), ctx, true);
    if (id === null) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'castCard', object: { kind: 'target', id } }],
      rule: clause.rule,
    };
  },
};

/**
 * "You may cast ~ from your graveyard" (CR 113.6b, 608.2g, 601.2; Sproutback Trudge): the engine's `castCard` on the card with the triggered ability, in the graveyard it works from, paying
 * its mana cost. The effect asks the controller itself, so the "you may" is that question. Only in a trigger (`graveyardSource`), which then works from the graveyard.
 */
export const CAST_THIS_FROM_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'castThisFromGraveyard',
  id: 'lower.cast-this-from-graveyard',
  needs: ['effect:castCard', 'selector:this', 'ability:functionsInGraveyard'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const may = arg(clause, 'may');
    // The offer is the "you may" of the words (the flag) or one the sentence read before the clause (`optional`); a cast that is not a choice is not run.
    const offered = (may?.kind === 'flag' && may.value) || clause.optional;
    if (!offered || !ctx.graveyardSource) return failure(clause);
    const blocked = missingFeatures([
      'effect:castCard',
      'selector:this',
      'ability:functionsInGraveyard',
    ]);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    ctx.usedGraveyardSource = true;
    return {
      ok: true,
      value: [{ kind: 'castCard', object: { kind: 'this' } }],
      rule: clause.rule,
    };
  },
};

/**
 * "You may cast it from your graveyard" (Oskar, Rubbish Reclaimer; CR 701.9a, 608.2g, 601.2): the engine's `castCard` on the card a discard trigger is about (`triggerSubject`), in the
 * graveyard it went to, paying its mana cost. The effect asks the controller itself, so the "you may" is that question (`acceptsOptional`). "It" is read only as the card of a trigger
 * about one card discarded by you (`ctx.discardedCardTrigger`).
 */
export const CAST_DISCARDED_FROM_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'castDiscardedFromGraveyard',
  id: 'lower.cast-discarded-from-graveyard',
  needs: ['effect:castCard', 'selector:triggerSubject'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const what = operand(clause, 'objects');
    const may = arg(clause, 'may');
    if (what?.kind !== 'noun' || what.det !== 'triggerSubject' || !ctx.discardedCardTrigger) {
      return failure(clause);
    }
    // The offer is the "you may" of the words (the flag) or one the sentence read before the clause (`optional`); a cast that is not a choice is not run.
    if (may?.kind !== 'flag' || !(may.value || clause.optional)) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'castCard', object: { kind: 'triggerSubject' } }],
      rule: clause.rule,
    };
  },
};

/**
 * "You may cast it from your graveyard this turn" (Skyclave Shade; CR 113.6b, 601.2, 611.2a): the engine's `mayCast` of the card with the triggered ability, in the graveyard it works from,
 * until end of turn. The permission is the offer, so no `may` of its own (`acceptsOptional`). "It" is read only where the ability's intervening "if this card is in your graveyard" says it
 * is the card itself (`ctx.graveyardIt`), and the ability then works from the graveyard.
 */
export const MAY_CAST_IT_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'mayCastItThisTurn',
  id: 'lower.may-cast-it-this-turn',
  needs: ['effect:mayCast', 'selector:this', 'ability:functionsInGraveyard'],
  acceptsOptional: true,
  lower(clause, ctx) {
    if (!ctx.graveyardSource || !ctx.graveyardIt) return failure(clause);
    const blocked = missingFeatures([
      'effect:mayCast',
      'selector:this',
      'ability:functionsInGraveyard',
    ]);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    ctx.usedGraveyardSource = true;
    return {
      ok: true,
      value: [{ kind: 'mayCast', objects: { kind: 'this' }, duration: 'untilEndOfTurn' }],
      rule: clause.rule,
    };
  },
};

/** "You can't cast additional spells this turn" (CR 101.2, 611.2a): the engine's `playerCantCastSpells` for the controller until end of turn. */
export const CANT_CAST_ADDITIONAL_SPELLS: Lowering<IrClause, Effects> = {
  head: 'cantCastAdditionalSpells',
  id: 'lower.cant-cast-additional-spells',
  needs: ['effect:playerCantCastSpells'],
  lower(clause) {
    const blocked = missingFeatures(['effect:playerCantCastSpells']);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    return {
      ok: true,
      value: [
        { kind: 'playerCantCastSpells', player: { kind: 'you' }, duration: 'untilEndOfTurn' },
      ],
      rule: clause.rule,
    };
  },
};

/** "Your opponents can't cast spells this turn" (Silence, CR 101.2, 611.2a): the engine's `playerCantCastSpells` for each opponent until end of turn. */
export const OPPONENTS_CANT_CAST_SPELLS_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'opponentsCantCastSpellsThisTurn',
  id: 'lower.opponents-cant-cast-spells-this-turn',
  needs: ['effect:playerCantCastSpells'],
  lower(clause) {
    const blocked = missingFeatures(['effect:playerCantCastSpells']);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    return {
      ok: true,
      value: [
        {
          kind: 'playerCantCastSpells',
          player: { kind: 'eachOpponent' },
          duration: 'untilEndOfTurn',
          // CR 205.2a (Ranger-Captain of Eos): "noncreature spells".
          ...(arg(clause, 'noncreature')?.kind === 'flag' ? { notOfTypes: ['creature'] } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Target player can't cast spells this turn" (Orim's Chant, CR 101.2, 611.2a): the engine's `playerCantCastSpells` of the target player until end of turn. */
export const TARGET_PLAYER_CANT_CAST_SPELLS_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'targetPlayerCantCastSpellsThisTurn',
  id: 'lower.target-player-cant-cast-spells-this-turn',
  needs: ['effect:playerCantCastSpells', 'selector:target'],
  lower(clause, ctx) {
    const blocked = missingFeatures(['effect:playerCantCastSpells', 'selector:target']);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    const noun = arg(clause, 'player');
    if (noun?.kind !== 'noun' || noun.det !== 'target') {
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    }
    const player = playerSelectorOf(noun, ctx);
    if (!player.ok) return player;
    if (player.value.kind !== 'target') {
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    }
    return {
      ok: true,
      value: [{ kind: 'playerCantCastSpells', player: player.value, duration: 'untilEndOfTurn' }],
      rule: clause.rule,
    };
  },
};

/** "Creatures can't attack this turn" (Orim's Chant, CR 508.1a, 611.2c): a rule change over every creature, later ones too, until end of turn. */
export const CREATURES_CANT_ATTACK_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'creaturesCantAttackThisTurn',
  id: 'lower.creatures-cant-attack-this-turn',
  needs: ['effect:restrictGroup'],
  lower(clause) {
    const blocked = missingFeatures(['effect:restrictGroup']);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    return {
      ok: true,
      value: [
        {
          kind: 'restrictGroup',
          creatures: { types: ['creature'] },
          restriction: 'cantAttack',
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "You can't lose the game this turn and your opponents can't win the game this turn" (Angel's Grace, CR 101.2, 104.2b, 104.3). */
export const YOU_CANT_LOSE_OPPONENTS_CANT_WIN: Lowering<IrClause, Effects> = {
  head: 'youCantLoseOpponentsCantWin',
  id: 'lower.you-cant-lose-opponents-cant-win',
  needs: ['effect:playerCantLose'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'playerCantLose',
        player: { kind: 'you' },
        what: ['game'],
        duration: 'untilEndOfTurn',
      },
      {
        kind: 'playerCantLose',
        player: { kind: 'eachOpponent' },
        what: ['win'],
        duration: 'untilEndOfTurn',
      },
    ],
    rule: clause.rule,
  }),
};

/** "Until end of turn, damage that would reduce your life total to less than 1 reduces it to 1 instead" (Angel's Grace, CR 614.1a, 120.3a). */
export const DAMAGE_LIFE_FLOOR_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'damageLifeFloorThisTurn',
  id: 'lower.damage-life-floor-this-turn',
  needs: ['effect:playerDamageLifeFloor'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'playerDamageLifeFloor', player: { kind: 'you' }, duration: 'untilEndOfTurn' }],
    rule: clause.rule,
  }),
};

/** "If the creature the opponent controls is dealt excess damage this way, add that much {R}." (The Last Agni Kai, CR 120.10): after the fight, whose `thisWay` counts the excess. */
export const ADD_RED_PER_EXCESS: Lowering<IrClause, Effects> = {
  head: 'addRedPerExcess',
  id: 'lower.add-red-per-excess',
  needs: ['effect:addMana', 'amount:thisWay'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'addMana',
        mana: { kind: 'fixed', mana: ['R'], times: { kind: 'thisWay', what: 'excessDamageDealt' } },
      },
    ],
    rule: clause.rule,
  }),
};

/** "Until end of turn, you don't lose unspent red mana as steps and phases end." (CR 500.5, 106.4). */
export const KEEP_UNSPENT_RED: Lowering<IrClause, Effects> = {
  head: 'keepUnspentRed',
  id: 'lower.keep-unspent-red',
  needs: ['effect:playerKeepsUnspentMana'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'playerKeepsUnspentMana',
        player: { kind: 'you' },
        colors: ['R'],
        duration: 'untilEndOfTurn',
      },
    ],
    rule: clause.rule,
  }),
};

/** "You can't cast spells until your next turn" (issue 128, CR 101.2, 611.2a, 500.1): the engine's `playerCantCastSpells` for the controller until their next turn. */
export const CANT_CAST_UNTIL_YOUR_NEXT_TURN: Lowering<IrClause, Effects> = {
  head: 'cantCastUntilYourNextTurn',
  id: 'lower.cant-cast-until-your-next-turn',
  needs: ['effect:playerCantCastSpells'],
  lower(clause) {
    const blocked = missingFeatures(['effect:playerCantCastSpells']);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    return {
      ok: true,
      value: [
        { kind: 'playerCantCastSpells', player: { kind: 'you' }, duration: 'untilYourNextTurn' },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "You may cast it from your graveyard as an Adventure until the end of your next turn" (Hildibrand Manderville, issue 98; CR 601.2, 715.3, 611.2a, 400.7, 603.10a): the engine's
 * `mayCast` with `adventure` on the card the permanent with the dying trigger became (`thisCard`), until the end of the controller's next turn. The permission is the offer, so no
 * `may` of its own (`acceptsOptional`). "It" is read only as the card of a trigger about the permanent itself dying or leaving the battlefield (`ctx.itIsCard`).
 */
export const MAY_CAST_ADVENTURE: Lowering<IrClause, Effects> = {
  head: 'mayCastAdventure',
  id: 'lower.may-cast-adventure',
  needs: ['effect:mayCast', 'selector:thisCard', 'duration:untilEndOfNextTurn'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const blocked = missingFeatures([
      'effect:mayCast',
      'selector:thisCard',
      'duration:untilEndOfNextTurn',
    ]);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    if (!ctx.itIsCard) return failure(clause);
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'mayCast',
        objects,
        duration: 'untilEndOfNextTurn',
        adventure: true,
      }),
      'objects',
      { thisCard: true },
    );
    // Only the card the dying permanent became: another "it" (a target, an earlier object) is not read.
    if (
      lowered.ok &&
      lowered.value.some((e) => e.kind !== 'mayCast' || e.objects.kind !== 'thisCard')
    ) {
      return failure(clause);
    }
    return lowered;
  },
};

/**
 * "Players can't cast creature or planeswalker spells until the end of your next turn" (Single Combat, CR 101.2, 611.2a, 500.1): the engine's `playerCantCastSpells` of each player with
 * the card types of the spells and the duration `untilEndOfYourNextTurn`.
 */
export const PLAYERS_CANT_CAST_TYPES_UNTIL_END_OF_YOUR_NEXT_TURN: Lowering<IrClause, Effects> = {
  head: 'playersCantCastTypesUntilEndOfYourNextTurn',
  id: 'lower.players-cant-cast-types-until-end-of-your-next-turn',
  needs: ['effect:playerCantCastSpells'],
  lower(clause) {
    const blocked = missingFeatures(['effect:playerCantCastSpells']);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    const what = clause.args.what;
    if (what?.kind !== 'typeList' || what.cardTypes === undefined) return failure(clause);
    const spellTypes = what.cardTypes.flatMap((t) => {
      const known = CAST_TYPES.find((k) => k === t);
      return known === undefined ? [] : [known];
    });
    if (spellTypes.length === 0 || spellTypes.length !== what.cardTypes.length) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'playerCantCastSpells',
          player: { kind: 'eachPlayer' },
          duration: 'untilEndOfYourNextTurn',
          spellTypes,
        },
      ],
      rule: clause.rule,
    };
  },
};

const CAST_TYPES = [
  'creature',
  'planeswalker',
  'artifact',
  'enchantment',
  'instant',
  'sorcery',
] as const;

export const GRAVEYARD_CAST_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CAST_THAT_CARD,
  CAST_DISCARDED_FROM_GRAVEYARD,
  CAST_THIS_FROM_GRAVEYARD,
  MAY_CAST_IT_THIS_TURN,
  MAY_CAST_ADVENTURE,
  CANT_CAST_ADDITIONAL_SPELLS,
  OPPONENTS_CANT_CAST_SPELLS_THIS_TURN,
  TARGET_PLAYER_CANT_CAST_SPELLS_THIS_TURN,
  ADD_RED_PER_EXCESS,
  KEEP_UNSPENT_RED,
  YOU_CANT_LOSE_OPPONENTS_CANT_WIN,
  DAMAGE_LIFE_FLOOR_THIS_TURN,
  CREATURES_CANT_ATTACK_THIS_TURN,
  CANT_CAST_UNTIL_YOUR_NEXT_TURN,
  PLAYERS_CANT_CAST_TYPES_UNTIL_END_OF_YOUR_NEXT_TURN,
];
