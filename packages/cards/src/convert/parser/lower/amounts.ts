import type {
  Amount,
  CardType,
  Color,
  DefinedPtAmount,
  ObjectFilter,
  ObjectRef,
  PtAmount,
  StaticPtAmount,
} from '@commander-arena/engine';
import type { IrAmount, IrNoun, IrPtTerm, Span } from '../ir/types';
import { missingFeatures } from './features';
import { colorLetter, lowerFilter, objectRefOf, playerSelectorOf } from './nouns';
import type { LowerContext, LowerResult } from './types';

/**
 * The filter a count or an aggregate reads: the battlefield is the default zone, so a filter on the battlefield says
 * no zone, as the engine's own examples do (D-095).
 */
function countFilter(of: IrNoun): LowerResult<ObjectFilter> {
  const { zone, ...rest } = of.filter;
  return lowerFilter({
    ...of,
    filter: zone === 'battlefield' || zone === undefined ? rest : of.filter,
  });
}

/**
 * The object a stat or a counter is read from (CR 208.1, 122.1): `~`, a target, or the object whose event caused the
 * trigger, from last-known information when it left (CR 608.2h, 113.7a). A spell on the stack has no power
 * (CR 208.1: a creature's), whatever its card says.
 */
function statSource(
  of: IrNoun,
  ctx: LowerContext,
  at: Span,
  rule: string,
): LowerResult<
  Extract<
    ObjectRef,
    {
      kind:
        | 'this'
        | 'target'
        | 'triggerSubject'
        | 'sacrificedCost'
        | 'discardedCost'
        | 'sacrificed'
        | 'movedFrom'
        | 'eachObject'
        | 'linkedExile'
        | 'moved'
        | 'attached';
    }
  >
> {
  // Aspiring Champion: "it deals damage equal to its power" after a reveal that put the card onto the battlefield: the card put (the engine's `moved`).
  if (ctx.searched !== null && of.ref === ctx.searched) {
    const moved = missingFeatures(['selector:moved']);
    if (moved.length > 0) return { ok: false, needs: moved, at, rule };
    return { ok: true, value: { kind: 'moved' }, rule };
  }
  const ref = objectRefOf(of, ctx, { triggerSubject: true, sacrificed: true, movedFrom: true });
  if (!ref.ok) return ref;
  // Redemptor Dreadnought (CR 607.2a, 608.2h): "the power of the exiled card" after "if a card is exiled with it": the card the permanent with the ability exiled with its linked ability.
  if (ref.value.kind === 'linkedExile') {
    return ctx.exiledWithCondition
      ? { ok: true, value: ref.value, rule }
      : { ok: false, needs: [], at, rule };
  }
  // Lothlórien Blade (CR 603.2, 113.7a): in "Whenever equipped creature attacks, ...", "its power" is that of the creature whose attack it was, the trigger's subject.
  if (ref.value.kind === 'attached' && ctx.attachedTrigger) {
    return { ok: true, value: { kind: 'triggerSubject' }, rule };
  }
  if (ref.value.kind === 'target') {
    const id = ref.value.id;
    const spec = ctx.targets.find((t) => t.id === id);
    if (spec?.what.kind === 'object' && spec.what.filter.zone === 'stack') {
      return { ok: false, needs: [], at, rule };
    }
    return { ok: true, value: ref.value, rule };
  }
  // `~` or a target, which the engine reads with last-known information (CR 608.2h): "Exile target creature. Its
  // controller gains life equal to its power." counts the power the creature had. `moved` is not something text
  // can name.
  // "The sacrificed creature" (stage P29, D-133): what the cost of the activated ability sacrificed.
  if (
    ref.value.kind === 'this' ||
    ref.value.kind === 'triggerSubject' ||
    ref.value.kind === 'sacrificedCost' ||
    ref.value.kind === 'discardedCost' ||
    ref.value.kind === 'sacrificed' ||
    ref.value.kind === 'movedFrom' ||
    ref.value.kind === 'eachObject' ||
    // Pain for All (CR 303.4b, 608.2h): "enchanted creature deals damage equal to its power": the attached creature, as it is or as it last was.
    ref.value.kind === 'attached'
  ) {
    return { ok: true, value: ref.value, rule };
  }
  return { ok: false, needs: [], at, rule };
}

/**
 * "the power of the creature that died" (Death's Presence, CR 603.10a, 608.2h): the words name the creature a dies trigger is about, so they are read only in the body of one
 * (anywhere else "that died" is about something the text does not say, and the amount stays unread).
 */
function isDiedCreatureWords(of: IrNoun, ctx: LowerContext): boolean {
  return of.det === 'triggerSubject' && /that died$/u.test(of.filter.raw ?? '') && !ctx.diesTrigger;
}

/**
 * D-586 (CR 602.2b, 701.21a): whether `amount` ("for each artifact sacrificed this way") counts what the cost of the activated ability sacrificed: the cost sacrifices one or more
 * permanents of the kind the words name (or "permanent"), and the words are not "that many" (which counts what an instruction did).
 */
export function isCostSacrificeCount(
  amount: Extract<IrAmount, { kind: 'thisWay' }>,
  ctx: LowerContext,
): boolean {
  if (ctx.costSacrifice === null || amount.what !== 'sacrificed' || amount.thatMany === true) {
    return false;
  }
  const [word] = amount.words;
  return word === 'permanent' || word === ctx.costSacrifice;
}

/**
 * An amount (CR 107.1 numbers, 107.3 X, 208.1 power, 202.3 mana value). X (stage P16, D-103) needs
 * `amount:x` and marks the context (`usesX`): the caller decides whether the text has an X to read,
 * a spell or an activated ability whose cost has one (CR 107.3a), and refuses it anywhere else (a
 * triggered or static ability, CR 107.3j); `validateCard` is the last gate. An X that the sentence defines ("where X
 * is the number of Zombies you control", stage P28, CR 107.3c) is that amount, written into each slot that says X.
 * `countOf` (D-095) is the number of objects a filter matches, counted as the instruction runs (CR 608.2c): the
 * battlefield is the default zone, so a filter on the battlefield says no zone, as the engine's own examples do.
 * Since stage P28 (D-131) the amounts that read the game follow: the toughness of an object, the counters on one, the
 * greatest or the total of a stat among a group, devotion, the colors of the commanders, half, multiples and sums of
 * those, the opponents who have more than you and what an earlier instruction did.
 */
export function lowerAmount(
  amount: IrAmount,
  ctx: LowerContext,
  rule: string,
): LowerResult<Amount> {
  const needs = (kind: string): LowerResult<Amount> | null => {
    const missing = missingFeatures([`amount:${kind}` as 'amount:x']);
    return missing.length > 0 ? { ok: false, needs: missing, at: amount.span, rule } : null;
  };
  switch (amount.kind) {
    case 'number':
      return { ok: true, value: amount.value, rule };
    case 'x': {
      // CR 107.3f, 603.12 (Rose Room Treasurer): in the reflexive ability of "you may pay {X}", X is the number paid, which the event of the ability carries.
      if (ctx.payXReflexive) {
        const paid = needs('triggerDamage');
        return paid ?? { ok: true, value: { kind: 'triggerDamage' }, rule };
      }
      const defined = ctx.xIs;
      if (defined !== null) {
        // An X defined "as you activate this ability" is the number of targets only.
        if (defined.amount.kind === 'asActivated')
          return { ok: false, needs: [], at: amount.span, rule };
        // CR 107.3c: X is what the text defines it as, wherever the sentence reads it.
        defined.used = true;
        ctx.xIs = null;
        try {
          return lowerAmount(defined.amount, ctx, rule);
        } finally {
          ctx.xIs = defined;
        }
      }
      // CR 107.3m (Hylda group 3): in the enters trigger of the permanent itself X is the X of the spell it came from, which no announcement of the ability gives.
      if (ctx.entersX) {
        const blockedEntered = needs('enteredX');
        return blockedEntered ?? { ok: true, value: { kind: 'enteredX' }, rule };
      }
      // CR 701.37c (Death Kiss): in the becomes monstrous trigger of the permanent itself X is the X of the monstrosity that made it monstrous.
      if (ctx.monstrousX) {
        const blockedMonstrous = needs('monstrousX');
        return blockedMonstrous ?? { ok: true, value: { kind: 'monstrousX' }, rule };
      }
      // CR 702.37e, 107.3 (Bane of the Living): in the turned face up trigger of the permanent itself X is the X paid for the morph cost that turned it up.
      if (ctx.turnedUpX) {
        const blockedTurnedUp = needs('turnedUpX');
        return blockedTurnedUp ?? { ok: true, value: { kind: 'turnedUpX' }, rule };
      }
      // CR 107.3 (Quandrix Unlimited group E): in a cast trigger of a spell with {X} in its mana cost, X is the X of the spell that was cast.
      if (ctx.castTriggerX) {
        const blockedCast = needs('triggerSpellX');
        return blockedCast ?? { ok: true, value: { kind: 'triggerSpellX' }, rule };
      }
      // CR 702.29a, 107.3 (issue 81, Shark Typhoon): in "When you cycle this card", X is the X announced for the cycling cost.
      if (ctx.cycleTriggerX) {
        const blockedCycle = needs('triggerCycleX');
        return blockedCycle ?? { ok: true, value: { kind: 'triggerCycleX' }, rule };
      }
      const blocked = needs('x');
      if (blocked !== null) return blocked;
      ctx.usesX = true;
      return { ok: true, value: { kind: 'x' }, rule };
    }
    case 'powerOf': {
      // CR 208.4b (Curie, Emergent Intelligence): "equal to its base power".
      const blocked = needs(amount.base === true ? 'basePowerOf' : 'powerOf');
      if (blocked !== null) return blocked;
      if (isDiedCreatureWords(amount.of, ctx))
        return { ok: false, needs: [], at: amount.span, rule };
      const of = statSource(amount.of, ctx, amount.span, rule);
      if (!of.ok) return of;
      return {
        ok: true,
        value: { kind: amount.base === true ? 'basePowerOf' : 'powerOf', of: of.value },
        rule,
      };
    }
    case 'toughnessOf': {
      const blocked = needs('toughnessOf');
      if (blocked !== null) return blocked;
      if (isDiedCreatureWords(amount.of, ctx))
        return { ok: false, needs: [], at: amount.span, rule };
      const of = statSource(amount.of, ctx, amount.span, rule);
      if (!of.ok) return of;
      return { ok: true, value: { kind: 'toughnessOf', of: of.value }, rule };
    }
    case 'countersOn': {
      const blocked = needs('countersOn');
      if (blocked !== null) return blocked;
      const of = statSource(amount.of, ctx, amount.span, rule);
      if (!of.ok) return of;
      // "if it has eight or more night counters on it, remove all of them": the counters of this kind on this object are what "them" names.
      if (amount.counter !== undefined && amount.kinds !== true) {
        ctx.countedCounters = { of: of.value, counter: amount.counter };
      }
      return {
        ok: true,
        value: {
          kind: 'countersOn',
          of: of.value,
          ...(amount.counter === undefined ? {} : { counter: amount.counter }),
          ...(amount.kinds === true ? { kinds: true as const } : {}),
        },
        rule,
      };
    }
    case 'manaValueOf': {
      // Issue 345 (Tavern Brawler, CR 202.3, 608.2h): "exile the top card of your library. ~ gets +X/+0 until end of turn, where X is that card's mana value": the card the instruction
      // before it exiled (`moved`), whose mana value is read as the effect runs.
      // CR 701.20a, 400.7j, 202.3: "Reveal the top card of your library. Draw cards equal to that card's mana value", "Exile the top card of your library. Create a number of tokens equal to
      // that card's mana value": the binding pass names the card an earlier instruction revealed or exiled `moved`; a card with no mana cost has mana value 0 and an empty `moved` is 0.
      if (amount.of.det === 'anaphor' && (ctx.exiled === 'top' || amount.of.ref === 'moved')) {
        const blockedMoved = needs('manaValueOf');
        if (blockedMoved !== null) return blockedMoved;
        return { ok: true, value: { kind: 'manaValueOf', of: { kind: 'moved' } }, rule };
      }
      // CR 202.3, 603.12, 608.2c (Summon: Kujata): "When you discard a card this way, ~ deals damage equal to that card's mana value to each opponent": the engine's `thisWay` `discardedValue`, the mana
      // value of the card the discard before the reflexive ability discarded (read from the hand, before it left).
      if (amount.of.det === 'anaphor' && amount.of.ref === 'discarded') {
        if (!ctx.discardedCardValue) return { ok: false, needs: [], at: amount.span, rule };
        const blockedValue = needs('thisWay');
        if (blockedValue !== null) return blockedValue;
        return { ok: true, value: { kind: 'thisWay', what: 'discardedValue' }, rule };
      }
      // CR 701.9a, 608.2c (Spellbound Dragon): "Draw a card, then discard a card. ... where X is the discarded card's mana value": the card the instruction before discarded, which the
      // engine's `thisWay` `discardedValue` counts; with no discard before it the words are about a cost (`discardedCost`, below).
      if (amount.of.det === 'discardedCost' && ctx.discards === 'oneCard') {
        const blockedValue = needs('thisWay');
        if (blockedValue !== null) return blockedValue;
        return { ok: true, value: { kind: 'thisWay', what: 'discardedValue' }, rule };
      }
      const of = objectRefOf(amount.of, ctx, { triggerSubject: true, sacrificed: true });
      if (!of.ok) return of;
      const blocked = needs('manaValueOf');
      if (blocked !== null) return blocked;
      // An object an earlier instruction named (a target): the engine's tests read the mana
      // value of a target that stays, one that moved and one that was countered (CR 202.3,
      // 608.2h); or (stage P37, D-180, CR 202.3, 601.2i) the object whose event caused the trigger, "that spell's mana value" of a cast
      // trigger, which `validateCard` accepts for a spell on the stack. The mana value of `~` itself is not something a rule reads.
      // Issue 144 (Boast, CR 202.3, 602.2c, 113.7a): or the permanent the cost of the activated ability sacrificed, as it last was.
      if (
        of.value.kind !== 'target' &&
        of.value.kind !== 'triggerSubject' &&
        of.value.kind !== 'sacrificedCost' &&
        of.value.kind !== 'discardedCost' &&
        of.value.kind !== 'sacrificed'
      ) {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      return {
        ok: true,
        value: {
          kind: 'manaValueOf',
          of: of.value,
          ...(amount.total === true ? { total: true as const } : {}),
        },
        rule,
      };
    }
    case 'colorsOf': {
      // Issue 145 (Ancient Cornucopia, CR 105.2, 601.2i): the colors of the spell whose cast caused the trigger, or of a target.
      const of = objectRefOf(amount.of, ctx, { triggerSubject: true });
      if (!of.ok) return of;
      const blocked = needs('colorsOf');
      if (blocked !== null) return blocked;
      if (of.value.kind !== 'target' && of.value.kind !== 'triggerSubject') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      return { ok: true, value: { kind: 'colorsOf', of: of.value }, rule };
    }
    case 'sacrificedToughness': {
      // CR 701.21a, 113.7a (Danse Macabre): the creature the controller sacrificed earlier in this text, as it last was on the battlefield; refused when no sacrifice came before it.
      const blocked = needs('toughnessOf');
      if (blocked !== null) return blocked;
      const sacrificed = missingFeatures(['selector:sacrificed']);
      if (sacrificed.length > 0) return { ok: false, needs: sacrificed, at: amount.span, rule };
      if (!ctx.sacrificedEarlier) return { ok: false, needs: [], at: amount.span, rule };
      return {
        ok: true,
        value: { kind: 'toughnessOf', of: { kind: 'sacrificed', byController: true } },
        rule,
      };
    }
    case 'otherDieResult': {
      // CR 706.3 (Reckless Endeavor): "the other result" of the two dice rolled before in the same text; refused when no such roll came before it.
      const blocked = needs('otherDieResult');
      if (blocked !== null) return blocked;
      if (!ctx.twoDice) return { ok: false, needs: [], at: amount.span, rule };
      return { ok: true, value: { kind: 'otherDieResult' }, rule };
    }
    case 'dieResult': {
      // "Scry X, where X is the result" (Galadriel deck group 3, CR 706.2, 706.3b): the natural result of the die the text rolled before, read by the instructions after the roll in
      // the same sequence; a result with no roll before it in the text is refused, as `validateCard` does.
      const blocked = needs('dieResult');
      if (blocked !== null) return blocked;
      if (ctx.dieSides === null) return { ok: false, needs: [], at: amount.span, rule };
      return { ok: true, value: { kind: 'dieResult' }, rule };
    }
    case 'amassedArmyPower': {
      // Surrounded by Orcs (CR 701.47a, 701.47b, 208.1): "the amassed Army" is the Army creature the amass before it in the same text chose, which the engine's `amass` leaves as what the
      // resolution moved (`moved`), even when no counter was put on it. Refused after any other instruction, as the Army is only named by the amass just before.
      // Foray of Orcs (CR 603.12): in the reflexive ability of "Amass Orcs 2. When you do, ...", the Army the ability carries from the amass.
      if (ctx.lastEffectKind !== 'amass' && !ctx.amassReflexive) {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const blocked = needs('powerOf');
      if (blocked !== null) return blocked;
      const moved = missingFeatures(['selector:moved']);
      if (moved.length > 0) return { ok: false, needs: moved, at: amount.span, rule };
      return { ok: true, value: { kind: 'powerOf', of: { kind: 'moved' } }, rule };
    }
    case 'countersRemovedAsCost': {
      // "where X is the number of charge counters removed this way" (Geometric Nexus, CR 602.2b, 122.1): the counters the `removeAllCounters` cost of this activated ability took off its source.
      // The cost must remove counters of the kind the text names; `validateCard` refuses the amount in any other ability.
      if (ctx.costRemovedAll === null || ctx.costRemovedAll !== amount.counter) {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const blocked = needs('countersRemovedAsCost');
      return blocked ?? { ok: true, value: { kind: 'countersRemovedAsCost' }, rule };
    }
    case 'lifePaidAsEntered': {
      // "where X is the life paid as ~ entered" (Phyrexian Processor, CR 119.4, 614.12): the amount the permanent paid as it entered; `validateCard` checks the card pays life as it enters.
      const blocked = needs('lifePaidAsEntered');
      return blocked ?? { ok: true, value: { kind: 'lifePaidAsEntered' }, rule };
    }
    case 'triggerDamage': {
      // "The amount of life you gained" is the life of a life gain event, so it means nothing in the body of any other ability (CR 119.9).
      if (amount.life === true && !ctx.lifeGainTrigger)
        return { ok: false, needs: [], at: amount.span, rule };
      // "The number of cards looked at while scrying this way" is the number of a scry event (CR 701.22), so it means nothing in the body of any other ability.
      if (amount.scry === true && !ctx.scryTrigger)
        return { ok: false, needs: [], at: amount.span, rule };
      // "The number of nonland cards milled this way" is the number of a milled event of the same kind of cards (CR 701.17a), so it means nothing in the body of any other ability.
      if (amount.milled !== undefined) {
        if (ctx.milledTrigger !== amount.milled)
          return { ok: false, needs: [], at: amount.span, rule };
        const blocked = needs('triggerDamage');
        return blocked ?? { ok: true, value: { kind: 'triggerDamage' }, rule };
      }
      // CR 120.10 (Overclocked Electromancer): after "if that creature was dealt excess damage this turn", "that excess damage" is the excess the creature the trigger's combat
      // damage was dealt to has been dealt this turn.
      if (amount.excess === true && ctx.combatDamageToCreatureTrigger) {
        const blocked = needs('damagedExcessThisTurn');
        return blocked ?? { ok: true, value: { kind: 'damagedExcessThisTurn' }, rule };
      }
      // Bolg of the North (CR 120.10, 608.2c): after "If excess damage was dealt this way", "that excess damage" is the excess the damage instruction right before it dealt.
      if (
        amount.excess === true &&
        !ctx.excessDamageTrigger &&
        ctx.lastEffectKind === 'dealDamage'
      ) {
        const blocked = needs('thisWay');
        return blocked ?? { ok: true, value: { kind: 'thisWay', what: 'excessDamageDealt' }, rule };
      }
      // "That excess damage" is the amount of a "dealt excess damage" trigger (CR 120.10), so it means nothing in the body of any other ability.
      if (amount.excess === true && !ctx.excessDamageTrigger)
        return { ok: false, needs: [], at: amount.span, rule };
      // "Put them into their owner's graveyard, then ~ deals that much damage to each opponent" (Valakut Exploration, CR 608.2c): after the cards "exiled with ~" were moved, "that much" is
      // how many were moved, not the damage of an event.
      if (ctx.exiledWithCondition && ctx.lastEffectKind === 'moveToZone') {
        const moved = needs('movedCount');
        if (moved !== null) return moved;
        return { ok: true, value: { kind: 'movedCount' }, rule };
      }
      // CR 608.2c (Vengeful Regrowth): "Return up to three target land cards ... to the battlefield. Create that many ... tokens": after cards were moved, "that many" is how many.
      if (
        amount.thatMany === true &&
        ctx.lastEffectKind === 'moveToZone' &&
        ctx.owner === 'spell'
      ) {
        const moved = needs('movedCount');
        if (moved !== null) return moved;
        return { ok: true, value: { kind: 'movedCount' }, rule };
      }
      // CR 608.2c, 701.13a (Day of the Dragons): "Exile all creatures you control. Then create that many ... tokens": right after an `exile`, "that many" is how many permanents it exiled
      // (the engine's `movedCount`, the tokens that ceased to exist in exile included), not the amount of an event.
      if (amount.thatMany === true && ctx.lastEffectKind === 'exile') {
        const moved = needs('movedCount');
        if (moved !== null) return moved;
        return { ok: true, value: { kind: 'movedCount' }, rule };
      }
      // CR 608.2c, 701.21a (Angelic Aberration): "sacrifice any number of creatures ... Create that many ... tokens": right after an instruction that sacrificed, "that many" is
      // how many permanents it sacrificed (the engine's `thisWay`), not the amount of an event.
      if (amount.thatMany === true && ctx.lastEffectKind === 'sacrifice') {
        const sacrificed = needs('thisWay');
        if (sacrificed !== null) return sacrificed;
        return { ok: true, value: { kind: 'thisWay', what: 'sacrificed' }, rule };
      }
      // CR 608.2c, 122.1 (Ashling the Pilgrim): "remove all +1/+1 counters from ~, and it deals that much damage ...": right after an instruction that removed all the counters of a kind,
      // "that much" is how many it removed (the engine's `thisWay`), not the amount of an event.
      if (
        amount.thatMany !== true &&
        amount.life !== true &&
        amount.scry !== true &&
        amount.excess !== true &&
        ctx.lastEffectKind === 'removeAllCounters'
      ) {
        const removed = needs('thisWay');
        if (removed !== null) return removed;
        return { ok: true, value: { kind: 'thisWay', what: 'countersRemoved' }, rule };
      }
      // "You gain that much life" (stage P29, D-133): the damage of the event that caused the trigger; `validateCard`
      // checks the trigger is one that has it.
      const blocked = needs('triggerDamage');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'triggerDamage' }, rule };
    }
    case 'aurasAttachedToIt': {
      // CR 603.10a, 113.7a (D-654): read from the last-known information of the permanent the trigger is about; `validateCard` refuses it where the trigger has none.
      const blocked = needs('aurasAttachedToTriggerSubject');
      if (blocked !== null) return blocked;
      return {
        ok: true,
        value: { kind: 'aurasAttachedToTriggerSubject', controlledBy: 'you' },
        rule,
      };
    }
    case 'triggerAttackerCount': {
      const blocked = needs('triggerAttackerCount');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'triggerAttackerCount' }, rule };
    }
    case 'blockersOfTriggerSubject': {
      // CR 509.1h (She-Hulk, Wallbreaker): "for each creature blocking it"; `validateCard` refuses it where the trigger is not about a creature becoming blocked.
      const blocked = needs('blockersOfTriggerSubject');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'blockersOfTriggerSubject' }, rule };
    }
    case 'cardTypesAmongThoseCards': {
      // CR 205.2a, 603.2c: "for each card type among those cards": the cards of a batch trigger; `validateCard` refuses it where the trigger has no cards.
      const blocked = needs('cardTypesAmongTriggerCards');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'cardTypesAmongTriggerCards' }, rule };
    }
    case 'triggerDamagedPlayerCount': {
      const blocked = needs('triggerDamagedPlayerCount');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'triggerDamagedPlayerCount' }, rule };
    }
    case 'triggerTargetCount': {
      const blocked = needs('triggerTargetCount');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'triggerTargetCount' }, rule };
    }
    case 'timesKicked': {
      // CR 702.33c: the engine counts the kicks of the source, the spell or the permanent. "It" is the
      // source only in an ability about the source itself (an enters trigger of ~), as for the
      // condition "it was kicked"; in a spell "it" may be a target, so only "~" is read there.
      const blocked = needs('timesKicked');
      if (blocked !== null) return blocked;
      if (amount.who === 'it' && !ctx.itIsSelf) {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      return { ok: true, value: { kind: 'timesKicked' }, rule };
    }
    case 'timesMutated': {
      // CR 702.140c, 730.2: the merges of the permanent the ability is on; "~" is the source.
      const blocked = needs('timesMutated');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'timesMutated' }, rule };
    }
    case 'manaSpent': {
      // "the amount of mana spent to cast it" (stage P39, D-184, CR 601.2h): the spell the ability belongs to, which the engine reads in "When you cast
      // this spell" only (the spell is the source there); "it" is that spell only when the ability is about the source itself.
      const blocked = needs('manaSpent');
      if (blocked !== null) return blocked;
      // D-646 (CR 601.2h, 113.7a): "the amount of mana spent to cast that spell": the spell that caused a "whenever you cast" trigger, read from the spell as it is or as it last was.
      if (amount.who === 'thatSpell') {
        // The colors of the mana spent on "that spell" are not read (the engine reads them of the spell itself).
        if (!ctx.castTrigger || amount.colors === true) {
          return { ok: false, needs: [], at: amount.span, rule };
        }
        return { ok: true, value: { kind: 'manaSpent', of: { kind: 'triggerSubject' } }, rule };
      }
      // D-260: the effect of a spell reads it too, of the spell itself ("... for each {S} spent to cast ~", the card's own name): the engine reads the stack data of
      // the spell that is resolving.
      const ofSpell = ctx.owner === 'spell' && amount.who === 'self';
      // CR 400.7d, 601.2h (Jeleva): the permanent's own enters trigger reads the total spent on the spell it came from; only the total is kept.
      const ofEntered =
        ctx.entersX &&
        amount.who === 'self' &&
        amount.fromType === undefined &&
        amount.snow === undefined &&
        amount.colors === undefined;
      if (!(ctx.selfCast || ofSpell || ofEntered) || (amount.who === 'it' && !ctx.itIsSelf)) {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      return {
        ok: true,
        value: {
          kind: 'manaSpent',
          ...(amount.fromType === undefined ? {} : { fromType: amount.fromType }),
          ...(amount.snow === true ? { snow: true as const } : {}),
          // "the number of colors of mana spent to cast ~" (Converge, issue 310, CR 105.1).
          ...(amount.colors === true ? { colors: true as const } : {}),
        },
        rule,
      };
    }
    case 'lifeLostThisWay': {
      // CR 702.101a: the engine reads the life lost by a `loseLife` of the same text before this amount
      // (`validateCard` refuses it anywhere else); `lowerSentences` checks the order and refuses the rest.
      const blocked = needs('lifeLostThisWay');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'lifeLostThisWay' }, rule };
    }
    case 'lifeLostThisTurn': {
      // CR 119.3 (D-365): the engine reads each affected player's own life lost this turn; `playerVerb` refuses it for any instruction but a
      // `loseLife` of a player other than "you" (`validateCard` refuses it elsewhere).
      const blocked = needs('lifeLostThisTurn');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'lifeLostThisTurn' }, rule };
    }
    case 'attackersOfAffected': {
      // CR 508.1b (issue 101): each affected player's own count of the creatures attacking them; refused for any instruction but a `loseLife` of a player other than "you".
      const blocked = needs('attackersOfAffected');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'attackersOfAffected' }, rule };
    }
    case 'cardsInHandOfAffected': {
      // CR 402.1: the engine reads each player's own hand as the damage is dealt to them; the damage lowering refuses it where the recipients are not players, and
      // `validateCard` refuses it in any other amount.
      const blocked = needs('cardsInHandOfAffected');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'cardsInHandOfAffected' }, rule };
    }
    case 'lifeGainedOrLostThisTurn':
    case 'controllerLifeLostThisTurn':
    case 'opponentsLifeLostThisTurn':
    case 'lifeBelowStarting':
    case 'lifeGainedThisTurn': {
      const blocked = needs(amount.kind);
      return blocked ?? { ok: true, value: { kind: amount.kind }, rule };
    }
    case 'enteredThisTurn':
    case 'diedThisTurn': {
      const blocked = needs(amount.kind);
      if (blocked !== null) return blocked;
      // CR 700.9 (modified): the deaths record whether the permanent was modified as it left.
      const modified = amount.kind === 'diedThisTurn' && amount.modified === true;
      if (modified) {
        const missing = missingFeatures(['selector:modified']);
        if (missing.length > 0) return { ok: false, needs: missing, at: amount.span, rule };
      }
      return {
        ok: true,
        value: {
          kind: amount.kind,
          controller: amount.controller,
          ...(amount.types === undefined ? {} : { types: amount.types as readonly CardType[] }),
          ...(amount.token === undefined ? {} : { token: amount.token }),
          ...(modified ? { modified: true as const } : {}),
          ...(amount.kind === 'diedThisTurn' && amount.subtype !== undefined
            ? { subtype: amount.subtype }
            : {}),
          ...(amount.kind === 'diedThisTurn' && amount.notSubtype !== undefined
            ? { notSubtype: amount.notSubtype }
            : {}),
          ...(amount.kind === 'diedThisTurn' && amount.leftBattlefield === true
            ? { leftBattlefield: true as const }
            : {}),
          ...(amount.kind === 'diedThisTurn' && amount.intoYourGraveyard === true
            ? { intoYourGraveyard: true as const }
            : {}),
        },
        rule,
      };
    }
    case 'countersOnGroup':
      // "for each +1/+1 counter among other creatures you control" (Ascendant Acolyte, CR 122.1, 614.12): the counters of one kind on the objects a group names, added together, as the
      // engine's `aggregate` of the stat `counters` with that kind. A characteristic-defining ability reads it through `lowerDefinedPt` (Moira Brown) instead.
      return lowerAmount(
        {
          kind: 'aggregate',
          how: 'total',
          stat: 'counters',
          counter: amount.counter,
          of: amount.of,
          span: amount.span,
        },
        ctx,
        rule,
      );
    case 'attackersGreatestPower': {
      // CR 508.1, 603.2: the creatures the attack declaration of an `attackBatch` trigger held, read as the ability resolves; `validateCard` refuses it in any other ability.
      const blocked = needs('attackersGreatestPower');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'attackersGreatestPower' }, rule };
    }
    case 'greatestAmongSacrificed': {
      // CR 701.21a, 608.2h: what the sacrifices earlier in the sequence sacrificed, as they last were; `validateCard` refuses it where no sacrifice comes before.
      const blocked = needs('greatestAmongSacrificed');
      if (blocked !== null) return blocked;
      return {
        ok: true,
        value: {
          kind: 'greatestAmongSacrificed',
          stat: amount.stat,
          ...(amount.total === true ? { total: true as const } : {}),
        },
        rule,
      };
    }
    case 'cardsDrawnThisTurn': {
      // CR 121.1 (D-450): the cards the controller has drawn so far this turn, counted as the instruction runs; `validateCard` refuses it in a static ability.
      const blocked = needs('cardsDrawnThisTurn');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'cardsDrawnThisTurn' }, rule };
    }
    case 'diedBatchTotalPower': {
      // The Skullspore Nexus (CR 603.10a): the power of the creatures of a batch that died; `validateCard` refuses it outside a `diesBatch` trigger.
      const blocked = needs('diedBatchTotalPower');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'diedBatchTotalPower' }, rule };
    }
    case 'greatestCardsDrawnByAnOpponent': {
      // CR 121.1, 614.12 (Thought Sponge): the most cards one other player has drawn so far this turn; `validateCard` allows it only as an enters-with count.
      const blocked = needs('greatestCardsDrawnByAnOpponent');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'greatestCardsDrawnByAnOpponent' }, rule };
    }
    case 'cardsDiscardedThisTurn': {
      // CR 701.9a (Living Laser): the cards the controller has discarded so far this turn, counted as the instruction runs; `validateCard` refuses it in a static ability.
      const blocked = needs('cardsDiscardedThisTurn');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'cardsDiscardedThisTurn' }, rule };
    }
    case 'greatestDamageThisTurn': {
      // CR 120.3 (Impact Resonance): the most damage one source has dealt one permanent or player so far this turn; `validateCard` refuses it in a static ability.
      const blocked = needs('greatestDamageThisTurn');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'greatestDamageThisTurn' }, rule };
    }
    case 'creaturesAttackedThisTurn': {
      // CR 508.1 (Rowdy Research): the different creatures declared as attackers this turn, read as the cost is determined; `validateCard` refuses it in a static ability's power.
      const blocked = needs('creaturesAttackedThisTurn');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'creaturesAttackedThisTurn' }, rule };
    }
    case 'creaturesDealtCombatDamageThisTurn': {
      // CR 510.2, 113.7a (Excess): the different creatures the controller controlled as they dealt combat damage to a player this turn, read from the turn log.
      const blocked = needs('creaturesDealtCombatDamageThisTurn');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'creaturesDealtCombatDamageThisTurn' }, rule };
    }
    case 'opponentsCombatDamagedThisTurn': {
      // CR 510.2, 120.2a (Tymna the Weaver): the different opponents dealt combat damage this turn, read from the turn log.
      const blocked = needs('opponentsCombatDamagedThisTurn');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'opponentsCombatDamagedThisTurn' }, rule };
    }
    case 'opponentsAttackedThisTurn': {
      // CR 508.1b, 508.6 (Korok, Liberated Rage): the different opponents attacked as players this turn, counted as the ability resolves.
      const blocked = needs('opponentsAttackedThisTurn');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'opponentsAttackedThisTurn' }, rule };
    }
    case 'energyPaidOrLostThisTurn': {
      // CR 107.14 (Blaster Hulk, Izzet Generatorium): the energy the controller paid or lost this turn, read as the cost is determined or the ability is activated.
      const blocked = needs('energyPaidOrLostThisTurn');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'energyPaidOrLostThisTurn' }, rule };
    }
    case 'revealedCard': {
      // CR 608.2h, 701.20a (Disaster Radius): only a spell's own text has the card its additional cost revealed; `validateCard` checks the face lists that cost.
      if (ctx.owner !== 'spell') return { ok: false, needs: [], at: amount.span, rule };
      const blocked = needs('revealedCard');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'revealedCard', stat: amount.stat }, rule };
    }
    case 'greatestNoted':
      // Only a defined power or toughness reads the notes (`lowerDefinedPt`); anywhere else it is not lowered.
      return { ok: false, needs: [], at: amount.span, rule };
    case 'partySize': {
      // CR 700.8 (Archpriest of Iona, Malakir Blood-Priest): the party of the controller, counted as the instruction runs.
      const blocked = needs('partySize');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'partySize' }, rule };
    }
    case 'experienceCounters': {
      // CR 122.1 (Meren of Clan Nel Toth): the experience counters the controller has now, read as the instruction runs; `validateCard` refuses it in a static ability.
      const blocked = needs('experienceCounters');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'experienceCounters' }, rule };
    }
    case 'damageDealtToOpponentsThisTurn': {
      // CR 120.3, 102.2, 101.4 (Notorious Throng): the damage dealt to each opponent of the controller so far this turn, added up, read as the instruction runs.
      const blocked = needs('damageDealtToThisTurn');
      if (blocked !== null) return blocked;
      return {
        ok: true,
        value: {
          kind: 'damageDealtToThisTurn',
          player: { kind: 'eachOpponent' },
          ...(amount.noncombat === true ? { noncombat: true as const } : {}),
        },
        rule,
      };
    }
    case 'radCounters': {
      // CR 122.1i, 728.1 (Mariposa Military Base, Vault 12: The Necropolis): the rad counters of the controller or of every player, read as the instruction runs or as the cost is determined.
      const blocked = needs('radCounters');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'radCounters', players: { kind: amount.players } }, rule };
    }
    case 'countersAmongPlayersAndPermanents': {
      // CR 122.1, 601.2f (Lumbering Megasloth): every counter on a battlefield permanent and on a player, read as the cost is determined.
      const blocked = needs('countersOnPlayers') ?? needs('aggregate') ?? needs('sum');
      if (blocked !== null) return blocked;
      return {
        ok: true,
        value: {
          kind: 'sum',
          of: [
            { kind: 'aggregate', how: 'total', stat: 'counters', filter: {} },
            { kind: 'countersOnPlayers' },
          ],
        },
        rule,
      };
    }
    case 'energyCounters': {
      // CR 107.14, 122.1 (Razorfield Ripper): the energy counters the controller has now, read as the instruction runs; `validateCard` refuses it in a static ability.
      const blocked = needs('energyCounters');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'energyCounters' }, rule };
    }
    case 'spellsCastThisTurn': {
      // CR 601.2i (D-638): the spells the controller has cast so far this turn, counted as the instruction runs; `validateCard` refuses it in a static ability.
      const blocked = needs('spellsCastThisTurn');
      if (blocked !== null) return blocked;
      return {
        ok: true,
        value: {
          kind: 'spellsCastThisTurn',
          ...(amount.ofTypes === undefined
            ? {}
            : { ofTypes: amount.ofTypes as readonly CardType[] }),
          ...(amount.otherThanThis === true ? { otherThanThis: true as const } : {}),
          ...(amount.notFromHand === true ? { notFromHand: true as const } : {}),
          ...(amount.everySeat === true ? { everySeat: true as const } : {}),
        },
        rule,
      };
    }
    case 'cardsToGraveyardThisTurn': {
      // CR 404.1 (issue 102, Welcome the Dead): the controller's cards put into a graveyard this turn from the zones named; `validateCard` refuses it in a static ability.
      const blocked = needs('cardsToGraveyardThisTurn');
      if (blocked !== null) return blocked;
      // "their graveyard" is the enchanted player's: only an Aura has one.
      if (amount.anywhere !== undefined && !ctx.faceSubtypes.includes('Aura')) {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      // Cruel Calculations (CR 404.1): "target player's graveyard" is the graveyard of the player the noun names.
      const owner = amount.of === undefined ? null : playerSelectorOf(amount.of, ctx);
      if (owner !== null && !owner.ok) return owner;
      return {
        ok: true,
        value: {
          kind: 'cardsToGraveyardThisTurn',
          from: amount.from,
          ...(amount.anywhere === undefined ? {} : { anywhere: amount.anywhere }),
          ...(owner === null ? {} : { player: owner.value }),
        },
        rule,
      };
    }
    case 'greatestManaValueCast': {
      // CR 202.3, 601.2i (D-646): the greatest mana value among the spells the controller has cast so far this turn, counted as the instruction runs; `validateCard` refuses it in a static ability.
      const blocked = needs('greatestManaValueCast');
      if (blocked !== null) return blocked;
      return {
        ok: true,
        value: {
          kind: 'greatestManaValueCast',
          ...(amount.ofTypes === undefined
            ? {}
            : { ofTypes: amount.ofTypes as readonly CardType[] }),
        },
        rule,
      };
    }
    case 'totalManaValueCast': {
      // CR 202.3, 601.2i (Call Forth the Tempest): the sum over the spells cast this turn, counted as the instruction runs; `validateCard` refuses it in a static ability.
      const blocked = needs('totalManaValueCast');
      if (blocked !== null) return blocked;
      return {
        ok: true,
        value: {
          kind: 'totalManaValueCast',
          ...(amount.otherThanThis === true ? { otherThanThis: true as const } : {}),
        },
        rule,
      };
    }
    case 'countOf': {
      const blocked = needs('countOf');
      if (blocked !== null) return blocked;
      // "for each tapped creature target opponent controls" (Hylda group 3, CR 109.4, 608.2c): the player is a target the ability declares, read as the count is made
      // (the engine's `controlledBy` of a target, in a count). Only a target: "that player" names a player the counting phrase never says.
      const controller = amount.of.filter.controller;
      if (typeof controller === 'object') {
        const missingRef = missingFeatures(['selector:controllerRef']);
        if (missingRef.length > 0) return { ok: false, needs: missingRef, at: amount.span, rule };
        // Observed Stasis (CR 109.4, 608.2c): "for each tapped creature its controller controls": the controller of the permanent an Aura is attached to, which the engine's `controlledBy` reads
        // as the count is made.
        const itsController = controller.noun.det === 'controllerOf';
        // Guiltfeeder (CR 108.3, 404.1): "for each card in their graveyard": the cards of the one player the instruction is about (`ctx.theirPlayer`), counted as it runs.
        if (controller.noun.rule === 'noun.their-zone') {
          const outside =
            amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield';
          if (
            !outside ||
            ctx.theirPlayer === null ||
            controller.orPlaneswalkerController === true
          ) {
            return { ok: false, needs: [], at: amount.span, rule };
          }
          const { controller: _their, ...rest } = amount.of.filter;
          const plain = countFilter({ ...amount.of, filter: rest });
          if (!plain.ok) return plain;
          return {
            ok: true,
            value: { kind: 'countOf', filter: { ...plain.value, owner: ctx.theirPlayer } },
            rule,
          };
        }
        // Cavern-Hoard Dragon (CR 109.4, 608.2c): "for each artifact that player controls" after "deals combat damage to a player": the player the trigger is about, read as the count is made.
        const triggerPlayer = controller.noun.det === 'triggerActor';
        // Mr. Foxglove (CR 508.5): "the number of cards in defending player's hand": the hand of the player the attacking creature attacks.
        const defending = controller.noun.det === 'defendingPlayer';
        if (
          controller.orPlaneswalkerController === true ||
          (controller.noun.det !== 'target' &&
            controller.noun.det !== 'anaphor' &&
            !itsController &&
            !triggerPlayer &&
            !defending)
        ) {
          return { ok: false, needs: [], at: amount.span, rule };
        }
        const named = playerSelectorOf(controller.noun, ctx);
        if (!named.ok) return named;
        // Benevolent Offering (CR 608.2d, 109.4): "for each creature that player controls" after "Choose an opponent": the player the `choosePlayer` before it chose.
        const chosen = controller.noun.det === 'anaphor' && controller.noun.ref === 'chosen';
        if (
          named.value.kind !==
          (itsController
            ? 'controllerOf'
            : triggerPlayer
              ? 'triggerPlayer'
              : defending
                ? 'defendingPlayer'
                : chosen
                  ? 'chosenPlayer'
                  : 'target')
        ) {
          return { ok: false, needs: [], at: amount.span, rule };
        }
        const { controller: _named, ...rest } = amount.of.filter;
        const plain = countFilter({ ...amount.of, filter: rest });
        if (!plain.ok) return plain;
        // D-649 (CR 108.3, 400.1): a card outside the battlefield belongs to its owner ("for each card in target opponent's hand"); a permanent has a controller.
        const outside =
          amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield';
        return {
          ok: true,
          value: {
            kind: 'countOf',
            filter: outside
              ? { ...plain.value, owner: named.value }
              : // Generous Plunderer (CR 508.5): "the number of artifacts they control" of the defending player is the filter's own `controller`, as "defending player controls" is.
                defending
                ? { ...plain.value, controller: 'defendingPlayer' }
                : { ...plain.value, controlledBy: named.value },
          },
          rule,
        };
      }
      // Catti-brie of Mithral Hall (CR 301.5, 303.4): "Whenever ~ attacks, put a +1/+1 counter on it for each Equipment attached to it": in an ability whose every event is about `~` itself, the
      // "it" of the count is the permanent with the ability, so the attachments are those attached to the source.
      const itIsSource = amount.of.filter.attachedTo?.kind === 'it' && ctx.itIsSelf;
      // Rite of Flame (CR 201.2): "for each card named ~ in each graveyard": the cards with the card's own name. The tilde is the card's whole name only when the card has no shorter
      // name for it (a legendary "Rootha" is `~` as well): a text that may name either is refused.
      const { namedSelf, ...unnamed } = amount.of.filter;
      if (namedSelf === true) {
        const blockedName = missingFeatures(['selector:named']);
        if (blockedName.length > 0) return { ok: false, needs: blockedName, at: amount.span, rule };
        if (ctx.selfName === '' || ctx.selfName !== ctx.cardName) {
          return { ok: false, needs: [], at: amount.span, rule };
        }
      }
      const counted = namedSelf === true ? { ...amount.of, filter: unnamed } : amount.of;
      const lowered = countFilter(
        itIsSource
          ? { ...counted, filter: { ...counted.filter, attachedTo: { kind: 'source' } } }
          : counted,
      );
      if (!lowered.ok) return lowered;
      const filter =
        namedSelf === true
          ? { ...lowered, value: { ...lowered.value, named: ctx.selfName } }
          : lowered;
      // Issue 279 (CR 608.2c, 611.2c): "Draw a card for each creature you control with a +1/+1 counter on it. Those creatures gain indestructible until end of turn.":
      // "those creatures" are the ones the count counted, the group the filter names as the later instruction resolves (nothing in between changes who is in it). Only the
      // `each` of a plural group counted by `for each`/`the number of`; a player or a group that names another object is not recorded.
      if (amount.of.ref !== undefined && amount.of.det === 'each') {
        const selecting = missingFeatures(['selector:each']);
        if (selecting.length === 0) {
          ctx.eachMentions.set(amount.of.ref, { kind: 'each', filter: filter.value });
        }
      }
      return { ok: true, value: { kind: 'countOf', filter: filter.value }, rule };
    }
    case 'cardTypesAmong': {
      // "The number of card types among cards in your graveyard" (D-518, CR 205.2a): the engine's `cardTypesAmong`, of a zone outside the battlefield.
      const blocked = needs('cardTypesAmong');
      if (blocked !== null) return blocked;
      if (amount.also !== undefined) {
        // Happily Ever After: "among permanents you control and/or cards in your graveyard": one group is the battlefield's, the other a zone's, and the types of both are counted together.
        const onBattlefield = (n: IrNoun) => n.filter.zone === 'battlefield';
        const [field, zoned] = onBattlefield(amount.of)
          ? [amount.of, amount.also]
          : [amount.also, amount.of];
        if (!onBattlefield(field) || onBattlefield(zoned) || zoned.filter.zone === undefined) {
          return { ok: false, needs: [], at: amount.span, rule };
        }
        const main = countFilter(zoned);
        if (!main.ok) return main;
        const extra = countFilter(field);
        if (!extra.ok) return extra;
        return {
          ok: true,
          value: {
            kind: 'cardTypesAmong',
            filter: main.value,
            also: { ...extra.value, zone: 'battlefield' },
            ...(amount.permanentOnly === true ? { permanentOnly: true as const } : {}),
          },
          rule,
        };
      }
      if (amount.of.filter.zone === undefined || amount.of.filter.zone === 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return {
        ok: true,
        value: {
          kind: 'cardTypesAmong',
          filter: filter.value,
          ...(amount.permanentOnly === true ? { permanentOnly: true as const } : {}),
        },
        rule,
      };
    }
    case 'counterKindsAmong': {
      // "The number of different kinds of counters among permanents you control" (Perrie, the Pulverizer, CR 122.1): the engine's `counterKindsAmong`, of permanents on the battlefield.
      const blocked = needs('counterKindsAmong');
      if (blocked !== null) return blocked;
      if (amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return { ok: true, value: { kind: 'counterKindsAmong', filter: filter.value }, rule };
    }
    case 'creatureTypesAmong': {
      // "For each creature type among creatures you control" (Valiant Changeling, CR 205.3m): the engine's `creatureTypesAmong`, of permanents on the battlefield.
      const blocked = needs('creatureTypesAmong');
      if (blocked !== null) return blocked;
      if (amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return { ok: true, value: { kind: 'creatureTypesAmong', filter: filter.value }, rule };
    }
    case 'basicLandTypesAmong': {
      // "For each basic land type among lands you control" (Domain, CR 205.3i): the engine's `basicLandTypesAmong`, of permanents on the battlefield.
      const blocked = needs('basicLandTypesAmong');
      if (blocked !== null) return blocked;
      if (amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return { ok: true, value: { kind: 'basicLandTypesAmong', filter: filter.value }, rule };
    }
    case 'planeswalkerTypesAmong': {
      // "The number of planeswalker types among planeswalkers you control" (Tam, the Possibility, CR 205.3j): the engine's `planeswalkerTypesAmong`, of permanents on the battlefield.
      const blocked = needs('planeswalkerTypesAmong');
      if (blocked !== null) return blocked;
      if (amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return { ok: true, value: { kind: 'planeswalkerTypesAmong', filter: filter.value }, rule };
    }
    case 'greatestSharedCreatureType': {
      // "The greatest number of creatures you control that have a creature type in common" (Skemfar Shadowsage, CR 205.3m): the engine's `greatestSharedCreatureType`, of permanents on the battlefield.
      const blocked = needs('greatestSharedCreatureType');
      if (blocked !== null) return blocked;
      if (amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return {
        ok: true,
        value: { kind: 'greatestSharedCreatureType', filter: filter.value },
        rule,
      };
    }
    case 'differentNamesAmong': {
      // "The number of differently named tokens you control" (issue 101, CR 201.2): the engine's `differentNamesAmong`, of permanents on the battlefield.
      const blocked = needs('differentNamesAmong');
      if (blocked !== null) return blocked;
      if (amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return {
        ok: true,
        value: { kind: 'differentNamesAmong', filter: filter.value },
        rule,
      };
    }
    case 'differentPowersAmong': {
      // "You control three or more creatures with different powers" (Augur of Autumn, CR 208.1): the engine's `differentPowersAmong`, of permanents on the battlefield.
      const blocked = needs('differentPowersAmong');
      if (blocked !== null) return blocked;
      if (amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return { ok: true, value: { kind: 'differentPowersAmong', filter: filter.value }, rule };
    }
    case 'differentManaValuesAmong': {
      // "For each different mana value among instant and sorcery cards in your graveyard" (issue 121, CR 202.3): the engine's `differentManaValuesAmong`, of a zone outside the battlefield.
      const blocked = needs('differentManaValuesAmong');
      if (blocked !== null) return blocked;
      if (amount.of.filter.zone === undefined || amount.of.filter.zone === 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return {
        ok: true,
        value: { kind: 'differentManaValuesAmong', filter: filter.value },
        rule,
      };
    }
    case 'aggregate': {
      const blocked = needs('aggregate');
      if (blocked !== null) return blocked;
      // "... as you cast this spell" (stage P32, D-147, CR 601.2d): read once as the spell is cast, which only the total of a divided
      // damage is; anywhere else the same words would be read as the spell resolves.
      // "as you cast ~" names a spell: an ability has no cast (CR 601.2d, 602.2b), so its total is a number or an amount that reads no "cast".
      if (amount.asCast === true && ctx.owner !== 'spell') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      // CR 601.2i (Lifestream's Blessing): outside the total of a divided damage (which is read as the spell is cast anyway), an "as you cast this spell" aggregate is worked
      // out when the spell is cast and kept: the engine's `asCast`. Only the plain battlefield group of the controller (the filter is read with "you" as the caster).
      if (amount.asCast === true && !ctx.readAsCast) {
        const wrapped = needs('asCast');
        if (wrapped !== null) return wrapped;
        if (typeof amount.of.filter.controller === 'object') {
          return { ok: false, needs: [], at: amount.span, rule };
        }
        const { asCast: _asCast, ...plain } = amount;
        const inner = lowerAmount(plain, ctx, rule);
        if (!inner.ok) return inner;
        return { ok: true, value: { kind: 'asCast', of: inner.value }, rule };
      }
      // "the greatest power among creatures they control" (Death Toll deck, group D, CR 109.4, 608.2c): the player is a target the ability declares, read as the amount is
      // worked out (the engine's `controlledBy` of a target, as in a count). Only a permanent of the battlefield, and only a target: any other player is left unread.
      const controller = amount.of.filter.controller;
      if (typeof controller === 'object') {
        const missingRef = missingFeatures(['selector:controllerRef']);
        if (missingRef.length > 0) return { ok: false, needs: missingRef, at: amount.span, rule };
        const outside =
          amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield';
        // "they" is the player a target names, bound to that target (an anaphor with its reference); a player the binding left unbound is refused.
        if (
          outside ||
          amount.asCast === true ||
          controller.orPlaneswalkerController === true ||
          (controller.noun.det !== 'target' && controller.noun.det !== 'anaphor')
        ) {
          return { ok: false, needs: [], at: amount.span, rule };
        }
        const named = playerSelectorOf(controller.noun, ctx);
        if (!named.ok) return named;
        if (named.value.kind !== 'target') return { ok: false, needs: [], at: amount.span, rule };
        const { controller: _named, ...rest } = amount.of.filter;
        const plain = countFilter({ ...amount.of, filter: rest });
        if (!plain.ok) return plain;
        return {
          ok: true,
          value: {
            kind: 'aggregate',
            how: amount.how,
            stat: amount.stat,
            ...(amount.counter === undefined ? {} : { counter: amount.counter }),
            filter: { ...plain.value, controlledBy: named.value },
          },
          rule,
        };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return {
        ok: true,
        value: {
          kind: 'aggregate',
          how: amount.how,
          stat: amount.stat,
          ...(amount.counter === undefined ? {} : { counter: amount.counter }),
          filter: filter.value,
        },
        rule,
      };
    }
    case 'devotion': {
      const blocked = needs('devotion');
      if (blocked !== null) return blocked;
      const colors: Color[] = [];
      for (const word of amount.colors) {
        const letter = colorLetter(word);
        if (letter === undefined) return { ok: false, needs: [], at: amount.span, rule };
        colors.push(letter);
      }
      return { ok: true, value: { kind: 'devotion', colors }, rule };
    }
    case 'commanderManaValue': {
      // CR 903.3, 202.3 (stage P32, D-147): the greatest mana value among the controller's commanders, in any zone, as printed.
      const blocked = needs('commanderManaValue');
      if (blocked !== null) return blocked;
      // Imposing Grandeur (CR 101.4, 903.3): "they" is the player a "may" sentence asked, who acts as "you" in it (`playersMay` `runsAs`); with another "they" the controller's commanders would be read.
      if (amount.theirs === true && !ctx.askedActs)
        return { ok: false, needs: [], at: amount.span, rule };
      // Visions of Glory (CR 903.3, 108.3): "a commander you own on the battlefield or in the command zone": only the commanders in those zones.
      if (amount.chosen === true) {
        // CR 903.3, 608.2d (Stinging Study): the controller chooses one commander's mana value as the sentence resolves; `lowerClauses` puts the choice ahead of the first clause that reads it.
        const missing = missingFeatures(['amount:chosenValue', 'effect:chooseCommanderValue']);
        if (missing.length > 0) return { ok: false, needs: missing, at: amount.span, rule };
        ctx.commanderValueZones = amount.zones ?? ['battlefield', 'command'];
        return { ok: true, value: { kind: 'chosenValue' }, rule };
      }
      return {
        ok: true,
        value: {
          kind: 'commanderManaValue',
          ...(amount.zones === undefined ? {} : { zones: amount.zones }),
          ...(amount.controlled === true ? { controlled: true as const } : {}),
        },
        rule,
      };
    }
    case 'commanderCasts': {
      // CR 903.8 (stage P68, D-229): the times the controller's commanders were cast from the command zone.
      const blocked = needs('commanderCasts');
      if (blocked !== null) return blocked;
      if (amount.player !== undefined) {
        // "... for each time they've cast a commander from the command zone this game": the player the effect names (a target), not the controller.
        const player = playerSelectorOf(amount.player, ctx);
        if (!player.ok) return player;
        return { ok: true, value: { kind: 'commanderCasts', player: player.value }, rule };
      }
      return { ok: true, value: { kind: 'commanderCasts' }, rule };
    }
    case 'greatestLifeTotal': {
      const blocked = needs('greatestLifeTotal');
      if (blocked !== null) return blocked;
      return {
        ok: true,
        value: { kind: 'greatestLifeTotal', players: { kind: 'eachPlayer' } },
        rule,
      };
    }
    case 'lifeTotalOf': {
      const blocked = needs('lifeTotalOf');
      if (blocked !== null) return blocked;
      const player = playerSelectorOf(amount.of, ctx);
      if (!player.ok) return player;
      return { ok: true, value: { kind: 'lifeTotalOf', player: player.value }, rule };
    }
    case 'cardsInLibraryOf': {
      const blocked = needs('cardsInLibraryOf');
      if (blocked !== null) return blocked;
      const player = playerSelectorOf(amount.of, ctx);
      if (!player.ok) return player;
      return { ok: true, value: { kind: 'cardsInLibraryOf', player: player.value }, rule };
    }
    case 'greatestCountOfAnOpponent': {
      const blocked = needs('greatestCountOfAnOpponent');
      if (blocked !== null) return blocked;
      // Only permanents: a card outside the battlefield has an owner, not a controller.
      if (amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return {
        ok: true,
        value: {
          kind: 'greatestCountOfAnOpponent',
          filter: filter.value,
          ...(amount.anyPlayer === true ? { anyPlayer: true as const } : {}),
        },
        rule,
      };
    }
    case 'damageDealtToThisTurn': {
      const blocked = needs('damageDealtToThisTurn');
      if (blocked !== null) return blocked;
      const player = playerSelectorOf(amount.of, ctx);
      if (!player.ok) return player;
      return { ok: true, value: { kind: 'damageDealtToThisTurn', player: player.value }, rule };
    }
    case 'damageToThisThisTurn': {
      const blocked = needs('damageToThisThisTurn');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'damageToThisThisTurn', by: 'you' }, rule };
    }
    case 'commanderColors': {
      const blocked = needs('commanderColors');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'commanderColors' }, rule };
    }
    case 'asActivated': {
      // CR 602.2b, 107.3c (Endurance Bobblehead): read as the ability is activated, which only the number of targets of an activated ability does (`asActivatedX`); anywhere else the
      // text would be read when the ability resolves, so it is refused.
      if (!ctx.asActivatedX) return { ok: false, needs: [], at: amount.span, rule };
      return lowerAmount(amount.of, ctx, rule);
    }
    case 'half': {
      const blocked = needs('half');
      if (blocked !== null) return blocked;
      const of = lowerAmount(amount.of, ctx, rule);
      if (!of.ok) return of;
      return {
        ok: true,
        value: {
          kind: 'half',
          of: of.value,
          round: amount.round,
          ...(amount.divisor === undefined ? {} : { divisor: amount.divisor }),
        },
        rule,
      };
    }
    case 'multiple': {
      const blocked = needs('multiple');
      if (blocked !== null) return blocked;
      // The engine's `multiple` is a whole number of 2 or more times an amount; one times is the amount itself.
      if (!Number.isSafeInteger(amount.factor) || amount.factor < 2) {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const of = lowerAmount(amount.of, ctx, rule);
      if (!of.ok) return of;
      return { ok: true, value: { kind: 'multiple', factor: amount.factor, of: of.value }, rule };
    }
    case 'exiledAsCost': {
      // Crypt Incursion (CR 608.2c): "Exile all creature cards from target player's graveyard. You gain 3 life for each card exiled this way.": after an exile instruction of the same
      // text, the cards exiled this way are the ones that instruction moved (the engine's `moved`), not cards exiled to pay an additional cost.
      // Grime Gorger (CR 608.2c): the same after a `moveToZone` of cards chosen into exile ("exile up to one card of each card type ... for each card exiled this way").
      if (
        ctx.lastEffectKind === 'exile' ||
        (ctx.lastEffectKind === 'moveToZone' && ctx.lastMovedToExile)
      ) {
        const moved = needs('movedCount');
        return moved ?? { ok: true, value: { kind: 'movedCount' }, rule };
      }
      const blocked = needs('exiledAsCost');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'exiledAsCost' }, rule };
    }
    case 'minus': {
      // CR 107.1b (D-321): `of` less a whole number of 1 or more, a negative result counting as 0.
      const blocked = needs('minus');
      if (blocked !== null) return blocked;
      if (!Number.isSafeInteger(amount.by) || amount.by < 1) {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const of = lowerAmount(amount.of, ctx, rule);
      if (!of.ok) return of;
      return { ok: true, value: { kind: 'minus', of: of.value, by: amount.by }, rule };
    }
    case 'sum': {
      const blocked = needs('sum');
      if (blocked !== null) return blocked;
      const parts: Amount[] = [];
      for (const part of amount.of) {
        const lowered = lowerAmount(part, ctx, rule);
        if (!lowered.ok) return lowered;
        parts.push(lowered.value);
      }
      if (parts.length < 2) return { ok: false, needs: [], at: amount.span, rule };
      return { ok: true, value: { kind: 'sum', of: parts }, rule };
    }
    case 'difference': {
      const blocked = needs('difference');
      if (blocked !== null) return blocked;
      const [one, other] = amount.of;
      if (one === undefined || other === undefined || amount.of.length !== 2) {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const first = lowerAmount(one, ctx, rule);
      if (!first.ok) return first;
      const second = lowerAmount(other, ctx, rule);
      if (!second.ok) return second;
      // Mr. Foxglove (CR 107.1b): "... minus ...": the first less the second, floored at 0.
      if (amount.ordered === true) {
        const less = needs('subtract');
        if (less !== null) return less;
        return { ok: true, value: { kind: 'subtract', of: [first.value, second.value] }, rule };
      }
      return { ok: true, value: { kind: 'difference', of: [first.value, second.value] }, rule };
    }
    case 'extreme': {
      const blocked = needs('extreme');
      if (blocked !== null) return blocked;
      const parts: Amount[] = [];
      for (const part of amount.of) {
        const lowered = lowerAmount(part, ctx, rule);
        if (!lowered.ok) return lowered;
        parts.push(lowered.value);
      }
      if (parts.length < 2) return { ok: false, needs: [], at: amount.span, rule };
      return { ok: true, value: { kind: 'extreme', pick: amount.pick, of: parts }, rule };
    }
    case 'opponentCount': {
      const blocked = needs('opponentCount');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'opponentCount' }, rule };
    }
    case 'opponentsPoison': {
      // CR 122.1, 102.2 (Phyrexian Swarmlord): the poison counters the opponents have between them, read as the instruction runs.
      const blocked = needs('opponentsPoisonCounters');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'opponentsPoisonCounters' }, rule };
    }
    case 'affectedControllerPoison':
      // Read by a pump effect's count only (`lowerCountedPtStep`): as another instruction's amount it names no object the engine reads.
      return { ok: false, needs: [], at: amount.span, rule };
    case 'playersLost':
    case 'linkedExileNameCount':
    case 'graveyardsWithAtLeast':
    case 'perEvery':
      // Read by a static ability's "+N/+N for each" only (`lowerStaticPtStep`): as an instruction's amount it is not a number the engine reads.
      return { ok: false, needs: [], at: amount.span, rule };
    case 'playerCount': {
      // CR 102.1, 608.2c: the number of players the noun names ("each player who lost life this turn"), read as the amount is read.
      const blocked = needs('playerCount');
      if (blocked !== null) return blocked;
      const of = playerSelectorOf(amount.of, ctx);
      if (!of.ok) return of;
      return { ok: true, value: { kind: 'playerCount', of: of.value }, rule };
    }
    case 'chosenPlayerLead': {
      // CR 608.2c (Conformer Shuriken): "If that creature has greater power than ~, ... equal to the difference": the gap between the two powers the condition before it compared. The
      // condition says the first is the greater, so the gap is never negative.
      if (!ctx.choseAPlayer && ctx.comparedPowerOf !== null) {
        const gap = needs('difference') ?? needs('powerOf');
        if (gap !== null) return gap;
        return {
          ok: true,
          value: {
            kind: 'difference',
            of: [
              { kind: 'powerOf', of: ctx.comparedPowerOf },
              { kind: 'powerOf', of: { kind: 'this' } },
            ],
          },
          rule,
        };
      }
      // CR 601.2h, 202.3, 608.2c (Ancient Cellarspawn): "if the amount of mana spent to cast it was less than its mana value, ... equal to the difference": the gap between the mana value of the spell
      // that caused the trigger and the mana spent on it, both read as the ability resolves (the condition says the mana spent is the smaller, so the gap is never negative).
      if (!ctx.choseAPlayer && ctx.comparedSpellMana) {
        const gap = needs('difference') ?? needs('manaValueOf') ?? needs('manaSpent');
        if (gap !== null) return gap;
        return {
          ok: true,
          value: {
            kind: 'difference',
            of: [
              { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
              { kind: 'manaSpent', of: { kind: 'triggerSubject' } },
            ],
          },
          rule,
        };
      }
      // CR 402.1, 107.1b, 608.2c (Kozilek, the Great Distortion): "if you have fewer than seven cards in hand, draw cards equal to the difference": the number less the cards in the controller's hand
      // now (the condition says the hand is smaller, so the gap is never negative).
      if (!ctx.choseAPlayer && ctx.comparedHandLimit !== null) {
        const gap = needs('subtract') ?? needs('countOf');
        if (gap !== null) return gap;
        return {
          ok: true,
          value: {
            kind: 'subtract',
            of: [
              ctx.comparedHandLimit,
              { kind: 'countOf', filter: { zone: 'hand', controller: 'you' } },
            ],
          },
          rule,
        };
      }
      // CR 608.2c (Slithermuse): only after a sentence that chose a player; "the difference" is of the stat the condition before it compared.
      const blocked = needs('chosenPlayerLead');
      if (blocked !== null) return blocked;
      if (!ctx.choseAPlayer) return { ok: false, needs: [], at: amount.span, rule };
      const stat = amount.stat ?? ctx.comparedStat;
      if (stat === null) return { ok: false, needs: [], at: amount.span, rule };
      ctx.comparedStat = stat;
      return { ok: true, value: { kind: 'chosenPlayerLead', stat }, rule };
    }
    case 'statGapToMost': {
      // CR 608.2c (Scholarship Sponsor): "the difference" of the stat the subject ("each player who controls fewer lands than ...") compared.
      const blocked = needs('statGapToMost');
      if (blocked !== null) return blocked;
      if (ctx.comparedStat === null) return { ok: false, needs: [], at: amount.span, rule };
      return { ok: true, value: { kind: 'statGapToMost', stat: ctx.comparedStat }, rule };
    }
    case 'opponentsWithMore': {
      const blocked = needs('opponentsWithMore');
      if (blocked !== null) return blocked;
      return {
        ok: true,
        value: {
          kind: 'opponentsWithMore',
          stat: amount.stat,
          ...(amount.fewer === true ? { fewer: true as const } : {}),
          ...(amount.by === undefined ? {} : { by: amount.by }),
        },
        rule,
      };
    }
    case 'shortfall': {
      // CR 701.57 (stage P34, D-152): the limit less the mana value of the card an earlier instruction of this text found by exiling cards
      // until one was cast or kept (`moved`); `lowerSentences` only reaches it after such an instruction.
      const blocked = needs('shortfall');
      if (blocked !== null) return blocked;
      if (ctx.exiled !== 'cast') return { ok: false, needs: [], at: amount.span, rule };
      return {
        ok: true,
        value: { kind: 'shortfall', limit: amount.limit, of: { kind: 'moved' } },
        rule,
      };
    }
    case 'coinFlipsWon': {
      // CR 705.2 (Mirror March): the flips the text made before this amount that the controller won; nothing flipped before it, nothing to count.
      const blocked = needs('coinFlipsWon');
      if (blocked !== null) return blocked;
      if (!ctx.coinTallied) return { ok: false, needs: [], at: amount.span, rule };
      return { ok: true, value: { kind: 'coinFlipsWon' }, rule };
    }
    case 'movedCount': {
      // CR 608.2c (issue 144): "for each card put into your graveyard this way": the cards the move to the graveyard before it moved.
      const blocked = needs('movedCount');
      if (blocked !== null) return blocked;
      // Dihada: after a reveal whose rest went into the graveyard, `moved` names exactly those cards (`lookAtTop.movedIsRest`).
      // Nightshade Assassin (CR 701.20a, 107.3): the X of "you may reveal X black cards in your hand" is the cards the reveal named.
      if (
        ctx.lastEffectKind !== 'moveToZone' &&
        ctx.lastEffectKind !== 'handCards' &&
        !ctx.lastLookRestMoved
      )
        return { ok: false, needs: [], at: amount.span, rule };
      return { ok: true, value: { kind: 'movedCount' }, rule };
    }
    case 'movedTotal': {
      // CR 208.1, 202.3, 608.2c (Stitcher Geralf): "the total power of the cards exiled this way": the stat of the cards the exile before it moved (`moved`), added. Only after an
      // instruction that exiled cards (an `exile` or a choice of cards put into exile); after any other nothing is named.
      const blocked = needs('movedTotal');
      if (blocked !== null) return blocked;
      if (
        ctx.lastEffectKind !== 'exile' &&
        !(ctx.lastEffectKind === 'moveToZone' && ctx.lastMovedToExile)
      ) {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      return { ok: true, value: { kind: 'movedTotal', stat: amount.stat }, rule };
    }
    case 'sharingManaValueRevealed': {
      // CR 202.3, 608.2c (Vault 21: House Gambit): the cards a reveal from the hand before it named (`moved`) that share a mana value with another of them.
      const blocked = needs('movedCount');
      if (blocked !== null) return blocked;
      if (ctx.lastEffectKind !== 'handCards')
        return { ok: false, needs: [], at: amount.span, rule };
      return { ok: true, value: { kind: 'movedCount', sharingManaValue: true }, rule };
    }
    case 'exiledOfChosenColor': {
      // CR 608.2c, 105.1 (Oona): the cards of the chosen color among those the exile before it moved (`moved`).
      const blocked = needs('movedCount');
      if (blocked !== null) return blocked;
      if (ctx.lastEffectKind !== 'exileTop' && ctx.lastEffectKind !== 'exile') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      return { ok: true, value: { kind: 'movedCount', filter: { chosenColor: true } }, rule };
    }
    case 'exiledNonType': {
      // CR 608.2c, 205.2 (Pako, Arcane Retriever): "for each noncreature card exiled this way": the cards of the card type left out among those the exile before it moved (`moved`).
      const blocked = needs('movedCount');
      if (blocked !== null) return blocked;
      if (!ctx.movedAreExiled) return { ok: false, needs: [], at: amount.span, rule };
      return {
        ok: true,
        value: { kind: 'movedCount', filter: { notTypes: [amount.type as CardType] } },
        rule,
      };
    }
    case 'exiledStillThere': {
      // CR 400.7 (stage P34, D-152): the cards the instruction before it exiled, counted when a delayed trigger resolves.
      if (ctx.exiled !== 'top') return { ok: false, needs: [], at: amount.span, rule };
      return { ok: true, value: { kind: 'exiledStillThere' }, rule };
    }
    case 'thisWay': {
      // CR 608.2c: what an earlier instruction of this resolution did; `lowerSentences` checks that one of that kind
      // comes before it in the same list of effects and that the words name what it did.
      // D-586 (CR 602.2b, 701.21a): "for each artifact sacrificed this way" of an activated ability whose cost sacrificed one or more artifacts counts that cost; `lowerSentences`
      // has refused the text if an instruction of it sacrifices too.
      if (isCostSacrificeCount(amount, ctx)) {
        const costBlocked = needs('sacrificedAsCost');
        if (costBlocked !== null) return costBlocked;
        return { ok: true, value: { kind: 'sacrificedAsCost' }, rule };
      }
      // Issue 121 (Bloodthirsty Adversary, CR 603.12): in the reflexive ability of "pay {2}{R} any number of times", "that many" is the number of times the cost was paid, which the
      // ability's event carries (`triggerDamage`).
      // Issue 105 (CR 107.14, 608.2c): in the "If you do" of "you may pay one or more {E}", "that many" is the number paid, the X the payment announces.
      if (amount.thatMany === true && ctx.payEnergyX) {
        const paidX = needs('x');
        if (paidX !== null) return paidX;
        ctx.usesX = true;
        return { ok: true, value: { kind: 'x' }, rule };
      }
      // Hordewing Skaab (CR 603.2c, 608.2c): "draw cards equal to the number of opponents dealt damage this way. If you do, discard that many cards": right after that draw, "that many" is
      // the same count of opponents, not the cards the draw really drew (the official ruling of the card). `thisWaysAreSupported` has checked the draw before it.
      if (
        amount.thatMany === true &&
        ctx.damagedPlayerCountTrigger &&
        ctx.lastEffectKind === 'draw'
      ) {
        const counted = needs('triggerDamagedPlayerCount');
        if (counted !== null) return counted;
        return { ok: true, value: { kind: 'triggerDamagedPlayerCount' }, rule };
      }
      // Hero of Bretagard (CR 603.2c): "put that many +1/+1 counters on ~" of a trigger on cards put into exile and permanents exiled: how many the batch was, which the event carries.
      if (amount.thatMany === true && ctx.exiledBatchTrigger && ctx.lastEffectKind === null) {
        const exiled = needs('triggerDamage');
        if (exiled !== null) return exiled;
        return { ok: true, value: { kind: 'triggerDamage' }, rule };
      }
      if (amount.thatMany === true && ctx.payReflexive) {
        const paid = needs('triggerDamage');
        if (paid !== null) return paid;
        return { ok: true, value: { kind: 'triggerDamage' }, rule };
      }
      // Catti-brie of Mithral Hall (CR 602.2b, 122.1): "where X is the number of counters removed this way" in an ability whose cost removed all the counters of a kind from `~`: the counters
      // that cost took off (the engine's `countersRemovedAsCost`), when no instruction of the body removed any.
      if (
        amount.what === 'countersRemoved' &&
        ctx.costRemovedAll !== null &&
        ctx.lastEffectKind !== 'removeAllCounters'
      ) {
        const costCounters = needs('countersRemovedAsCost');
        if (costCounters !== null) return costCounters;
        return { ok: true, value: { kind: 'countersRemovedAsCost' }, rule };
      }
      // Command the Dreadhorde (CR 202.3, 608.2c): "equal to the total mana value of those cards" after "choose any number of target ... cards in graveyards": the total over the targets of
      // that slot (the cards are still in the graveyards as the amount is worked out), the engine's `aggregate` with `targets`.
      if (amount.what === 'milledValue' && ctx.chosenCardsSlot !== null) {
        const aggregate = needs('aggregate');
        if (aggregate !== null) return aggregate;
        return {
          ok: true,
          value: {
            kind: 'aggregate',
            how: 'total',
            stat: 'manaValue',
            filter: {},
            targets: ctx.chosenCardsSlot,
          },
          rule,
        };
      }
      // CR 120.3, 608.2c (Phyrexian Obliterator): "that source's controller sacrifices that many permanents", nothing before it: the damage of the event.
      if (
        amount.thatMany === true &&
        amount.words.length === 0 &&
        ctx.lastEffectKind === null &&
        ctx.dealtDamageTrigger
      ) {
        const dealt = needs('triggerDamage');
        return dealt ?? { ok: true, value: { kind: 'triggerDamage' }, rule };
      }
      const blocked = needs('thisWay');
      if (blocked !== null) return blocked;
      // "that many" counts what the last instruction of its kind did: sacrificed permanents or discarded cards (stage P34).
      const what = amount.thatMany === true ? ctx.thisWay : amount.what;
      return { ok: true, value: { kind: 'thisWay', what }, rule };
    }
    case 'votesFor': {
      // "The number of profit votes" (stage P44, D-195, CR 701.38a): the votes for one option of a vote of the same text; the engine's validation
      // refuses it with no vote before it or with an option the vote does not offer.
      const blocked = needs('votesFor');
      if (blocked !== null) return blocked;
      return { ok: true, value: { kind: 'votesFor', option: amount.option }, rule };
    }
    case 'colorsAmong': {
      // "The number of colors among permanents you control" (Vivid, CR 105.2): the engine's `colorsAmong`, of permanents on the battlefield, read as the instruction runs
      // (`lowerStaticPtStep` lowers the same IR for a static ability's "+1/+1 for each").
      const blocked = needs('colorsAmong');
      if (blocked !== null) return blocked;
      if (amount.of.filter.zone !== undefined && amount.of.filter.zone !== 'battlefield') {
        return { ok: false, needs: [], at: amount.span, rule };
      }
      const filter = countFilter(amount.of);
      if (!filter.ok) return filter;
      return {
        ok: true,
        value: {
          kind: 'colorsAmong',
          filter: filter.value,
          ...(amount.andSpellsCast === true ? { andSpellsCast: true as const } : {}),
        },
        rule,
      };
    }
  }
}

/**
 * One half of the power and toughness change of a resolving effect (stage P20, D-115): a number as it
 * is, "+X" as the X announced (CR 107.3a: `amount:x`, and the context is marked as using X) and "-X" as
 * a multiple of it, `{ kind: 'times', factor: -1, of: { kind: 'x' } }` (`amount:times`).
 */
export function lowerPtTerm(
  term: IrPtTerm,
  at: Span,
  ctx: LowerContext,
  rule: string,
): LowerResult<PtAmount> {
  if (typeof term === 'number') return { ok: true, value: term, rule };
  const x = lowerAmount({ kind: 'x', span: at }, ctx, rule);
  const factor = term.sign * (term.factor ?? 1);
  if (!x.ok || factor === 1) return x;
  const missing = missingFeatures(['amount:times']);
  if (missing.length > 0) return { ok: false, needs: missing, at, rule };
  return { ok: true, value: { kind: 'times', factor, of: x.value }, rule };
}

/**
 * What an effect adds to power or toughness for each object counted (stage P28, "All creatures get -1/-1 until end of
 * turn for each Swamp you control."): 0 stays 0, 1 is the count, another whole number a multiple of it, negative for
 * "-1/-1" (`amount:times`). The count is worked out once, as the effect resolves (CR 611.2c, 608.2h). An X as the step
 * ("+X/+X for each ...") would multiply two unknowns and is not read.
 */
export function lowerCountedPtStep(
  step: IrPtTerm,
  count: IrAmount,
  ctx: LowerContext,
  rule: string,
): LowerResult<PtAmount> {
  if (typeof step !== 'number') return { ok: false, needs: [], at: count.span, rule };
  if (step === 0) return { ok: true, value: 0, rule };
  // CR 122.1 (Phyresis Outbreak): "-1/-1 until end of turn for each poison counter its controller has": each creature's own count, the step its factor.
  if (count.kind === 'affectedControllerPoison') {
    const blocked = missingFeatures(['amount:affectedControllerPoison']);
    if (blocked.length > 0) return { ok: false, needs: blocked, at: count.span, rule };
    return {
      ok: true,
      value: { kind: 'affectedControllerPoison', ...(step === 1 ? {} : { factor: step }) },
      rule,
    };
  }
  const counted = lowerAmount(count, ctx, rule);
  if (!counted.ok || step === 1) return counted;
  const missing = missingFeatures(['amount:times']);
  if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
  return { ok: true, value: { kind: 'times', factor: step, of: counted.value }, rule };
}

/** Whether the filter, or one of its `anyOf` members, is something a static ability's count cannot read (D-115). */
function staticCannotRead(f: IrNoun['filter'], keywords = false): boolean {
  // D-115, CR 613.8: the count reads types, colors, subtypes, controller and zone and never a power or a
  // toughness (the filter rules read "with power 4 or greater", which the engine refuses here). The permanents of
  // the opponents ("artifacts your opponents control", Avalanche of Sector 7) are counted: who controls a permanent
  // is a layer 2 result, applied before layer 7 and before the characteristic-defining abilities of layer 7a
  // (CR 613.1b, 613.4a), which `typeViewOf` reads, so the count follows a change of control and cannot loop.
  return (
    f.power !== undefined ||
    f.toughness !== undefined ||
    f.attackingYou !== undefined ||
    f.attackingOpponents !== undefined ||
    f.attackingOrBlocking === true ||
    f.blocking === true ||
    f.blockingAttached === true ||
    f.blockedBySource === true ||
    f.unblocked === true ||
    f.attacking === true ||
    f.manaValueX === true ||
    f.controllerDamagedBySource === true ||
    f.modified === true ||
    f.goaded === true ||
    f.suspected === true ||
    f.goadedOrSuspected === true ||
    f.enteredThisTurn === true ||
    f.notEnteredThisTurn === true ||
    f.notAttackedThisTurn === true ||
    // D-149 (CR 613.4c, 613.8): a "+N/+N" count (layer 7c) may name a keyword, read after layer 6; a characteristic-defining ability (7a) may not.
    (!keywords &&
      (f.keywords !== undefined || f.notKeywords !== undefined || f.notLandwalks !== undefined)) ||
    typeof f.controller === 'object' ||
    (f.anyOf?.some((m) => staticCannotRead(m, keywords)) ?? false)
  );
}

/** A count the engine can read in a static ability (D-115): `countOf` and nothing that is not one. */
function countInStatic(
  amount: IrAmount,
  ctx: LowerContext,
  rule: string,
  keywords = false,
): LowerResult<Extract<Amount, { kind: 'countOf' }>> {
  if (amount.kind !== 'countOf') return { ok: false, needs: [], at: amount.span, rule };
  if (staticCannotRead(amount.of.filter, keywords))
    return { ok: false, needs: [], at: amount.span, rule };
  const lowered = lowerAmount(amount, ctx, rule);
  if (!lowered.ok) return lowered;
  if (
    lowered.value === null ||
    typeof lowered.value !== 'object' ||
    lowered.value.kind !== 'countOf'
  ) {
    return { ok: false, needs: [], at: amount.span, rule };
  }
  return { ok: true, value: lowered.value, rule };
}

/** The sum of counts a static ability or a characteristic-defining ability reads (D-131): every part is a count. */
function sumInStatic(
  amount: Extract<IrAmount, { kind: 'sum' }>,
  ctx: LowerContext,
  rule: string,
  keywords = false,
): LowerResult<{
  readonly kind: 'sum';
  readonly of: readonly Extract<Amount, { kind: 'countOf' }>[];
}> {
  const missing = missingFeatures(['amount:sum']);
  if (missing.length > 0) return { ok: false, needs: missing, at: amount.span, rule };
  const parts: Extract<Amount, { kind: 'countOf' }>[] = [];
  for (const part of amount.of) {
    const counted = countInStatic(part, ctx, rule, keywords);
    if (!counted.ok) return counted;
    parts.push(counted.value);
  }
  if (parts.length < 2) return { ok: false, needs: [], at: amount.span, rule };
  return { ok: true, value: { kind: 'sum', of: parts }, rule };
}

/** "cards in its controller's hand" with nothing more said of the cards (Righteous Authority, CR 402.1): the noun a static ability's "+1/+1 for each" counts. */
function itsControllerHand(of: IrNoun): boolean {
  const { zone, controller, raw, card, ...rest } = of.filter;
  void raw;
  void card;
  return (
    zone === 'hand' &&
    typeof controller === 'object' &&
    controller.noun.rule === 'noun.its-controller' &&
    controller.orPlaneswalkerController !== true &&
    Object.values(rest).every((v) => v === undefined)
  );
}

/**
 * What a static ability adds for each object counted (stage P20, "gets +1/+1 for each artifact you
 * control"): 0 stays the number 0, 1 is the count, another whole number a multiple of it, negative for
 * "-1/-1 for each" (`amount:times`). The count is by the ability's controller and follows the board
 * (CR 611.3a).
 */
export function lowerStaticPtStep(
  step: number,
  count: IrAmount,
  ctx: LowerContext,
  rule: string,
): LowerResult<StaticPtAmount> {
  if (step === 0) return { ok: true, value: 0, rule };
  // "+1/+1 for each time you've cast your commander from the command zone this game" (stage P68, D-229): the engine's `commanderCasts`; a step other than 1 is
  // not a multiple the engine reads.
  if (count.kind === 'commanderCasts') {
    return step === 1
      ? lowerStaticAmount(count, ctx, rule)
      : { ok: false, needs: [], at: count.span, rule };
  }
  // "+1/+1 for each color among permanents you control" (stage P37, D-180, CR 105.2): the engine's `colorsAmong`, which follows the board; a step
  // other than 1 is not a multiple the engine reads.
  if (count.kind === 'colorsAmong') {
    const missing = missingFeatures(['amount:colorsAmong']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    if (step !== 1 || count.andSpellsCast === true || staticCannotRead(count.of.filter)) {
      return { ok: false, needs: [], at: count.span, rule };
    }
    const { zone, ...rest } = count.of.filter;
    void zone;
    const filter = lowerFilter({ ...count.of, filter: rest });
    return filter.ok
      ? { ok: true, value: { kind: 'colorsAmong', filter: filter.value }, rule }
      : filter;
  }
  // CR 122.1, 613.4c (Moira Brown, Guide Author): "+1/+1 for each quest counter among permanents you control", the engine's `countersAmong`, which follows the board and the counters
  // (no layer 7 value, CR 613.8); a step other than 1 is not a multiple the engine reads.
  if (count.kind === 'countersOnGroup') {
    if (step !== 1) return { ok: false, needs: [], at: count.span, rule };
    const defined = lowerDefinedPt(count, ctx, rule);
    return defined.ok && typeof defined.value === 'object' && defined.value.kind === 'countersAmong'
      ? { ok: true, value: defined.value, rule }
      : defined.ok
        ? { ok: false, needs: [], at: count.span, rule }
        : defined;
  }
  // CR 119.1, 903.7 (Anya, Merciless Angel): "+3/+3 for each opponent whose life total is less than half their starting life total": the engine's
  // `opponentsBelowHalfStartingLife`, which follows each change of life; the step is the factor.
  if (
    count.kind === 'playerCount' &&
    count.of.det === 'lifeBelowHalfStarting' &&
    count.of.whoGroup === 'eachOpponent'
  ) {
    const missing = missingFeatures(['amount:opponentsBelowHalfStartingLife']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return {
      ok: true,
      value: {
        kind: 'opponentsBelowHalfStartingLife',
        ...(step === 1 ? {} : { factor: step }),
      },
      rule,
    };
  }
  // CR 102.2, 102.3, 613.4c (Blazing Sunsteel): "+1/+0 for each opponent you have": the engine's `opponentCount` (the opponents still in the game); the step is the factor.
  if (count.kind === 'opponentCount') {
    const missing = missingFeatures(['amount:opponentCount']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return {
      ok: true,
      value: { kind: 'opponentCount', ...(step === 1 ? {} : { factor: step }) },
      rule,
    };
  }
  // CR 122.1, 102.2, 613.4c (Mycosynth Fiend): "+1/+1 for each poison counter your opponents have": the engine's `opponentsPoisonCounters`; the step is the factor.
  if (count.kind === 'opponentsPoison') {
    const missing = missingFeatures(['amount:opponentsPoisonCounters']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return {
      ok: true,
      value: { kind: 'opponentsPoisonCounters', ...(step === 1 ? {} : { factor: step }) },
      rule,
    };
  }
  // CR 122.1, 613.4c (Kelsien, the Plague): "+1/+1 for each experience counter you have": the engine's static `experienceCounters`, the controller's own counters; the step is the factor.
  if (count.kind === 'experienceCounters') {
    const missing = missingFeatures(['amount:experienceCounters']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return {
      ok: true,
      value: { kind: 'experienceCounters', ...(step === 1 ? {} : { factor: step }) },
      rule,
    };
  }
  // CR 402.1, 108.3, 613.4c (Righteous Authority): "+1/+1 for each card in its controller's hand": the engine's `affectedControllerHandSize`, the hand of the controller of the permanent
  // each effect affects (a static ability's "it"); the step is the factor. Only the cards of the hand with no other quality.
  if (count.kind === 'countOf' && itsControllerHand(count.of)) {
    const missing = missingFeatures(['amount:affectedControllerHandSize']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return {
      ok: true,
      value: { kind: 'affectedControllerHandSize', ...(step === 1 ? {} : { factor: step }) },
      rule,
    };
  }
  // CR 104.3, 800.4a, 613.4c (Rampant Frogantua): "+10/+10 for each player who has lost the game": the engine's `playersLost`; the step is the factor.
  if (count.kind === 'playersLost') {
    const missing = missingFeatures(['amount:playersLost']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return {
      ok: true,
      value: { kind: 'playersLost', ...(step === 1 ? {} : { factor: step }) },
      rule,
    };
  }
  // CR 607.2a, 202.3, 613.4c (Idris): "gets +X/+X, where X is the exiled card's mana value": the engine's `linkedExileManaValue`; the step is one.
  if (count.kind === 'manaValueOf' && count.of.det === 'linkedExile' && count.total !== true) {
    const missing = missingFeatures(['amount:linkedExileManaValue']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return step === 1
      ? { ok: true, value: { kind: 'linkedExileManaValue' }, rule }
      : { ok: false, needs: [], at: count.span, rule };
  }
  // CR 201.2, 607.2a (Strata Scythe): "+1/+1 for each land on the battlefield with the same name as the exiled card": the engine's `linkedExileNameCount`, one bonus of +1 (or none) per permanent.
  if (count.kind === 'linkedExileNameCount') {
    const missing = missingFeatures(['amount:linkedExileNameCount']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    if (step !== 1 && step !== 0) return { ok: false, needs: [], at: count.span, rule };
    return step === 0
      ? { ok: true, value: 0, rule }
      : {
          ok: true,
          value: { kind: 'linkedExileNameCount', cardType: count.cardType },
          rule,
        };
  }
  // CR 404.1, 613.4c (Master's Councillors): "+2/+0 for each graveyard with seven or more cards in it": the engine's `graveyardsWithAtLeast`; the step is the factor.
  if (count.kind === 'graveyardsWithAtLeast') {
    const missing = missingFeatures(['amount:graveyardsWithAtLeast']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return {
      ok: true,
      value: {
        kind: 'graveyardsWithAtLeast',
        atLeast: count.atLeast,
        ...(step === 1 ? {} : { factor: step }),
      },
      rule,
    };
  }
  // CR 107.1a, 613.4c (Dark Matter Manipulator): "+2/+0 for every seven cards in your graveyard": the engine's `times` of the count with `per`, the whole groups of
  // that many objects; the step is the factor. Only a plain count of objects (`countInStatic`), never a sum or another amount.
  if (count.kind === 'perEvery') {
    const counted = countInStatic(count.of, ctx, rule, true);
    if (!counted.ok) return counted;
    const missing = missingFeatures(['amount:times']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return {
      ok: true,
      value: { kind: 'times', factor: step, of: counted.value, per: count.per },
      rule,
    };
  }
  // D-539 (CR 613.4c): "+1/+1 for each land you control and each land card in your graveyard": the sum of counts; a step other than 1 of a sum is not a multiple the engine reads.
  if (count.kind === 'sum') {
    return step === 1
      ? sumInStatic(count, ctx, rule, true)
      : { ok: false, needs: [], at: count.span, rule };
  }
  const counted = countInStatic(count, ctx, rule, true);
  if (!counted.ok || step === 1) return counted;
  const missing = missingFeatures(['amount:times']);
  if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
  return { ok: true, value: { kind: 'times', factor: step, of: counted.value }, rule };
}

/**
 * The amount of "gets +X/+X, where X is ..." in a static ability (stage P32, D-147): the greatest mana value among the controller's
 * commanders (the engine's `commanderManaValue`), or a count of permanents, which follows the board as a "+1/+1 for each" does. Any other
 * amount reads something a static ability does not (CR 613.8) and is refused.
 */
export function lowerStaticAmount(
  amount: IrAmount,
  ctx: LowerContext,
  rule: string,
): LowerResult<StaticPtAmount> {
  if (amount.kind === 'commanderManaValue') {
    // A static power or toughness reads every commander, not those in a zone (the engine refuses it).
    if (amount.zones !== undefined || amount.controlled === true)
      return { ok: false, needs: [], at: amount.span, rule };
    const lowered = lowerAmount(amount, ctx, rule);
    return lowered.ok ? { ok: true, value: { kind: 'commanderManaValue' }, rule } : lowered;
  }
  if (amount.kind === 'commanderCasts') {
    const lowered = lowerAmount(amount, ctx, rule);
    return lowered.ok ? { ok: true, value: { kind: 'commanderCasts' }, rule } : lowered;
  }
  // CR 121.1, 613.4c (Knowledge Is Power): "where X is the number of cards you've drawn this turn", the engine's `cardsDrawnThisTurn` read as the layers are worked out.
  if (amount.kind === 'cardsDrawnThisTurn') {
    const lowered = lowerAmount(amount, ctx, rule);
    return lowered.ok ? { ok: true, value: { kind: 'cardsDrawnThisTurn' }, rule } : lowered;
  }
  // CR 400.7, 110.2, 613.4c (Kinbinding): "+X/+X, where X is the number of creatures that entered the battlefield under your control this turn", the engine's `enteredThisTurn` of
  // the controller, read as the layers are worked out.
  if (amount.kind === 'enteredThisTurn' && amount.controller === 'you') {
    const lowered = lowerAmount(amount, ctx, rule);
    if (!lowered.ok) return lowered;
    const value = lowered.value;
    if (typeof value !== 'object' || value.kind !== 'enteredThisTurn' || value.controller !== 'you')
      return { ok: false, needs: [], at: amount.span, rule };
    return {
      ok: true,
      value: {
        kind: 'enteredThisTurn',
        controller: 'you',
        ...(value.types === undefined ? {} : { types: value.types }),
        ...(value.token === undefined ? {} : { token: value.token }),
      },
      rule,
    };
  }
  // CR 119.3, 613.4c (Greven, Predator Captain): "+X/+0, where X is the amount of life you've lost this turn", the engine's `controllerLifeLostThisTurn` read as the layers are worked out.
  if (amount.kind === 'controllerLifeLostThisTurn') {
    const lowered = lowerAmount(amount, ctx, rule);
    return lowered.ok ? { ok: true, value: { kind: 'controllerLifeLostThisTurn' }, rule } : lowered;
  }
  // Drach'Nyen (CR 607.2a, 208.1, 613.4c): "+X/+0, where X is the exiled card's power": the cards the permanent exiled with its linked ability, read as the layers are worked out. The
  // text before it that exiles is linked to it by the face's pass (`linkExile`); a face with no such ability is refused there.
  if (
    amount.kind === 'powerOf' &&
    (amount.of.det === 'linkedExile' ||
      (amount.of.det === 'anaphor' && amount.of.filter.raw === 'that card'))
  ) {
    const missing = missingFeatures(['amount:linkedExilePower']);
    if (missing.length > 0) return { ok: false, needs: missing, at: amount.span, rule };
    return { ok: true, value: { kind: 'linkedExilePower' }, rule };
  }
  // "+X/+0, where X is the greatest power among creature cards in your graveyard" (CR 613.4c, 604.3): the engine's `greatestPowerAmong`, which reads the printed power of cards
  // in a zone outside the battlefield (a greatest power among permanents would read layer 7 itself, CR 613.8: refused).
  if (amount.kind === 'aggregate' && amount.how === 'greatest' && amount.stat === 'power') {
    const missing = missingFeatures(['amount:greatestPowerAmong']);
    if (missing.length > 0) return { ok: false, needs: missing, at: amount.span, rule };
    const zone = amount.of.filter.zone;
    if (
      zone === undefined ||
      zone === 'battlefield' ||
      zone === 'stack' ||
      amount.asCast === true ||
      staticCannotRead(amount.of.filter)
    ) {
      return { ok: false, needs: [], at: amount.span, rule };
    }
    const filter = countFilter(amount.of);
    return filter.ok
      ? { ok: true, value: { kind: 'greatestPowerAmong', filter: filter.value }, rule }
      : filter;
  }
  // "+X/+0, where X is the greatest mana value among artifacts you control" (Glint Raker, CR 202.3, 613.4c): the engine's `greatestManaValueAmong`, of battlefield permanents, read
  // through layers 1, 4 and 5 as a count is (a mana value is no layer 7 value, so it cannot loop, CR 613.8). A group on any other zone or read "as you cast" is refused.
  if (amount.kind === 'aggregate' && amount.how === 'greatest' && amount.stat === 'manaValue') {
    const missing = missingFeatures(['amount:greatestManaValueAmong']);
    if (missing.length > 0) return { ok: false, needs: missing, at: amount.span, rule };
    const zone = amount.of.filter.zone;
    if (
      (zone !== undefined && zone !== 'battlefield') ||
      amount.asCast === true ||
      typeof amount.of.filter.controller === 'object' ||
      staticCannotRead(amount.of.filter)
    ) {
      return { ok: false, needs: [], at: amount.span, rule };
    }
    const filter = countFilter(amount.of);
    return filter.ok
      ? { ok: true, value: { kind: 'greatestManaValueAmong', filter: filter.value }, rule }
      : filter;
  }
  return lowerStaticPtStep(1, amount, ctx, rule);
}

/**
 * What a characteristic-defining ability is equal to (CR 604.3): the count, or the sum of counts, as the engine reads
 * it.
 */
export function lowerDefinedPt(
  count: IrAmount,
  ctx: LowerContext,
  rule: string,
): LowerResult<DefinedPtAmount> {
  if (count.kind === 'devotion') {
    const lowered = lowerAmount(count, ctx, rule);
    if (!lowered.ok) return lowered;
    if (
      lowered.value === null ||
      typeof lowered.value !== 'object' ||
      lowered.value.kind !== 'devotion'
    ) {
      return { ok: false, needs: [], at: count.span, rule };
    }
    return { ok: true, value: lowered.value, rule };
  }
  // Issue 145 (Soul of Eternity, CR 604.3, 119.1): "equal to your life total", the engine's `lifeTotalOf` of you.
  if (count.kind === 'lifeTotalOf') {
    const lowered = lowerAmount(count, ctx, rule);
    if (!lowered.ok) return lowered;
    if (
      lowered.value === null ||
      typeof lowered.value !== 'object' ||
      lowered.value.kind !== 'lifeTotalOf' ||
      lowered.value.player.kind !== 'you'
    ) {
      return { ok: false, needs: [], at: count.span, rule };
    }
    return { ok: true, value: { kind: 'lifeTotalOf', player: { kind: 'you' } }, rule };
  }
  // CR 122.1, 604.3 (Daxos the Returned): "equal to the number of experience counters you have", the controller's.
  if (count.kind === 'experienceCounters') {
    const missing = missingFeatures(['amount:experienceCounters']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return { ok: true, value: { kind: 'experienceCounters' }, rule };
  }
  // CR 607.2a, 202.3, 604.3 (Living Lore): "equal to the exiled card's mana value": the card the permanent exiled with its linked ability, the engine's `linkedExileManaValue`. The
  // ability that exiles it is linked to this one by the face's pass (`linkExile`); a face with no such ability is refused there.
  if (count.kind === 'manaValueOf' && count.of.det === 'linkedExile' && count.total !== true) {
    const missing = missingFeatures(['amount:linkedExileManaValue']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return { ok: true, value: { kind: 'linkedExileManaValue' }, rule };
  }
  // CR 604.3 (Bell Borca, Spectral Sergeant): "equal to the greatest number noted for it this turn", the engine's `greatestNoted`.
  if (count.kind === 'greatestNoted') {
    const missing = missingFeatures(['amount:greatestNoted']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    return { ok: true, value: { kind: 'greatestNoted' }, rule };
  }
  // CR 202.3, 604.3 (Dragon Man): "equal to the greatest mana value among noncreature permanents you control and noncreature cards in your graveyard", the engine's
  // `greatestManaValueAmong` of the battlefield permanents, with `also` the cards of the other zone. Read through layers 1, 4 and 5 as a count is.
  if (count.kind === 'aggregate' && count.how === 'greatest' && count.stat === 'manaValue') {
    const missing = missingFeatures(['amount:greatestManaValueAmong']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    const zone = count.of.filter.zone;
    if (
      (zone !== undefined && zone !== 'battlefield') ||
      count.asCast === true ||
      typeof count.of.filter.controller === 'object' ||
      staticCannotRead(count.of.filter)
    ) {
      return { ok: false, needs: [], at: count.span, rule };
    }
    const filter = countFilter(count.of);
    if (!filter.ok) return filter;
    if (count.also === undefined) {
      return { ok: true, value: { kind: 'greatestManaValueAmong', filter: filter.value }, rule };
    }
    // The second group is of cards in a zone besides the battlefield and the stack (never read as "you cast").
    const alsoZone = count.also.filter.zone;
    if (
      alsoZone === undefined ||
      alsoZone === 'battlefield' ||
      alsoZone === 'stack' ||
      typeof count.also.filter.controller === 'object' ||
      staticCannotRead(count.also.filter)
    ) {
      return { ok: false, needs: [], at: count.span, rule };
    }
    const also = countFilter(count.also);
    if (!also.ok) return also;
    return {
      ok: true,
      value: { kind: 'greatestManaValueAmong', filter: filter.value, also: also.value },
      rule,
    };
  }
  // CR 700.8, 604.3 (Archpriest of Iona): "equal to the number of creatures in your party", the engine's `partySize`.
  if (count.kind === 'partySize') {
    const lowered = lowerAmount(count, ctx, rule);
    if (!lowered.ok) return lowered;
    return { ok: true, value: { kind: 'partySize' }, rule };
  }
  // CR 122.1, 604.3 (Toph, the Blind Bandit): "the number of +1/+1 counters on lands you control", the engine's `countersAmong` of the battlefield permanents the group names.
  if (count.kind === 'countersOnGroup') {
    const missing = missingFeatures(['amount:countersAmong']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    if (staticCannotRead(count.of.filter, false)) {
      return { ok: false, needs: [], at: count.span, rule };
    }
    if (count.of.filter.zone !== undefined && count.of.filter.zone !== 'battlefield') {
      return { ok: false, needs: [], at: count.span, rule };
    }
    const filter = countFilter(count.of);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: { kind: 'countersAmong', filter: filter.value, counter: count.counter },
      rule,
    };
  }
  // CR 201.2, 604.3 (Lt. Arex, Ever-Adapting): "the number of differently named lands you control", the engine's `differentNamesAmong` of battlefield permanents, read through layers 1, 4 and 5.
  if (count.kind === 'differentNamesAmong') {
    const missing = missingFeatures(['amount:differentNamesAmong']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    if (
      (count.of.filter.zone !== undefined && count.of.filter.zone !== 'battlefield') ||
      staticCannotRead(count.of.filter, false)
    ) {
      return { ok: false, needs: [], at: count.span, rule };
    }
    const filter = countFilter(count.of);
    if (!filter.ok) return filter;
    return { ok: true, value: { kind: 'differentNamesAmong', filter: filter.value }, rule };
  }
  // CR 205.2a, 604.3 (Nighthawk Scavenger): "the number of card types among cards in your opponents' graveyards", alone or after a whole number ("1 plus", the printed `1+*`).
  if (count.kind === 'cardTypesAmong') return cardTypesInDefinedPt(count, ctx, rule);
  if (
    count.kind === 'sum' &&
    count.of.some((p) => p.kind === 'number' || p.kind === 'cardTypesAmong')
  ) {
    const missing = missingFeatures(['amount:sum']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    const parts: (Extract<Amount, { kind: 'countOf' | 'cardTypesAmong' }> | number)[] = [];
    for (const part of count.of) {
      if (part.kind === 'number') {
        if (!Number.isSafeInteger(part.value) || part.value < 1) {
          return { ok: false, needs: [], at: part.span, rule };
        }
        parts.push(part.value);
        continue;
      }
      const lowered =
        part.kind === 'cardTypesAmong'
          ? cardTypesInDefinedPt(part, ctx, rule)
          : countInStatic(part, ctx, rule);
      if (!lowered.ok) return lowered;
      parts.push(lowered.value);
    }
    if (parts.length < 2) return { ok: false, needs: [], at: count.span, rule };
    return { ok: true, value: { kind: 'sum', of: parts }, rule };
  }
  // CR 604.3, 208.2a (Majestic Myriarch): "equal to twice the number of creatures you control", the engine's `times` of a count (a whole number of 2 or more times it).
  if (count.kind === 'multiple') {
    const missing = missingFeatures(['amount:times']);
    if (missing.length > 0) return { ok: false, needs: missing, at: count.span, rule };
    if (!Number.isSafeInteger(count.factor) || count.factor < 2) {
      return { ok: false, needs: [], at: count.span, rule };
    }
    const of = countInStatic(count.of, ctx, rule);
    if (!of.ok) return of;
    return { ok: true, value: { kind: 'times', factor: count.factor, of: of.value }, rule };
  }
  return count.kind === 'sum' ? sumInStatic(count, ctx, rule) : countInStatic(count, ctx, rule);
}

/** The card types among the cards of a zone, as a characteristic-defining ability reads them: no power, toughness or combat in the filter (CR 613.8). */
function cardTypesInDefinedPt(
  amount: Extract<IrAmount, { kind: 'cardTypesAmong' }>,
  ctx: LowerContext,
  rule: string,
): LowerResult<Extract<Amount, { kind: 'cardTypesAmong' }>> {
  if (staticCannotRead(amount.of.filter)) return { ok: false, needs: [], at: amount.span, rule };
  const lowered = lowerAmount(amount, ctx, rule);
  if (!lowered.ok) return lowered;
  if (
    lowered.value === null ||
    typeof lowered.value !== 'object' ||
    lowered.value.kind !== 'cardTypesAmong'
  ) {
    return { ok: false, needs: [], at: amount.span, rule };
  }
  return { ok: true, value: lowered.value, rule };
}

/** The feature refs of the amounts this module can produce, for the dimension test. */
export const AMOUNT_NEEDS = [
  'amount:x',
  'amount:enteredX',
  'amount:monstrousX',
  'amount:turnedUpX',
  'amount:aurasAttachedToTriggerSubject',
  'amount:dieResult',
  'amount:otherDieResult',
  'amount:lifePaidAsEntered',
  'amount:countersRemovedAsCost',
  'amount:powerOf',
  'amount:basePowerOf',
  'amount:manaValueOf',
  'amount:colorsOf',
  'amount:countOf',
  'amount:timesKicked',
  'amount:timesMutated',
  'amount:manaSpent',
  'amount:lifeLostThisWay',
  'amount:lifeLostThisTurn',
  'amount:attackersOfAffected',
  'amount:lifeGainedThisTurn',
  'amount:controllerLifeLostThisTurn',
  'amount:opponentsLifeLostThisTurn',
  'amount:lifeBelowStarting',
  'amount:lifeGainedOrLostThisTurn',
  'amount:enteredThisTurn',
  'amount:diedThisTurn',
  'amount:cardsDrawnThisTurn',
  'amount:greatestCardsDrawnByAnOpponent',
  'amount:cardsDiscardedThisTurn',
  'amount:greatestDamageThisTurn',
  'amount:creaturesAttackedThisTurn',
  'amount:creaturesDealtCombatDamageThisTurn',
  'amount:opponentsCombatDamagedThisTurn',
  'amount:opponentsAttackedThisTurn',
  'amount:energyPaidOrLostThisTurn',
  'amount:revealedCard',
  'amount:experienceCounters',
  'amount:radCounters',
  'amount:energyCounters',
  'amount:damagedExcessThisTurn',
  'amount:partySize',
  'amount:greatestNoted',
  'amount:spellsCastThisTurn',
  'amount:greatestManaValueCast',
  'amount:totalManaValueCast',
  'amount:cardsToGraveyardThisTurn',
  'amount:exiledAsCost',
  'amount:times',
  'amount:toughnessOf',
  'amount:countersOn',
  'amount:aggregate',
  'amount:attackersGreatestPower',
  'amount:greatestAmongSacrificed',
  'amount:devotion',
  'amount:commanderColors',
  'amount:commanderManaValue',
  'amount:commanderCasts',
  'amount:lifeTotalOf',
  'amount:greatestLifeTotal',
  'amount:cardsInLibraryOf',
  'amount:damageDealtToThisTurn',
  'amount:damageToThisThisTurn',
  'amount:greatestCountOfAnOpponent',
  'amount:colorsAmong',
  'amount:greatestPowerAmong',
  'amount:linkedExilePower',
  'amount:linkedExileNameCount',
  'amount:linkedExileManaValue',
  'amount:greatestManaValueAmong',
  'amount:cardTypesAmong',
  'amount:creatureTypesAmong',
  'amount:basicLandTypesAmong',
  'amount:planeswalkerTypesAmong',
  'amount:counterKindsAmong',
  'amount:eachKindCount',
  'amount:greatestSharedCreatureType',
  'amount:differentManaValuesAmong',
  'amount:differentNamesAmong',
  'amount:differentPowersAmong',
  'amount:half',
  'amount:multiple',
  'amount:minus',
  'amount:sum',
  'amount:extreme',
  'amount:opponentCount',
  'amount:playersLost',
  'amount:graveyardsWithAtLeast',
  'amount:opponentsPoisonCounters',
  'amount:affectedControllerPoison',
  'amount:playerCount',
  'amount:opponentsWithMore',
  'amount:chosenPlayerLead',
  'amount:statGapToMost',
  'amount:chosenValue',
  'amount:thisWay',
  'amount:triggerDamage',
  'amount:triggerTargetCount',
  'amount:triggerAttackerCount',
  'amount:blockersOfTriggerSubject',
  'amount:triggerDamagedPlayerCount',
  'amount:cardTypesAmongTriggerCards',
  'amount:triggerSpellX',
  'amount:votesFor',
  'amount:movedCount',
  'amount:movedTotal',
  'amount:coinFlipsWon',
] as const;
