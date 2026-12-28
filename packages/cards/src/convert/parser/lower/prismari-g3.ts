/**
 * Lowerings of group 3 of the Prismari deck (issue 87, D-660 and later): the instructions that exile cards (two piles, as many times as the player chooses, each player until a nonland
 * card, a card revealed until a nonland card) and the ones that follow them (the opponent's choice, the spells cast without paying their mana costs, the rest put into the hand, the
 * delayed copy of the exiled card). Each refers to "them", "those cards" or "the other cards" of the instruction before it, which the engine names `moved`; `ctx.lastEffectKind` says
 * which instruction that was, so a sentence is read only after the instruction that makes it true.
 */
import type { Effect, ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import type { Lowering } from './types';

const NOT_LAND = { notTypes: ['land' as const] };

/** The instructions whose cards "them" and "those cards" are: each leaves `moved` the cards it exiled. */
const EXILES_CARDS: readonly string[] = [
  'exilePiles',
  'exileTopAnyNumber',
  'exileTop',
  'exileUntilFound',
];

/** "Exile the top four cards of your library in a face-down pile, then ... in a face-up pile. An opponent chooses one of those piles. ..." */
const EXILE_PILES: Lowering<IrClause, Effects> = {
  head: 'exilePiles',
  id: 'lower.exile-piles',
  needs: ['effect:exilePiles'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    if (typeof count.value !== 'number' || count.value < 2) return failure(clause);
    const effect: Effect = { kind: 'exilePiles', count: count.value, chosenTo: 'graveyard' };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "You may cast a spell / up to two spells / any number of spells from among them / the other cards exiled this way / those cards without paying ...". */
const CAST_FROM_AMONG: Lowering<IrClause, Effects> = {
  head: 'castFromAmong',
  id: 'lower.cast-from-among',
  needs: ['effect:castFree', 'selector:moved', 'selector:exiledWithSource'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const other = arg(clause, 'other');
    const may = arg(clause, 'may');
    if (other?.kind !== 'flag' || may?.kind !== 'flag') return failure(clause);
    // The engine asks the controller which spells to cast and lets them stop, which is a "may": a cast with no "you may" would be a duty, and is not lowered.
    if (!may.value && !clause.optional) return failure(clause);
    // "The other cards exiled this way" are the cards the opponent did not choose; "them" and "those cards" are the cards an instruction exiled.
    const before = ctx.lastEffectKind;
    // Forger's Foundry (issue 121): "from among cards exiled with ~": the cards the permanent exiled, named by the permanent, not by an instruction before it.
    const linked = arg(clause, 'linked');
    const fromLinked = linked?.kind === 'flag' && linked.value;
    // Kefka, Dancing Mad (issue 97): "from among cards exiled this way" after an `exile`, any number of spells, each remembered.
    const remembered = arg(clause, 'remember');
    const remember = remembered?.kind === 'flag' && remembered.value;
    const anyFlag = arg(clause, 'any');
    if (remember && (before !== 'exile' || anyFlag?.kind !== 'flag' || !anyFlag.value)) {
      return failure(clause);
    }
    // Silent-Blade Oni, Extract Brain (CR 608.2g, 402.3): "from among those cards" after cards of a hand were named: the spell is cast from the hand it is in.
    const fromHand = !other.value && !fromLinked && !remember && before === 'handCards';
    if (
      !fromLinked &&
      !remember &&
      !fromHand &&
      (other.value
        ? before !== 'opponentChoosesCard'
        : // Summons of Saruman (CR 701.17a, 608.2g): "from among them" after the controller milled cards: the cards are in their graveyard.
          !(before === 'mill' && ctx.exiled === 'milled') &&
          (before === null || !EXILES_CARDS.includes(before)))
    ) {
      return failure(clause);
    }
    const any = arg(clause, 'any');
    let max: number | 'any' | undefined;
    if (any?.kind === 'flag' && any.value) {
      max = 'any';
    } else if (arg(clause, 'maxX') !== undefined) {
      // Wand of Wonder (CR 706.3a, 107.3c): the X of the row of the results table being lowered; with no table there is no X.
      const x = ctx.dieTableX;
      if (x === undefined || x === null) return failure(clause);
      x.used = true;
      max = x.value === 1 ? undefined : x.value;
    } else if (arg(clause, 'max') !== undefined) {
      const counted = amountArg(clause, 'max', ctx);
      // The engine casts one spell, up to a number of two or more, or any number of them.
      if (!counted.ok || typeof counted.value !== 'number' || counted.value < 2) {
        return failure(clause);
      }
      max = counted.value;
    }
    // Epic Experiment (issue 121): only the instants and sorceries, with a mana value no more than the X of the spell, are offered.
    const typed = arg(clause, 'instantOrSorcery');
    const limit = arg(clause, 'limitX');
    const filter: ObjectFilter | undefined =
      typed?.kind === 'flag' && typed.value
        ? {
            anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
            ...(limit?.kind === 'flag' && limit.value ? { manaValueAtMost: { kind: 'x' } } : {}),
          }
        : // Villainous Wealth (CR 608.2g, 202.3, 107.3a): spells of any type with a mana value no more than the X of the spell.
          limit?.kind === 'flag' && limit.value
          ? { manaValueAtMost: { kind: 'x' } }
          : undefined;
    // The X of the limit is the X of the spell: it needs {X} in the cost, which the card's mana cost shows (`validateCard`).
    if (typed?.kind !== 'flag' && filter?.manaValueAtMost !== undefined) ctx.usesX = true;
    // Fevered Suspicion (CR 608.2g): "those nonland cards" are the cards the exile before it moved that are not lands (the cards exiled before the one found are lands).
    const nonland = arg(clause, 'nonland');
    const onlyNonland = nonland?.kind === 'flag' && nonland.value;
    if (onlyNonland && before !== 'exileUntilFound') return failure(clause);
    const offered: ObjectFilter | undefined = onlyNonland
      ? { ...(filter ?? {}), ...NOT_LAND }
      : filter;
    // Rod of Absorption (CR 608.2g, 202.3, 107.3a): "with total mana value X or less": the X of the ability, which its cost shows.
    const totalX = arg(clause, 'totalX');
    const total = totalX?.kind === 'flag' && totalX.value;
    if (total && (!fromLinked || max !== 'any')) return failure(clause);
    if (total) {
      const blocked = missingFeatures(['ability:castFreeTotalManaValue']);
      if (blocked.length > 0) return failure(clause, blocked);
      ctx.usesX = true;
    }
    // Primeval Spawn (CR 608.2g, 202.3): "any number of spells with total mana value 10 or less from among them": a number, for the cards an instruction before it exiled.
    const totalNumber =
      arg(clause, 'totalN') === undefined ? undefined : amountArg(clause, 'totalN', ctx);
    if (
      totalNumber !== undefined &&
      (!totalNumber.ok || typeof totalNumber.value !== 'number' || max !== 'any' || fromLinked)
    ) {
      return failure(clause);
    }
    const effect: Effect = {
      kind: 'castFree',
      objects: fromLinked ? { kind: 'linkedExile' } : { kind: 'moved' },
      ...(total ? { totalManaValueAtMost: { kind: 'x' } as const } : {}),
      ...(totalNumber?.ok === true && typeof totalNumber.value === 'number'
        ? { totalManaValueAtMost: totalNumber.value }
        : {}),
      ...(max === undefined ? {} : { max }),
      ...(offered === undefined ? {} : { filter: offered }),
      ...(remember ? { remember: true as const } : {}),
      ...(fromHand ? { fromHand: true as const } : {}),
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "Put the rest into your hand": the cards of the instructions before it that were not cast, still in exile. */
const PUT_REST_INTO_HAND: Lowering<IrClause, Effects> = {
  head: 'putRestIntoHand',
  id: 'lower.put-rest-into-hand',
  needs: ['effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    // "The rest" are the cards left after spells were cast from among them.
    if (ctx.lastEffectKind !== 'castFree') return failure(clause);
    const effect: Effect = { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "Then put all cards exiled this way that weren't cast into your graveyard" (Epic Experiment): the cards left after spells were cast from among them. */
const PUT_REST_INTO_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'putRestIntoGraveyard',
  id: 'lower.put-rest-into-graveyard',
  needs: ['effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'castFree') return failure(clause);
    const effect: Effect = { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'graveyard' };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "Shuffle your library, then reveal cards from the top of it until you reveal a nonland card. Exile that card and put the rest on the bottom of your library in a random order." */
const SHUFFLE_REVEAL_UNTIL_EXILE: Lowering<IrClause, Effects> = {
  head: 'shuffleRevealUntilExile',
  id: 'lower.shuffle-reveal-until-exile',
  needs: ['effect:shuffle', 'effect:revealUntil'],
  lower(clause) {
    const effects: Effect[] = [
      { kind: 'shuffle', player: { kind: 'you' } },
      { kind: 'revealUntil', filter: NOT_LAND, put: 'exile' },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/** "As many times as you choose, you may exile the top card of your library." */
const EXILE_TOP_ANY_NUMBER: Lowering<IrClause, Effects> = {
  head: 'exileTopAnyNumber',
  id: 'lower.exile-top-any-number',
  needs: ['effect:exileTopAnyNumber'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'exileTopAnyNumber' }], rule: clause.rule };
  },
};

/** "Each player exiles cards from the top of their library until they exile a nonland card." */
const EXILE_UNTIL_NONLAND: Lowering<IrClause, Effects> = {
  head: 'exileUntilNonland',
  id: 'lower.exile-until-nonland',
  needs: ['effect:exileUntilFound'],
  lower(clause) {
    const opponents = arg(clause, 'opponents');
    const typed = arg(clause, 'instantOrSorcery');
    const shuffled = arg(clause, 'shuffleRest');
    const effect: Effect = {
      kind: 'exileUntilFound',
      players: {
        kind: opponents?.kind === 'flag' && opponents.value ? 'eachOpponent' : 'eachPlayer',
      },
      filter:
        typed?.kind === 'flag' && typed.value
          ? { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] }
          : NOT_LAND,
      // CR 701.24 (Wand of Wonder): "then shuffles the rest into their library".
      ...(shuffled?.kind === 'flag' && shuffled.value ? { shuffleRest: true as const } : {}),
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "X is two" (CR 706.3a, 107.3c): a row of a results table, read by `lowerDieTable` alone; anywhere else it says nothing the engine can do. */
const DIE_ROW_X: Lowering<IrClause, Effects> = {
  head: 'dieRowX',
  id: 'lower.die-row-x',
  needs: ['effect:rollDie'],
  lower(clause) {
    return failure(clause);
  },
};

/** "An opponent chooses a nonland card exiled this way": only after the cards were exiled. */
const OPPONENT_CHOOSES_NONLAND: Lowering<IrClause, Effects> = {
  head: 'opponentChoosesNonland',
  id: 'lower.opponent-chooses-nonland',
  needs: ['effect:opponentChoosesCard', 'selector:moved'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'exileUntilFound') return failure(clause);
    const effect: Effect = {
      kind: 'opponentChoosesCard',
      objects: { kind: 'moved' },
      filter: NOT_LAND,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "Whenever a creature you control deals combat damage to a player this turn, copy the exiled card. You may cast the copy without paying its mana cost." */
const DELAYED_COMBAT_DAMAGE_COPY_EXILED: Lowering<IrClause, Effects> = {
  head: 'delayedCombatDamageCopyExiled',
  id: 'lower.delayed-combat-damage-copy-exiled',
  needs: ['effect:delayedCombatDamageTurn', 'effect:copyCardAndCast', 'selector:moved'],
  lower(clause, ctx) {
    // "The exiled card" is the card an earlier sentence of the text exiled (an exile of a target the text chose, read as it is in exile).
    if (ctx.exiledRef === null) return failure(clause);
    const effect: Effect = {
      kind: 'delayedCombatDamageTurn',
      filter: { types: ['creature'], controller: 'you' },
      effect: { kind: 'copyCardAndCast', objects: { kind: 'moved' } },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const PRISMARI_G3_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_PILES,
  CAST_FROM_AMONG,
  PUT_REST_INTO_HAND,
  PUT_REST_INTO_GRAVEYARD,
  SHUFFLE_REVEAL_UNTIL_EXILE,
  EXILE_TOP_ANY_NUMBER,
  EXILE_UNTIL_NONLAND,
  DIE_ROW_X,
  OPPONENT_CHOOSES_NONLAND,
  DELAYED_COMBAT_DAMAGE_COPY_EXILED,
];
