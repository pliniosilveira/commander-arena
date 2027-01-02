/**
 * Conditions to the engine's `Condition` (CR 614.12: the game as a permanent enters). The engine
 * counts permanents the condition's controller controls and opponents still in the game, and
 * combines conditions with `and`, `or` and `not`; anything else the IR can say is reported with
 * the `condition:` feature it would need.
 */
import { CARD_TYPES, type CardType, type Color, type Condition } from '@commander-arena/engine';
import type { IrCondition, IrNoun } from '../ir/types';
import { lowerAmount } from './amounts';
import { withoutZone } from './attachments';
import { type FeatureRef, missingFeatures } from './features';
import { colorLetter, lowerFilter, playerSelectorOf } from './nouns';
import { type LowerContext, type LowerFailure, type LowerResult, newContext } from './types';

function failure(c: IrCondition, needs: readonly FeatureRef[]): LowerFailure {
  return { ok: false, needs, at: c.span, rule: c.rule };
}

/** The attachment a word of "enchanted creature is ..." and "equipped creature is ..." says the source is: an Aura enchants and an Equipment equips (CR 303.4a, 301.5a). */
const HOST_KIND = { enchanted: 'Aura', equipped: 'Equipment' } as const;

/**
 * Lowers one condition, naming the missing engine feature when the engine cannot run it.
 * `itIsSelf` says that "it" in the text is the object the ability belongs to (the subject of the
 * trigger, the permanent that enters): only then is "it was kicked" the engine's `kicked`, which
 * reads the source (CR 702.33d); about any other object it is not lowered. `ctx` is the context of the text the
 * condition is in (stage P28: an amount in a condition names objects and players through it); a condition of a
 * replacement has none and reads its amounts in a context of an ability of the permanent.
 */
export function lowerCondition(
  c: IrCondition,
  itIsSelf = false,
  ctx?: LowerContext,
): LowerResult<Condition> {
  const { test } = c;
  const ok = (value: Condition): LowerResult<Condition> => ({ ok: true, value, rule: c.rule });
  switch (test.kind) {
    case 'control': {
      const blocked = missingFeatures(['condition:controlsAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      let noun = test.noun;
      let named: string | undefined;
      // "Creatures named ~" (Biovisionary, CR 201.2): the name is the card's own. The tilde is the card's whole name only when the card has no shorter name for it.
      if (noun.filter.namedSelf === true) {
        if (ctx === undefined || ctx.selfName === '' || ctx.selfName !== ctx.cardName) {
          return failure(c, []);
        }
        const { namedSelf: _named, ...rest } = noun.filter;
        noun = { ...noun, filter: rest };
        named = ctx.selfName;
      }
      const lowered = lowerFilter(noun);
      if (!lowered.ok) return lowered;
      const filter =
        named === undefined ? lowered : { ...lowered, value: { ...lowered.value, named } };
      const count =
        test.atLeast === undefined ? 1 : test.atLeast.kind === 'number' ? test.atLeast.value : 0;
      if (count < 1) return failure(c, []);
      return ok({ kind: 'controlsAtLeast', filter: filter.value, count });
    }
    case 'thisPowerParity': {
      // CR 107.1 (Kianne, Corrupted Memory): the engine's `thisPowerParity`, the power of the permanent the ability belongs to.
      const blocked = missingFeatures(['condition:thisPowerParity']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'thisPowerParity', parity: test.parity });
    }
    case 'opponentsAtLeast': {
      const blocked = missingFeatures(['condition:opponentsAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.atLeast.kind !== 'number' || test.atLeast.value < 1) return failure(c, []);
      return ok({ kind: 'opponentsAtLeast', count: test.atLeast.value });
    }
    case 'playersLostAtLeast': {
      // CR 104.3 (Hot Pursuit): the engine's `playersLostAtLeast`, the players who have lost the game, whoever they are.
      const blocked = missingFeatures(['condition:playersLostAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.atLeast.kind !== 'number' || test.atLeast.value < 1) return failure(c, []);
      return ok({ kind: 'playersLostAtLeast', count: test.atLeast.value });
    }
    case 'opponentPoisonAtLeast': {
      const blocked = missingFeatures(['condition:opponentPoisonAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.atLeast.kind !== 'number' || test.atLeast.value < 1) return failure(c, []);
      return ok({ kind: 'opponentPoisonAtLeast', count: test.atLeast.value });
    }
    case 'opponentCardsInHand': {
      // CR 402.1, 102.2 (Guul Draz Specter): some opponent's hand, each counted on its own.
      const blocked = missingFeatures(['condition:opponentCardsInHand']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({
        kind: 'opponentCardsInHand',
        compare: { cmp: test.compare.cmp, value: test.compare.value },
      });
    }
    case 'and':
    case 'or': {
      const blocked = missingFeatures([`condition:${test.kind}`]);
      if (blocked.length > 0) return failure(c, blocked);
      const terms: Condition[] = [];
      for (const term of test.terms) {
        const lowered = lowerCondition(term, itIsSelf, ctx);
        if (!lowered.ok) return lowered;
        terms.push(lowered.value);
      }
      return ok({ kind: test.kind, terms });
    }
    case 'not': {
      const blocked = missingFeatures(['condition:not']);
      if (blocked.length > 0) return failure(c, blocked);
      const term = lowerCondition(test.term, itIsSelf, ctx);
      return term.ok ? ok({ kind: 'not', term: term.value }) : term;
    }
    case 'kicked': {
      const blocked = missingFeatures(['condition:kicked']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.who === 'it' && !itIsSelf) return failure(c, []);
      // CR 702.33f: "kicked with its {G} kicker" (`validateCard` checks the face's "Kicker [A] and/or [B]" has that cost).
      if (test.withKicker !== undefined) {
        const withKicker = test.withKicker as Extract<Condition, { kind: 'kicked' }>['withKicker'];
        return ok({ kind: 'kicked', ...(withKicker === undefined ? {} : { withKicker }) });
      }
      return ok({ kind: 'kicked' });
    }
    case 'foretold': {
      // CR 702.143a: the engine reads it from the spell; the lowering of a spell's sentence only (`validateCard` checks the face lists a foretell cost).
      const blocked = missingFeatures(['condition:foretold']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.owner !== 'spell') return failure(c, []);
      return ok({ kind: 'foretold' });
    }
    case 'altCostPaid': {
      // CR 118.9, 608.2c (Baleful Mastery): the engine reads the alternative cost from the spell; the lowering of a spell's sentence only (`validateCard` checks the face lists a `payMana` cost).
      const blocked = missingFeatures(['condition:castForAlternative']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.owner !== 'spell') return failure(c, []);
      return ok({ kind: 'castForAlternative', alternative: 'payMana' });
    }
    case 'madnessCostPaid': {
      // CR 702.35a, 608.2c: the engine reads the alternative cost from the spell, or from the permanent that came from it; "its" is the source only in an ability about the source itself
      // (Grave Scrabbler), and "~'s" is a spell's own (Avacyn's Judgment) (`validateCard` checks the face lists a madness cost).
      const blocked = missingFeatures(['condition:castForAlternative']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.who === 'it' ? !itIsSelf : ctx?.owner !== 'spell') return failure(c, []);
      return ok({ kind: 'castForAlternative', alternative: 'madness' });
    }
    case 'prowlCostPaid': {
      // CR 702.76a, 608.2c: the engine reads the alternative cost from the spell, or from the permanent that came from it; "its" is the source only in an ability about the source itself, and
      // "~'s" is a spell's own (`validateCard` checks the face lists a prowl cost).
      const blocked = missingFeatures(['condition:castForAlternative']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.who === 'it' ? !itIsSelf : ctx?.owner !== 'spell') return failure(c, []);
      return ok({ kind: 'castForAlternative', alternative: 'prowl' });
    }
    case 'xAtLeast': {
      // CR 107.3a, 608.2c (issue 233): the X announced for the spell; only a spell with an {X} in its cost has one (`validateCard` checks it).
      const blocked = missingFeatures(['condition:xAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      // CR 107.3m (D2 group, Kinetic Ooze): in the enters trigger of the permanent itself the X is the one of the spell it came from (`validateCard` checks the cost has an {X}).
      if (ctx?.entersX === true) return ok({ kind: 'xAtLeast', value: test.atLeast });
      if (ctx?.owner !== 'spell') return failure(c, []);
      ctx.usesX = true;
      return ok({ kind: 'xAtLeast', value: test.atLeast });
    }
    case 'xExactly': {
      // CR 107.3a, 608.2c (Multiple Choice): the X announced for the spell is this number: at least it and not at least the next number.
      const blocked = missingFeatures(['condition:xAtLeast', 'condition:and', 'condition:not']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.owner !== 'spell') return failure(c, []);
      ctx.usesX = true;
      return ok({
        kind: 'and',
        terms: [
          { kind: 'xAtLeast', value: test.value },
          { kind: 'not', term: { kind: 'xAtLeast', value: test.value + 1 } },
        ],
      });
    }
    case 'castInOwnMainPhase': {
      // CR 601.2, 505.1 (issue 244): the engine reads it from the spell; the lowering of a spell's sentence only.
      const blocked = missingFeatures(['condition:castInOwnMainPhase']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.owner !== 'spell') return failure(c, []);
      return ok({ kind: 'castInOwnMainPhase' });
    }
    case 'additionalCostPaid': {
      // CR 118.8, 701.68a: the engine reads it from the spell; the lowering of a spell's sentence only (`validateCard` checks the face has the optional cost).
      const blocked = missingFeatures(['condition:additionalCostPaid']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.owner !== 'spell') return failure(c, []);
      return ok({ kind: 'additionalCostPaid' });
    }
    case 'revealedOrControlledAsCast': {
      // CR 118.8, 601.2b, 603.4 (Orator of Ojutai): `validateCard` checks the face has the optional reveal of the same kind.
      const blocked = missingFeatures(['condition:revealedOrControlledAsCast']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'revealedOrControlledAsCast', filter: { subtypes: [test.subtype] } });
    }
    case 'manaColorSpent': {
      // CR 601.2h, 400.7d (Patagia Viper): the engine reads it from the spell the source is or the permanent it became (or its last-known information), so "it" is the source
      // only when the ability is about the source itself.
      const blocked = missingFeatures(['condition:manaColorSpent']);
      if (blocked.length > 0) return failure(c, blocked);
      if (!itIsSelf) return failure(c, []);
      return ok({ kind: 'manaColorSpent', color: test.color });
    }
    case 'escaped': {
      // CR 702.138b: the engine reads it from the permanent the ability belongs to (or its last-known
      // information), so "it" is the source only when the ability is about the source itself.
      const blocked = missingFeatures(['condition:escaped']);
      if (blocked.length > 0) return failure(c, blocked);
      if (!itIsSelf) return failure(c, []);
      return ok({ kind: 'escaped' });
    }
    case 'controlCommander': {
      // CR 903.3d: the engine reads it for the player the ability or the spell belongs to; "your commander" (stage P29,
      // D-133) is a commander that player owns.
      const blocked = missingFeatures(['condition:controlCommander']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok(
        test.yours === true
          ? { kind: 'controlCommander', yours: true }
          : { kind: 'controlCommander' },
      );
    }
    case 'lifeTotal': {
      // CR 119.1, 903.7 (stage P29, D-133): the life total of the controller, or its difference from the starting one.
      const blocked = missingFeatures(['condition:lifeTotal']);
      if (blocked.length > 0) return failure(c, blocked);
      const { cmp, value } = test.compare;
      return ok({
        kind: 'lifeTotal',
        compare: { cmp, value },
        ...(test.player === undefined ? {} : { player: test.player }),
        ...(test.aboveStarting === true ? { aboveStarting: true as const } : {}),
      });
    }
    case 'lifeBelowHalfStarting': {
      // CR 119.1, 903.7: some opponent's (or the controller's) life total is below half the starting life total.
      const blocked = missingFeatures(['condition:lifeBelowHalfStarting']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'lifeBelowHalfStarting',
            ...(test.player === undefined ? {} : { player: test.player }),
            ...(test.orEqual === true ? { orEqual: true as const } : {}),
          });
    }
    case 'lifeGainedThisTurn': {
      // CR 119.3, 603.4 (D-252): the life the controller gained this turn, from the turn log.
      const blocked = missingFeatures(['condition:lifeGainedThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'lifeGainedThisTurn', atLeast: test.atLeast });
    }
    case 'castFromGraveyardThisTurn': {
      // Issue 159 (CR 601.2a, 602.2): the turn log of the controller of the condition.
      const blocked = missingFeatures(['condition:castFromGraveyardThisTurn']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'castFromGraveyardThisTurn' });
    }
    case 'lifeGainedAndLostThisTurn': {
      const blocked = missingFeatures(['condition:lifeGainedAndLostThisTurn']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'lifeGainedAndLostThisTurn' });
    }
    case 'youLostLifeThisTurn': {
      // CR 119.3, 603.4: the life the controller lost this turn, or (`orGained`) gained or lost, from the seat's counters and the turn log.
      const blocked = missingFeatures(['condition:youLostLifeThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'youLostLifeThisTurn',
            atLeast: test.atLeast,
            ...(test.orGained === true ? { orGained: true as const } : {}),
          });
    }
    case 'aPlayerLostLifeThisTurn': {
      // CR 119.3, 603.4: the life lost this turn by any player, from the seats' counters.
      const blocked = missingFeatures(['condition:aPlayerLostLifeThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'aPlayerLostLifeThisTurn',
            atLeast: test.atLeast,
            ...(test.opponent === true ? { opponent: true as const } : {}),
          });
    }
    case 'aPlayerDiscardedThisTurn': {
      // CR 701.9, 603.4: a card discarded this turn by any player, or by an opponent, from the turn log.
      const blocked = missingFeatures(['condition:aPlayerDiscardedThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'aPlayerDiscardedThisTurn',
            ...(test.opponent === true ? { opponent: true as const } : {}),
          });
    }
    case 'spellsCastThisTurn': {
      // CR 602.5b, 601.2i (D-318): the spells the controller has cast this turn, read as the ability is activated.
      const blocked = missingFeatures(['condition:spellsCastThisTurn']);
      // Veil of Summer (CR 105.2): the colors named, as the engine writes them.
      const letters = (test.ofColors ?? []).map((w) => colorLetter(w));
      if (letters.some((l) => l === undefined)) return failure(c, []);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'spellsCastThisTurn',
            atLeast: test.atLeast,
            ...(test.ofTypes === undefined ? {} : { ofTypes: test.ofTypes as CardType[] }),
            ...(test.notOfTypes === undefined ? {} : { notOfTypes: test.notOfTypes as CardType[] }),
            ...(test.opponent === true ? { opponent: true as const } : {}),
            ...(test.ofColors === undefined
              ? {}
              : { ofColors: letters.filter((l): l is Color => l !== undefined) }),
            ...(test.otherThanThis === true ? { otherThanThis: true as const } : {}),
            ...(test.fromHand === true ? { fromHand: true as const } : {}),
          });
    }
    case 'cardsCycledThisTurn': {
      // CR 702.29a, 702.29c (Spellpyre Phoenix): the cards the controller cycled this turn, read as the ability triggers and resolves.
      const blocked = missingFeatures(['condition:cardsCycledThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'cardsCycledThisTurn', atLeast: test.atLeast });
    }
    case 'spellsCastLastTurn': {
      // CR 601.2i (issue 345): the spells each player cast in the turn before this one, read as the ability triggers and resolves.
      const blocked = missingFeatures(['condition:spellsCastLastTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'spellsCastLastTurn',
            mode: test.mode,
            ...(test.atLeast === undefined ? {} : { atLeast: test.atLeast }),
          });
    }
    case 'attackedWithCreaturesThisTurn': {
      // CR 508.1 (issue 279): the different creatures the controller declared as attackers this turn, from the turn log.
      const blocked = missingFeatures(['condition:attackedWithCreaturesThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'attackedWithCreaturesThisTurn', atLeast: test.atLeast });
    }
    case 'thisAndOthersAttackedThisCombat': {
      // CR 508.1 (Kytheon): the source and `others` more creatures among the attackers of the combat that is happening.
      const blocked = missingFeatures(['condition:thisAndOthersAttackedThisCombat']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'thisAndOthersAttackedThisCombat', others: test.others });
    }
    case 'thisDealtDamageThisTurn': {
      // CR 120.3 (Chandra, Fire of Kaladesh): the damage the source itself has dealt this turn, from the turn log.
      const blocked = missingFeatures(['condition:thisDealtDamageThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'thisDealtDamageThisTurn', atLeast: test.atLeast });
    }
    case 'yourNoncombatDamageThisTurn': {
      // CR 120.2b (Temple of Power): read from the turn log for the controller of the ability.
      const blocked = missingFeatures(['condition:yourNoncombatDamageThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'yourNoncombatDamageThisTurn', color: test.color, atLeast: test.atLeast });
    }
    case 'thisDealtCombatDamageToPlayerThisTurn': {
      // CR 510.2, 603.10a (Wave of Rats): the permanent the ability belongs to; "it" is that permanent only when every event of the trigger is about it, as its own "dies".
      const blocked = missingFeatures(['condition:thisDealtCombatDamageToPlayerThisTurn']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.itWritten === true && !itIsSelf) return failure(c, []);
      return ok({ kind: 'thisDealtCombatDamageToPlayerThisTurn' });
    }
    case 'thisAttackedThisTurn': {
      // CR 508.1 (Agent Frank Horrigan): the source itself was declared as an attacker this turn, from the turn log.
      const blocked = missingFeatures(['condition:thisAttackedThisTurn']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'thisAttackedThisTurn' });
    }
    case 'thisInCombat': {
      // CR 506.4 (Tromokratis): the source itself attacking or blocking, read from the combat in progress.
      const blocked = missingFeatures(['condition:thisInCombat']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'thisInCombat' });
    }
    case 'coinFlipWon':
    case 'coinFlipLost': {
      // CR 705.2: whether the controller won the coin the text flipped before this condition; one with no flip before it in the text is not one of the text.
      const blocked = missingFeatures(['condition:coinFlipWon', 'condition:not']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.flipped !== true) return failure(c, []);
      // "If they lose the flip" is the other player's flip; "you" is the controller's: the words must fit the flip before them.
      if ((test.they === true) !== (ctx.flippedByOther === true)) return failure(c, []);
      return test.kind === 'coinFlipWon'
        ? ok({ kind: 'coinFlipWon' })
        : ok({ kind: 'not', term: { kind: 'coinFlipWon' } });
    }
    case 'coinFlipsWonAtLeast': {
      // CR 705.2 (Yusri): the coins the text flipped before this condition that the controller won, against a number.
      const blocked = missingFeatures(['condition:coinFlipsWonAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.coinTallied !== true) return failure(c, []);
      return ok({ kind: 'coinFlipsWonAtLeast', count: test.count });
    }
    case 'coinFlipsAllWon': {
      // CR 705.2 (Squee's Revenge): every coin the text flipped before this condition was won.
      const blocked = missingFeatures(['condition:coinFlipsAllWon']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.coinTallied !== true) return failure(c, []);
      return ok({ kind: 'coinFlipsAllWon' });
    }
    case 'clashWon': {
      // CR 701.30d: who won the clash the text made before this condition; a condition with no clash before it in the text is not one of the text.
      const blocked = missingFeatures(['condition:clashWon']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.clashed !== true) return failure(c, []);
      return ok({ kind: 'clashWon' });
    }
    case 'dieResult': {
      // CR 706.2, 706.3a (D-271): the result of the die the text rolled before this condition, read by a `conditional`. A condition with no roll before it
      // in the text, or a number the die cannot show (the condition would never, or always, hold), is not a condition of the text.
      const blocked = missingFeatures(['condition:dieResult']);
      if (blocked.length > 0) return failure(c, blocked);
      const sides = ctx?.dieSides ?? null;
      if (sides === null || test.compare.value < 1 || test.compare.value > sides) {
        return failure(c, []);
      }
      return ok({
        kind: 'dieResult',
        compare: { cmp: test.compare.cmp, value: test.compare.value },
      });
    }
    case 'dieResultAbove': {
      // CR 706.2, 706.3b (Sword of Hours): "the result is greater than the damage dealt": the die the text rolled before this condition against the amount `than` (the damage of the
      // trigger's event, which `validateCard` checks the trigger carries). No roll before it in the text, no condition.
      const blocked = missingFeatures(['condition:dieResultAbove']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.dieSides === null || ctx?.dieSides === undefined) return failure(c, []);
      const than = lowerAmount(test.than, ctx, c.rule);
      if (!than.ok) return than;
      return ok({ kind: 'dieResultAbove', than: than.value });
    }
    case 'ownsAndControlsNamed': {
      // CR 701.42a, 603.4 (D-278): "if you both own and control ~ and a creature named X" is read only as the intervening "if" of a triggered ability, and
      // leaves the name for the "exile them, then meld them" that follows (which is the only instruction it is read with).
      const blocked = missingFeatures(['condition:ownsAndControlsNamed']);
      if (blocked.length > 0) return failure(c, blocked);
      if (
        ctx?.interveningCondition !== true ||
        !(CARD_TYPES as readonly string[]).includes(test.type)
      ) {
        return failure(c, []);
      }
      ctx.meldPartner = test.name;
      return ok({ kind: 'ownsAndControlsNamed', name: test.name, type: test.type as CardType });
    }
    case 'controlsNamed': {
      // CR 201.2, 109.4 (Galactus): "you control a creature named X" is the engine's `controlsAtLeast` of one permanent of the type with that name. A "~" in the name is the
      // card's own short name; without one the name cannot be written back.
      const blocked = missingFeatures(['condition:controlsAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (!(CARD_TYPES as readonly string[]).includes(test.type)) return failure(c, []);
      let name = test.name;
      if (name.includes('~')) {
        if (ctx === undefined || ctx.selfName === '') return failure(c, []);
        name = name.split('~').join(ctx.selfName);
      }
      return ok({
        kind: 'controlsAtLeast',
        filter: { types: [test.type as CardType], controller: 'you', named: name },
        count: 1,
      });
    }
    case 'differentManaValuesExiledWithSelf': {
      // CR 202.3, 607.2a (Azor's Gateway): "cards with five or more different mana values are exiled with ~": the distinct mana values of the cards the permanent exiled with its linked
      // ability, read as the ability resolves.
      const blocked = missingFeatures([
        'condition:amountIs',
        'amount:differentManaValuesAmong',
        'selector:exiledWithSource',
      ]);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({
        kind: 'amountIs',
        amount: {
          kind: 'differentManaValuesAmong',
          filter: { zone: 'exile', exiledWithSource: true },
        },
        compare: { cmp: 'atLeast', value: test.atLeast },
      });
    }
    case 'cardsExiledWithSelf': {
      // CR 603.4, 607.2a (Valakut Exploration): "if there are cards exiled with ~" is the intervening "if" of a triggered ability: at least one card the permanent exiled with its
      // linked ability is still in exile, read as the ability triggers and again as it resolves. The cards it leaves for "put them into their owner's graveyard" to name.
      const blocked = missingFeatures([
        'condition:amountIs',
        'amount:countOf',
        'selector:exiledWithSource',
      ]);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.anyUse !== true && ctx?.interveningCondition !== true) return failure(c, []);
      // "... if there are cards exiled with it" (Evercoat Ursine): "it" is the source only when the trigger is about `~` itself ("Whenever ~ ...", "When ~ ...").
      if (test.viaIt === true && !/^(?:whenever|when) ~ /iu.test(ctx?.text ?? ''))
        return failure(c, []);
      if (ctx !== undefined && test.anyUse !== true) ctx.exiledWithCondition = true;
      return ok({
        kind: 'amountIs',
        amount: { kind: 'countOf', filter: { zone: 'exile', exiledWithSource: true } },
        compare: { cmp: 'atLeast', value: test.atLeast ?? 1 },
      });
    }
    case 'thisInYourGraveyard': {
      // CR 113.6b, 603.4 (D-271): "if ~ is in your graveyard" is read only as the intervening "if" of a triggered ability (the lowering of the trigger then
      // requires that the ability works from the graveyard); anywhere else it is a test the engine does not run for that shape.
      const blocked = missingFeatures(['condition:thisInYourGraveyard']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'thisInYourGraveyard' });
    }
    case 'thisSuspended': {
      // CR 702.62b, 603.4 (Nihilith): "if this card is suspended" is read only as the intervening "if" of a triggered ability (the lowering of the trigger then makes it an ability that works
      // from exile); anywhere else it is a test the engine does not run for that shape.
      const blocked = missingFeatures(['condition:thisSuspended']);
      if (blocked.length > 0) return failure(c, blocked);
      // Greater Gargadon (CR 602.5b): or the "activate only if" of an activated ability, read with no context of a trigger (the lowering of the ability then makes it work from exile).
      if (ctx !== undefined && ctx.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'thisSuspended' });
    }
    case 'thisExiled': {
      // CR 113.6b, 603.4 (Cosima): "if ~ is exiled" is read only as the intervening "if" of a triggered ability (the lowering of the trigger then makes it an ability that works
      // from exile); anywhere else it is a test the engine does not run for that shape.
      const blocked = missingFeatures(['condition:thisExiled']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      // All Hallow's Eve: "exiled with a scream counter on it" is being exiled and having one.
      if (test.counter !== undefined) {
        return ok({
          kind: 'and',
          terms: [
            { kind: 'thisExiled' },
            {
              kind: 'amountIs',
              amount: { kind: 'countersOn', of: { kind: 'this' }, counter: test.counter },
              compare: { cmp: 'atLeast', value: 1 },
            },
          ],
        });
      }
      return ok({ kind: 'thisExiled' });
    }
    case 'thisInCommandOrBattlefield': {
      // CR 113.6b, 603.4 (Eminence): only the intervening "if" of a triggered ability, which the lowering of the trigger then makes work from the command zone too.
      const blocked = missingFeatures(['condition:thisInCommandOrBattlefield']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'thisInCommandOrBattlefield' });
    }
    case 'thisInCommandZone': {
      // CR 113.6b, 603.4: only the intervening "if" of a triggered ability, which the lowering of the trigger then makes work from the command zone.
      const blocked = missingFeatures(['condition:thisInCommandZone']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'thisInCommandZone' });
    }
    case 'thisOnBattlefield': {
      // CR 603.4, 400.7 (issue 89, Animate Dead): "if it's on the battlefield" is read only as the intervening "if" of a trigger about the source itself, where "it" is the source.
      const blocked = missingFeatures(['condition:thisOnBattlefield']);
      if (blocked.length > 0) return failure(c, blocked);
      if (!itIsSelf || ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'thisOnBattlefield' });
    }
    case 'itEnteredUnderYourControl':
      return failure(c, []);
    case 'movedEnteredUnderYourControl':
      // CR 603.7, 110.2a (Phelia): the card the delayed return just put back is under your control.
      return ok({ kind: 'objectMatches', of: { kind: 'moved' }, filter: { controller: 'you' } });
    case 'itHadNoCounters': {
      // Unstoppable Slasher (CR 603.10a, 122.1): "if it had no counters on it", the intervening "if" of a trigger about the source, whose "it" is the source.
      const blocked = missingFeatures(['condition:sourceHasAnyCounter', 'condition:not']);
      if (blocked.length > 0) return failure(c, blocked);
      if (!itIsSelf || ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'not', term: { kind: 'sourceHasAnyCounter' } });
    }
    case 'selfOnBattlefield': {
      // CR 400.7, 608.2c (Frenetic Sliver): "if ~ is on the battlefield" as a leading condition of an effect, read as the ability resolves.
      const blocked = missingFeatures(['condition:thisOnBattlefield']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition === true) return failure(c, []);
      return ok({ kind: 'thisOnBattlefield' });
    }
    case 'subjectControllerHasMore': {
      // CR 603.4, 109.4 (stage P68, D-229): "that player", the controller of the permanent the trigger is about, has more lands than the controller.
      // "That player" of a trigger about a player (the active player of an opponent's end step, CR 102.1, 603.2b) is that player, not the controller of a
      // permanent: the engine's `triggerPlayerHasMore`. When "that player" is the controller of the ability itself it compares a player with
      // themselves, which is no condition of the text.
      const about = ctx?.thatPlayer?.selector.kind;
      if (about === 'you') return failure(c, []);
      const kind = about === 'triggerPlayer' ? 'triggerPlayerHasMore' : 'subjectControllerHasMore';
      const blocked = missingFeatures([`condition:${kind}`]);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind, stat: test.stat });
    }
    case 'thatPlayerHasMost': {
      // Battle Angels of Tyr (CR 608.2c): "that player" is the player of the event (dealt combat damage); only as the condition of an instruction.
      if (ctx?.thatPlayer?.selector.kind !== 'triggerPlayer' || ctx.interveningCondition === true) {
        return failure(c, []);
      }
      const blocked = missingFeatures(['condition:triggerPlayerHasMost']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'triggerPlayerHasMost', stat: test.stat });
    }
    case 'thatPlayerControlsAtLeast': {
      // CR 603.4, 109.4 (Turf War): "that player controls one or more lands with contested counters on them", the player the event of the trigger is about (a player dealt combat
      // damage); the engine's `triggerPlayerControlsAtLeast`. "Those lands" of the effect after it are the same permanents (`ctx.thoseControlled`).
      if (ctx?.thatPlayer?.selector.kind !== 'triggerPlayer') return failure(c, []);
      const blocked = missingFeatures(['condition:triggerPlayerControlsAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      const filter = lowerFilter(test.of);
      if (!filter.ok) return filter;
      if (ctx !== undefined) {
        ctx.thoseControlled = { ...filter.value, zone: 'battlefield', controller: 'triggerPlayer' };
      }
      return ok({ kind: 'triggerPlayerControlsAtLeast', filter: filter.value, count: test.count });
    }
    case 'defendingPlayerControlsAtLeast': {
      // CR 508.5, 509.1b (Bouncing Beebles): the player the permanent attacks controls at least `count` permanents of the kind; the engine's `defendingPlayerControlsAtLeast`.
      const blocked = missingFeatures(['condition:defendingPlayerControlsAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      const filter = lowerFilter(test.of);
      if (!filter.ok) return filter;
      return ok({
        kind: 'defendingPlayerControlsAtLeast',
        filter: filter.value,
        count: test.count,
      });
    }
    case 'defendingPlayerControlsMostCreatures': {
      const blocked = missingFeatures(['condition:defendingPlayerControlsMostCreatures']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'defendingPlayerControlsMostCreatures' });
    }
    case 'defendingPlayerHasMore': {
      // CR 508.5, 603.4 (Aerial Surveyor): the intervening "if" of the attack trigger of the creature itself, whose defending player is the one it attacks.
      if (!ctx?.selfAttackTrigger || ctx.interveningCondition !== true) return failure(c, []);
      const blocked = missingFeatures(['condition:defendingPlayerHasMore']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'defendingPlayerHasMore', stat: test.stat });
    }
    case 'damagedDealtExcessThisTurn': {
      // CR 120.10, 603.4 (Overclocked Electromancer): the intervening "if" of a trigger about combat damage to a creature, of that creature.
      if (ctx?.combatDamageToCreatureTrigger !== true || ctx.interveningCondition !== true) {
        return failure(c, []);
      }
      const blocked = missingFeatures(['condition:damagedDealtExcessThisTurn']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'damagedDealtExcessThisTurn' });
    }
    case 'thatPlayersTurn': {
      // CR 603.4, 500.1 (Tataru Taru): "it isn't that player's turn", the player the trigger is about; read as the intervening "if" of a trigger about a player.
      // Vision (CR 601.2i): the player of "whenever a player casts a spell" is the spell's controller, which the engine also gives as the trigger player of a cast event.
      const aboutTriggerPlayer =
        ctx?.thatPlayer?.selector.kind === 'triggerPlayer' || ctx?.castTrigger === true;
      if (!aboutTriggerPlayer || ctx?.interveningCondition !== true) {
        return failure(c, []);
      }
      const blocked = missingFeatures(['condition:triggerPlayerTurn', 'condition:not']);
      if (blocked.length > 0) return failure(c, blocked);
      const turn: Condition = { kind: 'triggerPlayerTurn' };
      return ok(test.negated ? { kind: 'not', term: turn } : turn);
    }
    case 'thatPlayerAttackedYouLastTurn': {
      // CR 508.6, 603.4 (O-Kagachi): "that player attacked you during their last turn", the player the trigger is about; read as the intervening "if" of a trigger about a player.
      if (ctx?.thatPlayer?.selector.kind !== 'triggerPlayer' || ctx.interveningCondition !== true) {
        return failure(c, []);
      }
      const blocked = missingFeatures(['condition:triggerPlayerAttackedYouLastTurn']);
      if (blocked.length > 0) return failure(c, blocked);
      const attacked: Condition = { kind: 'triggerPlayerAttackedYouLastTurn' };
      return ok(test.negated ? { kind: 'not', term: attacked } : attacked);
    }
    case 'controlsThat': {
      // CR 603.10a, 608.2h (Auntie Ool, Cursewretch): "draw a card if you control that creature": the permanent the trigger is about, under the control it has or had as it left. "It" of
      // a trigger about the source is the source, which is the subject of its event too.
      const blocked = missingFeatures(['condition:subjectControlledByYou']);
      if (blocked.length > 0) return failure(c, blocked);
      const aboutTrigger =
        test.who.det === 'triggerSubject' || (test.who.ref === 'self' && itIsSelf);
      // Dreamdew Entrancer (CR 608.2c, 608.2h): "tap up to one target creature and put three stun counters on it. If you control that creature, draw two cards.": the target an
      // earlier instruction named, under the control it has now (or had as it left): the engine's `objectMatches` of the target with the controller "you".
      const targetId = test.who.ref ?? '';
      if (
        !aboutTrigger &&
        /^t\d+$/u.test(targetId) &&
        (ctx?.targets ?? []).some((t) => t.id === targetId)
      ) {
        const held: Condition = {
          kind: 'objectMatches',
          of: { kind: 'target', id: targetId },
          filter: { controller: 'you' },
        };
        return ok(test.negated === true ? { kind: 'not', term: held } : held);
      }
      if (!aboutTrigger) return failure(c, []);
      const held: Condition = { kind: 'subjectControlledByYou' };
      return ok(test.negated === true ? { kind: 'not', term: held } : held);
    }
    case 'subjectStat': {
      // CR 603.10a, 113.7a, 208.1 (Massacre Girl, Known Killer): "if its toughness was less than 1" is the intervening "if" of a trigger about a permanent, read from the permanent as it
      // last was.
      const blocked = missingFeatures(['condition:subjectStat']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) {
        // "Double the number of +1/+1 counters on ~ if its power is 16 or less" (Lily Bowen, CR 608.2c, 208.1): a test at the end of a sentence whose instructions name nothing but `~`
        // (`itIsSelf`, set by the sentence lowering): "its" is the permanent itself, and its stat is read as the instruction comes up (the engine's `thisMatches`).
        // Tribute to the World Tree (CR 603.10a, 608.2c, 208.1): "draw a card if its power is 3 or greater" in a trigger whose every event is a permanent entering, the instructions of the
        // sentence naming no object (`sentenceNamesNoObject`): "its" can only be the permanent that entered, whose stat is read as the instruction comes up (as it is, or as it last was once it has left). The engine's `subjectStat` in a conditional
        // effect of a trigger about a permanent.
        if (!itIsSelf && ctx?.entersTrigger === true && ctx.sentenceNamesNoObject) {
          return ok({
            kind: 'subjectStat',
            stat: test.stat,
            compare: { cmp: test.compare.cmp, value: test.compare.value },
          });
        }
        if (!itIsSelf) return failure(c, []);
        const thisBlocked = missingFeatures(['condition:thisMatches']);
        if (thisBlocked.length > 0) return failure(c, thisBlocked);
        return ok({
          kind: 'thisMatches',
          filter: { [test.stat]: { cmp: test.compare.cmp, value: test.compare.value } },
        });
      }
      return ok({
        kind: 'subjectStat',
        stat: test.stat,
        compare: { cmp: test.compare.cmp, value: test.compare.value },
      });
    }
    case 'subjectHadToAttack': {
      // CR 508.1d, 701.15b (Firkraag): "that creature had to attack this combat" is the intervening "if" of a trigger about a creature, read from the creature the trigger is about.
      const blocked = missingFeatures(['condition:subjectHadToAttack']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'subjectHadToAttack' });
    }
    case 'subjectEnlisted': {
      // CR 702.154c (Aradesh): "if it enlisted a creature this combat" is the intervening "if" of a trigger about an attacking creature.
      const blocked = missingFeatures(['condition:subjectEnlisted']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'subjectEnlisted' });
    }
    case 'subjectGreaterThanEach': {
      // CR 603.10a, 208.1, 608.2c (Selvala, Heart of the Wilds): "its power is greater than each other creature's power" is read as the instruction comes up (a conditional effect, not the
      // intervening "if"), of the permanent the trigger is about.
      const blocked = missingFeatures(['condition:subjectGreaterThanEach']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition === true) return failure(c, []);
      return ok({
        kind: 'subjectGreaterThanEach',
        stat: test.stat,
        filter: { types: test.types as CardType[] },
      });
    }
    case 'subjectGreaterPower': {
      // CR 208.1, 603.4, 702.100a (Ensign Harry Kim, Operations): "if it has greater power than ~" is the intervening "if" of a trigger about the creature that entered, read as the ability
      // triggers and again as it resolves. The engine's Evolve test with the toughness left out.
      const blocked = missingFeatures(['condition:subjectGreaterPt']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'subjectGreaterPt', onlyPower: true });
    }
    case 'putCountersThisWay': {
      // CR 122.6, 608.2c (Guinan, Ancient Advisor): "If you put two or more +1/+1 counters on creatures this way": the counters of the instructions before it in the same text. The engine counts
      // every counter its `addCounters` effects put, so the text before it must put counters of this one kind, and only on creatures, or the count would not be the one the words name.
      const blocked = missingFeatures(['condition:thisWayAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      const put = ctx?.putCounters ?? [];
      if (
        put.length === 0 ||
        !put.every((p) => p.counter === test.counter && p.creatures) ||
        test.atLeast < 1
      ) {
        return failure(c, []);
      }
      return ok({ kind: 'thisWayAtLeast', what: 'countersPut', count: test.atLeast });
    }
    case 'returnedOwnNontokenThisWay': {
      // CR 608.2c, 110.5 (Flood of Tears): "If you return four or more nontoken permanents you control this way": the nontoken permanents of the controller that the `moveToZone` to a hand
      // before it put there. `validateCard` refuses the count without such a `moveToZone` before it.
      const blocked = missingFeatures(['condition:thisWayAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.atLeast < 1) return failure(c, []);
      return ok({
        kind: 'thisWayAtLeast',
        what: 'returnedToHandOwnNontoken',
        count: test.atLeast,
      });
    }
    case 'counterPutOnSelf': {
      // CR 122.6, 603.4 (Wakka): a counter put on the permanent with the ability this turn by anyone, from the turn log.
      const blocked = missingFeatures(['condition:counterPutOnThisThisTurn']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({
        kind: 'counterPutOnThisThisTurn',
        ...(test.counter === undefined ? {} : { counter: test.counter }),
        ...(test.byYou === true ? { by: 'you' as const } : {}),
      });
    }
    case 'subjectPowerLessThanSelf': {
      // CR 208.1, 608.2c (Shelinda): "put a +1/+1 counter on that creature if its power is less than ~'s power" is read as the instruction comes up (a conditional effect, not the
      // intervening "if"), of the permanent the trigger is about.
      const blocked = missingFeatures(['condition:subjectPowerLessThanThis']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition === true) return failure(c, []);
      return ok({ kind: 'subjectPowerLessThanThis' });
    }
    case 'subjectSharesName': {
      // CR 201.2, 603.4, 603.10a (Guardian Project): the intervening "if" of a trigger about a permanent, read as the ability triggers and again as it resolves.
      const blocked = missingFeatures(['condition:subjectSharesNameWith']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      const types = [test.onBattlefield, test.inGraveyard].filter((t) => t !== undefined);
      if (!types.every((t) => (CARD_TYPES as readonly string[]).includes(t))) return failure(c, []);
      const shares: Condition = {
        kind: 'subjectSharesNameWith',
        among: [
          {
            zone: 'battlefield',
            types: [test.onBattlefield as CardType],
            controller: 'you',
          },
          ...(test.inGraveyard === undefined
            ? []
            : [
                {
                  zone: 'graveyard' as const,
                  types: [test.inGraveyard as CardType],
                  controller: 'you' as const,
                },
              ]),
        ],
      };
      return ok(test.negated === true ? { kind: 'not', term: shares } : shares);
    }
    case 'putCountersThisTurn': {
      // CR 122.6, 603.4 (Lasting Tarfire): read from the turn log, for the controller of the ability.
      const blocked = missingFeatures(['condition:putCountersThisTurn']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.onType !== undefined && !(CARD_TYPES as readonly string[]).includes(test.onType)) {
        return failure(c, []);
      }
      return ok({
        kind: 'putCountersThisTurn',
        ...(test.counter === undefined ? {} : { counter: test.counter }),
        ...(test.onType === undefined ? {} : { onType: test.onType as CardType }),
      });
    }
    case 'cardsInGraveyard': {
      // CR 404.1 (stage P68, D-229): the number of cards in the graveyard of the controller.
      const blocked = missingFeatures(['condition:cardsInGraveyard']);
      if (blocked.length > 0) return failure(c, blocked);
      const { cmp, value } = test.compare;
      // CR 404.1, 205.3m (Tomb Tyrant): the kind of card counted, as a filter of cards with no zone.
      const kind =
        test.noun === undefined
          ? undefined
          : lowerFilter({ ...test.noun, filter: withoutZone(test.noun.filter) });
      if (kind !== undefined && !kind.ok) return failure(c, []);
      return ok({
        kind: 'cardsInGraveyard',
        compare: { cmp, value },
        ...(test.player === undefined ? {} : { player: test.player }),
        ...(kind === undefined ? {} : { filter: kind.value }),
      });
    }
    case 'cardsInLibrary': {
      // CR 401.1 (issue 25, D-331): the number of cards in the library of the controller.
      const blocked = missingFeatures(['condition:cardsInLibrary']);
      if (blocked.length > 0) return failure(c, blocked);
      const { cmp, value } = test.compare;
      return ok({ kind: 'cardsInLibrary', compare: { cmp, value } });
    }
    case 'aPlayerCardsInHand': {
      // CR 402.1, 603.4 (Lorehold group 3): "if a player has one or fewer cards in hand", any player in the game.
      const blocked = missingFeatures(['condition:aPlayerCardsInHand']);
      if (blocked.length > 0) return failure(c, blocked);
      const { cmp, value } = test.compare;
      return ok({ kind: 'aPlayerCardsInHand', compare: { cmp, value } });
    }
    case 'thePlayerIs': {
      // CR 603.2b, 102.2, 402.1, 608.2c (Fevered Visions): "the player" is the player the event of the trigger is about, read as the instruction comes up. A trigger that has
      // no such player (the lowering of the trigger says which "that player" it has) leaves the condition unread.
      if (ctx?.thatPlayer?.selector.kind !== 'triggerPlayer') return failure(c, []);
      const terms: Condition[] = [];
      if (test.opponent === true) {
        // CR 603.2b, 608.2c: the engine reads `triggerPlayerIsOpponent` as an instruction comes up, never as the intervening "if" of the trigger.
        if (ctx.interveningCondition === true) return failure(c, []);
        const blocked = missingFeatures(['condition:triggerPlayerIsOpponent']);
        if (blocked.length > 0) return failure(c, blocked);
        terms.push({ kind: 'triggerPlayerIsOpponent' });
      }
      if (test.cardsInHand !== undefined) {
        const blocked = missingFeatures(['condition:triggerPlayerStat']);
        if (blocked.length > 0) return failure(c, blocked);
        const { cmp, value } = test.cardsInHand;
        terms.push({ kind: 'triggerPlayerStat', stat: 'cardsInHand', compare: { cmp, value } });
      }
      if (test.radCounters !== undefined) {
        // CR 122.1i, 728.1, 608.2c (Vexing Radgull): the rad counters the player the event is about has as the instruction comes up.
        const blocked = missingFeatures(['condition:triggerPlayerStat']);
        if (blocked.length > 0) return failure(c, blocked);
        const { cmp, value } = test.radCounters;
        terms.push({ kind: 'triggerPlayerStat', stat: 'radCounters', compare: { cmp, value } });
      }
      if (test.controlsCommander === true) {
        // CR 903.3d, 608.2c (Crimson Honor Guard): the player the event is about controls a commander, as the instruction comes up (never as the intervening "if" of the trigger).
        if (ctx.interveningCondition === true) return failure(c, []);
        const blocked = missingFeatures(['condition:triggerPlayerControlsCommander']);
        if (blocked.length > 0) return failure(c, blocked);
        terms.push({ kind: 'triggerPlayerControlsCommander' });
      }
      const [only, ...more] = terms;
      if (only === undefined) return failure(c, []);
      return ok(more.length === 0 ? only : { kind: 'and', terms });
    }
    case 'paired': {
      // "~ is paired with another creature" (D-286, CR 702.95b): the permanent the ability belongs to is paired now; "it" is the source only in an
      // ability about the source itself (as for "it was kicked").
      const blocked = missingFeatures(['condition:paired']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.who === 'it' && !itIsSelf) return failure(c, []);
      // D-287: "it" is `~` only where the ability is about `~`; "Each creature you control has flying as long as it's paired" has no antecedent for "it", so it is unsupported.
      if (test.who === 'it' && ctx?.staticSubjectIsSelf !== true) return failure(c, []);
      // D-287 (CR 702.95b, 400.7, 603.4, 608.2h): the engine reads the pair of the permanent on the battlefield now and no last-known information, so the condition is
      // exact only where `derive` reads it, the "as long as" condition of a static ability of a permanent (`ctx.staticCondition`, set by `lowerStaticStatement` alone). In a
      // triggered ability the source may be gone when the intervening "if" is checked again as the ability resolves (a response killed it), an activated ability's cost may
      // remove it, a replacement works with no permanent: all unsupported, never a condition that is false for the wrong reason.
      if (
        ctx?.staticCondition !== true ||
        ctx.owner === 'spell' ||
        ctx.selfGone ||
        ctx.graveyardSource
      ) {
        return failure(c, []);
      }
      return ok({ kind: 'paired' });
    }
    case 'blockingOrBlockedBy': {
      // "As long as it's blocking or blocked by a Goblin or Orc" (Sting, the Glinting Dagger, CR 506.4, 509.1g): the combat in progress, read for a static ability only (a static ability
      // is read all the time, so the creature it names is the permanent itself or the one it is attached to).
      const blocked = missingFeatures(['condition:blockingOrBlockedBy']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.staticCondition !== true) return failure(c, []);
      const of =
        test.who === 'self' || ctx.staticSubjectIsSelf === true
          ? ({ kind: 'this' } as const)
          : ctx.staticSubjectIsAttached === true
            ? ({ kind: 'attached' } as const)
            : null;
      // "~ is blocking ..." in a statement about the permanent it is attached to, or "it" with another subject: no antecedent the engine could read.
      if (of === null || (test.who === 'self' && ctx.staticSubjectIsSelf !== true)) {
        return failure(c, []);
      }
      const noun: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: test.filter,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      };
      const filter = lowerFilter(noun);
      return filter.ok ? ok({ kind: 'blockingOrBlockedBy', of, filter: filter.value }) : filter;
    }
    case 'attackingAlone': {
      // "As long as enchanted creature is attacking alone" (Security Bypass, CR 506.5): the combat in progress, read for a static ability only, of the permanent itself or the one it is
      // attached to (`via` says which kind of attachment, as the face's own word must).
      const blocked = missingFeatures(['condition:attackingAlone']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.staticCondition !== true) return failure(c, []);
      if (test.who === 'host') {
        if (test.via === undefined || !(ctx.faceSubtypes ?? []).includes(HOST_KIND[test.via])) {
          return failure(c, []);
        }
        return ok({ kind: 'attackingAlone', of: { kind: 'attached' } });
      }
      // "~ is attacking alone" is the permanent itself; "it" is the subject of the statement, the permanent itself or the one it is attached to.
      if (test.who === 'self' || ctx.staticSubjectIsSelf === true) {
        return ok({ kind: 'attackingAlone', of: { kind: 'this' } });
      }
      return ctx.staticSubjectIsAttached === true
        ? ok({ kind: 'attackingAlone', of: { kind: 'attached' } })
        : failure(c, []);
    }
    case 'hostAttacking': {
      // "As long as equipped creature is attacking" (Ace's Baseball Bat, CR 508.1): the combat in progress, read for a static ability of the attachment the word names.
      const blocked = missingFeatures(['condition:attachedIsAttacking']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.staticCondition !== true) return failure(c, []);
      if (!(ctx.faceSubtypes ?? []).includes(HOST_KIND[test.via])) return failure(c, []);
      return ok({ kind: 'attachedIsAttacking' });
    }
    case 'attachedControlledByAnother': {
      // "As long as another player controls enchanted creature" (Dog Umbra, CR 303.4e, 613.1b): read for a static ability of an Aura or Equipment (the face's own word, `via`).
      const blocked = missingFeatures(['condition:attachedControlledByAnother']);
      if (blocked.length > 0) return failure(c, blocked);
      if (
        ctx?.staticCondition !== true ||
        !(ctx.faceSubtypes ?? []).includes(HOST_KIND[test.via])
      ) {
        return failure(c, []);
      }
      return ok({ kind: 'attachedControlledByAnother' });
    }
    case 'attachedTo': {
      // "As long as this Equipment is attached to a creature" (stage P37, D-180, CR 301.5): the permanent this one is attached to, against a
      // filter; "it" is the permanent of an ability about itself, as for `thisMatches`.
      const blocked = missingFeatures(['condition:objectMatches', 'selector:attached']);
      if (blocked.length > 0) return failure(c, blocked);
      // "As long as enchanted creature is green" (D-427, CR 303.4b, 301.5a): the word says the kind of attachment the source is, which the face must be.
      if (test.via !== undefined && !(ctx?.faceSubtypes ?? []).includes(HOST_KIND[test.via])) {
        return failure(c, []);
      }
      const noun: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: test.filter,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      };
      const filter = lowerFilter(noun);
      return filter.ok
        ? ok({ kind: 'objectMatches', of: { kind: 'attached' }, filter: filter.value })
        : filter;
    }
    case 'otherAttachedToHost': {
      // "As long as another Aura is attached to enchanted creature" (D-427, CR 303.4, 301.5, 701.3): the number of other permanents of the kind attached to the
      // permanent the source is attached to is at least one. The word of the condition says the kind of attachment the source is, which the face must be.
      const blocked = missingFeatures([
        'condition:amountIs',
        'amount:countOf',
        'selector:attachedTo',
      ]);
      if (blocked.length > 0) return failure(c, blocked);
      if (!(ctx?.faceSubtypes ?? []).includes(HOST_KIND[test.via])) return failure(c, []);
      const noun: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter: test.attachment,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      };
      const attachment = lowerFilter(noun);
      if (!attachment.ok) return attachment;
      return ok({
        kind: 'amountIs',
        amount: {
          kind: 'countOf',
          filter: { ...attachment.value, other: true, attachedTo: { kind: 'host' } },
        },
        compare: { cmp: 'atLeast', value: 1 },
      });
    }
    case 'attachedCount': {
      // "As long as ~ is enchanted by exactly one Aura" (issue 139, CR 303.4, 611.3a): the number of Auras attached to the permanent itself, against a comparison. The
      // permanent is the source, so the ability must be about the source (a static ability of the permanent).
      const blocked = missingFeatures([
        'condition:amountIs',
        'amount:countOf',
        'selector:attachedTo',
      ]);
      if (blocked.length > 0) return failure(c, blocked);
      const noun: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter: test.attachment,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      };
      const attachment = lowerFilter(noun);
      if (!attachment.ok) return attachment;
      // "As long as two or more Equipment are attached to it" (Brass Knuckles, CR 301.5, 611.3a): what is attached to the permanent the source is attached to, the source included.
      // The source must be an attachment itself (a static ability of an Equipment or an Aura), so that it has a host.
      if (test.onHost === true) {
        const faceSubtypes = ctx?.faceSubtypes ?? [];
        if (!faceSubtypes.includes('Equipment') && !faceSubtypes.includes('Aura')) {
          return failure(c, []);
        }
        return ok({
          kind: 'amountIs',
          amount: {
            kind: 'countOf',
            filter: { ...attachment.value, attachedTo: { kind: 'host' } },
          },
          compare: test.compare,
        });
      }
      return ok({
        kind: 'amountIs',
        amount: {
          kind: 'countOf',
          filter: { ...attachment.value, attachedTo: { kind: 'source' } },
        },
        compare: test.compare,
      });
    }
    case 'thisEnteredThisTurn': {
      // "As long as ~ entered this turn" (D-427, CR 400.7): the permanent itself entered the battlefield during this turn, read from the turn log.
      const blocked = missingFeatures(['condition:thisEnteredThisTurn']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'thisEnteredThisTurn' });
    }
    case 'thisMonstrous': {
      // "As long as ~ is monstrous" (CR 701.37b): the designation of the permanent itself.
      const blocked = missingFeatures(['condition:thisMonstrous']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'thisMonstrous' });
    }
    case 'thisSaddled': {
      // "Whenever ~ attacks while saddled" (CR 702.171b): the designation of the creature itself, so only said of the creature whose ability it is.
      if (!itIsSelf) return failure(c, []);
      const blocked = missingFeatures(['condition:thisSaddled']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'thisSaddled' });
    }
    case 'thisRenowned': {
      // "As long as ~ is renowned" (CR 702.112b): the designation of the creature itself.
      const blocked = missingFeatures(['condition:thisRenowned']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'thisRenowned' });
    }
    case 'thisMatches': {
      // "As long as it's untapped" (stage P29, D-133): this permanent against a filter, read as it is now.
      const blocked = missingFeatures(['condition:thisMatches']);
      if (blocked.length > 0) return failure(c, blocked);
      // "It" is the source only in an ability about the source itself (as for "it was kicked").
      if (test.who === 'it' && !itIsSelf) return failure(c, []);
      const noun: IrNoun = {
        kind: 'noun',
        det: 'self',
        filter: test.filter,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      };
      const filter = lowerFilter(noun);
      return filter.ok ? ok({ kind: 'thisMatches', filter: filter.value }) : filter;
    }
    case 'amountIs': {
      // CR 603.4: an amount of the game compared with a number, read as the ability triggers and as it resolves. The
      // amounts a condition reads name no target, X or trigger subject (`validateCard` refuses those).
      const blocked = missingFeatures(['condition:amountIs']);
      if (blocked.length > 0) return failure(c, blocked);
      const { cmp, value } = test.compare;
      // CR 404.1, 611.3a (Threshold): "there are seven or more cards in your graveyard" counts no kind of card, so it is the engine's `cardsInGraveyard`, which reads no characteristic and
      // which a static ability of layer 4 or 7 may therefore have (`amountIs` of a `countOf` may not, CR 613.8).
      const plainGraveyard =
        test.amount.kind === 'countOf' &&
        test.amount.of.other !== true &&
        test.amount.of.filter.zone === 'graveyard' &&
        test.amount.of.filter.controller === 'you' &&
        Object.keys(test.amount.of.filter).every(
          (k) => k === 'card' || k === 'zone' || k === 'controller' || k === 'raw',
        );
      if (plainGraveyard && missingFeatures(['condition:cardsInGraveyard']).length === 0) {
        return ok({ kind: 'cardsInGraveyard', compare: { cmp, value } });
      }
      const amount = lowerAmount(test.amount, ctx ?? newContext('ability', []), c.rule);
      if (!amount.ok) return amount;
      // CR 402.1, 608.2c (Kozilek, the Great Distortion): "equal to the difference" after "if you have fewer than seven cards in hand" is the number less the cards in hand.
      if (test.fewerThan !== undefined && ctx !== undefined) ctx.comparedHandLimit = test.fewerThan;
      return ok({ kind: 'amountIs', amount: amount.value, compare: { cmp, value } });
    }
    case 'amountIsPrime': {
      // "You control a prime number of lands" (Zimone, All-Questioning): a count of the game, which is or is not a prime number, read as the ability triggers and as it resolves (CR 603.4).
      const blocked = missingFeatures(['condition:amountIsPrime']);
      if (blocked.length > 0) return failure(c, blocked);
      const amount = lowerAmount(test.amount, ctx ?? newContext('ability', []), c.rule);
      if (!amount.ok) return amount;
      return ok({ kind: 'amountIsPrime', amount: amount.value });
    }
    case 'amountGreaterThan': {
      // "The number of attacking creatures is greater than the number of quest counters on ~" (ED-E): two counts of the game, read as the ability triggers and as it resolves (CR 603.4).
      const blocked = missingFeatures(['condition:amountGreaterThan']);
      if (blocked.length > 0) return failure(c, blocked);
      const lctx = ctx ?? newContext('ability', []);
      const amount = lowerAmount(test.amount, lctx, c.rule);
      if (!amount.ok) return amount;
      const than = lowerAmount(test.than, lctx, c.rule);
      if (!than.ok) return than;
      return ok({ kind: 'amountGreaterThan', amount: amount.value, than: than.value });
    }
    case 'designation': {
      // CR 725.1: the monarch is a designation a player has; the selector names the players that count.
      const blocked = missingFeatures(['condition:playerHasDesignation']);
      if (blocked.length > 0) return failure(c, blocked);
      const player = playerSelectorOf(test.who, ctx ?? newContext('ability', []));
      if (!player.ok) return player;
      return ok({
        kind: 'playerHasDesignation',
        player: player.value,
        designation: test.designation,
        ...(test.asTurnBegan === true ? { asTurnBegan: true as const } : {}),
      });
    }
    case 'hasRadCounter': {
      // CR 122.1i, 728.1, 508.5 (Nightkin Ambusher): the player (the defending player, you, an opponent) has a rad counter.
      const blocked = missingFeatures(['condition:playerHasRadCounters']);
      if (blocked.length > 0) return failure(c, blocked);
      const player = playerSelectorOf(test.who, ctx ?? newContext('ability', []));
      if (!player.ok) return player;
      return ok({ kind: 'playerHasRadCounters', player: player.value });
    }
    case 'noCardsInThatGraveyard': {
      // CR 404.1, 608.2c, 608.2h (Nezumi Graverobber): the one targeted graveyard card was exiled by the sentence before, so "that graveyard" is its owner's.
      const blocked = missingFeatures(['condition:amountIs', 'amount:countOf']);
      if (blocked.length > 0) return failure(c, blocked);
      const targets = ctx?.targets ?? [];
      const only = targets[0];
      if (
        ctx?.lastEffectKind !== 'exile' ||
        targets.length !== 1 ||
        only?.what.kind !== 'object' ||
        only.what.filter.zone !== 'graveyard'
      ) {
        return failure(c, []);
      }
      return ok({
        kind: 'amountIs',
        amount: {
          kind: 'countOf',
          filter: {
            zone: 'graveyard',
            owner: { kind: 'ownerOf', of: { kind: 'target', id: only.id } },
          },
        },
        compare: { cmp: 'atMost', value: 0 },
      });
    }
    case 'completedDungeon': {
      // CR 309.7, 701.49c (Sarevok's Tome): the player has completed a dungeon at some time.
      const blocked = missingFeatures(['condition:completedDungeon']);
      if (blocked.length > 0) return failure(c, blocked);
      const player = playerSelectorOf(test.who, ctx ?? newContext('ability', []));
      if (!player.ok) return player;
      return ok({ kind: 'completedDungeon', player: player.value });
    }
    case 'objectMatches': {
      // CR 608.2c, 113.7a (stage P30, D-135): "if it's a Zombie card" asks what a target of this text is, as it is or as it last
      // was; after an instruction that put the card onto the battlefield it is "the object that was moved" (`ctx.movedOnto`).
      const blocked = missingFeatures(['condition:objectMatches']);
      if (blocked.length > 0) return failure(c, blocked);
      const at = ctx ?? newContext('ability', []);
      // "it gets +2/+0 until end of turn if it's attacking one of your opponents" (issue 89, CR 303.4b, 508.1b): "it" is the permanent the Aura or Equipment is attached to.
      if (test.who.det === 'enchanted' || test.who.det === 'equipped') {
        const hostBlocked = missingFeatures(['selector:attached']);
        if (hostBlocked.length > 0) return failure(c, hostBlocked);
        const matched = lowerFilter({ ...test.who, det: 'a', filter: test.filter });
        if (!matched.ok) return matched;
        return ok({ kind: 'objectMatches', of: { kind: 'attached' }, filter: matched.value });
      }
      // "If that land is a Plains" (stage P33, D-150): the permanent whose event triggered the ability, as it is now.
      if (test.who.det === 'triggerSubject') {
        const subject = missingFeatures(['selector:triggerSubject']);
        if (subject.length > 0) return failure(c, subject);
        const matched = lowerFilter({ ...test.who, det: 'a', filter: test.filter });
        if (!matched.ok) return matched;
        // "When enchanted creature dies, if that creature was a Horror, ..." (Endless Evil, CR 603.4, 603.10a): the intervening "if" asks what the permanent the event is about is,
        // as it last was: the engine's `subjectMatches`, read as the ability triggers and again as it resolves.
        if (ctx?.interveningCondition === true) {
          const intervening = missingFeatures(['condition:subjectMatches']);
          if (intervening.length > 0) return failure(c, intervening);
          return ok({ kind: 'subjectMatches', filter: matched.value });
        }
        // Cryptic Pursuit (CR 603.10a, 400.7, 708.9): "Whenever a face-down creature you control dies, exile it if it's an instant or sorcery card": a permanent is never an instant or a sorcery,
        // so the test is about the card the permanent became in the graveyard (a face-down creature is a card there, with its own characteristics), not the permanent as it last was.
        const members = matched.value.anyOf ?? [];
        if (
          ctx?.diesTrigger === true &&
          members.length > 0 &&
          members.every(
            (m) => m.types?.length === 1 && (m.types[0] === 'instant' || m.types[0] === 'sorcery'),
          )
        ) {
          const card = missingFeatures([
            'selector:triggerCard',
            'ability:objectMatchesTriggerCard',
          ]);
          if (card.length > 0) return failure(c, card);
          return ok({
            kind: 'objectMatches',
            of:
              ctx.triggerCardZones === undefined
                ? { kind: 'triggerCard' }
                : { kind: 'triggerCard', zones: [...ctx.triggerCardZones] },
            filter: matched.value,
          });
        }
        return ok({ kind: 'objectMatches', of: { kind: 'triggerSubject' }, filter: matched.value });
      }
      // "When ~ dies, if it was a creature, ..." (Enduring Tenacity, CR 603.4, 603.10a, 113.7a): the intervening "if" of an ability about the source itself, whose "it" is the
      // source, read as it last was once it has left the battlefield: the engine's `thisMatches`.
      if (
        (test.who.ref === undefined || test.who.ref === 'self') &&
        // "She was a nonland creature" (Princess Yue): the pronoun of a card the text names, said of the permanent with the ability, as "it" is.
        /^(?:it|she|he)$/iu.test(test.who.filter.raw) &&
        itIsSelf &&
        ctx?.interveningCondition === true
      ) {
        const thisBlocked = missingFeatures(['condition:thisMatches']);
        if (thisBlocked.length > 0) return failure(c, thisBlocked);
        const matched = lowerFilter({ ...test.who, det: 'self', filter: test.filter });
        return matched.ok ? ok({ kind: 'thisMatches', filter: matched.value }) : matched;
      }
      // "Then if ~ has power 7 or greater, create two Treasure tokens" (Cloud, Ex-SOLDIER, CR 208.1, 608.2c): the permanent with the ability, as it is when the instruction is
      // worked out: the engine's `thisMatches`. Only an ability of a permanent that is still there.
      if (test.who.det === 'self' && ctx?.owner === 'ability' && !ctx.selfGone) {
        const thisBlocked = missingFeatures(['condition:thisMatches']);
        if (thisBlocked.length > 0) return failure(c, thisBlocked);
        const matched = lowerFilter({ ...test.who, filter: test.filter });
        return matched.ok ? ok({ kind: 'thisMatches', filter: matched.value }) : matched;
      }
      // "As long as ~ is modified, it has ..." (Orochi Merge-Keeper, CR 700.9, 611.3a): the permanent with the ability, whose "it" and "~" are the same object, as it is now: the
      // engine's `thisMatches`. An intervening "if" is read above.
      if (
        test.who.det === 'anaphor' &&
        (test.who.ref === undefined || test.who.ref === 'self') &&
        /^it$/iu.test(test.who.filter.raw) &&
        test.filter.modified === true &&
        ctx?.owner === 'ability' &&
        !ctx.selfGone
      ) {
        const thisBlocked = missingFeatures(['condition:thisMatches']);
        if (thisBlocked.length > 0) return failure(c, thisBlocked);
        const matched = lowerFilter({ ...test.who, det: 'self', filter: test.filter });
        return matched.ok ? ok({ kind: 'thisMatches', filter: matched.value }) : matched;
      }
      // "Whenever ~ attacks, double the number of +1/+1 counters on it. Then if it has power 10 or greater, ..." (Level Up, CR 208.1, 608.2c): "it" is the permanent with the ability
      // (the binding pass made it the antecedent of the sentence before), as it is when the instruction is worked out: the engine's `thisMatches`.
      if (
        test.who.det === 'anaphor' &&
        test.who.ref === 'self' &&
        /^it$/iu.test(test.who.filter.raw) &&
        // Only the power test of `condition.that-object-power`: any other "it" test ("if it's a land card") may mean a card an instruction before moved, so it is not guessed.
        test.filter.power !== undefined &&
        ctx?.owner === 'ability' &&
        !ctx.selfGone
      ) {
        const thisBlocked = missingFeatures(['condition:thisMatches']);
        if (thisBlocked.length > 0) return failure(c, thisBlocked);
        const matched = lowerFilter({ ...test.who, det: 'self', filter: test.filter });
        return matched.ok ? ok({ kind: 'thisMatches', filter: matched.value }) : matched;
      }
      // "Put a night counter on ~. Then if it has eight or more night counters on it, remove all of them" (Replicating Ring, CR 122.1, 608.2c): "it" is the permanent with the ability
      // (the binding pass made it the antecedent of the sentence before), so the test is the count of those counters on it, as the words read before `itCounterCondition` (the parse
      // of Ordeal of Nylea, whose "it" is another object) and as `lowerAmount` of that count names them for "remove all of them" (`countedCounters`).
      if (
        test.who.det === 'anaphor' &&
        test.who.ref === 'self' &&
        /^it$/iu.test(test.who.filter.raw) &&
        test.filter.countersAtLeast !== undefined
      ) {
        return lowerCondition(
          {
            ...c,
            test: {
              kind: 'amountIs',
              amount: {
                kind: 'countersOn',
                of: { ...test.who, det: 'self' },
                counter: test.filter.countersAtLeast.counter,
                span: c.span,
              },
              compare: { cmp: 'atLeast', value: test.filter.countersAtLeast.count },
            },
          },
          itIsSelf,
          ctx,
        );
      }
      const id = test.who.ref ?? '';
      // "Put a card exiled with ~ into its owner's graveyard. If it's a land card" (stage P50, D-207): the card the instruction before moved.
      if (id === 'moved' || (at.searched !== null && id !== '' && id === at.searched)) {
        const filter = lowerFilter({ ...test.who, det: 'a', filter: test.filter });
        return filter.ok
          ? ok({ kind: 'objectMatches', of: { kind: 'moved' }, filter: filter.value })
          : filter;
      }
      if (!/^t\d+$/.test(id) || !at.targets.some((t) => t.id === id)) return failure(c, []);
      const filter = lowerFilter({ ...test.who, det: 'a', filter: test.filter });
      if (!filter.ok) return filter;
      const of =
        at.movedOnto === id ? ({ kind: 'moved' } as const) : ({ kind: 'target', id } as const);
      // Conformer Shuriken (CR 208.1, 608.2c): "If that creature has greater power than ~, ... equal to the difference": the instruction after it counts the gap between the two powers.
      if (filter.value.powerGreaterThanSource === true) at.comparedPowerOf = of;
      // Splash Portal (CR 400.7, 400.7j, rulings 2024-07-26): after a flicker the test is of the permanent that returned, as it is on the battlefield; a token exiled does not return.
      if (of.kind === 'moved' && at.flickered) {
        return ok({ kind: 'objectMatches', of, filter: filter.value, inZone: 'battlefield' });
      }
      return ok({ kind: 'objectMatches', of, filter: filter.value });
    }
    case 'discardedAsCostMatches': {
      // CR 602.2b, 701.9a (Moria Scavenger): the card the cost of this activated ability discarded, as it last was.
      const blocked = missingFeatures(['condition:discardedAsCostMatches']);
      if (blocked.length > 0) return failure(c, blocked);
      const matched = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: test.filter,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      });
      return matched.ok ? ok({ kind: 'discardedAsCostMatches', filter: matched.value }) : matched;
    }
    case 'sacrificedAsCostMatches': {
      // CR 118.8, 608.2h, 113.7a (Nasty End): the permanent the spell's additional cost sacrificed, as it last was on the battlefield.
      const blocked = missingFeatures(['condition:sacrificedAsCostMatches']);
      if (blocked.length > 0) return failure(c, blocked);
      const matched = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: test.filter,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      });
      return matched.ok ? ok({ kind: 'sacrificedAsCostMatches', filter: matched.value }) : matched;
    }
    case 'returnedAsCostMatches': {
      // CR 602.2b, 113.7a (Wonderscape Sage): the permanent the cost of this activated ability returned to its owner's hand, as it last was on the battlefield.
      const blocked = missingFeatures(['condition:returnedAsCostMatches']);
      if (blocked.length > 0) return failure(c, blocked);
      const matched = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: test.filter,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      });
      return matched.ok ? ok({ kind: 'returnedAsCostMatches', filter: matched.value }) : matched;
    }
    case 'manaValueAtLeastAmount':
    case 'manaValueAtMostAmount': {
      // CR 202.3, 608.2c (Meren of Clan Nel Toth): the mana value of the target an earlier instruction of the text named (or the object it moved), against an amount read as the instruction runs.
      const blocked = missingFeatures([`condition:${test.kind}`]);
      if (blocked.length > 0) return failure(c, blocked);
      const at = ctx ?? newContext('ability', []);
      const id = test.who.ref ?? '';
      if (id !== 'moved' && (!/^t\d+$/.test(id) || !at.targets.some((t) => t.id === id))) {
        return failure(c, []);
      }
      const amount = lowerAmount(test.amount, at, c.rule);
      if (!amount.ok) return amount;
      const of =
        id === 'moved' || at.movedOnto === id
          ? ({ kind: 'moved' } as const)
          : ({ kind: 'target', id } as const);
      return ok({ kind: test.kind, of, amount: amount.value });
    }
    case 'milledThisWay': {
      // Issue 159 (CR 608.2c, 701.17a): the cards the mill before it put into the graveyard, any of them: the clause before must be a mill of your own library (`ctx.milled`).
      const blocked = missingFeatures(['condition:objectMatches']);
      if (blocked.length > 0) return failure(c, blocked);
      // Anowon, the Ruin Thief: "If the player mills at least one creature card this way": the mill before it was the trigger player's, and no other mill is read.
      if (test.byTriggerPlayer === true) {
        if (ctx?.milledTriggerPlayer !== true) return failure(c, []);
      } else if (
        ctx?.milled !== true &&
        ctx?.milledEach !== true &&
        // Predict (CR 701.17a): "target player mills a card. If a card with the chosen name was milled this way": the mill of a target player.
        !(test.chosenName === true && ctx?.milledTarget === true)
      )
        return failure(c, []);
      if (test.chosenName === true && missingFeatures(['selector:chosenName']).length > 0) {
        return failure(c, missingFeatures(['selector:chosenName']));
      }
      const filter = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: test.filter,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      });
      if (!filter.ok) return filter;
      return ok({
        kind: 'objectMatches',
        of: { kind: 'moved' },
        // CR 201.4 (Predict): "with the chosen name", the name chosen earlier in the same resolution.
        filter: test.chosenName === true ? { ...filter.value, chosenName: true } : filter.value,
        any: true,
      });
    }
    case 'exiledThisWay':
    case 'putThisWay': {
      // "If you put a Cave onto the battlefield this way" (stage P37, D-180, CR 608.2c, 400.7j): the object the instruction before it moved, as it is
      // (`moved`); `validateCard` refuses it where no instruction before it moves a card.
      const blocked = missingFeatures(['condition:objectMatches']);
      if (blocked.length > 0) return failure(c, blocked);
      // D-412 (CR 608.2c): "into your hand this way" follows a move to the hand and "onto the battlefield this way" does not: the words must say what the move before did.
      if (test.kind === 'exiledThisWay' && test.any === true) {
        // Bonehoard Dracosaur: "you exiled a land card this way" asks about the cards an exile off the top of the library moved, counted as they moved (a token made
        // by an instruction between is no card of them).
        if (ctx?.exiled !== 'top') return failure(c, []);
        const counted = missingFeatures(['condition:thisWayAtLeast']);
        if (counted.length > 0) return failure(c, counted);
        const land = test.filter.types?.includes('land') === true;
        return ok({
          kind: 'thisWayAtLeast',
          what: land ? 'exiledTopLandCards' : 'exiledTopNonlandCards',
          count: 1,
        });
      }
      if (test.kind === 'exiledThisWay') {
        if ((ctx?.exiledRef ?? null) === null) return failure(c, []);
      } else if (test.zone === 'graveyard') {
        // Chandra, Chill of Compliance (CR 701.25a, 608.2c): the card a surveil just before it put into the graveyard; `moved` names only those (`runArrange`), so no zone is asked.
        if (ctx?.surveiled !== true) return failure(c, []);
      } else if ((test.zone === 'hand') !== (ctx?.movedToHand === true)) {
        return failure(c, []);
      }
      const filter = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: test.filter,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      });
      // D-412 (Danitha deck group 2): "If you put a Town card into your hand this way": the card is in the hand it was put into.
      return filter.ok
        ? ok({
            kind: 'objectMatches',
            of: { kind: 'moved' },
            filter: filter.value,
            ...(test.kind === 'putThisWay' && test.another === true
              ? { notSourceCard: true as const }
              : {}),
            ...(test.kind === 'exiledThisWay'
              ? { inZone: 'exile' as const }
              : test.zone === 'hand'
                ? { inZone: 'hand' as const }
                : {}),
          })
        : filter;
    }
    case 'giftPromised': {
      // CR 702.174k (stage P30, D-135): the spell was cast with its gift cost paid; the face has to have the keyword.
      const blocked = missingFeatures(['condition:giftPromised']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'giftPromised' });
    }
    case 'notPutWithThisAbility': {
      // CR 603.4, 400.7 (Kodama of the East Tree): the intervening "if" of a trigger about another permanent that enters: the permanent does not remember this source as the one whose
      // ability put it onto the battlefield (the engine's `subjectMatches` with `putWithSource`, negated). The trigger's lowering marks the effect that puts the card there.
      const blocked = missingFeatures([
        'condition:subjectMatches',
        'condition:not',
        'selector:putWithSource',
      ]);
      if (blocked.length > 0) return failure(c, blocked);
      if (itIsSelf || ctx?.interveningCondition !== true) return failure(c, []);
      return ok({
        kind: 'not',
        term: { kind: 'subjectMatches', filter: { putWithSource: true } },
      });
    }
    case 'wasCast': {
      // CR 601.2a, 603.4: "if you cast it" is read only as the intervening "if" of a trigger about the source itself, where "it" is the permanent the spell became.
      const blocked = missingFeatures(['condition:wasCast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.negated === true) {
        // Phage the Untouchable (CR 601.2a, 603.4): "if you didn't cast it [from your hand]", the intervening "if" of a trigger about the source itself: no spell cast from that zone
        // (or from any zone) became this permanent. A card cast from the command zone, or put onto the battlefield by an effect, was not cast from the hand (CR 903.8).
        // Chainer, Nightmare Adept (CR 601.2a, 603.4, 400.7): "if you didn't cast it from your hand" in a trigger about another permanent that enters: the permanent remembers no
        // cast from a hand (the engine's `subjectMatches` with `wasNotCastFromHand`). "It" is the permanent of the event.
        if (!itIsSelf && test.from === 'hand' && ctx?.interveningCondition === true) {
          const blockedOther = missingFeatures([
            'condition:subjectMatches',
            'selector:wasNotCastFromHand',
          ]);
          if (blockedOther.length > 0) return failure(c, blockedOther);
          return ok({ kind: 'subjectMatches', filter: { wasNotCastFromHand: true } });
        }
        if (!itIsSelf || ctx?.interveningCondition !== true) return failure(c, []);
        const was: Condition =
          test.from === 'hand' ? { kind: 'wasCast', from: 'hand' } : { kind: 'wasCast' };
        return ok({ kind: 'not', term: was });
      }
      if (test.from === 'hand') {
        // Amped Raptor (CR 601.2a, 603.4, 608.2c): "if you cast it from your hand", the intervening "if" of a trigger about the source itself or the "if" of an instruction of its
        // effect ("Then if you cast it from your hand, ..."), read as it resolves; "it" is the permanent the spell became.
        if (!(itIsSelf || ctx?.itIsSelf === true)) return failure(c, []);
        return ok({ kind: 'wasCast', from: 'hand' });
      }
      if (!itIsSelf || ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'wasCast' });
    }
    case 'notAddedManaWithThisAbility': {
      // Carpet of Flowers (CR 603.4): the intervening "if" of a triggered ability that may add mana.
      const blocked = missingFeatures(['condition:notAddedManaWithThisAbility']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'notAddedManaWithThisAbility' });
    }
    case 'wasAloneInCombat': {
      // Thijarian Witness (CR 506.5, 603.4, 603.10a): the intervening "if" of a trigger about a permanent reads how it was in combat as it left.
      const blocked = missingFeatures(['condition:subjectWasAloneInCombat']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'subjectWasAloneInCombat' });
    }
    case 'notCast': {
      // CR 601.2a, 603.4 (Rapid Augmenter): "if it wasn't cast", the intervening "if" of a trigger about another permanent that enters: the permanent did not come from a cast spell
      // (the engine's `subjectMatches` with `notCast`). "It" is the permanent of the event, never the source.
      const blocked = missingFeatures(['condition:subjectMatches', 'selector:notCast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (itIsSelf || ctx?.interveningCondition !== true) return failure(c, []);
      return ok({ kind: 'subjectMatches', filter: { notCast: true } });
    }
    case 'wasAttached': {
      // CR 303.4, 301.5, 603.4, 113.7a (Cass, Hand of Vengeance): "if it was enchanted or equipped", the intervening "if" of a trigger about a permanent that left the battlefield: what was
      // attached to it as it left (the engine's `subjectMatches` with `enchanted` or `equipped`).
      const blocked = missingFeatures([
        'condition:subjectMatches',
        ...(test.enchanted ? (['selector:enchanted'] as const) : []),
        ...(test.equipped ? (['selector:equipped'] as const) : []),
      ]);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.interveningCondition !== true) return failure(c, []);
      if (test.enchanted && test.equipped) {
        return ok({
          kind: 'subjectMatches',
          filter: { anyOf: [{ enchanted: true }, { equipped: true }] },
        });
      }
      return ok({
        kind: 'subjectMatches',
        filter: test.enchanted ? { enchanted: true } : { equipped: true },
      });
    }
    case 'opponentControls': {
      // CR 109.4 (stage P30, D-135): some one opponent controls that many permanents that match.
      const blocked = missingFeatures(['condition:opponentControlsAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (test.atLeast.kind !== 'number' || test.atLeast.value < 1) return failure(c, []);
      const filter = lowerFilter(test.noun);
      if (!filter.ok) return filter;
      return ok({
        kind: 'opponentControlsAtLeast',
        filter: filter.value,
        count: test.atLeast.value,
      });
    }
    case 'opponentControlsNone': {
      // CR 109.4 (Hagra Mauling): some one opponent controls no permanent that matches.
      const blocked = missingFeatures(['condition:opponentControlsNone']);
      if (blocked.length > 0) return failure(c, blocked);
      const filter = lowerFilter(test.noun);
      if (!filter.ok) return filter;
      return ok({ kind: 'opponentControlsNone', filter: filter.value });
    }
    case 'playerAttackedYouLastTurn': {
      // CR 508.6 (Avenge): the attacks each other player declared in the last turn they took.
      const blocked = missingFeatures(['condition:playerAttackedYouLastTurn']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'playerAttackedYouLastTurn' });
    }
    case 'controlsGreatest': {
      // Stage P31 (D-140): among all the permanents of the kind, whoever controls them; the filter names no controller.
      const blocked = missingFeatures(['condition:controlsGreatest']);
      if (blocked.length > 0) return failure(c, blocked);
      const filter = lowerFilter(test.noun);
      if (!filter.ok) return filter;
      return ok({ kind: 'controlsGreatest', filter: filter.value, stat: test.stat });
    }
    case 'attackersAtYou': {
      // CR 508.1b, 603.4 (D-643): read from the declaration of the `attackBatch` trigger the ability belongs to, as its intervening "if"; `validateCard` refuses it anywhere else.
      const blocked = missingFeatures(['condition:attackersAtYouAtLeast']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'attackersAtYouAtLeast', count: test.atLeast });
    }
    case 'attackedHasMoreLife': {
      // CR 603.4, 508.6 (D-653): read for the player the `playerAttacksOpponent` trigger of the ability is about, as its intervening "if"; `validateCard` refuses it anywhere else.
      const blocked = missingFeatures(['condition:attackedHasMoreLifeThanOtherOpponent']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'attackedHasMoreLifeThanOtherOpponent' });
    }
    case 'noOpponentHasMoreLifeThanAttacked': {
      // CR 603.4, 508.1b (Sword Coast Sailor): read for the player an `attacks` trigger at a player is about; `validateCard` refuses it anywhere else.
      const blocked = missingFeatures(['condition:noOpponentHasMoreLifeThanAttacked']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'noOpponentHasMoreLifeThanAttacked' });
    }
    case 'attackedHasMoreLifeThanYou': {
      // CR 603.2, 119.1 (Namor): a condition of the `attacks` event, read once as the attack is declared.
      const blocked = missingFeatures(['condition:attackedHasMoreLifeThanYou']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'attackedHasMoreLifeThanYou' });
    }
    case 'attackedIsMonarch': {
      // CR 725.1, 508.1b (The Spear of Bashenga, M'Baku): read for the player an `attacks` trigger at a player is about; `lowerTriggered` checks where it stands, `validateCard` refuses it anywhere else.
      const blocked = missingFeatures(['condition:attackedPlayerHasDesignation']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'attackedPlayerHasDesignation', designation: 'monarch' });
    }
    case 'attackedPlayerPoisoned': {
      // CR 508.1b, 603.4 (Norn's Decree): read from the declaration of the `attackBatch` trigger the ability belongs to, as its intervening "if"; `validateCard` refuses it anywhere else.
      const blocked = missingFeatures(['condition:attackedPlayerPoisoned']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'attackedPlayerPoisoned' });
    }
    case 'spellCouldTargetOtherOpponent': {
      // CR 603.4, 707.10e (Exterminator Magmarch): the permanents of an opponent other than the one who controls what the spell targets that the spell could target; the ability must be a
      // cast trigger of the controller about a spell that targets only a permanent an opponent controls (the lowering of the trigger checks it).
      const blocked = missingFeatures(['condition:spellCouldTarget']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'spellCouldTarget',
            spell: { kind: 'triggerSubject' },
            filter: { notTypes: ['land'], controller: 'opponent' },
            exceptTargetController: true,
          });
    }
    case 'ownEarlyTurn': {
      // CR 500.1 (Starting Town): the controller's own turn, one of their first N.
      const blocked = missingFeatures(['condition:ownTurnNumber']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'ownTurnNumber', compare: { cmp: 'atMost', value: test.turns } });
    }
    case 'loyaltyActivatedThisTurn': {
      // CR 606.3 (The Chain Veil): a loyalty ability the controller activated this turn, read from the turn log.
      const blocked = missingFeatures(['condition:loyaltyAbilityActivatedThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'loyaltyAbilityActivatedThisTurn' });
    }
    case 'attackersAttackedYou': {
      // CR 508.1b (stage P33, D-150): read from the declaration of the `attackBatch` trigger the ability belongs to; `validateCard` refuses it
      // anywhere else.
      const blocked = missingFeatures(['condition:attackersAttackedYou']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'attackersAttackedYou' });
    }
    case 'sameName': {
      // CR 201.2 (stage P33, D-150): some name shared by at least that many of the controller's permanents that match.
      const blocked = missingFeatures(['condition:sameNameAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      const filter = lowerFilter({ ...test.noun, filter: test.noun.filter });
      if (!filter.ok) return filter;
      return ok({ kind: 'sameNameAtLeast', filter: filter.value, count: test.atLeast });
    }
    case 'attackingMostLife': {
      // CR 702.105a (stage P34, D-152): read for the attacking creature the ability is about, so only an ability about `~` itself.
      const blocked = missingFeatures(['condition:attackingMostLife']);
      if (blocked.length > 0) return failure(c, blocked);
      return itIsSelf ? ok({ kind: 'attackingMostLife' }) : failure(c, []);
    }
    case 'attackersTotalPower': {
      // CR 508.1 (stage P34, D-152): the creatures the controller has attacking now, as the ability triggers and as it resolves.
      const blocked = missingFeatures(['condition:attackersTotalPower']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'attackersTotalPower', atLeast: test.atLeast });
    }
    case 'controlsRingBearer': {
      // CR 701.54e (stage P45, D-197): a creature of the controller that is on the battlefield with their Ring-bearer designation.
      const blocked = missingFeatures(['condition:controlsRingBearer']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'controlsRingBearer' });
    }
    case 'thisIsRingBearer': {
      // CR 701.54e (Frodo, Adventurous Hobbit): the permanent the ability belongs to is the Ring-bearer of its controller.
      const blocked = missingFeatures(['condition:thisIsRingBearer']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'thisIsRingBearer' });
    }
    case 'ringTemptedAtLeast': {
      // CR 701.54c (Frodo, Adventurous Hobbit): the times the Ring has tempted the controller.
      const blocked = missingFeatures(['condition:ringTemptedAtLeast']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'ringTemptedAtLeast', times: test.times });
    }
    case 'manaSpentAtLeast': {
      // CR 601.2h (stage P49, D-206): the mana spent on the spell that caused the trigger.
      const test = c.test;
      if (test.kind !== 'manaSpentAtLeast') return failure(c, []);
      // Issue 25: "that spell" is the spell that caused the trigger, read from its `triggerSubject`; in any other text no spell is named, so it is not lowered.
      if (test.ofTriggerSpell === true && ctx?.castTrigger !== true) return failure(c, []);
      const blocked = missingFeatures(['condition:manaSpentAtLeast']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'manaSpentAtLeast',
            count: test.count,
            ...(test.fromType === undefined ? {} : { fromType: test.fromType }),
          });
    }
    case 'manaSpentMoreThanSourcePower': {
      if (ctx?.castTrigger !== true) return failure(c, []);
      const blocked = missingFeatures(['condition:manaSpentMoreThanSourcePower']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'manaSpentMoreThanSourcePower' });
    }
    case 'manaSpentLessThanManaValue': {
      // CR 601.2h, 202.3 (Ancient Cellarspawn): "it" is the spell that caused a cast trigger; in any other text no spell is named, so it is not lowered. "Equal to the difference" after it is the gap.
      if (ctx?.castTrigger !== true) return failure(c, []);
      const blocked = missingFeatures(['condition:manaSpentLessThanManaValue']);
      if (blocked.length > 0) return failure(c, blocked);
      ctx.comparedSpellMana = true;
      return ok({ kind: 'manaSpentLessThanManaValue' });
    }
    case 'movedTotalManaValue': {
      // CR 202.3, 608.2c (D-661): the cards an instruction before this one exiled (`moved`), added up; no other cards are named.
      if (ctx?.lastEffectKind !== 'exileTopAnyNumber' && ctx?.lastEffectKind !== 'exileTop') {
        return failure(c, []);
      }
      const blocked = missingFeatures(['condition:movedTotalManaValue']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({
        kind: 'movedTotalManaValue',
        compare: { cmp: 'atMost', value: test.atMost },
      });
    }
    case 'movedShareAllCardTypes': {
      // CR 205.2a, 608.2c (Demonic Covenant): the cards an instruction before this one milled (`moved`); no other cards are named.
      if (ctx?.lastEffectKind !== 'mill') return failure(c, []);
      const blocked = missingFeatures(['condition:movedShareAllCardTypes']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'movedShareAllCardTypes' });
    }
    case 'movedShareColorNonland': {
      // CR 105.1, 608.2c (Sphinx's Tutelage): the cards an instruction before this one milled (`moved`); no other cards are named.
      if (ctx?.lastEffectKind !== 'mill') return failure(c, []);
      const blocked = missingFeatures(['condition:movedShareColorNonland']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'movedShareColorNonland' });
    }
    case 'triggerSpellManaValue': {
      // CR 202.3, 608.2h (D-646): "that spell" is the spell that caused the trigger, read as it is on the stack or as it last was; in any other text no spell is named, so it is not lowered.
      if (ctx?.castTrigger !== true) return failure(c, []);
      const blocked = missingFeatures(['condition:objectMatches', 'selector:triggerSubject']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({
        kind: 'objectMatches',
        of: { kind: 'triggerSubject' },
        filter: { manaValue: { cmp: 'atLeast', value: test.atLeast } },
      });
    }
    case 'discardedCardHasKeyword':
      // Anje Falkenrath: a part of the filter of a discard trigger (`lowerTriggered`), no condition of its own.
      return failure(c, []);
    case 'manaSpentFromSubtype': {
      // CR 601.2h, 205.3i (Smaug, Wicked Worm): "it" is the spell that caused a cast trigger; in any other text no spell is named, so it is not lowered.
      if (ctx?.castTrigger !== true) return failure(c, []);
      const blocked = missingFeatures(['condition:manaSpentFromSubtype']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'manaSpentFromSubtype', subtype: test.subtype });
    }
    case 'colorlessManaSpentAtLeast': {
      // CR 106.1, 601.2h (Desecrate Reality): "~" is the spell the text belongs to, read from its own stack data; in any other text no spell is named, so it is not lowered.
      if (ctx?.owner !== 'spell') return failure(c, []);
      const blocked = missingFeatures(['condition:colorlessManaSpentAtLeast']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'colorlessManaSpentAtLeast', count: test.count });
    }
    case 'colorManaSpentAtLeast': {
      // CR 106.1, 601.2h (Adamant): "~" is the spell the text belongs to, or the permanent that spell became (its "enters with"), read from the mana it remembers.
      const blocked = missingFeatures(['condition:colorManaSpentAtLeast']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'colorManaSpentAtLeast', color: test.color, count: test.count });
    }
    case 'cardLeftYourGraveyard': {
      // CR 400.7 (stage P49, D-206): the turn log of cards that left a graveyard.
      const blocked = missingFeatures(['condition:cardLeftYourGraveyard']);
      if (blocked.length > 0) return failure(c, blocked);
      const types = (test.types ?? []).filter((t): t is CardType =>
        (CARD_TYPES as readonly string[]).includes(t),
      );
      return ok({ kind: 'cardLeftYourGraveyard', ...(types.length === 0 ? {} : { types }) });
    }
    case 'descendedThisTurn': {
      // Ahoy Mateys deck, group 5: the turn log of permanent cards put into a graveyard.
      const blocked = missingFeatures(['condition:descendedThisTurn']);
      if (blocked.length > 0) return failure(c, blocked);
      // Raphael, Fiendish Savior: "a creature card was put into your graveyard from anywhere this turn".
      const types = (test.types ?? []).filter((t): t is CardType =>
        (CARD_TYPES as readonly string[]).includes(t),
      );
      if (types.length !== (test.types ?? []).length) return failure(c, []);
      return ok({ kind: 'descendedThisTurn', ...(types.length === 0 ? {} : { types }) });
    }
    case 'playedLandThisTurn': {
      // CR 305.1, 305.2 (River of Tears): the land plays of the controller this turn.
      const blocked = missingFeatures(['condition:playedLandThisTurn']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'playedLandThisTurn' });
    }
    case 'spellTargets': {
      // CR 601.2c, 601.2f (stage P50, D-207): a target the spell chose, read as the cost is determined.
      const blocked = missingFeatures(['condition:spellTargets']);
      if (blocked.length > 0) return failure(c, blocked);
      const test = c.test;
      if (test.kind !== 'spellTargets') return failure(c, []);
      // Wayta (CR 602.2b): "it targets two creatures you control" is read only as the cost reduction of an ability, which `restrictionsOf` lowers on its own.
      if (test.count !== undefined) return failure(c, []);
      const filter = lowerFilter(test.noun);
      return filter.ok ? ok({ kind: 'spellTargets', filter: filter.value }) : filter;
    }
    case 'castFromZone': {
      // CR 601.2a (stage P49, D-206): the zone the source spell was cast from.
      const test = c.test;
      if (test.kind !== 'castFromZone') return failure(c, []);
      // Transpose: "If this spell was cast from your hand" is the spell's own text (the engine reads the zone the spell on the stack was cast from).
      if ((test.zone === 'hand' || test.zone === 'exile') && ctx?.owner !== 'spell') {
        return failure(c, []);
      }
      const blocked = missingFeatures(['condition:castFromZone']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'castFromZone', zone: test.zone });
    }
    case 'castAnotherSameNameThisGame': {
      // CR 601.2i, 400.7 (Approach of the Second Sun): the spells the controller has cast this game, read as the spell of the text resolves.
      if (ctx?.owner !== 'spell') return failure(c, []);
      const blocked = missingFeatures(['condition:castAnotherSameNameThisGame']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'castAnotherSameNameThisGame' });
    }
    case 'sacrificedThisTurn': {
      // CR 701.21a (Evendo Brushrazer): the permanents the controller sacrificed this turn, read from the turn log.
      const blocked = missingFeatures(['condition:sacrificedThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'sacrificedThisTurn',
            ...(test.types === undefined ? {} : { types: test.types as CardType[] }),
            ...(test.token === undefined ? {} : { token: test.token }),
          });
    }
    case 'destroyedThisTurn': {
      // CR 701.8a (Cobra Trap): the permanents of the controller a spell or ability of an opponent destroyed this turn, read from the turn log.
      const blocked = missingFeatures(['condition:destroyedThisTurn']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'destroyedThisTurn',
            ...(test.types === undefined ? {} : { types: test.types as CardType[] }),
            ...(test.notTypes === undefined ? {} : { notTypes: test.notTypes as CardType[] }),
          });
    }
    case 'yourTurn': {
      // CR 611.3a (stage P49, D-206): the active player is the controller, read each time the static ability is looked at.
      const blocked = missingFeatures(['condition:yourTurn']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'yourTurn' });
    }
    case 'yourUpkeep': {
      // CR 503.1 (Eternal Dragon): the upkeep step of a turn of the controller, read as the ability is activated.
      const blocked = missingFeatures(['condition:yourUpkeep']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'yourUpkeep' });
    }
    case 'beforeAttackers': {
      // CR 508.1, 602.5b (Loyal Retainers): every step ahead of the declare attackers step, read as the ability is activated.
      const blocked = missingFeatures(['condition:beforeAttackers']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'beforeAttackers' });
    }
    case 'endOfCombatStep': {
      // CR 511.1, 602.5b (Desert): the end of combat step of any turn, read as the ability is activated.
      const blocked = missingFeatures(['condition:endOfCombatStep']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'endOfCombatStep' });
    }
    case 'opponentsEndStep': {
      // CR 513.1 (Final-Word Phantom): the end step of a turn of an opponent, read where the permission of a `castAsThoughFlash` is used.
      const blocked = missingFeatures(['condition:opponentsEndStep']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'opponentsEndStep' });
    }
    case 'yourMainPhase': {
      // CR 505.1 (stage P41, D-188): the precombat or postcombat main phase of the controller's turn, as the event happens and as the ability resolves.
      const blocked = missingFeatures(['condition:yourMainPhase']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'yourMainPhase' });
    }
    case 'firstEndStep': {
      // CR 513.1: the first end step of the turn.
      const blocked = missingFeatures(['condition:firstEndStep']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'firstEndStep' });
    }
    case 'yourCombatPhase': {
      // CR 506.1 (issue 144): the combat phase of the controller's turn, as the instruction runs.
      const blocked = missingFeatures(['condition:yourCombatPhase']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({
            kind: 'yourCombatPhase',
            ...(test.first === true ? { first: true as const } : {}),
            ...(test.anyTurn === true ? { anyTurn: true as const } : {}),
          });
    }
    case 'playerDealtDamage': {
      // CR 120.3 (stage P34, D-152): the damage the player was dealt by any source this turn.
      const blocked = missingFeatures(['condition:playerDealtDamage']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'playerDealtDamage', player: test.who, atLeast: test.atLeast });
    }
    case 'voteMost': {
      // CR 701.38a (issue 17): "if time gets more votes", read as the instruction comes up; `validateCard` refuses an option the vote before it does not offer.
      const blocked = missingFeatures(['condition:voteMost']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'voteMost', option: test.option });
    }
    case 'allChose': {
      // CR 101.4 (Prisoner's Dilemma): "if each opponent chose silence", read as the instruction comes up; `validateCard` refuses a word the choice before it does not offer.
      const blocked = missingFeatures(['condition:allChose']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'allChose', option: test.option });
    }
    case 'choicesMatch': {
      // CR 101.4 (Expert-Level Safe): "if they match", read as the instruction comes up; `validateCard` refuses it without a choice before it.
      const blocked = missingFeatures(['condition:choicesMatch']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'choicesMatch' });
    }
    case 'voteTied': {
      // CR 701.38a (issue 17): "if the vote is tied": more than one option got the most votes.
      const blocked = missingFeatures(['condition:voteTied']);
      return blocked.length > 0 ? failure(c, blocked) : ok({ kind: 'voteTied' });
    }
    case 'abilityResolvedTimes': {
      // CR 608.2c (Galadriel deck, group 1): read as the instruction comes up, in the effect of a triggered ability.
      const blocked = missingFeatures(['condition:abilityResolvedTimes']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'abilityResolvedTimes', times: test.times });
    }
    case 'abilityActivatedTimes': {
      // CR 602.2, 608.2c (Dragon Whelp): read as the instruction comes up, in the effect of an activated ability.
      const blocked = missingFeatures(['condition:abilityActivatedTimes']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'abilityActivatedTimes', atLeast: test.atLeast });
    }
    case 'ringBearerChosen': {
      // CR 701.54a, 603.4 (Galadriel deck, group 1): the intervening "if" of "whenever the Ring tempts you"; the creature is "other than ~" (the permanent with the ability).
      const blocked = missingFeatures(['condition:ringBearerChosen']);
      return blocked.length > 0
        ? failure(c, blocked)
        : ok({ kind: 'ringBearerChosen', other: true });
    }
    case 'costContainsX':
    case 'sacrificedToActivate':
    case 'lifePaidToActivate':
    case 'loyaltyRemovedToActivate':
    case 'notDeclaredAttacker':
    case 'firstTimeBecameTapped':
    case 'sourceDealtDamageToIt':
    case 'youAreDefendingPlayer':
    case 'damageDealtByType':
    case 'enteredFromGraveyard':
      // D-510 (CR 508.1f): "if it isn't being declared as an attacker" is part of the event of a "becomes tapped" trigger, which the lowering of the trigger reads (`lowerTriggered`);
      // as a condition of anything else there is nothing to read it from.
      return failure(c, []);
    case 'combatDamagedBy': {
      // CR 120.2a (issue 41, D-475): the engine's turn log keeps the card types, the subtypes and the controller of the source of combat damage to a player.
      const blocked = missingFeatures(['condition:combatDamagedBy']);
      if (blocked.length > 0) return failure(c, blocked);
      const test = c.test;
      if (test.kind !== 'combatDamagedBy') return failure(c, []);
      const filter = lowerFilter(test.noun);
      if (!filter.ok) return filter;
      const { types, subtypes, controller, ...rest } = filter.value;
      if (Object.keys(rest).length > 0) return failure(c, []);
      return ok({
        kind: 'combatDamagedBy',
        filter: {
          ...(types === undefined ? {} : { types }),
          ...(subtypes === undefined ? {} : { subtypes }),
          ...(controller === undefined ? {} : { controller }),
        },
      });
    }
    case 'enteredThisTurn': {
      // CR 400.7 (stage P34, D-152): the turn log of the permanents that entered under the controller's control.
      const blocked = missingFeatures(['condition:enteredThisTurn']);
      if (blocked.length > 0) return failure(c, blocked);
      const known = (types: readonly string[] | undefined) =>
        (types ?? []).every((t) => (CARD_TYPES as readonly string[]).includes(t));
      if (!known(test.types) || !known(test.notTypes)) return failure(c, []);
      return ok({
        kind: 'enteredThisTurn',
        count: test.count,
        ...(test.types === undefined ? {} : { types: [...test.types] as CardType[] }),
        ...(test.notTypes === undefined ? {} : { notTypes: [...test.notTypes] as CardType[] }),
        ...(test.subtypes === undefined ? {} : { subtypes: [...test.subtypes] }),
        ...(test.subtypesAnyOf === undefined ? {} : { subtypesAnyOf: [...test.subtypesAnyOf] }),
        ...(test.token === undefined ? {} : { token: test.token }),
        ...(test.other === true ? { other: true as const } : {}),
        ...(test.opponent === true ? { opponent: true as const } : {}),
        ...(test.perOpponent === true ? { perOpponent: true as const } : {}),
      });
    }
    case 'hadCounters':
      // Only the intervening "if" of a trigger about a permanent that left, which the trigger's lowering folds into its filter.
      return failure(c, []);
    case 'castThisWay':
      // Only lowered by `lowerIfCastThisWay` (sentences.ts), which wraps the sentence itself.
      return failure(c, []);
    case 'didPrevious':
    case 'unlessPays':
      return failure(c, missingFeatures([`condition:${test.kind}`]));
    case 'unlessDealsDamage':
      // Only lowered by `lowerUnlessDealsDamage` (sentences.ts), which reads the clause it follows.
      return failure(c, []);
    case 'discardedThisWay': {
      // "If a creature card was discarded this way" (stage P52, D-210, CR 608.2c): what a discard before it in the same text did.
      const blocked = missingFeatures(['condition:thisWayAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({
        kind: 'thisWayAtLeast',
        what:
          test.card === 'artifact'
            ? 'discardedArtifact'
            : test.card === 'land'
              ? 'discardedLand'
              : test.card === 'creature'
                ? 'discardedCreature'
                : 'discardedNoncreature',
        count: 1,
      });
    }
    case 'discardedGreatestThisWay': {
      // "If you discarded the card with the greatest mana value among those cards or tied for greatest" (Cait, Cage Brawler, CR 202.3, 608.2c, 701.9): what the discards before it in the same
      // text did; `validateCard` refuses it with no discard before it.
      const blocked = missingFeatures(['condition:youDiscardedGreatestThisWay']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'youDiscardedGreatestThisWay' });
    }
    case 'excessDamageThisWay': {
      // Bolg of the North (CR 120.10, 608.2c): "If excess damage was dealt this way": the excess of the damage instruction right before it; refused after anything else.
      const blocked = missingFeatures(['condition:thisWayAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.lastEffectKind !== 'dealDamage') return failure(c, []);
      return ok({ kind: 'thisWayAtLeast', what: 'excessDamageDealt', count: 1 });
    }
    case 'searchedThisWay': {
      // "If you search your library this way" (Lorehold group 1, CR 608.2c, 701.23a): what a search before it in the same text did; with no search lowered before it there is nothing to ask.
      const blocked = missingFeatures(['condition:thisWayAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.didSearch !== true) return failure(c, []);
      return ok({ kind: 'thisWayAtLeast', what: 'searched', count: 1 });
    }
    case 'notDrewThisWay': {
      // "If you didn't draw cards this way" (Mr. Foxglove, CR 608.2c, 121.1): the draws before it in the same text are the controller's alone, so "you drew" is "a player drew" of this
      // resolution, and an amount of 0 or an empty library draws none.
      const blocked = missingFeatures(['condition:thisWayAtLeast', 'condition:not']);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.drewBefore !== 'you') return failure(c, []);
      return ok({ kind: 'not', term: { kind: 'thisWayAtLeast', what: 'playersDrew', count: 1 } });
    }
    case 'noCountersRemovedThisWay': {
      // "If no counters were removed this way" (Bounty of the Luxa, CR 608.2c, 122.1): what a removal of counters before it in the same text did; a removal that took none off (no counter,
      // or the permanent gone) leaves the count at 0, so the condition holds. The validation of the card refuses it with no removal before it.
      const blocked = missingFeatures(['condition:thisWayAtLeast', 'condition:not']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({
        kind: 'not',
        term: { kind: 'thisWayAtLeast', what: 'countersRemoved', count: 1 },
      });
    }
    case 'dealtDamageThisWay': {
      // "If a Dinosaur is dealt damage this way" (Marauding Raptor, CR 608.2c, 120.3, 615.6): the one object the `dealDamage` before it dealt damage to is what the filter says, and
      // some damage was dealt to it (damage that was prevented is not dealt, so the engine's `thisWay` count is at least 1). Refused after anything else.
      const blocked = missingFeatures([
        'condition:and',
        'condition:thisWayAtLeast',
        'condition:objectMatches',
      ]);
      if (blocked.length > 0) return failure(c, blocked);
      if (ctx?.damagedRef === null || ctx?.damagedRef === undefined) return failure(c, []);
      const filter = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: test.filter,
        upTo: false,
        plural: false,
        other: false,
        span: c.span,
        rule: c.rule,
      });
      if (!filter.ok) return filter;
      return ok({
        kind: 'and',
        terms: [
          { kind: 'thisWayAtLeast', what: 'damageDealt', count: 1 },
          { kind: 'objectMatches', of: ctx.damagedRef, filter: filter.value },
        ],
      });
    }
    case 'destroyedThisWay': {
      // "If a creature is destroyed this way" (Death Toll deck, CR 608.2c, 701.8): what a destroy before it in the same text did. The engine counts the permanents the destroy really
      // destroyed (an indestructible one, or one a regeneration shield saved, is not counted); the sentence that offers the destroy checks that the permanents it names are creatures.
      const blocked = missingFeatures(['condition:thisWayAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      // "If an artifact is destroyed this way" (Acolyte Hybrid): the engine counts every permanent the destroy destroyed, so the text may only name targets of that one type (anything
      // else is refused, never guessed).
      if (test.type !== undefined) {
        const targets = ctx?.targets ?? [];
        if (
          targets.length === 0 ||
          !targets.every(
            (t) => t.what.kind === 'object' && t.what.filter.types?.join() === test.type,
          )
        ) {
          return failure(c, []);
        }
      }
      return ok({ kind: 'thisWayAtLeast', what: 'destroyed', count: 1 });
    }
    case 'diesThisWay': {
      // "If that creature dies this way" (Saw in Half, CR 700.4, 608.2c): the creature a destroy before it in the same text named, which must be a target of the text.
      const blocked = missingFeatures(['condition:diedThisWay']);
      if (blocked.length > 0) return failure(c, blocked);
      const at = ctx ?? newContext('ability', []);
      const id = test.who.ref ?? '';
      if (!/^t\d+$/.test(id) || !at.targets.some((t) => t.id === id)) return failure(c, []);
      return ok({ kind: 'diedThisWay', of: { kind: 'target', id } });
    }
    case 'discardedSpellThisWay': {
      // "If you discarded an instant or sorcery card this way" (D-358, CR 608.2c): what a discard before it in the same text did.
      const blocked = missingFeatures(['condition:thisWayAtLeast']);
      if (blocked.length > 0) return failure(c, blocked);
      return ok({ kind: 'thisWayAtLeast', what: 'discardedInstantOrSorcery', count: 1 });
    }
    case 'unlessReturn':
      // "... unless you return a land you control to its owner's hand" belongs to the sentence of one instruction, which the lowering of the sentences reads (D-258).
      return failure(c, []);
    case 'notPutOntoBattlefield':
      // "If you don't put it onto the battlefield, put it into your hand" belongs to the pair of sentences of an offer to put a card onto the battlefield, which the lowering of the sentences reads (D-403).
      return failure(c, []);
    case 'youDont':
      // "If you don't, put a +1/+1 counter on ~" belongs to the pair of sentences of a choice from among the cards a mill moved, which the lowering of the sentences reads (D-411).
      return failure(c, []);
    case 'youCant':
      // "If you can't, sacrifice ~" belongs to the pair of sentences of a sacrifice, which the lowering of the sentences reads.
      return failure(c, []);
    case 'declined':
      // "If the player doesn't" belongs to a "may have you" sentence, which the lowering of the sentences reads; anywhere else it is not run.
      return failure(c, []);
    case 'raw':
      return failure(c, []);
  }
}

/** The feature references the condition lowerings can name, for the dimension test. */
export const CONDITION_NEEDS: readonly FeatureRef[] = [
  'condition:controlsAtLeast',
  'condition:thisPowerParity',
  'condition:opponentsAtLeast',
  'condition:opponentPoisonAtLeast',
  'condition:opponentCardsInHand',
  'condition:playersLostAtLeast',
  'condition:kicked',
  'condition:castInOwnMainPhase',
  'condition:additionalCostPaid',
  'condition:revealedOrControlledAsCast',
  'condition:xAtLeast',
  'condition:controlCommander',
  'condition:lifeTotal',
  'condition:cardsInGraveyard',
  'condition:cardsInLibrary',
  'condition:aPlayerCardsInHand',
  'condition:subjectControllerHasMore',
  'condition:subjectControlledByYou',
  'condition:subjectMatches',
  'condition:subjectStat',
  'condition:subjectHadToAttack',
  'condition:subjectEnlisted',
  'condition:subjectGreaterThanEach',
  'condition:putCountersThisTurn',
  'condition:counterPutOnThisThisTurn',
  'condition:subjectPowerLessThanThis',
  'condition:subjectSharesNameWith',
  'condition:triggerPlayerHasMore',
  'condition:triggerPlayerTurn',
  'condition:triggerPlayerAttackedYouLastTurn',
  'condition:damagedDealtExcessThisTurn',
  'condition:triggerPlayerIsOpponent',
  'condition:triggerPlayerStat',
  'condition:sourceHasAnyCounter',
  'condition:triggerPlayerHasMost',
  'condition:triggerPlayerControlsCommander',
  'condition:triggerPlayerControlsAtLeast',
  'condition:thisMatches',
  'condition:escaped',
  'condition:and',
  'condition:or',
  'condition:not',
  'condition:didPrevious',
  'condition:thisWayAtLeast',
  'condition:unlessPays',
  'condition:amountIs',
  'condition:amountIsPrime',
  'condition:amountGreaterThan',
  'condition:playerHasDesignation',
  'condition:playerHasRadCounters',
  'condition:objectMatches',
  'condition:manaValueAtMostAmount',
  'condition:manaValueAtLeastAmount',
  'condition:giftPromised',
  'condition:wasCast',
  'condition:opponentControlsAtLeast',
  'condition:opponentControlsNone',
  'condition:playerAttackedYouLastTurn',
  'condition:controlsGreatest',
  'condition:attackersAttackedYou',
  'condition:attackersAtYouAtLeast',
  'condition:attackedHasMoreLifeThanOtherOpponent',
  'condition:attackedPlayerPoisoned',
  'condition:attackedHasMoreLifeThanYou',
  'condition:noOpponentHasMoreLifeThanAttacked',
  'condition:attackedPlayerHasDesignation',
  'condition:spellCouldTarget',
  'condition:sameNameAtLeast',
  'condition:attackingMostLife',
  'condition:defendingPlayerControlsMostCreatures',
  'condition:defendingPlayerControlsAtLeast',
  'condition:attackersTotalPower',
  'condition:playerDealtDamage',
  'condition:lifeGainedThisTurn',
  'condition:lifeBelowHalfStarting',
  'condition:lifeGainedAndLostThisTurn',
  'condition:youLostLifeThisTurn',
  'condition:aPlayerLostLifeThisTurn',
  'condition:aPlayerDiscardedThisTurn',
  'condition:spellsCastThisTurn',
  'condition:cardsCycledThisTurn',
  'condition:sacrificedThisTurn',
  'condition:destroyedThisTurn',
  'condition:spellsCastLastTurn',
  'condition:attackedWithCreaturesThisTurn',
  'condition:thisAndOthersAttackedThisCombat',
  'condition:thisDealtDamageThisTurn',
  'condition:yourNoncombatDamageThisTurn',
  'condition:thisDealtCombatDamageToPlayerThisTurn',
  'condition:dieResult',
  'condition:dieResultAbove',
  'condition:thisInYourGraveyard',
  'condition:thisSuspended',
  'condition:thisExiled',
  'condition:thisOnBattlefield',
  'condition:thisInCommandOrBattlefield',
  'condition:thisInCommandZone',
  'condition:ownsAndControlsNamed',
  'condition:enteredThisTurn',
  'condition:yourMainPhase',
  'condition:yourCombatPhase',
  'condition:firstEndStep',
  'condition:thisAttackedThisTurn',
  'condition:thisInCombat',
  'condition:thisDiscardedThisTurn',
  'condition:yourTurn',
  'condition:yourUpkeep',
  'condition:beforeAttackers',
  'condition:endOfCombatStep',
  'condition:manaSpentAtLeast',
  'condition:manaSpentLessThanManaValue',
  'condition:manaSpentMoreThanSourcePower',
  'condition:cardLeftYourGraveyard',
  'condition:descendedThisTurn',
  'condition:playedLandThisTurn',
  'condition:castFromZone',
  'condition:castAnotherSameNameThisGame',
  'condition:spellTargets',
  'condition:colorlessManaSpentAtLeast',
  'condition:colorManaSpentAtLeast',
  'condition:controlsRingBearer',
  'condition:thisIsRingBearer',
  'condition:ringTemptedAtLeast',
  'condition:paired',
  // CR 506.4, 509.1g (Sting, the Glinting Dagger): "as long as it's blocking or blocked by a Goblin or Orc".
  'condition:blockingOrBlockedBy',
  'condition:attackingAlone',
  'condition:subjectWasAloneInCombat',
  'condition:notAddedManaWithThisAbility',
  'condition:attachedIsAttacking',
  'condition:attachedControlledByAnother',
  // D-427 (Danitha group 3): "as long as ~ entered this turn".
  'condition:thisEnteredThisTurn',
  // CR 701.37b: "as long as ~ is monstrous".
  'condition:thisMonstrous',
  // CR 702.112b: "as long as ~ is renowned".
  'condition:thisRenowned',
  // CR 702.171b: "attacks while saddled".
  'condition:thisSaddled',
  // D-475 (Gisa deck group 1): "a player was dealt combat damage by a Zombie this turn".
  'condition:combatDamagedBy',
  // Galadriel deck group 1: "this is the second time this ability has resolved this turn", "you chose a creature other than ~ as your Ring-bearer".
  'condition:abilityResolvedTimes',
  'condition:abilityActivatedTimes',
  'condition:ringBearerChosen',
  // Issue 17 (Elven Council): "if time gets more votes", "if the vote is tied".
  'condition:voteMost',
  'condition:voteTied',
  'condition:allChose',
  'condition:choicesMatch',
];
