/**
 * Clause lowerings of stage P34 (D-151, D-152): exiling the top cards and playing them, an additional combat phase, Discover and exiling until
 * a card is cast, shuffling a permanent into its owner's library and revealing the top card, and Behold. Same contract as effects.ts: each
 * declares the engine features it needs and is checked before it runs. The offer to pay any amount of a mana symbol is joined to the
 * sentence after it in `sentences.ts`, and the rider of mana in the lowering of the mana ability (`activated.ts`).
 */
import type {
  Ability,
  Condition,
  Effect,
  ManaColor,
  ObjectFilter,
  PlayerSelector,
  PlayUntil,
} from '@commander-arena/engine';
import type { IrAbility, IrClause, IrStaticEffect } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure, operand } from './clauses';
import { lowerCondition } from './conditions';
import { type FeatureRef, missingFeatures } from './features';
import { lowerFilter, objectRefOf, playerSelectorOf } from './nouns';
import { lowerTokenAbility } from './tokens';
import type { LowerContext, LowerFailure, Lowering, LowerResult } from './types';

/**
 * "Exile the top card of your library", "exile the top X cards" (CR 701.13): the engine's `exileTop`; the cards are what `moved` names. Stage P41 (D-188):
 * "Exile the top two cards of target opponent's library face down" (CR 406.3): the library of one target player, the cards face down.
 */
export const EXILE_TOP: Lowering<IrClause, Effects> = {
  head: 'exileTop',
  id: 'lower.exile-top',
  needs: ['effect:exileTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const owner = arg(clause, 'from');
    let from: PlayerSelector | undefined;
    if (owner !== undefined) {
      if (owner.kind !== 'noun') return failure(clause);
      const selector = playerSelectorOf(owner, ctx);
      if (!selector.ok) return selector;
      from = selector.value;
    }
    const faceDown = arg(clause, 'faceDown');
    if (faceDown !== undefined && faceDown.kind !== 'flag') return failure(clause);
    // The Ruinous Powers (CR 101.4, 701.13): "Choose an opponent at random. Exile the top card of that player's library."
    const random = arg(clause, 'randomOpponent');
    if (random !== undefined) {
      const blockedRandom = missingFeatures(['ability:exileTopRandomOpponent']);
      if (random.kind !== 'flag' || from !== undefined) return failure(clause);
      if (blockedRandom.length > 0) return failure(clause, blockedRandom);
    }
    // Lobelia, Defender of Bag End (CR 607.2a, 406.3): "look at the top card of each opponent's library and exile those cards face down": remembered by the permanent, and looked at.
    const linked = arg(clause, 'linked');
    const lookAt = arg(clause, 'lookAt');
    if (linked !== undefined && linked.kind !== 'flag') return failure(clause);
    if (lookAt !== undefined && lookAt.kind !== 'flag') return failure(clause);
    // Arvinox, the Mind Flail (CR 401.1, 406.3): "exile the bottom card of each opponent's library face down": the last card of each library, face down, remembered by nothing.
    const bottom = arg(clause, 'bottom');
    if (bottom !== undefined) {
      const blockedBottom = missingFeatures(['ability:exileTopBottom']);
      if (
        bottom.kind !== 'flag' ||
        faceDown?.value !== true ||
        linked !== undefined ||
        lookAt !== undefined ||
        random !== undefined ||
        from === undefined
      ) {
        return failure(clause);
      }
      if (blockedBottom.length > 0) return failure(clause, blockedBottom);
    }
    // Nicol Bolas, the Arisen (CR 701.13, 401.1): "exile all but the bottom card of target player's library": the cards above the bottom one, of a target player's library; Jace,
    // Reality Sculptor (CR 101.4): of each opponent's library.
    const exceptBottom = arg(clause, 'exceptBottom');
    if (exceptBottom !== undefined) {
      const blockedExcept = missingFeatures(['ability:exileTopExceptBottom']);
      if (
        exceptBottom.kind !== 'flag' ||
        faceDown !== undefined ||
        bottom !== undefined ||
        linked !== undefined ||
        lookAt !== undefined ||
        random !== undefined ||
        (from?.kind !== 'target' && from?.kind !== 'eachOpponent')
      ) {
        return failure(clause);
      }
      if (blockedExcept.length > 0) return failure(clause, blockedExcept);
    }
    // Expert-Level Safe (CR 607.2a, 406.3): "exile the top two cards of your library face down" in the ability of a permanent: the permanent remembers the cards ("exiled with it"); a spell
    // remembers nothing, so there they are only face down.
    const linkedByAbility =
      arg(clause, 'linkedIfPermanent')?.kind === 'flag' &&
      ctx.owner === 'ability' &&
      faceDown?.value === true &&
      from === undefined &&
      lookAt === undefined &&
      linked === undefined;
    ctx.exiled = 'top';
    ctx.exiledFaceDown = faceDown?.value === true;
    // Ugin, the Ineffable (CR 406.3): "exile the top card of your library face down and look at it": the controller looked at the card of their own library, with no link.
    ctx.exiledLookedAt = lookAt?.value === true && linked === undefined;
    return {
      ok: true,
      value: [
        {
          kind: 'exileTop',
          count: count.value,
          ...(from === undefined ? {} : { from }),
          ...(random === undefined ? {} : { randomOpponent: true as const }),
          ...(faceDown?.value === true ? { faceDown: true as const } : {}),
          ...(linked?.value === true || linkedByAbility ? { linked: true as const } : {}),
          ...(linkedByAbility ? { unseen: true as const } : {}),
          ...(lookAt?.value === true ? { lookAt: true as const } : {}),
          ...(bottom?.value === true ? { bottom: true as const } : {}),
          ...(exceptBottom?.value === true ? { exceptBottom: true as const } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

/** The card types of a permanent spell (CR 110.4 Permanents, 305.1 Lands): a land is no spell, so it is not among them. */
const NONLAND_PERMANENT_TYPES = [
  'artifact',
  'battle',
  'creature',
  'enchantment',
  'planeswalker',
] as const;

const PLAY_UNTIL: Readonly<Record<string, PlayUntil>> = {
  thisTurn: 'endOfTurn',
  untilEndOfTurn: 'endOfTurn',
  untilEndOfNextTurn: 'endOfYourNextTurn',
  untilYourNextEndStep: 'yourNextEndStep',
  whileExiled: 'whileExiled',
  untilYouExileAnotherWithSelf: 'untilSourceExilesAnother',
  // Intet (CR 611.2b): "for as long as ~ remains on the battlefield", said by the ability of a permanent only.
  whileSelfRemains: 'whileSourceRemains',
};

/**
 * "You may play that card this turn", "Until the end of your next turn, you may play those cards" (CR 601.2, 305.1, 611.2a): the engine's
 * `mayPlay` of the cards the instruction before it exiled. After any other instruction "that card" has nothing to mean and the clause is not
 * lowered.
 */
export const MAY_PLAY: Lowering<IrClause, Effects> = {
  head: 'mayPlay',
  id: 'lower.may-play',
  needs: ['effect:mayPlay'],
  takesDuration: true,
  acceptsOptional: true,
  lower(clause, ctx) {
    const lasts = clause.duration === undefined ? undefined : PLAY_UNTIL[clause.duration.scope];
    // CR 601.2, 611.2a, 400.7 (Emry, Lurker of the Loch): "Choose target artifact card in your graveyard. You may cast that card this turn.": right after a choice of one target card of the
    // controller's own graveyard (the only instruction before it, which makes no effect), "that card" is that target: the engine's `mayCast` until end of turn. The permission is the offer.
    const [chosen, ...others] = ctx.targets;
    if (
      ctx.exiled === null &&
      ctx.lastEffectKind === null &&
      lasts === 'endOfTurn' &&
      arg(clause, 'castOnly')?.kind === 'flag' &&
      chosen?.what.kind === 'object' &&
      others.length === 0 &&
      chosen.what.filter.zone === 'graveyard' &&
      chosen.what.filter.controller === 'you'
    ) {
      const blocked = missingFeatures([
        'effect:mayCast',
        'selector:target',
        'duration:untilEndOfTurn',
      ]);
      if (blocked.length > 0) return failure(clause, blocked);
      return {
        ok: true,
        value: [
          {
            kind: 'mayCast',
            objects: { kind: 'target', id: chosen.id },
            duration: 'untilEndOfTurn',
          },
        ],
        rule: clause.rule,
      };
    }
    if (
      lasts === undefined ||
      (ctx.exiled !== 'top' && ctx.exiled !== 'milled' && ctx.exiled !== 'cards')
    ) {
      return failure(clause);
    }
    // CR 611.2b: only a permanent's ability has a "~" that stays on the battlefield.
    if (lasts === 'whileSourceRemains' && ctx.owner !== 'ability') return failure(clause);
    // Lorehold group 1: the card an `exile` of the text exiled is face up where it was and nobody looks at it: "look at" is never read of it (CR 406.3 asks cards exiled face down).
    // Hostage Taker (CR 609.4b, 611.2b), Savvy Trader: "you may play that card for as long as it remains exiled": a card exiled face up where it was stays playable for as long as it
    // stays in exile (a card that leaves exile is a new object, CR 400.7).
    if (ctx.exiled === 'cards' && arg(clause, 'lookAt') !== undefined) return failure(clause);
    // D-327 (CR 601.2, 305.1): the cards the controller milled are in their graveyard, face up: the permission lasts this turn or the next, never "while exiled",
    // and there is nothing to look at.
    if (ctx.exiled === 'milled') {
      if (lasts === 'whileExiled' || arg(clause, 'lookAt') !== undefined) return failure(clause);
      const blocked = missingFeatures(['ability:mayPlayFromGraveyard']);
      if (blocked.length > 0) return failure(clause, blocked);
    }
    // "You may look at and play those cards for as long as they remain exiled" (stage P41, D-188, CR 406.3): the cards must have been exiled face down.
    const look = arg(clause, 'lookAt');
    if (look !== undefined && (look.kind !== 'flag' || !ctx.exiledFaceDown)) return failure(clause);
    // Thief of Sanity, Gonti (CR 406.3): the card the controller looked at as a `lookAtTop` exiled it face down is one they may go on looking at, so "you may play that card for as long as it
    // remains exiled" needs no "look at".
    const lookedAtOnExile = look === undefined && ctx.exiledFaceDown && ctx.exiledLookedAt;
    // "You may play that card for as long as it remains exiled" (CR 406.3): cards exiled face down stay hidden without "look at", so the permission to play them alone is not read.
    if (look === undefined && lasts === 'whileExiled' && ctx.exiledFaceDown && !lookedAtOnExile) {
      return failure(clause);
    }
    // Nashi: a permission for one card, the spell paid for with life.
    if (arg(clause, 'oneOf') !== undefined || arg(clause, 'lifeForMana') !== undefined) {
      const blocked = missingFeatures(['ability:mayPlayOneLifeForMana']);
      if (blocked.length > 0) return failure(clause, blocked);
      // Xander's Pact: "you may cast spells from among those cards this turn" pays life for each spell, with no `oneOf`.
      if (
        (arg(clause, 'oneOf') !== undefined && arg(clause, 'oneOf')?.kind !== 'flag') ||
        arg(clause, 'lifeForMana')?.kind !== 'flag' ||
        lasts !== 'endOfTurn'
      ) {
        return failure(clause);
      }
    }
    // Arvinox, the Mind Flail (CR 601.2, 305.1): "you may cast permanent spells from among them": only the cards that are permanent cards but not lands (a land card is no spell), so only
    // with `castOnly`.
    const permanentOnly = arg(clause, 'permanentSpellsOnly');
    if (permanentOnly !== undefined) {
      if (permanentOnly.kind !== 'flag' || arg(clause, 'castOnly')?.kind !== 'flag') {
        return failure(clause);
      }
    }
    // The Omenkeel (CR 305.1, 406.3): "you may play lands from among those cards for as long as they remain exiled": only the land cards of the exiled ones get the permission.
    const landsOnly = arg(clause, 'landsOnly');
    if (landsOnly !== undefined) {
      if (
        landsOnly.kind !== 'flag' ||
        lasts !== 'whileExiled' ||
        look !== undefined ||
        arg(clause, 'castOnly') !== undefined ||
        permanentOnly !== undefined
      ) {
        return failure(clause);
      }
    }
    // Flameshape (CR 601.2, 611.2b): "for as long as they remain exiled, you may play them if you control a Wizard": the condition is read each time the card is cast or played.
    const onlyIfNoun = arg(clause, 'onlyIfControl');
    let onlyIf: Condition | undefined;
    if (onlyIfNoun !== undefined) {
      if (onlyIfNoun.kind !== 'noun' || lasts !== 'whileExiled') return failure(clause);
      const blocked = missingFeatures(['ability:mayPlayConditional']);
      if (blocked.length > 0) return failure(clause, blocked);
      const lowered = lowerCondition(
        {
          kind: 'condition',
          test: { kind: 'control', noun: onlyIfNoun },
          span: onlyIfNoun.span,
          rule: onlyIfNoun.rule,
        },
        false,
        ctx,
      );
      if (!lowered.ok) return lowered;
      onlyIf = lowered.value;
    }
    ctx.mayPlayLasts = lasts;
    return {
      ok: true,
      value: [
        {
          kind: 'mayPlay',
          ...(onlyIf === undefined ? {} : { onlyIf }),
          objects: { kind: 'moved' },
          lasts,
          ...(landsOnly?.kind === 'flag' ? { cards: { types: ['land' as const] } } : {}),
          ...(permanentOnly?.value === true
            ? { cards: { anyOf: NONLAND_PERMANENT_TYPES.map((type) => ({ types: [type] })) } }
            : {}),
          ...(look === undefined && !lookedAtOnExile ? {} : { lookAt: true as const }),
          // "You may cast it this turn" (Lorehold group 1): the permission is to cast, a land card is not played.
          ...(arg(clause, 'castOnly')?.kind === 'flag' ? { castOnly: true as const } : {}),
          // Issue 144 (Grenzo): "you may spend mana as though it were mana of any color to cast that spell".
          ...(arg(clause, 'anyManaColor')?.kind === 'flag' ? { anyManaColor: true as const } : {}),
          // Hostage Taker (CR 609.4b): "mana of any type can be spent to cast that spell"; Dire Fleet Daredevil (CR 614.1a): "If that spell would be put into a graveyard, exile it instead".
          ...(arg(clause, 'anyManaType')?.kind === 'flag' ? { anyManaType: true as const } : {}),
          ...(arg(clause, 'exileInstead')?.kind === 'flag' ? { exileInstead: true as const } : {}),
          // Issue 101 (Gix): "you may play lands and cast spells from among cards exiled this way without paying their mana costs".
          ...(arg(clause, 'free')?.kind === 'flag' ? { free: true as const } : {}),
          // Nashi, Moon Sage's Scion (CR 118.9, 601.2): "you may play one of those cards. If you cast a spell this way, pay life equal to its mana value rather than paying its mana cost".
          ...(arg(clause, 'oneOf')?.kind === 'flag' ? { oneOf: true as const } : {}),
          ...(arg(clause, 'lifeForMana')?.kind === 'flag' ? { lifeForMana: true as const } : {}),
          // Issue 101 (Neriv): "during any turn you attacked with a commander, you may play those cards".
          ...(arg(clause, 'duringCommanderAttackTurns')?.kind === 'flag'
            ? { duringTurnsAttackedWithCommander: true as const }
            : {}),
          // Neyali, Suns' Vanguard: "during any turn you attacked with a token, you may play that card".
          ...(arg(clause, 'duringTokenAttackTurns')?.kind === 'flag'
            ? { duringTurnsAttackedWithToken: true as const }
            : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "After this phase, there is an additional combat phase" (CR 500.8): the engine's `extraCombat`, in an ability of an attack only (`validateCard`). */
export const EXTRA_COMBAT: Lowering<IrClause, Effects> = {
  head: 'extraCombat',
  id: 'lower.extra-combat',
  needs: ['effect:extraCombat'],
  lower: (clause) => ({ ok: true, value: [{ kind: 'extraCombat' }], rule: clause.rule }),
};

/** "After this main phase, there is an additional combat phase followed by an additional main phase" (CR 500.8, 505.1a): the engine's `extraCombat` with `thenMain`, in the text of a sorcery. */
export const EXTRA_COMBAT_THEN_MAIN: Lowering<IrClause, Effects> = {
  head: 'extraCombatThenMain',
  id: 'lower.extra-combat-then-main',
  needs: ['effect:extraCombat'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'extraCombat', thenMain: true }],
    rule: clause.rule,
  }),
};

/** "After the second main phase this turn, there's an additional combat phase followed by an additional main phase" (World at War, CR 500.8, 505.1a): the engine's `extraCombat` with `thenMain` and `afterSecondMain`, in the text of a sorcery. */
export const EXTRA_COMBAT_AFTER_SECOND_MAIN: Lowering<IrClause, Effects> = {
  head: 'extraCombatAfterSecondMain',
  id: 'lower.extra-combat-after-second-main',
  needs: ['effect:extraCombat'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'extraCombat', thenMain: true, afterSecondMain: true }],
    rule: clause.rule,
  }),
};

/** "After this main phase, there are two additional combat phases" (Full Throttle, CR 500.8): one engine `extraCombat` with `afterMain` for each, in the text of a sorcery. */
export const EXTRA_COMBAT_AFTER_MAIN: Lowering<IrClause, Effects> = {
  head: 'extraCombatAfterMain',
  id: 'lower.extra-combat-after-main',
  needs: ['effect:extraCombat'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'extraCombat', afterMain: true }],
    rule: clause.rule,
  }),
};

/** "Discover 10" (CR 701.57a): the engine's `exileUntilCast` with the limit on the card found, the others on the bottom in a random order. */
export const DISCOVER: Lowering<IrClause, Effects> = {
  head: 'discover',
  id: 'lower.discover',
  needs: ['effect:exileUntilCast'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    ctx.exiled = 'cast';
    return {
      ok: true,
      value: [{ kind: 'exileUntilCast', foundAtMost: count.value, rest: 'bottomRandom' }],
      rule: clause.rule,
    };
  },
};

/** Ryan Sinclair: the card may be cast when its mana value is at most the power of this creature; what is not cast goes to the bottom. */
export const EXILE_UNTIL_CAST_BY_POWER: Lowering<IrClause, Effects> = {
  head: 'exileUntilCastByPower',
  id: 'lower.exile-until-cast-by-power',
  needs: ['effect:exileUntilCast'],
  lower(clause, ctx) {
    ctx.exiled = 'cast';
    return {
      ok: true,
      value: [
        {
          kind: 'exileUntilCast',
          castAtMost: { kind: 'powerOf', of: { kind: 'this' } },
          rest: 'bottomRandom',
          notCast: 'bottom',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Exile cards from the top of your library until you exile a nonland card. You may cast it ... mana value is 8 or less ..." (CR 701.57). */
export const EXILE_UNTIL_CAST: Lowering<IrClause, Effects> = {
  head: 'exileUntilCast',
  id: 'lower.exile-until-cast',
  needs: ['effect:exileUntilCast'],
  lower(clause, ctx) {
    const limit = amountArg(clause, 'castAtMost', ctx);
    if (!limit.ok) return limit;
    if (typeof limit.value !== 'number') return failure(clause);
    ctx.exiled = 'cast';
    return {
      ok: true,
      value: [{ kind: 'exileUntilCast', castAtMost: limit.value, rest: 'stayExiled' }],
      rule: clause.rule,
    };
  },
};

/**
 * "The owner of target permanent shuffles it into their library, then reveals the top card of their library. If it's a permanent card, they put
 * it onto the battlefield." (CR 701.24, 701.20, 400.7): the permanent goes into its owner's library, the owner shuffles and reveals the top
 * card, and puts it onto the battlefield when it is a card of the kind. The kind describes a card in a library: no zone, controller or owner.
 */
export const SHUFFLE_REVEAL_TOP: Lowering<IrClause, Effects> = {
  head: 'shuffleRevealTop',
  id: 'lower.shuffle-reveal-top',
  needs: [
    'effect:moveToZone',
    'effect:shuffle',
    'effect:revealTop',
    'selector:target',
    'selector:ownerOf',
  ],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const revealed = operand(clause, 'revealed');
    if (objects?.kind !== 'noun' || objects.det !== 'target' || revealed?.kind !== 'noun') {
      return failure(clause);
    }
    const target = objectRefOf(objects, ctx);
    if (!target.ok) return target;
    if (target.value.kind !== 'target') return failure(clause);
    const filter = lowerFilter({ ...revealed, filter: withoutZone(revealed.filter) });
    if (!filter.ok) return filter;
    const owner = { kind: 'ownerOf', of: target.value } as const;
    const effects: Effect[] = [
      { kind: 'moveToZone', objects: target.value, to: 'library' },
      { kind: 'shuffle', player: owner },
      { kind: 'revealTop', player: owner, ifMatches: filter.value, to: 'battlefield' },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/** "Behold a Dragon" (CR 701.4): the engine's `behold` of the kind described, which names no zone, controller or owner. */
export const BEHOLD: Lowering<IrClause, Effects> = {
  head: 'behold',
  id: 'lower.behold',
  needs: ['effect:behold'],
  lower(clause) {
    const what = arg(clause, 'what');
    if (what?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...what, filter: withoutZone(what.filter) });
    if (!filter.ok) return filter;
    const value: ObjectFilter = filter.value;
    return { ok: true, value: [{ kind: 'behold', filter: value }], rule: clause.rule };
  },
};

export const DRAGON_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_TOP,
  MAY_PLAY,
  EXTRA_COMBAT,
  EXTRA_COMBAT_THEN_MAIN,
  EXTRA_COMBAT_AFTER_MAIN,
  EXTRA_COMBAT_AFTER_SECOND_MAIN,
  DISCOVER,
  EXILE_UNTIL_CAST,
  EXILE_UNTIL_CAST_BY_POWER,
  SHUFFLE_REVEAL_TOP,
  BEHOLD,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const DRAGON_NEEDS: readonly FeatureRef[] = [
  'effect:exileTop',
  'effect:mayPlay',
  'ability:mayPlayFromGraveyard',
  'ability:mayPlayConditional',
  'effect:extraCombat',
  'effect:exileUntilCast',
  'effect:revealTop',
  'effect:enterAttacking',
  'effect:behold',
  'effect:payAnyAmount',
  'amount:shortfall',
  'static:unspentManaStays',
  'static:attackOnlyNearestChosen',
  'static:unspentManaBecomesColorless',
  'static:surveilLookAdditional',
  'static:extraVote',
  'static:extraVillainousChoice',
  'static:playSurveiledFromGraveyard',
  'static:playFromGraveyardYourTurn',
  'static:playFromGraveyardsPutFromLibraries',
  'static:castFromTopOfLibrary',
  'static:spaceSculptor',
];

type Static = Extract<IrAbility, { kind: 'static' }>;
type DragonStaticEffect = Extract<
  IrStaticEffect,
  {
    kind:
      | 'unspentManaStays'
      | 'attackOnlyNearestChosen'
      | 'unspentManaBecomesColorless'
      | 'surveilLookAdditional'
      | 'extraVote'
      | 'extraVillainousChoice'
      | 'playSurveiledFromGraveyard'
      | 'playFromGraveyardYourTurn'
      | 'spaceSculptor'
      | 'playFromGraveyardsPutFromLibraries'
      | 'castFromTop';
  }
>;

export function isDragonStatic(effect: IrStaticEffect): effect is DragonStaticEffect {
  return (
    effect.kind === 'unspentManaStays' ||
    effect.kind === 'attackOnlyNearestChosen' ||
    effect.kind === 'unspentManaBecomesColorless' ||
    effect.kind === 'surveilLookAdditional' ||
    effect.kind === 'extraVote' ||
    effect.kind === 'extraVillainousChoice' ||
    effect.kind === 'playSurveiledFromGraveyard' ||
    effect.kind === 'playFromGraveyardYourTurn' ||
    effect.kind === 'spaceSculptor' ||
    effect.kind === 'playFromGraveyardsPutFromLibraries' ||
    effect.kind === 'castFromTop'
  );
}

function staticFailure(node: Static, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/**
 * "You don't lose unspent red mana as steps and phases end." (CR 500.5) and "You may cast creature spells with power 4 or greater from the top of
 * your library. If you cast a creature spell this way, it gains haste until end of turn." (CR 601.3, 401.5): statements about the controller, with
 * no condition of their own and one effect.
 */
export function lowerDragonStatic(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  if (
    effect === undefined ||
    !isDragonStatic(effect) ||
    more.length > 0 ||
    statement.subject.det !== 'you' ||
    statement.condition !== undefined ||
    statement.also !== undefined
  ) {
    return staticFailure(ability);
  }
  // Mystic Barrier (CR 508.1a): the rule for every player, in the direction the permanent last chose.
  if (effect.kind === 'attackOnlyNearestChosen') {
    const blocked = missingFeatures(['ability:static', 'static:attackOnlyNearestChosen']);
    if (blocked.length > 0) return staticFailure(ability, blocked);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'attackOnlyNearestChosen' } }],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'unspentManaStays') {
    const blocked = missingFeatures(['ability:static', 'static:unspentManaStays']);
    if (blocked.length > 0) return staticFailure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: { kind: 'unspentManaStays', colors: effect.colors as ManaColor[] },
        },
      ],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'unspentManaBecomesColorless') {
    const blockedColorless = missingFeatures([
      'ability:static',
      'static:unspentManaBecomesColorless',
    ]);
    if (blockedColorless.length > 0) return staticFailure(ability, blockedColorless);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'unspentManaBecomesColorless' } }],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'surveilLookAdditional') {
    const blockedLook = missingFeatures(['ability:static', 'static:surveilLookAdditional']);
    if (blockedLook.length > 0) return staticFailure(ability, blockedLook);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'surveilLookAdditional', count: effect.count } }],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'extraVote') {
    const blockedVote = missingFeatures(['ability:static', 'static:extraVote']);
    if (blockedVote.length > 0) return staticFailure(ability, blockedVote);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'extraVote' } }],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'extraVillainousChoice') {
    const blockedChoice = missingFeatures(['ability:static', 'static:extraVillainousChoice']);
    if (blockedChoice.length > 0) return staticFailure(ability, blockedChoice);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'extraVillainousChoice' } }],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'spaceSculptor') {
    const blockedSculptor = missingFeatures(['ability:static', 'static:spaceSculptor']);
    if (blockedSculptor.length > 0) return staticFailure(ability, blockedSculptor);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'spaceSculptor' } }],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'playSurveiledFromGraveyard') {
    const blockedPlay = missingFeatures(['ability:static', 'static:playSurveiledFromGraveyard']);
    if (blockedPlay.length > 0) return staticFailure(ability, blockedPlay);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'playSurveiledFromGraveyard' } }],
      rule: ability.rule,
    };
  }
  // Hades, Sorcerer of Eld (CR 601.2a, 305.1): "During your turn, you may play cards from your graveyard."
  if (effect.kind === 'playFromGraveyardYourTurn') {
    const blockedPlay = missingFeatures(['ability:static', 'static:playFromGraveyardYourTurn']);
    if (blockedPlay.length > 0) return staticFailure(ability, blockedPlay);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'playFromGraveyardYourTurn' } }],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'playFromGraveyardsPutFromLibraries') {
    const blockedLibraries = missingFeatures([
      'ability:static',
      'static:playFromGraveyardsPutFromLibraries',
    ]);
    if (blockedLibraries.length > 0) return staticFailure(ability, blockedLibraries);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'playFromGraveyardsPutFromLibraries' } }],
      rule: ability.rule,
    };
  }
  const blocked = missingFeatures([
    'ability:static',
    'static:castFromTopOfLibrary',
    ...(effect.kind === 'castFromTop' && effect.asThoughFlash === true
      ? (['ability:castFromTopAsThoughFlash'] as const)
      : []),
  ]);
  if (blocked.length > 0) return staticFailure(ability, blocked);
  const { zone, stackKind, ...described } = effect.spells;
  void zone;
  void stackKind;
  const spells = lowerFilter({
    kind: 'noun',
    det: 'a',
    filter: described,
    upTo: false,
    plural: true,
    other: false,
    span: ability.span,
    rule: ability.rule,
  });
  if (!spells.ok) return spells;
  // "... by sacrificing a nonland permanent in addition to paying their other costs": the permanent each such spell sacrifices (CR 601.2b, 118.8).
  let sacrificed: ObjectFilter | null = null;
  if (effect.sacrifice !== undefined) {
    const { zone: _zone, stackKind: _kind, ...asked } = effect.sacrifice;
    void _zone;
    void _kind;
    const filter = lowerFilter({
      kind: 'noun',
      det: 'a',
      filter: asked,
      upTo: false,
      plural: false,
      other: false,
      span: ability.span,
      rule: ability.rule,
    });
    if (!filter.ok) return filter;
    sacrificed = filter.value;
  }
  const permission: Ability = {
    kind: 'static',
    static: {
      kind: 'castFromTopOfLibrary',
      spells: spells.value,
      ...(effect.gainsHaste ? { gainsHaste: true as const } : {}),
      ...(sacrificed === null ? {} : { sacrifice: sacrificed }),
      ...(effect.kind === 'castFromTop' && effect.asThoughFlash === true
        ? { asThoughFlash: true as const }
        : {}),
    },
  };
  if (effect.kind !== 'castFromTop' || effect.onCast === undefined) {
    return { ok: true, value: [permission], rule: ability.rule };
  }
  // "When you cast an Equipment spell this way, it gains \"When ~ enters, attach it to target creature you control.\"" (Galea, CR 603.2, 613.1f): a triggered ability of the permanent
  // about the spells cast with this permission, whose effect gives the spell an enters trigger of its own.
  const needs = missingFeatures([
    'ability:triggered',
    'trigger:castSpell',
    'effect:spellGainsAbility',
  ]);
  if (needs.length > 0) return staticFailure(ability, needs);
  const gained = lowerTokenAbility(
    effect.onCast.quoted,
    ['artifact'],
    [effect.onCast.subtype],
    ctx,
  );
  if (!gained.ok) return gained;
  if (gained.value.kind !== 'triggered' || gained.value.trigger.kind !== 'entersBattlefield') {
    return staticFailure(ability);
  }
  return {
    ok: true,
    value: [
      permission,
      {
        kind: 'triggered',
        trigger: {
          kind: 'castSpell',
          filter: { subtypes: [effect.onCast.subtype], stackKind: 'spell' },
          by: 'you',
          viaSource: true,
        },
        effect: {
          kind: 'spellGainsAbility',
          spell: { kind: 'triggerSubject' },
          ability: gained.value,
        },
      },
    ],
    rule: ability.rule,
  };
}
