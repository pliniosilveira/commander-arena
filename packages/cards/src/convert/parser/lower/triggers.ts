/**
 * Triggered abilities (CR 603) and static abilities (CR 604): the IR of a `When`/`Whenever`/`At`
 * line to the engine's `triggered` ability, and a statement like "You have no maximum hand size"
 * to a `static` one. Each declares the engine features it needs and is gated before anything is
 * built, like every lowering.
 */
import type {
  Ability,
  Condition,
  Cost,
  Effect,
  ManaProduction,
  ObjectFilter,
  Trigger,
  TriggerStep,
  TriggerSubject,
} from '@commander-arena/engine';
import { ATTACKERS_REF } from '../ir/bind';
import {
  type IrAbility,
  type IrAmount,
  type IrClause,
  type IrCondition,
  type IrModes,
  type IrNoun,
  type IrTrigger,
  isIrAmount,
  nounsOfClause,
} from '../ir/types';
import { lowerSentencesWithSpendOnly } from './activated';
import { arg } from './clauses';
import { lowerCondition } from './conditions';
import { lowerCost } from './costs';
import { type FeatureRef, missingFeatures } from './features';
import { lowerModes, MODAL_NEEDS, NO_EFFECT } from './modal';
import { colorLetter, lowerFilter } from './nouns';
import { lowerMayInstead, lowerOfferSentence, withoutAnyNumberOffer } from './sentences';
import { usesSharesWithSource } from './sliver-d';
import type { LowerContext, LowerFailure, LowerResult } from './types';

type Triggered = Extract<IrAbility, { kind: 'triggered' }>;

/** The verbs whose object is a permanent that is on the battlefield (counters and the continuous effects, D-133). */
const ON_A_PERMANENT: ReadonlySet<string> = new Set([
  'addCounters',
  'modifyPt',
  'modifyPtEither',
  'setPt',
  'grantKeyword',
  'becomes',
  'loseAllAbilities',
  'restrict',
]);
/**
 * "that spell's mana value" of a cast trigger names the spell on the stack, not an object the effect acts on (CR 202.3, 601.2i): the amount `manaValueOf` of the engine's `triggerSubject`
 * (Dusty Parlor: "put a number of +1/+1 counters equal to that spell's mana value on up to one target creature"). Only that amount is left out of the check of "it" in the body.
 */
function withoutManaValueAmounts(clause: IrClause): IrClause {
  const args = Object.fromEntries(
    Object.entries(clause.args).filter(([, a]) => !(isIrAmount(a) && a.kind === 'manaValueOf')),
  );
  return { ...clause, args };
}
type At = { readonly span: { start: number; end: number }; readonly rule: string };

function failure(node: At, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

const PERMISSION_AND_ITS_EXILE: ReadonlySet<string> = new Set([
  'castSpellsFromGraveyardThisTurn',
  'exileYourCardsThisTurn',
]);

/** The trigger event words the rules produce, and the engine trigger each one is. */
const TRIGGER_KIND = {
  enters: 'entersBattlefield',
  dies: 'dies',
  attacks: 'attacks',
  becomesTapped: 'becomesTapped',
  becomesUntapped: 'becomesUntapped',
  becomesMonstrous: 'becomesMonstrous',
  becomesRenowned: 'becomesRenowned',
  becomesCrewed: 'becomesCrewed',
  transforms: 'transforms',
  mutates: 'mutates',
  turnedFaceUp: 'turnedFaceUp',
  blocks: 'blocks',
  becomesBlocked: 'becomesBlocked',
  becomesUnblocked: 'becomesUnblocked',
  landfall: 'landfall',
  upkeep: 'upkeep',
  endStep: 'endStep',
  sacrifice: 'permanentSacrificed',
  becomesTarget: 'becomesTarget',
} as const satisfies Record<string, Trigger['kind']>;

/**
 * What the events that can be about the permanent an Aura or Equipment is attached to may name
 * (D-111): the six kinds of `TriggerSubject`. An enters trigger cannot (a permanent is not attached as
 * it enters).
 */
const ATTACHED_EVENTS: ReadonlySet<string> = new Set([
  'dealtDamage',
  'dies',
  'attacks',
  'blocks',
  'becomesBlocked',
  'becomesTapped',
  'becomesUntapped',
  'becomesTarget',
  'dealsCombatDamage',
  'dealsDamage',
  'leavesBattlefield',
]);

/**
 * Of those, the ones a permanent that is not a creature could also cause: a land enchanted by an
 * "Enchant permanent" Aura becomes tapped, is targeted, leaves the battlefield. The engine's `attached`
 * subject does not check the type of the host, so "enchanted creature" is read for them only when it is
 * certain to be a creature: an Equipment's host always is (CR 301.5).
 */
const ANY_HOST_EVENTS: ReadonlySet<string> = new Set([
  'becomesTapped',
  'becomesUntapped',
  'becomesTarget',
  'leavesBattlefield',
]);

/**
 * "Equipped creature", "enchanted creature" as a trigger's subject: the permanent the source is attached
 * to. "Enchanted" needs an Aura and "equipped" an Equipment (CR 303.4b, 301.5a); the host is a creature,
 * with no supertype to check, because the engine's subject says nothing more.
 */
function attachedWhat(noun: IrNoun, event: string, ctx: LowerContext): LowerResult<TriggerSubject> {
  const needed = noun.det === 'enchanted' ? 'Aura' : 'Equipment';
  const types = noun.filter.types ?? [];
  const onlyCreature = types.length === 1 && types[0] === 'creature';
  // Kaya's Ghostform (CR 303.4b): "enchanted permanent" is whatever the Aura enchants, which is exactly the engine's `attached` subject.
  const anyPermanent = noun.det === 'enchanted' && types.length === 0;
  // Vastwood Zendikon (CR 700.4, 303.4b): "When enchanted land dies": the land the Aura is attached to, as it died.
  const onlyLand =
    noun.det === 'enchanted' && event === 'dies' && types.length === 1 && types[0] === 'land';
  if (
    !ATTACHED_EVENTS.has(event) ||
    !ctx.faceSubtypes.includes(needed) ||
    !(onlyCreature || anyPermanent || onlyLand) ||
    (noun.filter.supertypes?.length ?? 0) > 0 ||
    (noun.filter.subtypes?.length ?? 0) > 0 ||
    (onlyCreature && noun.det === 'enchanted' && ANY_HOST_EVENTS.has(event))
  ) {
    return failure(noun);
  }
  return { ok: true, value: { kind: 'attached' }, rule: noun.rule };
}

/**
 * "~" is `this`; "equipped creature" is `attached`; anything else is the filter of the objects that may
 * trigger it (CR 603.2).
 */
function whatOf(t: IrTrigger, ctx: LowerContext): LowerResult<TriggerSubject> {
  const subject = t.subject;
  if (subject === undefined) return failure(t);
  if (subject.det === 'self') return { ok: true, value: { kind: 'this' }, rule: subject.rule };
  if (subject.det === 'enchanted' || subject.det === 'equipped') {
    if (t.alsoSubject !== undefined) return attachedOrOtherWhat(t, subject, t.alsoSubject, ctx);
    return attachedWhat(subject, t.event, ctx);
  }
  if (subject.det !== 'a') return failure(subject);
  return lowerFilter(subject);
}

/**
 * "Enchanted creature or another modified creature you control dies" (One with the Kami, CR 603.2c): the permanent the Aura enchants, or a permanent of the second kind. One filter that
 * is either (`anyOf`), so a creature that is both triggers the ability once. "Another" is already said by the union: the enchanted creature is not a second one. The first member is read
 * from the permanent the Aura was attached to when the event happened (`hostOfSource`, D-111), which only a death or another event that looks back in time may name.
 */
function attachedOrOtherWhat(
  t: IrTrigger,
  host: IrNoun,
  other: IrNoun,
  ctx: LowerContext,
): LowerResult<TriggerSubject> {
  if (t.event !== 'dies' || other.det !== 'a') return failure(other);
  // The host must be a creature the Aura enchants (`attachedWhat` checks it and that the face is an Aura).
  const attached = attachedWhat(host, t.event, ctx);
  if (!attached.ok) return attached;
  const blocked = missingFeatures(['selector:hostOfSource']);
  if (blocked.length > 0) return failure(other, blocked);
  const second = lowerFilter({ ...other, other: false });
  if (!second.ok) return second;
  const { zone: _zone, ...secondWithoutZone } = second.value;
  void _zone;
  return {
    ok: true,
    value: {
      ...(second.value.zone === undefined ? {} : { zone: second.value.zone }),
      anyOf: [{ types: ['creature'], hostOfSource: true }, secondWithoutZone],
    },
    rule: other.rule,
  };
}

/** An enters trigger names `this` or a filter; the subject cannot be attached to anything yet. */
function entersWhat(t: IrTrigger, ctx: LowerContext): LowerResult<{ kind: 'this' } | ObjectFilter> {
  const what = whatOf(t, ctx);
  if (!what.ok) return what;
  return 'kind' in what.value && what.value.kind === 'attached'
    ? failure(t)
    : { ok: true, value: what.value as { kind: 'this' } | ObjectFilter, rule: what.rule };
}

/** Whose turn "your", "each" and "each opponent\'s" name (CR 603.2b: at the beginning of that step). */
function whoseOf(actor: IrNoun | undefined): 'you' | 'each' | 'opponent' | null {
  if (actor?.det === 'you') return 'you';
  if (actor?.det === 'eachPlayer') return 'each';
  if (actor?.det === 'eachOpponent') return 'opponent';
  return null;
}

/** The player a trigger is about, relative to the controller of the ability. */
function whoOf(actor: IrNoun | undefined): 'you' | 'opponent' | 'any' | null {
  if (actor?.det === 'you') return 'you';
  if (actor?.det === 'eachOpponent') return 'opponent';
  if (actor?.det === 'eachPlayer') return 'any';
  return null;
}

/**
 * A chapter symbol (CR 714.2): the engine's `chapter` trigger is a range, "I, II" being from 1 to 2
 * (CR 714.2c: it means the same as one ability for each numeral). A list that is not the
 * consecutive numerals in order ("I, III", "II, I", "I, I") has no range, so it is recognised and
 * not run rather than read as a different Saga.
 */
function lowerChapter(t: IrTrigger): LowerResult<Trigger> {
  const chapters = t.chapters ?? [];
  const [from] = chapters;
  // CR 714.2a: the numbers are listed in order; "I, III" (Blink) skips one, which the trigger then lists (`only`).
  if (from === undefined || chapters.some((n, i) => i > 0 && n <= (chapters[i - 1] ?? n))) {
    return failure(t);
  }
  const to = chapters[chapters.length - 1] ?? from;
  const contiguous = chapters.length === to - from + 1;
  return {
    ok: true,
    value: { kind: 'chapter', from, to, ...(contiguous ? {} : { only: chapters }) },
    rule: t.rule,
  };
}

function lowerTrigger(t: IrTrigger, ctx: LowerContext): LowerResult<Trigger> {
  const ok = (value: Trigger): LowerResult<Trigger> => ({ ok: true, value, rule: t.rule });
  switch (t.event) {
    case 'enters': {
      const what = entersWhat(t, ctx);
      if (!what.ok) return what;
      // "enters from a graveyard" (issue 102, River Kelpie, CR 603.6a): the zone it came from, as the event is noticed.
      if (t.fromGraveyard === true) {
        const blocked = missingFeatures([
          'trigger:entersBattlefieldFromGraveyard',
          ...(t.yourGraveyard === true
            ? (['trigger:entersBattlefieldFromYourGraveyard'] as const)
            : []),
        ]);
        if (blocked.length > 0) return failure(t, blocked);
      }
      if (t.fromExile === true) {
        const blocked = missingFeatures(['trigger:entersBattlefieldFromExile']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      // Thousand-Faced Shadow (CR 603.6a, 400.3): "enters from your hand".
      if (t.fromYourHand === true) {
        const blocked = missingFeatures(['trigger:entersBattlefieldFromYourHand']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      // The Lost and the Damned (CR 603.6a, 400.3): "enters from anywhere other than your hand".
      if (t.notFromYourHand === true) {
        const blocked = missingFeatures(['trigger:entersBattlefieldNotFromYourHand']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      // Infinite Reflection (CR 303.4, 603.6a): "enters attached to a creature".
      if (t.attachedToCreature === true) {
        const blocked = missingFeatures(['trigger:entersBattlefieldAttachedToCreature']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      // "enters untapped", "enters tapped" (stage P30, D-135, CR 603.6a): how it entered, as the event is noticed.
      return ok({
        kind: 'entersBattlefield',
        what: what.value,
        ...(t.notFromYourHand === true ? { notFromYourHand: true as const } : {}),
        ...(t.fromYourHand === true ? { fromYourHand: true as const } : {}),
        ...(t.attachedToCreature === true ? { attachedToCreature: true as const } : {}),
        ...(t.entersTapped === undefined ? {} : { tapped: t.entersTapped }),
        ...(t.fromGraveyard === true ? { fromGraveyard: true as const } : {}),
        ...(t.fromExile === true ? { fromExile: true as const } : {}),
        ...(t.fromGraveyard === true && t.yourGraveyard === true
          ? { graveyardOwner: 'you' as const }
          : {}),
      });
    }
    case 'attacks': {
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      // CR 508.1b: "attacks you or a planeswalker you control" is a feature of the engine's `attacks` trigger (D-133).
      if (t.at !== undefined) {
        const blocked = missingFeatures(['trigger:attacksAt']);
        return blocked.length > 0
          ? failure(t, blocked)
          : ok({ kind: 'attacks', what: what.value, at: t.at });
      }
      // CR 508.1, 500.8 (stage P34, D-152): "attacks for the first time each turn", the first declaration of this creature in the turn.
      if (t.firstEachTurn === true) {
        return t.alone === true
          ? failure(t)
          : ok({ kind: 'attacks', what: what.value, firstTimeEachTurn: true });
      }
      // CR 506.5: "attacks alone" is a feature of the engine's `attacks` trigger (D-110).
      if (t.alone !== true) return ok({ kind: 'attacks', what: what.value });
      const blocked = missingFeatures(['trigger:alone']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({ kind: 'attacks', what: what.value, alone: true });
    }
    case 'dealtDamage': {
      // CR 120.3, 603.2g (D-133): once for each source that damages the permanent.
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      // CR 120.2b, 120.10: "noncombat damage" and "excess damage" are features of the engine's `dealtDamage` (`excess` makes its amount the excess).
      const blocked = missingFeatures([
        ...(t.opponentSource === true ? (['trigger:dealtDamageOpponentSource'] as const) : []),
        ...(t.noncombat === true ? (['trigger:dealtDamageNoncombat'] as const) : []),
        ...(t.excess === true ? (['trigger:dealtDamageExcess'] as const) : []),
        ...(t.firstEachTurn === true ? (['trigger:dealtDamageFirstTime'] as const) : []),
      ]);
      if (blocked.length > 0) return failure(t, blocked);
      return ok({
        kind: 'dealtDamage',
        what: what.value,
        ...(t.combat === true ? { combat: true } : {}),
        ...(t.noncombat === true ? { noncombat: true } : {}),
        ...(t.excess === true ? { excess: true } : {}),
        ...(t.firstEachTurn === true ? { firstTimeEachTurn: true as const } : {}),
        ...(t.opponentSource === true ? { sourceController: 'opponent' as const } : {}),
      });
    }
    case 'becomesTapped': {
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      // "Whenever a creature you control becomes tapped during your turn" (Captain America, Living Legend, CR 603.2, 500.1): only the controller's own turn is read.
      if (t.duringTurn === 'opponent') return failure(t);
      const duringBlocked =
        t.duringTurn === 'you' ? missingFeatures(['trigger:becomesTappedDuringYourTurn']) : [];
      if (duringBlocked.length > 0) return failure(t, duringBlocked);
      const during = t.duringTurn === 'you' ? { duringTurn: 'you' as const } : {};
      // "Whenever you tap an untapped creature an opponent controls" (Hylda deck, D-510, CR 701.26a): the player who taps it, and "one or more" of them as one event.
      // The player is read only for a trigger about a filter (a trigger on `this` has one permanent and nothing a player taps to name).
      if (t.actor === undefined && t.batch !== true) {
        return ok({ kind: 'becomesTapped', what: what.value, ...during });
      }
      const by = whoOf(t.actor);
      if (by === null || by === 'any' || 'kind' in what.value) return failure(t);
      const blocked = missingFeatures([
        'trigger:tappedBy',
        ...(t.batch === true ? (['trigger:tapBatch'] as const) : []),
      ]);
      if (blocked.length > 0) return failure(t, blocked);
      return ok({
        kind: 'becomesTapped',
        what: what.value,
        by,
        ...(t.batch === true ? { batch: true as const } : {}),
        ...(t.duringTheirTurn === true ? { duringTheirTurn: true as const } : {}),
        ...during,
      });
    }
    case 'ownShuffle': {
      // Widespread Panic (CR 701.24): any player whose own spell or ability shuffles their library.
      const blocked = missingFeatures(['trigger:ownShuffle']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'ownShuffle' });
    }
    case 'scries': {
      // "Whenever you scry" (Hylda deck, D-513, CR 701.22): the player is relative to the controller of the ability.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures(['trigger:scries']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'scries', who });
    }
    case 'searchesLibrary': {
      // River Song (CR 701.23): the player is relative to the controller of the ability.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures(['trigger:searchesLibrary']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'searchesLibrary', who });
    }
    case 'surveils': {
      // "Whenever you scry or surveil" (Galadriel deck, group 1, CR 701.25): the player is relative to the controller of the ability.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      // Whispering Snitch: "Whenever you surveil for the first time each turn" (CR 603.2): the controller's own first surveil of the turn only.
      if (t.firstEachTurn === true && who !== 'you') return failure(t);
      const blocked = missingFeatures([
        'trigger:surveils',
        ...(t.firstEachTurn === true ? (['trigger:surveilsFirstEachTurn'] as const) : []),
      ]);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({
            kind: 'surveils',
            who,
            ...(t.firstEachTurn === true ? { firstEachTurn: true as const } : {}),
          });
    }
    case 'countersRemoved': {
      // "Whenever you remove a time counter from this card while it's exiled" (Watcher of Hours, CR 122.1, 702.62a): the owner removes it from the card itself, in exile.
      if (
        t.whileExiled !== true ||
        t.counter === undefined ||
        (t.byAnyone !== true && whoOf(t.actor) !== 'you')
      ) {
        return failure(t);
      }
      if (t.subject?.det !== 'self') return failure(t);
      const blocked = missingFeatures(['trigger:removesCounterWhileExiled']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({
            kind: 'removesCounterWhileExiled',
            counter: t.counter,
            ...(t.byAnyone === true ? { byAnyone: true as const } : {}),
          });
    }
    case 'countersTakenOff': {
      // "Whenever one or more time counters are removed from ~" (Regenerations Restored, CR 122.1, 603.2): counters come off the permanent itself.
      if (t.subject?.det !== 'self') return failure(t);
      const blocked = missingFeatures(['trigger:countersRemoved']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({
            kind: 'countersRemoved',
            what: { kind: 'this' },
            ...(t.counter === undefined ? {} : { counter: t.counter }),
          });
    }
    case 'milled': {
      // "Whenever a player mills one or more creature cards" (Zellix, CR 701.17a, 603.2c): the player is relative to the controller; a kind of card filters the cards milled.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures(['trigger:milled']);
      if (blocked.length > 0) return failure(t, blocked);
      const kind = t.subject?.filter;
      // Glowing One, Mirelurk Queen (CR 603.2c): once for each card milled, or once for the cards every player milled together.
      const mode = {
        ...(t.perCard === true ? { perCard: true as const } : {}),
        ...(t.together === true ? { together: true as const } : {}),
      };
      if (t.subject === undefined || (kind?.types === undefined && kind?.notTypes === undefined)) {
        return ok({ kind: 'milled', who, ...mode });
      }
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      return ok({ kind: 'milled', who, filter: filter.value, ...mode });
    }
    case 'rollsHighest': {
      // "Whenever you roll a die's highest natural result" (Galadriel deck, group 3, CR 706.1a, 706.2): the player is relative to the controller of the ability.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures(['trigger:rollsHighest']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'rollsHighest', who });
    }
    case 'rollsAtLeast': {
      // "Whenever you roll a 4 or higher" (Mr. House, CR 706.2): the player is relative to the controller of the ability; the number is the least result of a die.
      const who = whoOf(t.actor);
      const min = t.args.min;
      if (who === null || min?.kind !== 'number') return failure(t);
      const blocked = missingFeatures(['trigger:rollsAtLeast']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({ kind: 'rollsAtLeast', who, min: min.value });
    }
    case 'rollsDice': {
      // "Whenever you roll one or more dice" (Vrondiss, Barbarian Class, CR 706.1, 603.2): the player is relative to the controller of the ability.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures(['trigger:rollsDice']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'rollsDice', who });
    }
    case 'votingFinished': {
      // "Whenever players finish voting" (Erestor of the Council, CR 701.38a): any vote of any spell or ability; the record of the votes goes to the ability.
      const blocked = missingFeatures(['trigger:votingFinished']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'votingFinished' });
    }
    case 'winsCoinFlip': {
      // "Whenever you win a coin flip" (Setzer, CR 705.2): the player is relative to the controller of the ability.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures(['trigger:winsCoinFlip']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({ kind: 'winsCoinFlip', who, ...(t.lost === true ? { lost: true as const } : {}) });
    }
    case 'revealsDrawn': {
      // "Whenever you reveal an instant or sorcery card this way" (Inquisitor Eisenhorn, CR 701.20a): the player is relative to the controller; the kind of card is a filter read in the hand.
      const who = whoOf(t.actor);
      if (who === null || t.subject === undefined) return failure(t);
      const blocked = missingFeatures(['trigger:revealsDrawn']);
      if (blocked.length > 0) return failure(t, blocked);
      const kind = t.subject.filter;
      if (kind.types === undefined && kind.notTypes === undefined && kind.anyOf === undefined) {
        return ok({ kind: 'revealsDrawn', who });
      }
      const filter = lowerFilter(t.subject);
      return filter.ok ? ok({ kind: 'revealsDrawn', who, filter: filter.value }) : filter;
    }
    case 'winsClash': {
      // "Whenever you win a clash" (Marvo, Deep Operative, CR 701.30d): the player is relative to the controller of the ability.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures(['trigger:winsClash']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'winsClash', who });
    }
    case 'becomesMonarch': {
      // "Whenever you become the monarch" (Custodi Lich, CR 725.3): the player is relative to the controller of the ability.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures(['trigger:becomesMonarch']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'becomesMonarch', who });
    }
    case 'losesGame': {
      // "Whenever an opponent loses the game" (Share the Spoils, CR 104.3): the player is relative to the controller of the ability.
      // Curse of Vengeance (CR 303.4m): "enchanted player" is the player the Aura is attached to.
      const enchanted = t.actor?.filter.enchantedPlayer === true;
      const who = enchanted ? 'enchantedPlayer' : whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures([
        'trigger:losesGame',
        'trigger:destroyedByEffect',
        ...(enchanted ? (['trigger:losesGameEnchantedPlayer'] as const) : []),
      ]);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'losesGame', who });
    }
    case 'destroyedByEffect': {
      // CR 701.8a, 603.2: "a spell or ability an opponent controls destroys a noncreature permanent you control": the permanent as it was, and whose spell or ability did it.
      if (t.by !== 'you' && t.by !== 'opponent') return failure(t);
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      const blocked = missingFeatures(['trigger:destroyedByEffect']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({ kind: 'destroyedByEffect', what: what.value, by: t.by });
    }
    case 'finalChapterResolves': {
      // CR 714.2d (Narci, Fable Singer): "the final chapter ability of a Saga you control resolves": the Saga is what the effect's "that Saga" names.
      const blocked = missingFeatures(['trigger:finalChapterResolves']);
      if (blocked.length > 0) return failure(t, blocked);
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      return ok({ kind: 'finalChapterResolves', what: what.value });
    }
    case 'fights': {
      // CR 701.14a: "a creature you control fights": the creature that fought is what "it" of the effect names.
      const blocked = missingFeatures(['trigger:fights']);
      if (blocked.length > 0) return failure(t, blocked);
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      return ok({ kind: 'fights', what: what.value });
    }
    case 'explores': {
      // CR 701.44a: "~ explores", "a creature you control explores a land card" (`revealed`: the card revealed).
      const blocked = missingFeatures(['trigger:explores']);
      if (blocked.length > 0) return failure(t, blocked);
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      return ok({
        kind: 'explores',
        what: what.value,
        ...(t.revealed === undefined ? {} : { revealed: t.revealed }),
      });
    }
    case 'connives': {
      // CR 701.50f: "~ connives", "a creature you control connives".
      const blocked = missingFeatures(['trigger:connives']);
      if (blocked.length > 0) return failure(t, blocked);
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      return ok({ kind: 'connives', what: what.value });
    }
    case 'evolves': {
      // CR 702.100b: "~ evolves", "a creature you control evolves".
      const blocked = missingFeatures(['trigger:evolves']);
      if (blocked.length > 0) return failure(t, blocked);
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      return ok({ kind: 'evolves', what: what.value });
    }
    case 'turnedFaceUp': {
      // CR 701.40b, 708.8: "~ is turned face up", "a permanent you control is turned face up", "you turn a permanent face up" (`by`: the player who turned it).
      const blocked = missingFeatures(['trigger:turnedFaceUp']);
      if (blocked.length > 0) return failure(t, blocked);
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      return ok({
        kind: 'turnedFaceUp',
        what: what.value,
        ...(t.by === 'you' ? { by: 'you' as const } : {}),
      });
    }
    case 'dealtDamageBy': {
      // CR 120.3, 113.7a (Vraska the Unseen): "Whenever a creature deals combat damage to ~": once for each creature that damages the permanent itself, the engine's `dealtDamage`
      // of `this` with the creature's filter in `by`; the creature is the subject of the IR, which the body reads as `triggerSources`.
      const blocked = missingFeatures(['trigger:dealtDamageBySource', 'selector:triggerSources']);
      if (blocked.length > 0) return failure(t, blocked);
      const by = t.subject?.det === 'a' && !t.subject.other ? lowerFilter(t.subject) : null;
      if (by === null || !by.ok) return by ?? failure(t);
      return ok({
        kind: 'dealtDamage',
        what: { kind: 'this' },
        ...(t.combat === true ? { combat: true as const } : {}),
        by: by.value,
      });
    }
    case 'blockedBy': {
      // CR 509.3d (Extraction Integrant): "Whenever a creature blocks ~": once for each creature declared as a blocker of the permanent itself, the engine's `becomesBlockedBy`
      // of `this`; the blocker is the subject of the IR, which the body reads as `triggerSources`.
      const blocked = missingFeatures(['trigger:becomesBlockedBy', 'selector:triggerSources']);
      if (blocked.length > 0) return failure(t, blocked);
      const by = t.subject?.det === 'a' && !t.subject.other ? lowerFilter(t.subject) : null;
      if (by === null || !by.ok) return by ?? failure(t);
      return ok({ kind: 'becomesBlockedBy', what: { kind: 'this' }, by: by.value });
    }
    case 'blocks': {
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      // CR 509.3b (Gorgon Recluse): "~ blocks or becomes blocked by a nonblack creature": the creature blocked is one the noun describes, the engine's `blockedFilter`.
      if (t.blockedCreature !== undefined) {
        const blocked = missingFeatures(['trigger:blocksCreature', 'trigger:blockedFilter']);
        if (blocked.length > 0) return failure(t, blocked);
        const filter =
          t.blocksCreature === true && t.blockedCreature.det === 'a' && !t.blockedCreature.other
            ? lowerFilter(t.blockedCreature)
            : null;
        if (filter === null || !filter.ok) return filter ?? failure(t);
        return ok({
          kind: 'blocks',
          what: what.value,
          blocksCreature: true,
          blockedFilter: filter.value,
        });
      }
      // CR 509.3b (Brimaz): "blocks a creature" is a feature of the engine's `blocks` trigger: once for each attacker blocked, which "that creature" names.
      if (t.blocksCreature !== true) return ok({ kind: 'blocks', what: what.value });
      const blocked = missingFeatures(
        t.blockedKeyword === undefined
          ? ['trigger:blocksCreature']
          : ['trigger:blocksCreature', 'trigger:blockedFilter'],
      );
      if (blocked.length > 0) return failure(t, blocked);
      // CR 702.9a: "with flying" / "without flying" is a filter on the creature blocked.
      const kw = t.blockedKeyword;
      return ok({
        kind: 'blocks',
        what: what.value,
        blocksCreature: true,
        ...(kw === undefined
          ? {}
          : {
              blockedFilter: {
                types: ['creature'],
                ...(kw.without ? { notKeywords: [kw.keyword] } : { keywords: [kw.keyword] }),
              },
            }),
      });
    }
    case 'dies':
    case 'becomesBlocked':
    case 'becomesUnblocked':
    case 'becomesUntapped':
    case 'becomesMonstrous':
    case 'becomesRenowned':
    case 'becomesCrewed':
    case 'transforms':
    case 'mutates': {
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      if (t.event === 'dies' && t.by === 'opponent') {
        const blocked = missingFeatures(['trigger:diesToOpponentsGraveyard']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      if (t.event === 'dies' && (t.by === 'you' || t.by === 'opponent')) {
        return ok({ kind: 'dies', what: what.value, graveyardOwner: t.by });
      }
      if (t.event === 'becomesUntapped' && t.untapStep === true) {
        return ok({ kind: 'becomesUntapped', what: what.value, untapStep: true });
      }
      return ok({ kind: TRIGGER_KIND[t.event], what: what.value });
    }
    case 'leavesBattlefield': {
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      // "dies or is put into exile from the battlefield" (stage P30, D-135, CR 700.4): the zones it went to.
      const [first, second] = t.to ?? [];
      const to =
        first === undefined ? {} : second === undefined ? { to: first } : { to: [first, second] };
      // CR 700.4: "without dying" is every zone but a graveyard.
      if (t.withoutDying === true && t.to !== undefined) return failure(t);
      return ok({
        kind: 'leavesBattlefield',
        what: what.value,
        ...to,
        ...(t.withoutDying === true ? { withoutDying: true as const } : {}),
      });
    }
    case 'dealsCombatDamage': {
      const what = whatOf(t, ctx);
      // `opponents` is a recipient of the batch trigger only (`combatDamageBatch`); `you` is read here too (Teysa, Envoy of Ghosts: "deals combat damage to you").
      if (
        t.damaged === 'opponents' ||
        t.damaged === 'players' ||
        t.damaged === 'spellCaster' ||
        t.damaged === 'enteredChosenPlayers'
      ) {
        return failure(t);
      }
      if (t.duringTurn === 'opponent') return failure(t);
      return what.ok
        ? ok({
            kind: 'dealsCombatDamage',
            what: what.value,
            to: t.damaged ?? 'any',
            ...(t.duringTurn === 'you' ? { duringTurn: 'you' as const } : {}),
          })
        : what;
    }
    case 'dealsDamage': {
      // "Whenever enchanted creature deals damage to an opponent" (issue 347, CR 120.2, 603.2c): damage of any kind to a player.
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      // Hellish Rebuke (CR 603.2, 608.2h): "the player who cast ¤" is a player only the resolving spell that gives the quoted ability knows, so it is read in that quotation alone.
      if (t.damaged === 'spellCaster' && !ctx.spellGrant) return failure(t);
      if (
        t.damaged !== undefined &&
        t.damaged !== 'player' &&
        t.damaged !== 'opponent' &&
        t.damaged !== 'you' &&
        t.damaged !== 'spellCaster' &&
        t.damaged !== 'creature'
      ) {
        return failure(t);
      }
      const missing = missingFeatures(['trigger:dealsDamage']);
      if (missing.length > 0) return failure(t, missing);
      return ok({ kind: 'dealsDamage', what: what.value, to: t.damaged ?? 'any' });
    }
    case 'playerDealtDamage': {
      // "Whenever you're dealt damage" (issue 190, Sun Droplet, CR 120.2, 603.2c): damage of any kind to a player, once for each source.
      // Sower of Discord (CR 607.2d): "damage is dealt to one of the chosen players", the two players the permanent chose as it entered.
      if (
        t.damaged !== 'you' &&
        t.damaged !== 'opponent' &&
        t.damaged !== 'player' &&
        t.damaged !== 'enteredChosenPlayers'
      ) {
        return failure(t);
      }
      const bySource = t.opponentSource === true;
      const missing = missingFeatures([
        'trigger:dealtDamageToPlayer',
        ...(bySource ? ['ability:dealtDamageToPlayerBySourceController' as const] : []),
      ]);
      if (missing.length > 0) return failure(t, missing);
      return ok({
        kind: 'dealtDamageToPlayer',
        who: t.damaged,
        ...(bySource ? { sourceController: 'opponent' as const } : {}),
      });
    }
    case 'damageToPlayerPrevented': {
      // "Whenever damage that would be dealt to you is prevented" (Selfless Squire, CR 615.6, 603.2c): damage to a player a prevention effect prevented, once for each source.
      if (t.damaged !== 'you' && t.damaged !== 'opponent' && t.damaged !== 'player') {
        return failure(t);
      }
      const missing = missingFeatures(['trigger:damageToPlayerPrevented']);
      if (missing.length > 0) return failure(t, missing);
      return ok({ kind: 'damageToPlayerPrevented', who: t.damaged });
    }
    case 'noncombatDamageDealt': {
      // "Whenever a source you control deals noncombat damage to an opponent" (issue 25, D-333, CR 120.2b, 603.2c): whose source it is and which player it damaged.
      if (
        t.by === undefined ||
        t.by === 'opponent' ||
        (t.damaged !== 'player' && t.damaged !== 'opponent')
      ) {
        return failure(t);
      }
      const missing = missingFeatures(['trigger:noncombatDamageDealt']);
      if (missing.length > 0) return failure(t, missing);
      return ok({
        kind: 'noncombatDamageDealt',
        by: t.by,
        to: t.damaged,
        ...(t.anyDamage === true ? { anyDamage: true as const } : {}),
        ...(t.damageAtLeast === undefined ? {} : { atLeast: t.damageAtLeast }),
      });
    }
    case 'sourceDealsDamage': {
      // "Whenever another source you control deals exactly 1 damage to a permanent or player" (Ghyrson Starn), "Whenever a red source you control deals damage to one or more permanents
      // and/or players" (The Red Terror; CR 120.2, 603.2c): whose source, its color, "another", the exact amount, and "one or more".
      if (t.by !== 'you') return failure(t);
      const color = t.sourceColor === undefined ? undefined : colorLetter(t.sourceColor);
      if (t.sourceColor !== undefined && color === undefined) return failure(t);
      if (t.batch === true && t.damageExactly !== undefined) return failure(t);
      const missing = missingFeatures(['trigger:sourceDealsDamage']);
      if (missing.length > 0) return failure(t, missing);
      return ok({
        kind: 'sourceDealsDamage',
        by: 'you',
        ...(color === undefined ? {} : { colors: [color] }),
        ...(t.another === true ? { another: true as const } : {}),
        ...(t.damageExactly === undefined ? {} : { exactly: t.damageExactly }),
        ...(t.batch === true ? { batch: true as const } : {}),
      });
    }
    case 'combatDamageBatch': {
      // "Whenever one or more artifact creatures you control deal combat damage to a player" (stage P31, D-140, CR 603.2c): one trigger
      // for each player damaged in one damage event, the creatures named by a filter of the controller's permanents.
      if (
        t.subject === undefined ||
        (t.damaged !== 'player' &&
          t.damaged !== 'opponent' &&
          t.damaged !== 'opponents' &&
          t.damaged !== 'players' &&
          t.damaged !== 'you')
      ) {
        return failure(t);
      }
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      return ok({
        kind: 'combatDamageBatch',
        what: filter.value,
        to: t.damaged,
        ...(t.atLeast === undefined ? {} : { atLeast: t.atLeast }),
        ...(t.whileMonarch === true ? { whileMonarch: true as const } : {}),
      });
    }
    case 'damageBatch': {
      // "Whenever one or more Pirates you control deal damage to a player | to your opponents" (Ahoy Mateys group 1, CR 120.2, 603.2c): the engine's `damageBatch`.
      if (t.subject === undefined || (t.damaged !== 'player' && t.damaged !== 'opponent')) {
        return failure(t);
      }
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      const missing = missingFeatures(['trigger:damageBatch']);
      if (missing.length > 0) return failure(t, missing);
      return ok({
        kind: 'damageBatch',
        what: filter.value,
        to: t.damaged === 'opponent' ? 'opponents' : 'player',
        ...(t.atLeast === undefined ? {} : { atLeast: t.atLeast }),
      });
    }
    case 'tappedForMana': {
      // "Whenever you tap a permanent for {C}" (stage P31, D-140, CR 106.12, 605.1b): a mana ability of a permanent the filter matches,
      // activated with {T} by the controller, and the type of mana it made when the text names one.
      // "Whenever enchanted land is tapped for mana" (CR 106.12, 605.1b, 303.4): the land the Aura is attached to, tapped by whoever controls it, who gets the mana.
      if (t.linkedNameTapped === true) {
        const missing = missingFeatures([
          'trigger:tappedForMana',
          'selector:sameNameAsLinkedExile',
        ]);
        if (missing.length > 0) return failure(t, missing);
        return ok({
          kind: 'tappedForMana',
          what: { types: ['land'], sameNameAsLinkedExile: true },
          by: 'tapper',
        });
      }
      // Gauntlet of Power (CR 106.12, 605.1b, 607.2d): any player's basic land that makes the chosen color; the mana is the tapper's.
      if (t.anyTapper === true) {
        if (t.subject === undefined || t.chosenColor !== true) return failure(t);
        const land = lowerFilter(t.subject);
        if (!land.ok) return land;
        const missing = missingFeatures(['trigger:tappedForMana']);
        if (missing.length > 0) return failure(t, missing);
        return ok({ kind: 'tappedForMana', what: land.value, by: 'tapper', chosenColor: true });
      }
      if (t.enchantedTapped === true) {
        if (t.subject === undefined) return failure(t);
        const host = lowerFilter(t.subject);
        if (!host.ok) return host;
        const missing = missingFeatures(['trigger:tappedForMana', 'selector:hostOfSource']);
        if (missing.length > 0) return failure(t, missing);
        return ok({
          kind: 'tappedForMana',
          what: { ...host.value, hostOfSource: true },
          by: 'tapper',
        });
      }
      if (t.actor?.det !== 'you' || t.subject === undefined) return failure(t);
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      const mana = t.mana as 'W' | 'U' | 'B' | 'R' | 'G' | 'C' | undefined;
      return ok({
        kind: 'tappedForMana',
        what: filter.value,
        by: 'you',
        ...(mana === undefined ? {} : { mana }),
        ...(t.chosenColor === true ? { chosenColor: true as const } : {}),
        ...(t.whileMonarch === true ? { whileMonarch: true as const } : {}),
      });
    }
    case 'tapsForMana': {
      // "Whenever an opponent taps an artifact for mana" (stage P42, D-190, CR 106.12, 603.2): an ability that uses the stack, for each time a player
      // activates a mana ability with {T} of a permanent the filter matches; the player is relative to the controller.
      const who = whoOf(t.actor);
      if (who === null || t.subject === undefined) return failure(t);
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      // "Whenever fortified land is tapped for mana" (CR 106.12, 301.6): the land the Fortification is attached to.
      if (t.fortifiedTapped === true) {
        const missing = missingFeatures(['trigger:tapsForMana', 'selector:hostOfSource']);
        if (missing.length > 0) return failure(t, missing);
        return ok({ kind: 'tapsForMana', who, what: { ...filter.value, hostOfSource: true } });
      }
      return ok({ kind: 'tapsForMana', who, what: filter.value });
    }
    case 'state': {
      // "When there are four or more page counters on ~" (stage P31, D-140, CR 603.8): the game state, read for the controller with
      // the permanent as the source.
      if (t.condition === undefined) return failure(t);
      const condition = lowerCondition(t.condition, true, ctx);
      if (!condition.ok) return condition;
      return ok({ kind: 'state', condition: condition.value });
    }
    case 'landfall':
      return ok({ kind: 'landfall' });
    case 'playsCard': {
      // "Whenever you play a card with two or more card types" (Death Toll deck, group D, CR 305.1, 601.2, 205.2a): the player is the controller of the ability.
      // Urianger Augurelt: "you play a land from exile or cast a spell from exile" names no number of card types, only the zone.
      // Burgeoning (CR 305.1): "an opponent plays a land" names only the player and the land play.
      const landWho = t.landsOnly === true ? whoOf(t.actor) : null;
      if (
        t.landsOnly === true
          ? landWho === null
          : t.actor?.det !== 'you' ||
            (t.atLeast === undefined && t.fromExile !== true && t.legendary !== true)
      ) {
        return failure(t);
      }
      const blocked = missingFeatures(['trigger:playsCard']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({
            kind: 'playsCard',
            ...(t.atLeast === undefined ? {} : { minCardTypes: t.atLeast }),
            ...(t.fromExile === true ? { fromExile: true as const } : {}),
            ...(t.legendary === true ? { legendary: true as const } : {}),
            ...(t.landsOnly === true ? { landsOnly: true as const } : {}),
            ...(t.landsOnly === true && t.other === true ? { other: true as const } : {}),
            ...(landWho === null || landWho === 'you' ? {} : { who: landWho }),
          });
    }
    case 'exploits': {
      // "When ~ exploits a creature" (CR 702.110b): the creature with the ability, which the engine's Exploit ability makes exploit what its controller sacrifices.
      const blocked = missingFeatures(['trigger:exploits']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'exploits' });
    }
    case 'creatureExploits': {
      // "Whenever a creature you control exploits a creature" (CR 702.110b): any creature of the controller, as the engine's Exploit abilities make it exploit what is sacrificed.
      const blocked = missingFeatures(['trigger:creatureExploits']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({ kind: 'creatureExploits', who: 'you' });
    }
    case 'gainsControlOfThis': {
      // "When you gain control of ~ from another player" (Risky Move, CR 613.1b): the permanent with the ability changed hands to its controller.
      const blocked = missingFeatures(['trigger:gainsControlOfThis']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'gainsControlOfThis' });
    }
    case 'losesControlOfThis': {
      // "When you lose control of ~" (Khârn the Betrayer, CR 613.1b): the permanent with the ability changed hands away from its controller.
      const blocked = missingFeatures(['trigger:losesControlOfThis']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'losesControlOfThis' });
    }
    case 'doorUnlocked': {
      // "When you unlock this door" (CR 709.5h): an ability of one half of a Room, triggered by the controller unlocking that half; `validateCard` refuses it on a card that is not a Room.
      if (t.actor?.det !== 'you') return failure(t);
      const blocked = missingFeatures(['trigger:doorUnlocked']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({ kind: 'doorUnlocked', who: 'you', door: 'this' });
    }
    case 'roomFullyUnlocked': {
      // "Whenever you fully unlock a Room" (Fear of Sleep Paralysis, CR 709.5i): any Room, by the controller.
      if (t.actor?.det !== 'you') return failure(t);
      const blocked = missingFeatures(['trigger:roomFullyUnlocked']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({ kind: 'roomFullyUnlocked', who: 'you' });
    }
    case 'cycled': {
      // "When you cycle this card" (stage P37, D-180, CR 702.29c): the card with the ability, which the engine finds in the zone it wound up in.
      if (t.actor?.det !== 'you' || t.subject?.det !== 'self') return failure(t);
      const blocked = missingFeatures(['trigger:cycled']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'cycled' });
    }
    case 'exerted': {
      // "You may exert ~ as it attacks. When you do, ..." (CR 701.43d, 607.2h): the creature with the ability, exerted as it attacked.
      if (t.subject?.det !== 'self') return failure(t);
      const blocked = missingFeatures(['trigger:exerted']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'exerted' });
    }
    case 'crimeCommitted':
    case 'proliferates':
    case 'givesGift':
    case 'activatesAbility':
    case 'tokenCreated': {
      // "Whenever you commit a crime" (Gisa deck, D-464, CR 700.13), "whenever you create a token" (D-465, CR 111.2): the player is relative to the controller.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      // Unbound Flourishing (CR 107.3, 602.2b, 603.4): "activate an ability, if that ability's activation cost contains {X}" (`xCost`), of any ability that uses the stack (`anySource`).
      const flagged = (name: string): boolean => {
        const a = t.args[name];
        return a?.kind === 'flag' && a.value;
      };
      const firstTime = t.event === 'tokenCreated' && flagged('firstTimeEachTurn');
      const xCost = t.event === 'activatesAbility' && flagged('xCost');
      const anySource = t.event === 'activatesAbility' && flagged('anySource');
      // Ajani Unrelenting (CR 606.2): "activate a loyalty ability", an ability with a loyalty symbol in its cost (the engine's `loyalty`).
      const loyalty = t.event === 'activatesAbility' && flagged('loyalty');
      // Satoru Umezawa (CR 702.49a): "activate a ninjutsu ability", one a Ninjutsu keyword stands for (the engine's `ninjutsu`).
      const ninjutsu = t.event === 'activatesAbility' && flagged('ninjutsu');
      // Avalanche of Sector 7 (CR 602.2): "an ability of an artifact they control": the permanent whose ability it is, as a filter.
      const sourceNoun = t.event === 'activatesAbility' ? t.args.ofSource : undefined;
      if (sourceNoun !== undefined && sourceNoun.kind !== 'noun') return failure(t);
      // Battlemage's Bracers (CR 301.5a, 303.4b): "an ability of equipped creature": the permanent this Equipment (or, for "enchanted", Aura) is attached to.
      const ofEquipped = t.event === 'activatesAbility' && flagged('ofEquipped');
      const ofEnchanted = t.event === 'activatesAbility' && flagged('ofEnchanted');
      if (
        (ofEquipped && !ctx.faceSubtypes.includes('Equipment')) ||
        (ofEnchanted && !ctx.faceSubtypes.includes('Aura'))
      ) {
        return failure(t);
      }
      const ofAttached = ofEquipped || ofEnchanted;
      const targetsOnlyThis = t.event === 'activatesAbility' && flagged('targetsOnlyThis');
      const blocked = missingFeatures([
        `trigger:${t.event}`,
        ...(firstTime ? (['trigger:tokenCreatedFirstTime'] as const) : []),
        ...(xCost || anySource ? (['trigger:activatesAbilityX'] as const) : []),
        ...(loyalty ? (['trigger:activatesAbilityLoyalty'] as const) : []),
        ...(ninjutsu ? (['trigger:activatesAbilityNinjutsu'] as const) : []),
        ...(sourceNoun === undefined && !ofAttached
          ? []
          : (['trigger:activatesAbilityOfSource'] as const)),
      ]);
      if (blocked.length > 0) return failure(t, blocked);
      const ofSource = sourceNoun === undefined ? undefined : lowerFilter(sourceNoun);
      if (ofSource !== undefined && !ofSource.ok) return ofSource;
      return ok({
        kind: t.event as
          | 'crimeCommitted'
          | 'proliferates'
          | 'givesGift'
          | 'tokenCreated'
          | 'activatesAbility',
        who,
        ...(firstTime ? { firstTimeEachTurn: true as const } : {}),
        ...(xCost ? { xCost: true as const } : {}),
        ...(anySource ? { anySource: true as const } : {}),
        ...(loyalty ? { loyalty: true as const } : {}),
        ...(ninjutsu ? { ninjutsu: true as const } : {}),
        ...(ofAttached ? { ofAttached: true as const } : {}),
        ...(ofSource === undefined ? {} : { ofSource: ofSource.value }),
        ...(targetsOnlyThis ? { targetsOnlyThis: true as const, anySource: true as const } : {}),
      });
    }
    case 'entersCausesTrigger': {
      // "Whenever a creature entering under an opponent's control causes a triggered ability of that creature to trigger" (Aboleth Spawn, CR 603.2, 603.6a): whose creature, and
      // what kind.
      const who = whoOf(t.actor);
      const entered = t.args.entered;
      if (who === null || entered?.kind !== 'noun') return failure(t);
      const blocked = missingFeatures(['trigger:entersCausesTrigger']);
      if (blocked.length > 0) return failure(t, blocked);
      const what = lowerFilter(entered);
      if (!what.ok) return what;
      return ok({ kind: 'entersCausesTrigger', who, what: what.value });
    }
    case 'attacksCausesTrigger': {
      // "Whenever a creature you control attacking causes a triggered ability of that creature to trigger" (Firebender Ascension, CR 603.2, 508.1m).
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures(['trigger:attacksCausesTrigger']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'attacksCausesTrigger', who });
    }
    case 'ringTempted': {
      // "Whenever the Ring tempts you" (stage P45, D-197, CR 701.54d): the controller of the ability is the player tempted.
      const blocked = missingFeatures(['trigger:ringTempted']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'ringTempted' });
    }
    case 'dungeonCompleted': {
      // "Whenever you complete a dungeon" (CR 309.7, 701.49c): the controller of the ability is the player whose dungeon was completed.
      const blocked = missingFeatures(['trigger:dungeonCompleted']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'dungeonCompleted' });
    }
    case 'expend': {
      // "Whenever you expend N" (CR 700.14): the controller of the ability is the player who spent the mana.
      if (t.expend === undefined) return failure(t);
      const blocked = missingFeatures(['trigger:expend']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'expend', amount: t.expend });
    }
    case 'ringBearerChosen': {
      // CR 701.54a: unlike `ringTempted`, this trigger needs a creature to have been chosen.
      const blocked = missingFeatures(['trigger:ringTempted']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({ kind: 'ringTempted', bearerChosen: true });
    }
    case 'castSelf': {
      // "When you cast this spell" (stage P39, D-184, CR 601.2i, 603.2): the spell's own ability, which works while it is on the stack and
      // triggers for that spell only (`self`; the caster is the controller of the ability, the filter says a spell).
      if (t.actor?.det !== 'you' || t.subject?.det !== 'self') return failure(t);
      const blocked = missingFeatures(['trigger:castSpell']);
      return blocked.length > 0
        ? failure(t, blocked)
        : ok({
            kind: 'castSpell',
            filter: { stackKind: 'spell' },
            by: 'you',
            self: true,
            ...(t.args.notFromExile === undefined ? {} : { notFromExile: true as const }),
          });
    }
    case 'becomesTarget': {
      // "an opponent controls" and "you control" say whose spell or ability, relative to this ability's
      // controller (CR 702.21a); neither says any.
      const by =
        t.actor === undefined
          ? 'any'
          : t.actor.det === 'eachOpponent'
            ? 'opponent'
            : t.actor.det === 'you'
              ? 'you'
              : null;
      const what = whatOf(t, ctx);
      if (by === null || !what.ok) return what.ok ? failure(t) : what;
      // CR 603.2: "for the first time each turn" is the ability's `oncePerTurn` (`lowerTriggeredAbility`), so only a lone trigger of the kind carries it there.
      if (t.spellOnly === true) {
        const blocked = missingFeatures(['trigger:becomesTargetSpell']);
        if (blocked.length > 0) return { ...failure(t), needs: blocked };
      }
      // Professor Hojo (CR 602.2, 603.2c): "one or more creatures you control become the target of an activated ability".
      if (t.activatedOnly === true || t.batch === true) {
        const blocked = missingFeatures(['trigger:becomesTargetActivated']);
        if (blocked.length > 0) return { ...failure(t), needs: blocked };
      }
      // Unsettled Mariner (CR 115.1): "you or a permanent you control becomes the target".
      if (t.orYou === true) {
        const blocked = missingFeatures(['trigger:becomesTargetOrYou']);
        if (blocked.length > 0) return { ...failure(t), needs: blocked };
      }
      return ok({
        kind: 'becomesTarget',
        what: what.value,
        by,
        ...(t.orYou === true ? { orYou: true as const } : {}),
        ...(t.spellOnly === true ? { spellOnly: true as const } : {}),
        ...(t.activatedOnly === true ? { activatedOnly: true as const } : {}),
        ...(t.batch === true ? { batch: true as const } : {}),
      });
    }
    case 'upkeep':
    case 'endStep': {
      // "At the beginning of the monarch's end step" (CR 725.2, 603.2b): the engine's `step` of whoever is the monarch.
      if (t.monarchTurn === true) {
        const blocked = missingFeatures(['trigger:stepMonarch']);
        if (blocked.length > 0) return { ...failure(t), needs: blocked };
        return ok({ kind: 'step', step: t.event, whose: 'monarch' });
      }
      // CR 303.4m, 603.2b (Tenuous Truce): "At the beginning of enchanted opponent's end step": the engine's `step` of the player the Aura is attached to.
      if (t.enchantedPlayerTurn === true) {
        const first = t.firstEachTurn === true;
        const blocked = missingFeatures([
          'trigger:stepEnchantedPlayer',
          ...(first ? (['trigger:stepFirstEachTurn'] as const) : []),
        ]);
        if (blocked.length > 0) return { ...failure(t), needs: blocked };
        return ok({
          kind: 'step',
          step: t.event,
          whose: 'enchantedPlayer',
          ...(first ? { firstEachTurn: true as const } : {}),
        });
      }
      // CR 503.1a, 603.2b (Stab Wound): "the upkeep of enchanted creature's controller": the engine's `step` of the controller of the permanent the Aura is attached to.
      if (t.enchantedControllerTurn === true) {
        const blocked = missingFeatures(['trigger:stepEnchantedController']);
        if (blocked.length > 0) return { ...failure(t), needs: blocked };
        return ok({ kind: 'step', step: t.event, whose: 'enchantedController' });
      }
      const whose = whoseOf(t.actor);
      if (whose === null) return failure(t);
      // The engine's `upkeep` and `endStep` are for you and each player; another player's turn is `step`.
      return whose === 'opponent'
        ? ok({ kind: 'step', step: t.event, whose })
        : ok({ kind: TRIGGER_KIND[t.event], whose });
    }
    case 'step': {
      // CR 303.4b, 603.2b (Righteous Authority): "At the beginning of the draw step of enchanted creature's controller": the engine's `step` of the controller of the permanent the Aura is attached to.
      if (t.enchantedControllerTurn === true && t.step !== undefined) {
        const blocked = missingFeatures(['trigger:stepEnchantedController']);
        if (blocked.length > 0) return { ...failure(t), needs: blocked };
        return ok({
          kind: 'step',
          step: t.step satisfies TriggerStep,
          whose: 'enchantedController',
        });
      }
      // CR 303.4m, 603.2b (Overencumbered): "At the beginning of combat on enchanted opponent's turn": the engine's `step` of the player the Aura is attached to.
      if (t.enchantedPlayerTurn === true && t.step !== undefined) {
        const blocked = missingFeatures(['trigger:stepEnchantedPlayer']);
        if (blocked.length > 0) return { ...failure(t), needs: blocked };
        return ok({ kind: 'step', step: t.step satisfies TriggerStep, whose: 'enchantedPlayer' });
      }
      const whose = whoseOf(t.actor);
      if (whose === null || t.step === undefined) return failure(t);
      return ok({
        kind: 'step',
        step: t.step satisfies TriggerStep,
        whose,
        ...(t.alsoStep === undefined ? {} : { alsoStep: t.alsoStep satisfies TriggerStep }),
      });
    }
    case 'becomesAttached': {
      // "Whenever an Aura you control becomes attached to a creature you control" (Siona, CR 701.3, 303.4f): the Aura and the permanent it became attached to, both read as they are now.
      if (t.subject === undefined || t.host === undefined) return failure(t);
      const what = lowerFilter(t.subject);
      if (!what.ok) return what;
      const to = lowerFilter(t.host);
      if (!to.ok) return to;
      const missing = missingFeatures(['trigger:becomesAttached']);
      if (missing.length > 0) return failure(t, missing);
      return ok({ kind: 'becomesAttached', what: what.value, to: to.value });
    }
    case 'becomesUnattached': {
      // "Whenever ~ becomes unattached from a permanent" (Grafted Exoskeleton, CR 701.3d): the Aura or Equipment with the ability; the permanent it came loose from is the trigger's subject.
      const missing = missingFeatures(['trigger:becomesUnattached']);
      if (missing.length > 0) return failure(t, missing);
      return ok({ kind: 'becomesUnattached' });
    }
    case 'diesBatch': {
      // "Whenever one or more other creatures and/or artifacts you control die" (stage P49, D-206, CR 603.10a, 603.2c).
      if (t.subject === undefined) return failure(t);
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      const missing = missingFeatures(['trigger:diesBatch']);
      if (missing.length > 0) return failure(t, missing);
      return ok({ kind: 'diesBatch', what: filter.value });
    }
    case 'leavesBatch': {
      // "Whenever one or more artifacts you control leave the battlefield during your turn" (Oni-Cult Anvil, CR 603.10a, 603.2c, 603.6c).
      if (t.subject === undefined) return failure(t);
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      const missing = missingFeatures(['trigger:leavesBatch']);
      if (missing.length > 0) return failure(t, missing);
      return ok({
        kind: 'leavesBatch',
        what: filter.value,
        ...(t.duringTurn === 'you' ? { duringTurn: 'you' as const } : {}),
        ...(t.withoutDying === true ? { withoutDying: true as const } : {}),
      });
    }
    case 'cyclesCard': {
      // "Whenever you cycle a card" (CR 702.29a, 702.29c, 603.2): the player is relative to the controller.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      return ok({
        kind: 'cyclesCard',
        who,
        ...(t.another === true ? { another: true as const } : {}),
        ...(t.firstEachTurn === true ? { firstTimeEachTurn: true as const } : {}),
      });
    }
    case 'discarded': {
      // "Whenever you discard a card" (stage P49, D-206, CR 701.9a): the player is relative to the controller.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const another = t.another === true ? { another: true as const } : {};
      // "Whenever you discard a creature card" (D-383, CR 701.9a): the kind of card is a filter on the card discarded; "a card" has none.
      const kind = t.subject?.filter;
      // "Whenever you discard one or more nonland cards" (Lorehold group 1, CR 603.2c): one trigger for the cards discarded together.
      const batch = t.batch === true ? { batch: true as const } : {};
      // "... for the first time each turn" (Veronica, Dissident Scribe, CR 603.2c): the first batch of the turn; only a batch is read so.
      if (t.firstEachTurn === true && t.batch !== true) return failure(t);
      const first = t.firstEachTurn === true ? { firstTimeEachTurn: true as const } : {};
      if (t.firstEachTurn === true) {
        const blocked = missingFeatures(['trigger:discardedFirstTime']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      if (kind === undefined || (kind.types === undefined && kind.notTypes === undefined)) {
        return ok({ kind: 'discarded', who, ...another, ...batch, ...first });
      }
      if (t.subject === undefined) return failure(t);
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      return ok({ kind: 'discarded', who, ...another, ...batch, ...first, filter: filter.value });
    }
    case 'drawn': {
      if (t.actorControlsNamedSelf === true) return namedSelfActorTrigger(t, 'drawn', ctx);
      // CR 303.4m, 121.1, 603.2 (Curse of Fool's Wisdom): "enchanted player draws a card" is the draw trigger of the player the Aura is attached to.
      if (t.actor?.filter.enchantedPlayer === true) {
        if (t.exceptFirstInDrawStep === true || t.firstInDrawStep === true) return failure(t);
        const missing = missingFeatures(['trigger:drawEnchantedPlayer']);
        if (missing.length > 0) return failure(t, missing);
        return ok({
          kind: 'drawn',
          who: 'enchantedPlayer',
          ...(t.nth === undefined ? {} : { nth: t.nth }),
        });
      }
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      if (t.firstInDrawStep === true) {
        const blocked = missingFeatures(['trigger:drawnFirstInDrawStep']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      if (t.duringTheirTurn === true) {
        const blocked = missingFeatures(['trigger:drawnDuringTheirTurn']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      return ok({
        kind: 'drawn',
        who,
        ...(t.duringTheirTurn === true ? { duringTheirTurn: true as const } : {}),
        ...(t.nth === undefined ? {} : { nth: t.nth }),
        ...(t.exceptFirstInDrawStep === true ? { exceptFirstInDrawStep: true as const } : {}),
        ...(t.firstInDrawStep === true ? { firstInDrawStep: true as const } : {}),
      });
    }
    case 'chapter':
      return lowerChapter(t);
    case 'classLevel': {
      const level = t.level;
      if (typeof level !== 'number') return failure(t);
      const blocked = missingFeatures(['trigger:classLevel']);
      return blocked.length > 0 ? failure(t, blocked) : ok({ kind: 'classLevel', level });
    }
    case 'lifeGained': {
      // "Whenever you gain life [for the first time each turn]" (stage P33, D-150, CR 119.9): the player is relative to the controller.
      if (t.actorControlsNamedSelf === true) return namedSelfActorTrigger(t, 'lifeGained', ctx);
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      return ok({
        kind: 'lifeGained',
        who,
        ...(t.firstEachTurn === true ? { firstEachTurn: true as const } : {}),
      });
    }
    case 'investigated': {
      // "Whenever you investigate [for the first time each turn]" (CR 701.16a, 603.2, issue 128): the player is relative to the controller.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      return ok({
        kind: 'investigated',
        who,
        ...(t.firstEachTurn === true ? { firstEachTurn: true as const } : {}),
      });
    }
    case 'energyGained': {
      // "Whenever you get one or more {E} [during your turn]" (CR 107.14, 603.2, 603.2c): the player is relative to the controller.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      const blocked = missingFeatures(['trigger:energyGained']);
      if (blocked.length > 0) return failure(t, blocked);
      return ok({
        kind: 'energyGained',
        who,
        ...(t.duringTurn === 'you' ? { duringTurn: 'you' as const } : {}),
      });
    }
    case 'lifeLost': {
      // "Whenever you lose life [for the first time each turn]" (CR 119.3, 603.2): the player is relative to the controller.
      const who = whoOf(t.actor);
      if (who === null) return failure(t);
      // "Whenever one or more opponents lose life" (CR 603.2c): one trigger for the losses of one run of events, only of other players and with no ordinal.
      if (t.batch === true && (who === 'you' || t.firstEachTurn === true)) return failure(t);
      if (t.duringTheirTurn === true && (t.batch === true || who === 'you')) return failure(t);
      if (t.duringTurn !== undefined && (t.duringTurn !== 'you' || t.batch === true))
        return failure(t);
      const blocked = missingFeatures([
        'trigger:lifeLost',
        ...(t.duringTurn === 'you' ? (['trigger:lifeLostDuringYourTurn'] as const) : []),
        ...(t.batch === true ? (['trigger:lifeLostBatch'] as const) : []),
        ...(t.duringTheirTurn === true ? (['trigger:lifeLostDuringTheirTurn'] as const) : []),
      ]);
      if (blocked.length > 0) return failure(t, blocked);
      return ok({
        kind: 'lifeLost',
        who,
        ...(t.firstEachTurn === true ? { firstEachTurn: true as const } : {}),
        ...(t.batch === true ? { batch: true as const } : {}),
        ...(t.duringTurn === 'you' ? { duringTurn: 'you' as const } : {}),
      });
    }
    case 'countersPut': {
      // CR 122.6, 603.2c: "whenever you put one or more counters on a permanent or player".
      const blocked = missingFeatures(['trigger:countersPut']);
      if (blocked.length > 0) return failure(t, blocked);
      return ok({ kind: 'countersPut', by: 'you' });
    }
    case 'countersAdded': {
      // "Whenever you put one or more +1/+1 counters on ~" (stage P33, D-150, CR 122.6): once for one instance of putting.
      const what = whatOf(t, ctx);
      if (!what.ok) return what;
      if (t.by === undefined) return failure(t);
      const blocked = [
        ...(t.perCounter === true ? missingFeatures(['trigger:countersAddedEach']) : []),
        ...(t.by === 'opponent' ? missingFeatures(['trigger:countersAddedByOpponent']) : []),
        ...(t.batch === true ? missingFeatures(['trigger:countersAddedBatch']) : []),
      ];
      // CR 603.2c: a batch is of a group of permanents, never of this one alone.
      if (t.batch === true && 'kind' in what.value) return failure(t);
      if (blocked.length > 0) return failure(t, blocked);
      return ok({
        kind: 'countersAdded',
        what: what.value,
        ...(t.counter === undefined ? {} : { counter: t.counter }),
        by: t.by,
        ...(t.byControls === true ? { byControls: true as const } : {}),
        ...(t.reaches === undefined ? {} : { reaches: t.reaches }),
        ...(t.perCounter === true ? { each: true as const } : {}),
        ...(t.batch === true ? { batch: true as const } : {}),
        ...(t.firstEachTurn === true ? { firstTimeEachTurn: true as const } : {}),
      });
    }
    case 'playerAttacksOpponent': {
      // "Whenever a player attacks one of your opponents" (D-648, CR 508.1, 508.6): once for each opponent the declaration attacks.
      if (t.actor?.det !== 'eachPlayer') return failure(t);
      if (t.oneOrMore === true) {
        const blocked = missingFeatures(['trigger:playerAttacksOpponentOneOrMore']);
        if (blocked.length > 0) return failure(t, blocked);
        return ok({ kind: 'playerAttacksOpponent', oneOrMore: true });
      }
      return ok({ kind: 'playerAttacksOpponent' });
    }
    case 'choosesTargets': {
      // "Whenever a player chooses one or more targets" (Psychic Battle, CR 601.2c, 603.2c): any player's spell or ability.
      if (t.actor?.det !== 'eachPlayer') return failure(t);
      const missing = missingFeatures(['trigger:choosesTargets']);
      if (missing.length > 0) return failure(t, missing);
      return ok({ kind: 'choosesTargets' });
    }
    case 'countersSpell': {
      // Baral, Chief of Compliance (CR 701.6a, 603.2): "a spell or ability you control counters a spell".
      const missing = missingFeatures(['trigger:countersSpell']);
      return missing.length > 0 ? failure(t, missing) : ok({ kind: 'countersSpell' });
    }
    case 'unblockedAttackBatch': {
      // "Whenever one or more creatures an opponent controls attack you and aren't blocked" (CR 509.1h, 508.1b): the creatures of an opponent.
      if (whoOf(t.actor) !== 'opponent') return failure(t);
      const missing = missingFeatures(['trigger:unblockedAttackBatch']);
      if (missing.length > 0) return failure(t, missing);
      return ok({ kind: 'unblockedAttackBatch', who: 'opponent' });
    }
    case 'attackBatch': {
      // "Whenever you attack with two or more creatures" (stage P33, D-150, CR 508.1): once for the declaration; "another player" is
      // an opponent of the controller.
      const who = whoOf(t.actor);
      if (who === null || t.atLeast === undefined) return failure(t);
      let what: ObjectFilter | undefined;
      if (t.subject !== undefined) {
        const filter = lowerFilter(t.subject);
        if (!filter.ok) return filter;
        what = filter.value;
      }
      // Tenuous Truce (CR 303.4m, 508.1b, 508.6): the attacks between the Aura's controller and the player it enchants.
      if (t.attackedEnchantedPlayerOrPlaneswalkers === true || t.byEnchantedPlayer === true) {
        const blocked = missingFeatures(['trigger:attackBatchEnchantedPlayer']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      if (t.totalPowerAtLeast !== undefined) {
        const blocked = missingFeatures(['trigger:attackBatchTotalPower']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      if (t.exactly === true) {
        const blocked = missingFeatures(['trigger:attackBatchExactly']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      if (t.attackedPlayers === true) {
        const blocked = missingFeatures(['trigger:attackBatchAttackedPlayers']);
        if (blocked.length > 0) return failure(t, blocked);
      }
      return ok({
        kind: 'attackBatch',
        who,
        atLeast: t.atLeast,
        ...(t.exactly === true ? { exactly: true as const } : {}),
        ...(t.totalPowerAtLeast === undefined ? {} : { totalPowerAtLeast: t.totalPowerAtLeast }),
        ...(what === undefined ? {} : { what }),
        ...(t.attackedEnchantedPlayer === true ? { attackedEnchantedPlayer: true as const } : {}),
        ...(t.attackedEnchantedPlayerOrPlaneswalkers === true
          ? { attackedEnchantedPlayerOrPlaneswalkers: true as const }
          : {}),
        ...(t.byEnchantedPlayer === true ? { byEnchantedPlayer: true as const } : {}),
        ...(t.attackedYou === true ? { attackedYou: true as const } : {}),
        ...(t.attackedYouOrPlaneswalkers === true
          ? { attackedYouOrPlaneswalkers: true as const }
          : {}),
        ...(t.attackedPlaneswalkers === true ? { attackedPlaneswalkers: true as const } : {}),
        ...(t.attackedInitiativeHolder === true ? { attackedInitiativeHolder: true as const } : {}),
        ...(t.attackedOtherOpponent === true ? { attackedOtherOpponent: true as const } : {}),
        ...(t.eachAttackedPlayer === true ? { eachAttackedPlayer: true as const } : {}),
        ...(t.eachAttackedOpponent === true ? { eachAttackedOpponent: true as const } : {}),
        ...(t.attackedPlayers === true ? { attackedPlayers: true as const } : {}),
        ...(t.includesSource === true ? { includesSource: true as const } : {}),
        ...(t.includesEquipped === true ? { includesEquipped: true as const } : {}),
        ...(t.attackingYourOpponents === true ? { attackingYourOpponents: true as const } : {}),
      });
    }
    case 'entersBatch': {
      // "Whenever one or more tokens you control enter" (stage P65, D-218, CR 603.2c, 603.6a).
      if (t.subject === undefined) return failure(t);
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      // CR 305.1 (Deep Gnome Terramancer): "without being played".
      const notPlayed = t.args.notPlayed?.kind === 'flag' && t.args.notPlayed.value;
      const missing = missingFeatures([
        'trigger:entersBatch',
        ...(notPlayed ? (['ability:entersNotPlayed'] as const) : []),
      ]);
      if (missing.length > 0) return failure(t, missing);
      return ok({
        kind: 'entersBatch',
        what: filter.value,
        ...(notPlayed ? { notPlayed: true as const } : {}),
      });
    }
    case 'castOrCopy': {
      // "Whenever you cast or copy an instant or sorcery spell" (stage P65, D-218, CR 707.10): the cast trigger of the controller, a copy too.
      if (t.subject === undefined || t.actor?.det !== 'you') return failure(t);
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      return ok({ kind: 'castSpell', filter: filter.value, by: 'you', orCopy: true });
    }
    case 'copy': {
      // "Whenever you copy a spell" (Parnesse, CR 707.10): the controller's copy of a spell, the cast trigger of the copy only, about the spell that was copied.
      // Kalamax, the Stormsire: "Whenever you copy an instant spell": the kind of the spell that was copied is the filter.
      if (t.actor?.det !== 'you' || t.subject === undefined) return failure(t);
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      return ok({ kind: 'castSpell', filter: filter.value, by: 'you', copiedOnly: true });
    }
    case 'cast': {
      // CR 601.2i: "you cast" is the controller of this ability, "an opponent casts" a player it does not
      // control (D-111), "a player casts" any player.
      const chosen = t.actor?.filter.chosenPlayer === true;
      const enchantedBy = t.actor?.filter.enchantedPlayer === true;
      const by = enchantedBy ? 'enchantedPlayer' : chosen ? 'chosenPlayer' : whoOf(t.actor);
      if (by === null || t.subject === undefined) return failure(t);
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      // CR 202.3, 122.1 (Mizzix of the Izmagnus): "with mana value greater than the number of experience counters you have": the plain cast trigger of a spell above that number.
      if (t.manaValueAboveExperience === true) {
        if (
          t.nth !== undefined ||
          t.nthOfKind !== undefined ||
          t.firstOfKind === true ||
          t.duringTurn !== undefined ||
          by !== 'you'
        ) {
          return failure(t);
        }
        const missing = missingFeatures(['selector:manaValueAbove', 'amount:experienceCounters']);
        if (missing.length > 0) return failure(t, missing);
        return ok({
          kind: 'castSpell',
          filter: { ...filter.value, manaValueAbove: { kind: 'experienceCounters' as const } },
          by,
        });
      }
      // CR 603.2, 607.2d (Sewer Nemesis): "the chosen player casts a spell" is the plain cast trigger of the player the permanent chose as it entered.
      if (by === 'chosenPlayer') {
        if (
          t.nth !== undefined ||
          t.nthOfKind !== undefined ||
          t.firstOfKind === true ||
          t.duringTurn !== undefined
        ) {
          return failure(t);
        }
        const missing = missingFeatures(['selector:castByChosenPlayer']);
        if (missing.length > 0) return failure(t, missing);
        return ok({ kind: 'castSpell', filter: filter.value, by });
      }
      // CR 303.4m, 603.2 (Maddening Hex): "enchanted player casts a noncreature spell" is the plain cast trigger of the player the Aura is attached to.
      if (by === 'enchantedPlayer') {
        if (
          t.nth !== undefined ||
          t.nthOfKind !== undefined ||
          t.firstOfKind === true ||
          t.duringTurn !== undefined
        ) {
          return failure(t);
        }
        const missing = missingFeatures(['trigger:castEnchantedPlayer']);
        if (missing.length > 0) return failure(t, missing);
        return ok({ kind: 'castSpell', filter: filter.value, by });
      }
      // "an opponent casts their second spell each turn" (stage P68, D-229, CR 601.2i): the caster's nth spell of the turn.
      if (t.nth !== undefined) {
        const missing = missingFeatures([
          'trigger:castNth',
          ...(t.duringTurn === undefined ? [] : (['trigger:castDuringOpponentTurn'] as const)),
          ...(t.duringTheirTurn === true ? (['trigger:castSpellDuringTheirTurn'] as const) : []),
        ]);
        if (missing.length > 0) return failure(t, missing);
        return ok({
          kind: 'castSpell',
          filter: filter.value,
          by,
          nth: t.nth,
          ...(t.duringTurn === undefined ? {} : { duringTurn: t.duringTurn }),
          ...(t.duringTheirTurn === true ? { duringTheirTurn: true as const } : {}),
        });
      }
      // "Whenever you cast your first instant or sorcery spell each turn" (issue 100, CR 601.2i): the first spell of those card types the caster casts this turn.
      if (t.firstOfKind === true) {
        const missing = missingFeatures(['trigger:castFirstOfKind']);
        if (missing.length > 0) return failure(t, missing);
        return ok({ kind: 'castSpell', filter: filter.value, by, firstOfKind: true });
      }
      // "Whenever you cast your fourth noncreature spell each turn" (CR 601.2i): the caster's nth spell of the kind.
      if (t.nthOfKind !== undefined) {
        const missing = missingFeatures(['trigger:castNthOfKind']);
        if (missing.length > 0) return failure(t, missing);
        return ok({ kind: 'castSpell', filter: filter.value, by, nthOfKind: t.nthOfKind });
      }
      // "Whenever an opponent casts a spell during your turn" (CR 603.2): the active player is the controller of this ability.
      if (t.duringTurn === 'you') {
        const missing = missingFeatures(['trigger:castDuringYourTurn']);
        if (missing.length > 0) return failure(t, missing);
        return ok({ kind: 'castSpell', filter: filter.value, by, duringTurn: 'you' });
      }
      // "Whenever you cast a creature spell during an opponent's turn" (CR 603.2, 601.2i): the spells of the controller while another player is the active player.
      if (t.duringTurn === 'opponent') {
        if (by !== 'you') return failure(t);
        const missing = missingFeatures(['trigger:castDuringOpponentTurn']);
        if (missing.length > 0) return failure(t, missing);
        return ok({ kind: 'castSpell', filter: filter.value, by, duringTurn: 'opponent' });
      }
      return ok({ kind: 'castSpell', filter: filter.value, by });
    }
    case 'leftGraveyard': {
      // "one or more cards leave your graveyard" (stage P68, D-229, CR 400.7, 603.2c): the cards of the controller's own zones; "one or more creature cards", "a creature
      // card leaves your graveyard" (CR 603.2): a kind of card is a filter on the card as it was in the graveyard.
      const missing = missingFeatures([`trigger:${t.event}`]);
      if (missing.length > 0) return failure(t, missing);
      const kind = t.subject?.filter;
      const filter =
        t.subject === undefined ||
        (kind?.types === undefined && kind?.notTypes === undefined && kind?.anyOf === undefined)
          ? null
          : lowerFilter(t.subject);
      if (filter !== null && !filter.ok) return filter;
      // "... during your turn" (issue 102, Kishla Skimmer, CR 603.2): the active player is the controller of this ability.
      if (t.duringTurn === 'you') {
        const during = missingFeatures(['trigger:leftGraveyardDuringYourTurn']);
        if (during.length > 0) return failure(t, during);
      }
      return ok({
        kind: 'leftGraveyard',
        who: 'you',
        ...(filter === null ? {} : { filter: filter.value }),
        ...(t.each === true ? { each: true as const } : {}),
        ...(t.duringTurn === 'you' ? { duringTurn: 'you' as const } : {}),
      });
    }
    case 'exiledFromLibraryOrGraveyard': {
      // "one or more cards are put into exile from your library and/or your graveyard" (stage P68, D-229, CR 400.7, 603.2c): the cards of the controller's own zones.
      const missing = missingFeatures([`trigger:${t.event}`]);
      if (missing.length > 0) return failure(t, missing);
      return ok({ kind: 'exiledFromLibraryOrGraveyard', who: 'you' });
    }
    case 'commanderToCommandZone': {
      // "Whenever your commander is put into the command zone from anywhere" (Myth Unbound, CR 903.9): the commanders of the controller.
      const missing = missingFeatures([`trigger:${t.event}`]);
      if (missing.length > 0) return failure(t, missing);
      return ok({ kind: 'commanderToCommandZone', who: 'you' });
    }
    case 'exiledBatch': {
      // "one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield" (Hero of Bretagard, CR 603.2c).
      const missing = missingFeatures([`trigger:${t.event}`]);
      if (missing.length > 0) return failure(t, missing);
      // The War Doctor: "one or more other cards are put into exile from anywhere".
      return ok(
        t.otherCards === true
          ? { kind: 'exiledBatch', otherCards: true }
          : { kind: 'exiledBatch', fromYourHand: true, permanentsByYou: true },
      );
    }
    case 'phasedOutBatch': {
      const missing = missingFeatures(['trigger:phasedOutBatch']);
      if (missing.length > 0) return failure(t, missing);
      return ok({ kind: 'phasedOutBatch' });
    }
    case 'putIntoGraveyard': {
      // "Whenever a land card is put into your graveyard from anywhere" (Death Toll deck, group B, CR 603.2, 603.2c): the kind of card is a filter on the card in the graveyard.
      const missing = missingFeatures(
        t.fromHandOrLibrary === true
          ? ['trigger:putIntoGraveyard', 'trigger:putIntoGraveyardFromHand']
          : ['trigger:putIntoGraveyard'],
      );
      if (missing.length > 0) return failure(t, missing);
      // "When ~ is put into a graveyard from anywhere" (Troyan 2 deck, CR 603.6c): the card with the ability, from any zone; no filter, no batch.
      if (t.subject?.det === 'self') {
        return ok({ kind: 'putIntoGraveyard', who: 'any', from: 'anywhere', self: true });
      }
      // A land type ("a Desert card", Yuma, CR 205.3i) is a filter on the card as it is in the graveyard as well.
      const kind = t.subject?.filter;
      const filter =
        t.subject === undefined ||
        (kind?.types === undefined &&
          kind?.notTypes === undefined &&
          kind?.subtypes === undefined &&
          kind?.anyOf === undefined)
          ? null
          : lowerFilter(t.subject);
      if (filter !== null && !filter.ok) return filter;
      return ok({
        kind: 'putIntoGraveyard',
        // "from anywhere other than the battlefield" is the card of any player's graveyard (CR 603.2, 404.1, 700.4).
        who:
          (t.fromNotBattlefield === true && t.ownGraveyard !== true) || t.anyGraveyard === true
            ? 'any'
            : t.opponentGraveyard === true
              ? 'opponent'
              : 'you',
        from:
          t.fromNotBattlefield === true
            ? 'notBattlefield'
            : t.fromLibrary === true
              ? 'library'
              : t.fromHandOrLibrary === true
                ? 'handOrLibrary'
                : 'anywhere',
        ...(filter === null ? {} : { filter: filter.value }),
        ...(t.batch === true ? { batch: true as const } : {}),
        ...(t.firstEachTurn === true ? { firstTimeEachTurn: true as const } : {}),
      });
    }
    case 'sacrifice': {
      // "you sacrifice" is the controller of this ability, "a player sacrifices" any player.
      const by =
        t.actor?.det === 'you'
          ? 'you'
          : t.actor?.det === 'eachPlayer'
            ? 'any'
            : t.actor?.det === 'eachOpponent'
              ? 'opponent'
              : null;
      if (by === null) return failure(t);
      // Ordeal of Nylea (CR 701.21a, 603.10a): "When you sacrifice this Aura": the permanent with the ability, looked back at as it was.
      if (t.selfSacrificed === true) {
        if (by !== 'you' || t.duringTurn !== undefined) return failure(t);
        const blocked = missingFeatures(['trigger:sacrificedSelf']);
        if (blocked.length > 0) return failure(t, blocked);
        return ok({ kind: 'permanentSacrificed', by, self: true });
      }
      // "Whenever you sacrifice one or more Foods" (CR 603.2c): one trigger for those sacrificed together.
      if (t.batch === true) {
        if (by !== 'you' || t.duringTurn !== undefined || t.subject === undefined)
          return failure(t);
        const blocked = missingFeatures(['trigger:sacrificedBatch']);
        if (blocked.length > 0) return failure(t, blocked);
        const filter = lowerFilter(t.subject);
        if (!filter.ok) return filter;
        return ok({ kind: 'permanentSacrificed', by, filter: filter.value, batch: true });
      }
      // "... during your turn" (Szarel, CR 603.2): the active player is the controller of this ability.
      if (t.duringTurn === 'you') {
        const during = missingFeatures(['trigger:sacrificedDuringYourTurn']);
        if (during.length > 0) return failure(t, during);
      }
      const during = t.duringTurn === 'you' ? { duringTurn: 'you' as const } : {};
      if (t.subject === undefined) return ok({ kind: 'permanentSacrificed', by, ...during });
      const filter = lowerFilter(t.subject);
      if (!filter.ok) return filter;
      // "a permanent" says nothing about the permanent: no filter, any permanent.
      return ok(
        Object.keys(filter.value).length === 0
          ? { kind: 'permanentSacrificed', by, ...during }
          : { kind: 'permanentSacrificed', by, filter: filter.value, ...during },
      );
    }
    default:
      return failure(t);
  }
}

/** Whether the trigger names the permanent the source is attached to. */
function hasAttachedSubject(t: Trigger): boolean {
  return 'what' in t && 'kind' in t.what && t.what.kind === 'attached';
}

/**
 * What "that player" means in the body of a trigger (stage P18, D-111): the controller of the spell that
 * was cast (CR 608.2h: read from last-known information when the spell has left the stack), or you when
 * the trigger is about you. A trigger with several events, or about another player's turn or action (an
 * opponent who drew a card), has no such player the engine can point at.
 */
function thatPlayerOf(events: readonly IrTrigger[]): LowerContext['thatPlayer'] {
  const [only, ...more] = events;
  if (only === undefined) return null;
  // Komainu Battle Armor (CR 603.2c): "~ or equipped creature deals combat damage to a player" is one ability for either source, each an engine ability of its own with the same
  // player damaged.
  if (
    more.length > 0 &&
    events.every((e) => e.event === 'dealsCombatDamage' && e.recipient !== undefined)
  ) {
    return { selector: { kind: 'triggerPlayer' }, needs: ['selector:triggerPlayer'] };
  }
  // River Song: "an opponent scries, surveils, or searches their library": the player of each of the three events.
  if (
    more.length > 0 &&
    events.every((e) => ['scries', 'surveils', 'searchesLibrary'].includes(e.event))
  ) {
    return { selector: { kind: 'triggerPlayer' }, needs: ['selector:triggerPlayer'] };
  }
  if (more.length > 0) return null;
  // Horn of Greed, Manabarbs (CR 305.1, 106.12, 603.2): "that player" of "a player plays a land" or "a player taps a land for mana" is the player who did it.
  if ((only.event === 'playsCard' && only.landsOnly === true) || only.event === 'tapsForMana') {
    return { selector: { kind: 'triggerPlayer' }, needs: ['selector:triggerPlayer'] };
  }
  // Widespread Panic: the player who shuffled.
  if (only.event === 'ownShuffle') {
    return { selector: { kind: 'triggerPlayer' }, needs: ['selector:triggerPlayer'] };
  }
  // CR 303.4m, 603.2b (Overencumbered): "that player" of "the beginning of combat on enchanted opponent's turn" is the player whose turn it is, the engine's trigger player.
  if (only.event === 'step' && only.enchantedPlayerTurn === true) {
    return { selector: { kind: 'triggerPlayer' }, needs: ['selector:triggerPlayer'] };
  }
  if (only.event === 'cast' || only.event === 'castOrCopy' || only.event === 'copy') {
    return {
      selector: { kind: 'controllerOf', of: { kind: 'triggerSubject' } },
      needs: ['selector:controllerOf', 'selector:triggerSubject'],
    };
  }
  // Brainstealer Dragon (CR 108.3, 110.2): "a nonland permanent an opponent owns enters under your control, they lose life ...": "they" is the opponent who owns it, since the permanent
  // is under your control.
  // Nihiloor (CR 108.3, 508.1): "you attack with a creature an opponent owns, ... that player loses 2 life": the opponent who owns the attacking creature.
  if (
    ((only.event === 'enters' &&
      only.rule === 'trigger.enters-under-your-control-opponent-owned') ||
      (only.event === 'attacks' && only.rule === 'trigger.attack-with-opponent-owned')) &&
    only.actor === undefined
  ) {
    return {
      selector: { kind: 'ownerOf', of: { kind: 'triggerSubject' } },
      needs: ['selector:ownerOf', 'selector:triggerSubject'],
    };
  }
  // Bloodchief Ascension (CR 404.1, 603.2): "whenever a card is put into an opponent's graveyard from anywhere, ... that player": the opponent whose graveyard it went to, the owner
  // of the card (the engine's `putIntoGraveyard` of `who` `opponent` is the card of a player other than the controller of the ability).
  if (
    only.event === 'putIntoGraveyard' &&
    only.opponentGraveyard === true &&
    only.actor === undefined
  ) {
    return {
      selector: { kind: 'ownerOf', of: { kind: 'triggerSubject' } },
      needs: ['selector:ownerOf', 'selector:triggerSubject'],
    };
  }
  // Patron of the Nezumi (CR 404.1, 700.4): "a permanent is put into an opponent's graveyard, that player": the graveyard is its owner's, whoever controlled the permanent.
  if (only.event === 'dies' && only.by === 'opponent') {
    return {
      selector: { kind: 'ownerOf', of: { kind: 'triggerSubject' } },
      needs: ['selector:ownerOf', 'selector:triggerSubject'],
    };
  }
  // CR 603.10a, 400.7: the player of a death trigger is the controller of the permanent that died, read from last-known information. The player of "whenever a creature an
  // opponent controls enters" is the controller of the permanent that entered (CR 110.2a): "that player".
  if (
    (only.event === 'dies' || only.event === 'leavesBattlefield' || only.event === 'enters') &&
    only.subject !== undefined &&
    only.subject.det !== 'self' &&
    only.actor === undefined
  ) {
    return {
      selector: { kind: 'controllerOf', of: { kind: 'triggerSubject' } },
      needs: ['selector:controllerOf', 'selector:triggerSubject'],
    };
  }
  // CR 508.6 (Firkraag): "that player" of "attack an opponent" is the opponent attacked, which the engine gives as the trigger player.
  if (only.event === 'attackBatch' && only.eachAttackedOpponent === true) {
    return { selector: { kind: 'triggerPlayer' }, needs: ['selector:triggerPlayer'] };
  }
  // CR 508.6, 603.2c (Soaring Lightbringer): "that player" of "whenever you attack a player" is the player this occurrence of the trigger attacked, not the attacking player.
  if (only.event === 'attackBatch' && only.eachAttackedPlayer === true) {
    return {
      selector: { kind: 'triggerAttackedPlayer' },
      needs: ['selector:triggerAttackedPlayer'],
    };
  }
  // CR 303.4m, 508.6 (Archnemesis): "that player" of "whenever you attack enchanted player" is the player the Aura enchants, the one player the occurrence names as attacked.
  if (
    only.event === 'attackBatch' &&
    only.attackedEnchantedPlayer === true &&
    only.actor?.det === 'you'
  ) {
    return {
      selector: { kind: 'triggerAttackedPlayer' },
      needs: ['selector:triggerAttackedPlayer'],
    };
  }
  if (only.actor?.det === 'you') {
    return { selector: { kind: 'you' }, needs: ['selector:you'] };
  }
  // CR 508.6 (Calculating Lich): "that player" of "whenever a creature attacks one of your opponents" is the opponent attacked, not the attacking player.
  // The Spear of Bashenga (CR 508.6): the same of "attacks the monarch", an attack at a player (`at: 'player'`): "that player" is the monarch attacked.
  if (only.event === 'attacks' && (only.at === 'opponent' || only.at === 'player')) {
    return {
      selector: { kind: 'triggerAttackedPlayer' },
      needs: ['selector:triggerAttackedPlayer'],
    };
  }
  // Stage P29 (D-133): the engine's `triggerPlayer` is the player the event is about: the player who drew, who was dealt
  // combat damage, whose spell or ability targeted, who sacrificed. A step, a death and an entering have none.
  const aboutPlayer =
    // D-391 (CR 120.3, 113.7a): "a source deals damage to ~" is about the controller of the source (the engine's `dealtDamage` has it as the trigger player).
    ([
      'drawn',
      'sacrifice',
      'lifeGained',
      'investigated',
      'energyGained',
      'lifeLost',
      'attackBatch',
      // CR 509.1h: the opponent whose creatures were not blocked ("that player").
      'unblockedAttackBatch',
      // D-648: the attacking player ("that attacking player").
      'playerAttacksOpponent',
      // Psychic Battle: the player who chose the targets ("that player").
      'choosesTargets',
      'dealtDamage',
      'crimeCommitted',
      'proliferates',
      // CR 702.174c: the player who gave the gift.
      'givesGift',
      'activatesAbility',
      'tokenCreated',
      'scries',
      'ownShuffle',
      'surveils',
      'searchesLibrary',
      'milled',
      'rollsHighest',
      'rollsAtLeast',
      'rollsDice',
      'winsCoinFlip',
      'winsClash',
      'revealsDrawn',
      'becomesMonarch',
      'losesGame',
    ].includes(only.event) &&
      only.actor !== undefined) ||
    // CR 701.9a (Megrim): "Whenever an opponent discards a card, that player ...": the engine's `discarded` occurrence has the player who discarded (a batch of one run of events has none).
    (only.event === 'discarded' && only.batch !== true && only.actor !== undefined) ||
    // Exit from Exile deck (Bonecrusher Giant, CR 603.2, 115.1): the controller of the spell or ability that targeted is the player of the event, said or not ("that spell's controller").
    only.event === 'becomesTarget' ||
    ((only.event === 'dealsCombatDamage' ||
      only.event === 'dealsDamage' ||
      only.event === 'combatDamageBatch' ||
      only.event === 'damageBatch' ||
      only.event === 'noncombatDamageDealt' ||
      only.event === 'playerDealtDamage' ||
      only.event === 'damageToPlayerPrevented') &&
      only.recipient !== undefined);
  // The beginning of a step of another player's turn (CR 102.1: the active player is the player whose turn it is; CR 603.2b): "that player" is the active player, the engine's occurrence player of
  // `step`, `upkeep` and `endStep` (the beginning of your own step was answered above: "you").
  const aboutActivePlayer =
    (only.event === 'upkeep' || only.event === 'endStep' || only.event === 'step') &&
    (only.actor?.det === 'eachOpponent' || only.actor?.det === 'eachPlayer');
  if (aboutPlayer || aboutActivePlayer) {
    return { selector: { kind: 'triggerPlayer' }, needs: ['selector:triggerPlayer'] };
  }
  return null;
}

/**
 * "When ~ enters, choose one —" and its bullets (stage P19, CR 700.2b, 603.3c): the engine's modal triggered
 * ability. The effects and targets are in the modes, `effect` is the empty sequence, and the controller
 * chooses the modes as the ability goes on the stack. An X in a mode has nothing to read it from (CR
 * 107.3j), so it is refused, as it is for any triggered ability; the modes' "you may" is not read.
 */
function lowerModalTriggered(
  ability: Triggered,
  modal: IrModes,
  triggers: readonly Trigger[],
  interveningIf: Condition | undefined,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const lowered = lowerModes(modal, ctx, false, true);
  if (!lowered.ok) return lowered;
  if (lowered.value.usesX) return failure(ability);
  const { modes, chooseModes } = lowered.value;
  // Riku of Many Paths (CR 700.2): "the number of times you chose a mode for that spell" reads the spell whose casting triggered the ability.
  if (
    chooseModes.maxTriggerSpellModes === true &&
    triggers.some((t) => t.kind !== 'castSpell' || t.copiedOnly === true)
  ) {
    return failure(ability);
  }
  return {
    ok: true,
    value: triggers.map((trigger) => ({
      kind: 'triggered',
      trigger,
      effect: NO_EFFECT,
      modes: [...modes],
      chooseModes,
      ...(interveningIf === undefined ? {} : { interveningIf }),
    })),
    rule: ability.trigger.rule,
  };
}

/**
 * "..., you may pay {1}. When you do, choose one —" and its bullets (Hylda deck, D-511, CR 603.12, 700.2b, 603.3c): the offer of the payment and the modal reflexive ability the
 * payment creates, which is the engine's `mayPay` whose effect is a `reflexive` ability with `afterPayment` and the modes. The body is the one sentence of the offer; the modes are
 * chosen as the reflexive ability goes on the stack, and an X in a mode has nothing to read (CR 107.3j), as for any triggered ability.
 */
function lowerPaidModalTriggered(
  ability: Triggered,
  modal: IrModes,
  triggers: readonly Trigger[],
  own: {
    readonly interveningIf: Condition | undefined;
    readonly triggerCondition: Condition | undefined;
    readonly once: boolean;
  },
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const [sentence, ...rest] = ability.body.sentences;
  const [clause, ...more] = sentence?.clauses ?? [];
  const offer = clause?.args.cost;
  // "..., you may sacrifice it. When you do, choose one —" (Gorbag of Minas Morgul, CR 603.12, 701.21): the offer is a sacrifice, not a payment.
  if (
    sentence !== undefined &&
    rest.length === 0 &&
    clause !== undefined &&
    clause.verb === 'sacrifice'
  ) {
    return lowerSacrificeModalTriggered(ability, sentence, modal, triggers, own, ctx);
  }
  if (
    sentence === undefined ||
    rest.length > 0 ||
    clause === undefined ||
    more.length > 0 ||
    clause.verb !== 'pay' ||
    !clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    offer?.kind !== 'costList'
  ) {
    return failure(ability);
  }
  const cost: Cost[] = [];
  for (const item of offer.costs) {
    const lowered = lowerCost(item, { hybrid: true });
    if (!lowered.ok) return lowered;
    cost.push(lowered.value);
  }
  const blocked = missingFeatures([
    'effect:mayPay',
    'effect:reflexive',
    'ability:reflexiveModal',
    'ability:reflexivePaid',
    ...cost.map((c): FeatureRef => `cost:${c.kind}`),
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  const lowered = lowerModes(modal, ctx);
  if (!lowered.ok) return lowered;
  if (lowered.value.usesX) return failure(ability);
  const { modes, chooseModes } = lowered.value;
  const effect: Effect = {
    kind: 'mayPay',
    cost,
    effect: {
      kind: 'reflexive',
      afterPayment: true,
      effect: NO_EFFECT,
      modes: [...modes],
      chooseModes,
    },
  };
  return {
    ok: true,
    value: triggers.map((trigger) => ({
      kind: 'triggered',
      trigger,
      effect,
      ...(own.interveningIf === undefined ? {} : { interveningIf: own.interveningIf }),
      ...(own.triggerCondition === undefined ? {} : { triggerCondition: own.triggerCondition }),
      ...(own.once ? { oncePerTurn: true as const } : {}),
    })),
    rule: ability.trigger.rule,
  };
}

/**
 * "Whenever a Goblin or Orc you control deals combat damage to a player, you may sacrifice it. When you do, choose one —" and its bullets (Gorbag of Minas Morgul; CR 603.12,
 * 603.3c, 700.2b, 701.21): the engine's `may` of the sacrifice and, as the last effect of the same sequence, the modal `reflexive` ability, which is created only if the permanent was
 * sacrificed and whose modes are chosen as it goes on the stack, not as the first ability triggers.
 */
function lowerSacrificeModalTriggered(
  ability: Triggered,
  sentence: Triggered['body']['sentences'][number],
  modal: IrModes,
  triggers: readonly Trigger[],
  own: {
    readonly interveningIf: Condition | undefined;
    readonly triggerCondition: Condition | undefined;
    readonly once: boolean;
  },
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const blocked = missingFeatures(['effect:reflexive', 'ability:reflexiveModal']);
  if (blocked.length > 0) return failure(ability, blocked);
  const offer = lowerOfferSentence(sentence, ctx);
  if (!offer.ok) return offer;
  // CR 603.12, 508.4 (Caesar, Legion's Emperor): the modes of the reflexive ability resolve on their own, after the attack declaration's trigger is gone, so they have no "player the declaration
  // attacked": a token "tapped and attacking" there enters attacking the first opponent and its controller chooses what it attacks (`controllerChooses`), among every player, planeswalker or battle
  // it could attack.
  const outerBatch = ctx.attackBatchPlayer;
  if (outerBatch !== null)
    ctx.attackBatchPlayer = { selector: { kind: 'eachOpponent' }, needs: [] };
  const lowered = lowerModes(modal, ctx);
  ctx.attackBatchPlayer = outerBatch;
  if (!lowered.ok) return lowered;
  if (lowered.value.usesX) return failure(ability);
  const { modes, chooseModes } = lowered.value;
  const effect: Effect = {
    kind: 'sequence',
    effects: [
      offer.value,
      { kind: 'reflexive', effect: NO_EFFECT, modes: [...modes], chooseModes },
    ],
  };
  return {
    ok: true,
    value: triggers.map((trigger) => ({
      kind: 'triggered',
      trigger,
      effect,
      ...(own.interveningIf === undefined ? {} : { interveningIf: own.interveningIf }),
      ...(own.triggerCondition === undefined ? {} : { triggerCondition: own.triggerCondition }),
      ...(own.once ? { oncePerTurn: true as const } : {}),
    })),
    rule: ability.trigger.rule,
  };
}

/**
 * The condition a clause carries when the text ends "... unless it escaped" (stage P23, CR 702.138b) or "... unless {U} was spent to cast it" (Patagia Viper, CR 601.2h, 400.7d):
 * neither can change between the event and the resolution, so the intervening "if" reads them as the text does.
 */
const isNotEscaped = (c: IrCondition | undefined): c is IrCondition =>
  c?.test.kind === 'not' &&
  (c.test.term.test.kind === 'escaped' || c.test.term.test.kind === 'manaColorSpent');

/**
 * "When ~ enters, sacrifice it unless it escaped." (stage P23, D-124): the clause applies when the permanent did
 * not escape, which the engine checks as the intervening "if" of the ability (CR 603.4: as the event happens
 * and again on resolution), so the condition is lifted off the clause and the ability is lowered without it. It
 * is lifted only when it is the whole body (one sentence, one clause, not optional) of an ability with no
 * intervening "if" of its own and no modes, and only for the sacrifice of the permanent in its own enters
 * trigger, the one wording of the real cards (Uro, Kroxa, Phlage); any other place for it is refused (null),
 * never lowered as if the clause were unconditional.
 */
function liftNotEscaped(
  ability: Triggered,
): { ability: Triggered; condition: IrCondition | undefined } | null {
  const bodies = ability.modal === undefined ? [ability.body] : ability.modal.modes;
  const clauses = bodies.flatMap((b) => b.sentences.flatMap((s) => s.clauses));
  if (!clauses.some((c) => isNotEscaped(c.condition))) {
    return { ability, condition: undefined };
  }
  const [sentence, ...otherSentences] = ability.body.sentences;
  const [clause, ...otherClauses] = sentence?.clauses ?? [];
  if (
    ability.modal !== undefined ||
    ability.interveningIf !== undefined ||
    sentence === undefined ||
    clause === undefined ||
    otherSentences.length > 0 ||
    otherClauses.length > 0 ||
    sentence.condition !== undefined ||
    clause.optional ||
    clause.verb !== 'sacrifice' ||
    ability.trigger.event !== 'enters' ||
    ability.trigger.alternatives !== undefined
  ) {
    return null;
  }
  const { condition, ...bare } = clause;
  void condition;
  const body = { ...ability.body, sentences: [{ ...sentence, clauses: [bare] }] };
  return { ability: { ...ability, body }, condition: clause.condition };
}

/**
 * "This ability triggers only once each turn." (stage P33, D-150, CR 603.2): the last sentence of the body, which is no instruction but the
 * engine's `oncePerTurn` of the ability before it. Only as the last sentence of an ability that has others, with nothing else in it; the
 * ability is then lowered without it. Null when the text puts it anywhere else (it is read and not run).
 */
function takeOncePerTurn(
  ability: Triggered,
): { ability: Triggered; once: boolean; doOnce: boolean } | null {
  // "Do this only once each turn." (D-256, CR 603.2h) is read the same way as the sentence about the ability, and the engine's flag for it is another one.
  const isOnce = (s: Triggered['body']['sentences'][number]) =>
    s.clauses.some((c) => c.verb === 'oncePerTurn' || c.verb === 'doOnceEachTurn');
  const sentences = ability.body.sentences;
  if (!sentences.some(isOnce)) return { ability, once: false, doOnce: false };
  const last = sentences[sentences.length - 1];
  const [clause, ...more] = last?.clauses ?? [];
  if (
    last === undefined ||
    sentences.length < 2 ||
    sentences.slice(0, -1).some(isOnce) ||
    ability.modal !== undefined ||
    clause === undefined ||
    more.length > 0 ||
    clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    last.condition !== undefined ||
    last.where !== undefined ||
    last.reflexive === true
  ) {
    return null;
  }
  return {
    ability: { ...ability, body: { ...ability.body, sentences: sentences.slice(0, -1) } },
    once: clause.verb === 'oncePerTurn',
    doOnce: clause.verb === 'doOnceEachTurn',
  };
}

/** Whether the clause is the offer "pay that much life" (D-364): a `pay` whose only cost is the life of the event. */
function paysThatMuchLife(clause: IrClause): boolean {
  const cost = clause.args.cost;
  return (
    clause.verb === 'pay' &&
    cost?.kind === 'costList' &&
    cost.costs.length === 1 &&
    cost.costs.every((c) => c.kind === 'payLife' && c.amount.kind === 'triggerDamage')
  );
}

/**
 * "Whenever you gain life, you may put that many +1/+1 counters on each creature you control." (D-256, CR 119.9) and "Whenever a source you control deals noncombat
 * damage to an opponent, you draw that many cards." (D-333, CR 120.2b): in the ability of a life gain or noncombat damage
 * trigger, "that many" in the first instruction of the body is the life that was gained or the damage that was dealt, which the engine reads as `triggerDamage` (the amount of the
 * event that caused the trigger). One that follows any other instruction (mill two cards, then draw that many; discard a card, then draw that many) may count what
 * that instruction did and is not changed, so the lowering refuses it. The engine's `validateCard` allows `triggerDamage` for this trigger.
 * D-364: the offer "you may pay that much life" is the event's own amount, so "If you do, draw that many cards" after it is the event's amount too.
 */
function eventAmountThatMany(ability: Triggered): Triggered {
  const events = [ability.trigger, ...(ability.trigger.alternatives ?? [])];
  if (ability.modal !== undefined) return ability;
  const castTargetCount = events.every(
    (e) => e.event === 'cast' && e.subject?.filter.targetCountAtLeast !== undefined,
  );
  const eventDamage = events.every(
    (e) =>
      e.event === 'lifeGained' ||
      (e.event === 'lifeLost' && e.batch !== true) ||
      // CR 122.6 (Earth Kingdom General): "Whenever you put one or more +1/+1 counters on a creature, you gain that much life": the counters put on.
      e.event === 'countersAdded' ||
      // All Will Be One: "that much damage": the counters of the one putting.
      e.event === 'countersPut' ||
      e.event === 'noncombatDamageDealt' ||
      e.event === 'playerDealtDamage' ||
      e.event === 'damageToPlayerPrevented' ||
      // Subterfuge: "Whenever ~ deals combat damage to a player, draw that many cards" (CR 510.2, 603.2): the combat damage the trigger is about.
      e.event === 'dealsCombatDamage' ||
      e.event === 'dealsDamage' ||
      // Body of Knowledge: "Whenever this creature is dealt damage, draw that many cards" (CR 120.3, 603.2g): the damage the permanent was dealt (the excess, for "excess damage").
      e.event === 'dealtDamage',
  );
  // Issue 81 (The Ur-Sphinx): "Whenever one or more Sphinxes you control attack, each player mills that many cards": the creatures of the declaration the trigger counted.
  const attackers = events.every((e) => e.event === 'attackBatch');
  if (!castTargetCount && !eventDamage && !attackers) return ability;
  const eventAmount = attackers
    ? 'triggerAttackerCount'
    : castTargetCount
      ? 'triggerTargetCount'
      : 'triggerDamage';
  let counted = false;
  // Whether the clause being read had a "that many" or "that much" read as the event's amount.
  let readsEvent = false;
  const retarget = (amount: IrAmount): IrAmount => {
    switch (amount.kind) {
      case 'thisWay':
        if (amount.thatMany === true && !counted) {
          readsEvent = true;
          return { kind: eventAmount, span: amount.span };
        }
        return amount;
      case 'triggerDamage':
        // Varina, Lich Queen: "You gain that much life" in the body of an attack trigger is the number of creatures that attacked (CR 603.2c), never a damage.
        if (attackers && !counted) {
          readsEvent = true;
          return { kind: eventAmount, span: amount.span };
        }
        return amount;
      case 'half':
      case 'multiple':
      case 'minus':
        return { ...amount, of: retarget(amount.of) };
      case 'difference':
      case 'extreme':
      case 'sum':
        return { ...amount, of: amount.of.map(retarget) };
      default:
        return amount;
    }
  };
  const sentences = ability.body.sentences.map((sentence) => ({
    ...sentence,
    clauses: sentence.clauses.map((clause): IrClause => {
      const args = Object.fromEntries(
        Object.entries(clause.args).map(([key, arg]) => [
          key,
          isIrAmount(arg)
            ? retarget(arg)
            : arg.kind === 'token'
              ? { ...arg, count: retarget(arg.count) }
              : arg,
        ]),
      );
      // Only the first instruction of the body can name the life gained: after any clause a later "that many" may count what that clause did
      // (cards milled, a card discarded, life gained by a second instruction), which this does not know, so it is left for the lowering to refuse.
      // D-364: but the payment of "that much life" counts nothing of its own: it is the life gained itself, so "If you do, draw that many cards" after it
      // still means the event's amount. Any other payment ("pay 2 life. If you do, draw that many cards") leaves "that many" unclear, so it is refused.
      // Varina, Lich Queen: "draw that many cards, then discard that many cards. You gain that much life." An instruction whose own number is the event's amount
      // counts nothing new, so a later "that many" or "that much" still names the event's amount (CR 608.2c); the rulings of the card say the discard and the life are
      // the number of Zombies that attacked, whatever the number of cards drawn.
      if (!paysThatMuchLife(clause) && !readsEvent) counted = true;
      readsEvent = false;
      return { ...clause, args };
    }),
  }));
  return { ...ability, body: { ...ability.body, sentences } };
}

/**
 * "When ~ dies, if it had one or more -1/-1 counters on it, its owner draws that many cards and each other player loses that much life." (Oft-Nabbed Goat, CR 603.10a, 122.1): in the
 * body of a trigger whose intervening "if" says the source had one or more counters of a kind, "that many" and "that much" are the number of those counters the source had, which the
 * engine reads from its last-known information (`countersOn` of `this`).
 */
function hadCountersThatMany(ability: Triggered): Triggered {
  const test = ability.interveningIf?.test;
  const subject = ability.trigger.subject;
  if (
    test?.kind !== 'hadCounters' ||
    test.oneOrMore !== true ||
    test.counter === undefined ||
    ability.modal !== undefined ||
    subject === undefined
  ) {
    return ability;
  }
  // Of the source itself, or (Reyhan, Last of the Abzan: "Whenever a creature you control dies or is put into the command zone, if it had one or more +1/+1 counters on it, you may put that
  // many +1/+1 counters on target creature") of the permanent the event is about, whose counters as it left are read from last-known information too (`triggerSubject`, CR 603.10a).
  const det = subject.det === 'self' ? ('self' as const) : ('triggerSubject' as const);
  const counter = test.counter;
  const counters = (amount: IrAmount): IrAmount => ({
    kind: 'countersOn',
    of: {
      kind: 'noun',
      det,
      filter: { raw: det === 'self' ? '~' : 'it' },
      upTo: false,
      plural: false,
      other: false,
      span: amount.span,
      rule: ability.interveningIf?.rule ?? 'condition.had-counters',
    },
    counter,
    span: amount.span,
  });
  const retarget = (amount: IrAmount): IrAmount => {
    switch (amount.kind) {
      case 'thisWay':
        return amount.thatMany === true ? counters(amount) : amount;
      case 'triggerDamage':
        return amount.life === true ? amount : counters(amount);
      default:
        return amount;
    }
  };
  const sentences = ability.body.sentences.map((sentence) => ({
    ...sentence,
    clauses: sentence.clauses.map(
      (clause): IrClause => ({
        ...clause,
        args: Object.fromEntries(
          Object.entries(clause.args).map(([key, arg]) => [
            key,
            isIrAmount(arg) ? retarget(arg) : arg,
          ]),
        ),
      }),
    ),
  }));
  return { ...ability, body: { ...ability.body, sentences } };
}

/**
 * "Whenever another permanent you control is put into a graveyard from the battlefield, if it had one or more counters on it, you may put that number of +1/+1 counters on target creature."
 * (Yuna, Grand Summoner; CR 603.10a, 113.7a, 122.1): in the body of a trigger about another permanent whose intervening "if" says it had counters on it, "that number" is the number of counters
 * of every kind the permanent had as it left, which the engine reads from its last-known information (`countersOn` of the `triggerSubject`, no kind named). Only the words "that number".
 */
function hadCountersThatNumber(ability: Triggered): Triggered {
  const test = ability.interveningIf?.test;
  if (
    test?.kind !== 'hadCounters' ||
    test.oneOrMore !== true ||
    test.counter !== undefined ||
    ability.modal !== undefined ||
    ability.trigger.subject === undefined ||
    ability.trigger.subject.det === 'self'
  ) {
    return ability;
  }
  const counters = (amount: IrAmount): IrAmount => ({
    kind: 'countersOn',
    of: {
      kind: 'noun',
      det: 'triggerSubject',
      filter: { raw: 'it' },
      upTo: false,
      plural: false,
      other: false,
      span: amount.span,
      rule: ability.interveningIf?.rule ?? 'condition.had-counters',
    },
    span: amount.span,
  });
  const retarget = (amount: IrAmount): IrAmount =>
    amount.kind === 'thisWay' &&
    amount.thatMany === true &&
    amount.words.length === 1 &&
    amount.words[0] === 'number'
      ? counters(amount)
      : amount;
  const sentences = ability.body.sentences.map((sentence) => ({
    ...sentence,
    clauses: sentence.clauses.map(
      (clause): IrClause => ({
        ...clause,
        args: Object.fromEntries(
          Object.entries(clause.args).map(([key, arg]) => [
            key,
            isIrAmount(arg) ? retarget(arg) : arg,
          ]),
        ),
      }),
    ),
  }));
  return { ...ability, body: { ...ability.body, sentences } };
}

/**
 * The count a prime-number condition, or a "you control five or more Deserts" condition (Desert Warfare, CR 603.4, 608.2c: "that many" is the number of those permanents), reads inside
 * the intervening "if" (alone or joined with others by "and").
 */
function primeCountOf(condition: IrCondition | undefined): IrAmount | null {
  const test = condition?.test;
  if (test?.kind === 'amountIsPrime') return test.amount;
  if (test?.kind === 'control' && test.atLeast !== undefined) {
    // The permanents "you control" are the controller's (CR 109.4): the condition's filter leaves the controller out, which `controlsAtLeast` reads as "you".
    const noun = { ...test.noun, filter: { ...test.noun.filter, controller: 'you' as const } };
    return { kind: 'countOf', of: noun, span: test.noun.span };
  }
  if (test?.kind === 'and') {
    for (const term of test.terms) {
      const found = primeCountOf(term);
      if (found !== null) return found;
    }
  }
  return null;
}

/**
 * "..., if a land entered the battlefield under your control this turn and you control a prime number of lands, create Primo, the Indivisible, a legendary 0/0 ... token, then put that
 * many +1/+1 counters on it." (Zimone, All-Questioning, CR 603.4, 608.2c): in the body of a triggered ability whose intervening "if" says that a count is a prime number, "that many" is that
 * count (the number of lands), read as the ability resolves, when the condition holds again. Only before any instruction that could count something of its own ("sacrifice", "discard",
 * "mill", "draw", "exile"): after one, "that many" may mean what it did, and the lowering refuses it.
 */
function conditionAmountThatMany(ability: Triggered): Triggered {
  const count = primeCountOf(ability.interveningIf);
  if (count === null || ability.modal !== undefined) return ability;
  let counting = false;
  const retarget = (amount: IrAmount): IrAmount => {
    switch (amount.kind) {
      case 'thisWay':
        return amount.thatMany === true && !counting ? count : amount;
      case 'triggerDamage':
        // "create that many ..." reads as the amount of an event where the text has no instruction before it that counts.
        return amount.thatMany === true && !counting && amount.life !== true ? count : amount;
      case 'half':
      case 'multiple':
      case 'minus':
        return { ...amount, of: retarget(amount.of) };
      case 'difference':
      case 'extreme':
      case 'sum':
        return { ...amount, of: amount.of.map(retarget) };
      default:
        return amount;
    }
  };
  const COUNTS_ITS_OWN = new Set(['sacrifice', 'discard', 'mill', 'draw', 'exile', 'destroy']);
  const sentences = ability.body.sentences.map((sentence) => ({
    ...sentence,
    clauses: sentence.clauses.map((clause): IrClause => {
      const args = Object.fromEntries(
        Object.entries(clause.args).map(([key, arg]) => [
          key,
          isIrAmount(arg)
            ? retarget(arg)
            : arg.kind === 'token'
              ? { ...arg, count: retarget(arg.count) }
              : arg,
        ]),
      );
      if (COUNTS_ITS_OWN.has(clause.verb)) counting = true;
      return { ...clause, args };
    }),
  }));
  return { ...ability, body: { ...ability.body, sentences } };
}

/**
 * "Whenever another permanent you control leaves the battlefield, if it had counters on it, ..." (stage P33, D-150, CR 603.10a, 122.1): the
 * permanent is looked at as it last was, which is what the engine's filter `hasCounter` reads of a trigger about a permanent that left. The
 * "if" is part of the filter of the one event (a death or a leaving) about a group of permanents, and is not an intervening "if" of its own.
 */
function foldHadCounters(trigger: Trigger, counter: string | undefined): Trigger | null {
  if ((trigger.kind !== 'leavesBattlefield' && trigger.kind !== 'dies') || 'kind' in trigger.what) {
    return null;
  }
  return { ...trigger, what: { ...trigger.what, hasCounter: counter ?? true } };
}

/**
 * "Whenever ~ or another creature you control dies, if it had a +1/+1 counter on it, ..." (Slurrk, All-Ingesting; CR 603.10a, 603.4): the two events, this permanent's death and another
 * creature's, are one death of a creature its controller controls that had the counter, this one included. Null for any other pair of events.
 */
function foldSelfOrAnotherHadCounters(
  triggers: readonly Trigger[],
  counter: string | undefined,
): Trigger | null {
  const [self, group] = triggers;
  if (triggers.length !== 2 || self?.kind !== 'dies' || group?.kind !== 'dies') return null;
  if (!('kind' in self.what) || self.what.kind !== 'this' || 'kind' in group.what) return null;
  const { other, ...filter } = group.what;
  if (other !== true || filter.types?.join() !== 'creature' || filter.controller !== 'you') {
    return null;
  }
  return foldHadCounters({ ...group, what: filter }, counter);
}

/**
 * "..., if that spell's mana cost or that ability's activation cost contains {X}, ..." (Unbound Flourishing, CR 107.3, 603.4): the events must be exactly a spell being cast (not itself) and
 * an ability being activated; the spell gets `xInManaCost` and the activation `xCost`. Null for any other events.
 */
function foldCostContainsX(triggers: readonly Trigger[]): Trigger[] | null {
  const cast = triggers.filter((t) => t.kind === 'castSpell' && t.self !== true);
  const activate = triggers.filter((t) => t.kind === 'activatesAbility');
  if (triggers.length !== 2 || cast.length !== 1 || activate.length !== 1) return null;
  return triggers.map((t) =>
    t.kind === 'castSpell'
      ? { ...t, filter: { ...t.filter, xInManaCost: true as const } }
      : t.kind === 'activatesAbility'
        ? { ...t, xCost: true as const }
        : t,
  );
}

/** The zones the card a `dies` / `leavesBattlefield` trigger is about can be in, when one of them goes to exile as well; undefined for the graveyard alone. */
function triggerCardZonesOf(
  triggers: readonly Trigger[],
): readonly ('graveyard' | 'exile')[] | undefined {
  const zones = new Set<'graveyard' | 'exile'>();
  for (const t of triggers) {
    if (t.kind === 'dies') zones.add('graveyard');
    else if (t.kind === 'leavesBattlefield' && t.to !== undefined) {
      for (const z of Array.isArray(t.to) ? t.to : [t.to]) {
        if (z === 'graveyard' || z === 'exile') zones.add(z);
      }
    } else return undefined;
  }
  return zones.has('exile')
    ? (['graveyard', 'exile'] as const).filter((z) => zones.has(z))
    : undefined;
}

/**
 * A triggered ability, and for "You may exert ~ as it attacks. When you do, ..." (CR 701.43d, 607.2h) the two abilities the paragraph is: the static ability that
 * offers the optional cost of attacking (`exertOnAttack`) and the triggered ability linked to it, which the engine triggers when the creature is exerted.
 */
export function lowerTriggered(
  written: Triggered,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const lowered = lowerTriggeredAbility(written, ctx);
  // CR 509.3d: the engine's `triggerSubject` of this trigger is the permanent blocked, never the blocker the text means, so a body that reads it anywhere (an amount, a filter
  // that follows "that creature") is refused rather than run on the wrong permanent.
  if (
    lowered.ok &&
    ctx.blockerTrigger &&
    JSON.stringify(lowered.value).includes('"triggerSubject"')
  ) {
    return failure(written);
  }
  if (!lowered.ok || written.trigger.event !== 'exerted') return lowered;
  const blocked = missingFeatures(['static:exertOnAttack']);
  if (blocked.length > 0) return failure(written, blocked);
  return {
    ...lowered,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'exertOnAttack',
          ...(written.trigger.unlessExertedThisTurn === true
            ? { unlessExertedThisTurn: true as const }
            : {}),
        },
      },
      ...lowered.value,
    ],
  };
}

/**
 * A triggered ability. "A or B" is one engine ability per event (CR 603.2c: it triggers once each
 * time an event occurs; the two events cannot be the same event for one object), sharing the body.
 * "You may" covers the whole effect in the engine (D-060), so it is lowered only when the body is
 * that one instruction.
 */
function lowerTriggeredAbility(
  written: Triggered,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  // "... unless it escaped" is the ability's intervening "if" (see `liftNotEscaped`).
  const lift = liftNotEscaped(written);
  if (lift === null) return failure(written);
  // "This ability triggers only once each turn." (stage P33, D-150): the engine's `oncePerTurn`.
  const taken = takeOncePerTurn(lift.ability);
  if (taken === null) return failure(written);
  const { doOnce } = taken;
  // "... becomes the target of a spell or ability you control for the first time each turn" (CR 603.2, 115.1): the ability triggers only for the first spell or ability
  // that targets the permanent in a turn, the engine's `oncePerTurn` (it counts the triggerings of this object, as the words do). Read only when every event says it.
  const firstTargetEvents = [lift.ability.trigger, ...(lift.ability.trigger.alternatives ?? [])];
  const firstTarget = firstTargetEvents.every(
    (e) => e.event === 'becomesTarget' && e.firstEachTurn === true,
  );
  const once = taken.once || firstTarget;
  // "put that many +1/+1 counters" of a life gain trigger (D-256): the life gained.
  const ability = hadCountersThatNumber(
    hadCountersThatMany(conditionAmountThatMany(eventAmountThatMany(taken.ability))),
  );
  // "Do this only once each turn." (D-256, CR 603.2h) is for an ability with one body: not a modal one, not a triggered mana ability, which the
  // lowering of those does not carry the flag into.
  if (doOnce && ability.modal !== undefined) return failure(written);
  const events = [ability.trigger, ...(ability.trigger.alternatives ?? [])];
  const triggers: Trigger[] = [];
  for (const event of events) {
    const lowered = lowerTrigger(event, ctx);
    if (!lowered.ok) return lowered;
    triggers.push(lowered.value);
  }
  ctx.thatPlayer = thatPlayerOf(events);
  // Frontier Warmonger (CR 603.2c): "those creatures" of "Whenever one or more creatures attack one of your opponents or a planeswalker they control" are the creatures
  // that attacked them, the engine's `triggerAttackers`.
  if (
    triggers.length > 0 &&
    triggers.every(
      (t) => t.kind === 'attackBatch' && (t.attackingYourOpponents === true || t.exactly === true),
    )
  ) {
    const blocked = missingFeatures(['selector:triggerAttackers']);
    if (blocked.length === 0) ctx.eachMentions.set(ATTACKERS_REF, { kind: 'triggerAttackers' });
  }
  // D-648: "that opponent": the player the declaration attacked, of a trigger about a player attacking one of your opponents.
  ctx.attackedPlayer =
    events.length === 1 &&
    events[0]?.event === 'playerAttacksOpponent' &&
    events[0]?.oneOrMore !== true
      ? {
          selector: { kind: 'triggerAttackedPlayer' },
          needs: ['selector:triggerAttackedPlayer'],
        }
      : null;
  ctx.noThatOpponent =
    events.length === 1 &&
    events[0]?.event === 'playerAttacksOpponent' &&
    events[0]?.oneOrMore === true;
  // CR 508.4: "create a token that's tapped and attacking" after "whenever one or more Goblins you control attack": it attacks a player the declaration attacked (the first one).
  ctx.attackBatchPlayer =
    triggers.length === 1 &&
    triggers[0]?.kind === 'attackBatch' &&
    triggers[0].who === 'you' &&
    triggers[0].attackedEnchantedPlayer !== true
      ? {
          selector: { kind: 'triggerAttackedPlayer' },
          needs: ['selector:triggerAttackedPlayer'],
        }
      : null;
  // CR 508.4, 508.6 (Soaring Lightbringer): "that's tapped and attacking that player" after "whenever you attack a player": the one player this occurrence of the trigger is about.
  ctx.eachAttackedPlayer =
    triggers.length === 1 &&
    triggers[0]?.kind === 'attackBatch' &&
    triggers[0].who === 'you' &&
    (triggers[0].eachAttackedPlayer === true || triggers[0].eachAttackedOpponent === true)
      ? {
          selector: { kind: 'triggerAttackedPlayer' },
          needs: ['selector:triggerAttackedPlayer'],
        }
      : null;
  ctx.enchantedPlayerTrigger =
    triggers.length > 0 &&
    triggers.every((t) => t.kind === 'attackBatch' && t.attackedEnchantedPlayer === true);
  ctx.attachedTrigger =
    triggers.length > 0 &&
    // CR 603.10a (Mask of Griselbrand): "Whenever equipped creature dies, ... its power" is the power the creature had, the trigger's subject, as is the host of an attack trigger.
    triggers.every(
      (t) =>
        // Fiendlash (CR 120.3, 603.2): "Whenever equipped creature is dealt damage, it deals damage equal to its power": "it" is the creature that was damaged, the trigger's subject.
        // Foot Chopper (CR 510.2, 603.2): "Whenever equipped creature deals combat damage to a player, you may sacrifice it. If you do, draw cards equal to its power."
        (t.kind === 'attacks' ||
          t.kind === 'dies' ||
          t.kind === 'dealtDamage' ||
          t.kind === 'dealsCombatDamage') &&
        'kind' in t.what &&
        t.what.kind === 'attached',
    );
  ctx.lifeGainTrigger = triggers.every((t) => t.kind === 'lifeGained');
  ctx.graveyardCardTrigger =
    triggers.length > 0 &&
    triggers.every((t) => t.kind === 'putIntoGraveyard' && t.batch !== true && t.self !== true);
  ctx.graveyardCardOfEvent =
    triggers.length > 0 &&
    triggers.every(
      (t) =>
        t.kind === 'permanentSacrificed' ||
        (t.kind === 'putIntoGraveyard' && t.batch !== true && t.self !== true),
    );
  ctx.discardedCardTrigger =
    triggers.length > 0 &&
    triggers.every((t) => t.kind === 'discarded' && t.batch !== true && t.who === 'you');
  ctx.anyDiscardedCardTrigger =
    triggers.length > 0 && triggers.every((t) => t.kind === 'discarded' && t.batch !== true);
  ctx.scryTrigger = triggers.every((t) => t.kind === 'scries');
  // CR 701.17a: every trigger is "cards are milled" of one kind of card, the number of which the event carries.
  const milledKinds = new Set(
    triggers.map((t) =>
      t.kind !== 'milled'
        ? null
        : t.filter?.notTypes?.[0] !== undefined
          ? `non${t.filter.notTypes[0]}`
          : (t.filter?.types?.[0] ?? ''),
    ),
  );
  const [milledKind] = milledKinds.size === 1 ? [...milledKinds] : [null];
  ctx.milledTrigger = milledKind ?? null;
  ctx.excessDamageTrigger =
    triggers.length > 0 && triggers.every((t) => t.kind === 'dealtDamage' && t.excess === true);
  ctx.dealtDamageTrigger = triggers.length > 0 && triggers.every((t) => t.kind === 'dealtDamage');
  ctx.combatDamageToCreatureTrigger =
    triggers.length > 0 &&
    triggers.every((t) => t.kind === 'dealsCombatDamage' && t.to === 'creature');
  ctx.combatDamageToPlayerTrigger =
    triggers.length > 0 &&
    triggers.every((t) => t.kind === 'dealsCombatDamage' && t.to === 'player');
  ctx.triggeredBody = true;
  ctx.deathOfOther =
    triggers.length > 0 && triggers.every((t) => t.kind === 'dies' && !('kind' in t.what));
  ctx.hadCountersTrigger = false;
  ctx.discardBatchTrigger = triggers.every((t) => t.kind === 'discarded' && t.batch === true);
  ctx.graveyardBatchTrigger =
    triggers.length > 0 && triggers.every((t) => t.kind === 'putIntoGraveyard' && t.batch === true);
  // Twilight Diviner: "a copy of one of them" names the permanents of a batch of enters.
  ctx.entersBatchTrigger = triggers.every((t) => t.kind === 'entersBatch');
  // Kodama of the East Tree (CR 603.2, 603.6a): "Whenever another permanent you control enters": the permanent that entered is the trigger's subject, whose mana value is a limit.
  ctx.entersPermanentTrigger =
    triggers.length > 0 &&
    triggers.every(
      (t) => t.kind === 'entersBattlefield' && !('kind' in t.what && t.what.kind === 'this'),
    );
  ctx.putWithThis = false;
  // D-184: "When you cast this spell": the source is the spell that was cast, which is what "the amount of mana spent to cast it" reads.
  ctx.selfCast = triggers.every((t) => t.kind === 'castSpell' && t.self === true);
  // Issue 25: "that spell" of "if five or more mana was spent to cast that spell" is the spell of a cast trigger (`castSpell` of another spell).
  ctx.castTrigger = triggers.every((t) => t.kind === 'castSpell' && t.self !== true);
  // Unbound Flourishing (CR 707.10): "copy that spell or ability" needs an activation among the events, or there is no ability to copy.
  ctx.activateTrigger = triggers.some((t) => t.kind === 'activatesAbility');
  // Issue 133 (Diffusion Sliver): "counter that spell or ability unless its controller pays {2}": the triggers are all about becoming a target.
  ctx.becomesTargetOf =
    triggers.length > 0 && triggers.every((t) => t.kind === 'becomesTarget')
      ? triggers.every((t) => t.kind === 'becomesTarget' && t.spellOnly === true)
        ? 'spell'
        : 'both'
      : null;
  // Quandrix Unlimited group E (CR 107.3): "put X +1/+1 counters" of "whenever you cast a spell with {X} in its mana cost" is the X of the spell that was cast.
  ctx.castTriggerX = triggers.every(
    (t) => t.kind === 'castSpell' && t.self !== true && t.filter.xInManaCost === true,
  );
  // Issue 81 (Shark Typhoon): "When you cycle this card, create an X/X ... token": X is the X of the cycling cost.
  ctx.cycleTriggerX = triggers.every((t) => t.kind === 'cycled');
  // CR 603.4: the intervening "if" is checked as the event happens and again on resolution, so
  // the ability does not trigger when it is false. It is not a conditional effect inside the
  // ability. "It" is the source only when every event is about the source itself.
  const itIsSelf = events.every((e) => e.subject?.det === 'self');
  ctx.itIsSelf = itIsSelf;
  ctx.itIsConditionSubject = false;
  let interveningIf: Condition | undefined;
  let foldedCounters = false;
  const ifWritten = ability.interveningIf ?? lift.condition;
  // "..., if you gained life this turn, distribute up to that many ...": "that many" is the life gained (CR 119.3, 603.4).
  ctx.lifeGainedIf = ifWritten?.test.kind === 'lifeGainedThisTurn' && ifWritten.test.atLeast === 1;
  if (ifWritten?.test.kind === 'hadCounters') {
    // "..., if it had counters on it, ..." (stage P33, D-150): a part of the filter of the trigger (see `foldHadCounters`).
    const [only] = triggers;
    const folded =
      events.length === 1 && only !== undefined && ability.trigger.subject?.det === 'a'
        ? foldHadCounters(only, ifWritten.test.counter)
        : foldSelfOrAnotherHadCounters(triggers, ifWritten.test.counter);
    if (folded !== null) {
      triggers.splice(0, triggers.length, folded);
      foldedCounters = true;
      // Resourceful Defense: "those counters" of the body are every counter the permanent had, which only an unnamed kind of counter makes of the text.
      ctx.hadCountersTrigger = ifWritten.test.counter === undefined;
    } else {
      // "When ~ dies, if it had one or more -1/-1 counters on it, ..." (Oft-Nabbed Goat, CR 603.10a, 122.1): the permanent itself, as it last was, had a counter of the kind the text names
      // (the engine's `sourceHasCounter`, which Persist and Undying read). "That many" of the body is the number of those counters.
      const kind = ifWritten.test.counter;
      if (!itIsSelf || kind === undefined || ability.trigger.event !== 'dies') {
        return failure(ifWritten, []);
      }
      const blocked = missingFeatures(['condition:sourceHasCounter']);
      if (blocked.length > 0) return failure(ifWritten, blocked);
      interveningIf = { kind: 'sourceHasCounter', counter: kind };
    }
  } else if (ifWritten?.test.kind === 'costContainsX') {
    // "Whenever you cast an instant or sorcery spell or activate an ability, if that spell's mana cost or that ability's activation cost contains {X}, ..." (Unbound Flourishing, CR 107.3,
    // 603.4): about the spell or ability of the event itself, so a part of each event, read as it happens: the spell has an {X} in its mana cost (`xInManaCost`), the ability an X in its
    // activation cost (`xCost`). The words name both, so the trigger must have both events and no other.
    const folded = foldCostContainsX(triggers);
    if (folded === null) return failure(ifWritten, []);
    const blocked = missingFeatures(['selector:xInManaCost', 'trigger:activatesAbilityX']);
    if (blocked.length > 0) return failure(ifWritten, blocked);
    triggers.splice(0, triggers.length, ...folded);
  } else if (ifWritten?.test.kind === 'sacrificedToActivate') {
    // "Whenever you activate an ability of an artifact or creature that isn't a mana ability, if one or more permanents were sacrificed to activate it, ..." (Ashnod the Uncaring, CR 602.2b,
    // 118.3, 603.4): about the ability of the event itself, so a part of the one `activatesAbility` event, read as it happens (the engine's `sacrificedAsCost`).
    const [only] = triggers;
    if (events.length !== 1 || only?.kind !== 'activatesAbility') {
      return failure(ifWritten, []);
    }
    const blocked = missingFeatures(['trigger:activatesAbilitySacrificed']);
    if (blocked.length > 0) return failure(ifWritten, blocked);
    triggers[0] = { ...only, sacrificedAsCost: true };
  } else if (ifWritten?.test.kind === 'lifePaidToActivate') {
    // "Whenever you activate an ability that isn't a mana ability, if life was paid to activate it, ..." (Verrak, Warped Sengir, CR 602.2b, 118.3, 119.4, 603.4): about the ability of the event
    // itself, so a part of the one `activatesAbility` event, read as it happens (the engine's `lifePaidAsCost`); the life paid is the event's amount, which "that much" of the body reads.
    const [only] = triggers;
    if (events.length !== 1 || only?.kind !== 'activatesAbility') {
      return failure(ifWritten, []);
    }
    const blocked = missingFeatures(['trigger:activatesAbilityLifePaid']);
    if (blocked.length > 0) return failure(ifWritten, blocked);
    triggers[0] = { ...only, lifePaidAsCost: true };
    ctx.lifePaidTrigger = true;
  } else if (ifWritten?.test.kind === 'loyaltyRemovedToActivate') {
    // "Whenever you activate a loyalty ability, if you removed two or more loyalty counters to activate it, ..." (Way of the Mind Sculptor, CR 606.4, 606.5, 603.4): about the ability of the
    // event itself, so a part of the one `activatesAbility` event of a loyalty ability, read as it happens (the engine's `loyaltyRemovedAsCost`).
    const [only] = triggers;
    if (events.length !== 1 || only?.kind !== 'activatesAbility' || only.loyalty !== true) {
      return failure(ifWritten, []);
    }
    const blocked = missingFeatures(['trigger:activatesAbilityLoyaltyRemoved']);
    if (blocked.length > 0) return failure(ifWritten, blocked);
    triggers[0] = { ...only, loyaltyRemovedAsCost: ifWritten.test.atLeast };
  } else if (ifWritten?.test.kind === 'youAreDefendingPlayer') {
    // "Whenever a creature an opponent controls attacks, if you're the defending player, ..." (Kazuul, CR 508.5, 603.4): whom the creature was declared as attacking is a part of the
    // event of the one `attacks` trigger, read as the attack is declared (the engine's `at: 'defendingYou'`), not an intervening "if" of its own.
    const [only] = triggers;
    if (events.length !== 1 || only?.kind !== 'attacks' || only.at !== undefined) {
      return failure(ifWritten, []);
    }
    const blocked = missingFeatures(['trigger:attacksAt']);
    if (blocked.length > 0) return failure(ifWritten, blocked);
    triggers[0] = { ...only, at: 'defendingYou' };
  } else if (ifWritten?.test.kind === 'enteredFromGraveyard') {
    // "Whenever one or more other creatures you control enter, if they entered or were cast from a graveyard, ..." (Twilight Diviner, CR 603.4, 603.6a): the zone each permanent came from
    // is a part of the event of the one `entersBatch` trigger, read as they enter (the engine's `fromGraveyard`), not an intervening "if" of its own.
    const [only] = triggers;
    if (events.length !== 1 || only?.kind !== 'entersBatch') return failure(ifWritten, []);
    const blocked = missingFeatures(['trigger:entersBattlefieldFromGraveyard']);
    if (blocked.length > 0) return failure(ifWritten, blocked);
    triggers[0] = { ...only, fromGraveyard: true };
  } else if (ifWritten?.test.kind === 'damageDealtByType') {
    // "Whenever your opponents are dealt combat damage, if any of that damage was dealt by a Warrior, ..." (issue 101, Mindblade Render, CR 510.2, 603.4): the batch trigger
    // counts the sources that match its filter, so "if any of that damage was dealt by a [type]" is the type in the filter of the sources, read as the damage is dealt.
    const [only] = triggers;
    if (events.length !== 1 || only?.kind !== 'combatDamageBatch') return failure(ifWritten, []);
    triggers[0] = {
      ...only,
      what: { ...only.what, subtypes: [...(only.what.subtypes ?? []), ifWritten.test.subtype] },
    };
  } else if (ifWritten?.test.kind === 'discardedCardHasKeyword') {
    // "Whenever you discard a card, if it has madness, ..." (Anje Falkenrath, CR 603.4, 702.35): the card the discard was about, as it is where it went, is a part of the event of the one
    // `discarded` trigger (its `filter`, which the engine reads against that card). The card does not lose or gain madness in the graveyard or in exile, so reading it as it is discarded
    // is the same as reading it again as the ability resolves.
    const [only] = triggers;
    if (events.length !== 1 || only?.kind !== 'discarded' || only.batch === true) {
      return failure(ifWritten, []);
    }
    const blocked = missingFeatures(['selector:hasMadness']);
    if (blocked.length > 0) return failure(ifWritten, blocked);
    triggers[0] = {
      ...only,
      filter: { ...(only.filter ?? {}), hasMadness: true },
    };
  } else if (ifWritten?.test.kind === 'notDeclaredAttacker') {
    // "Whenever a creature an opponent controls becomes tapped, if it isn't being declared as an attacker, ..." (Hylda deck, D-510, CR 508.1f): a part of the event of the one
    // `becomesTapped` trigger, read as it happens (the engine's `notAsAttacker`), not an intervening "if" of its own.
    const [only] = triggers;
    if (events.length !== 1 || only?.kind !== 'becomesTapped') return failure(ifWritten, []);
    const blocked = missingFeatures(['trigger:notAsAttacker']);
    if (blocked.length > 0) return failure(ifWritten, blocked);
    triggers[0] = { ...only, notAsAttacker: true };
  } else if (ifWritten?.test.kind === 'firstTimeBecameTapped') {
    // "Whenever a creature you control becomes tapped during your turn, if it's the first time that creature has become tapped this turn, ..." (Captain America, Living Legend, CR 701.26a,
    // 603.4): the permanent's earlier taps are a part of the event of the one `becomesTapped` trigger, read as it happens from the turn log (the engine's `firstTimeEachTurn`).
    const [only] = triggers;
    if (events.length !== 1 || only?.kind !== 'becomesTapped' || only.batch === true) {
      return failure(ifWritten, []);
    }
    const blocked = missingFeatures(['trigger:becomesTappedFirstTime']);
    if (blocked.length > 0) return failure(ifWritten, blocked);
    triggers[0] = { ...only, firstTimeEachTurn: true };
  } else if (ifWritten?.test.kind === 'sourceDealtDamageToIt') {
    // "Whenever a creature an opponent controls dies, if ~ dealt damage to it this turn, ..." (Hawkeye, Avenging Archer, CR 120.3, 603.10a, 400.7): the creature that died is one the source
    // dealt damage to this turn, which is the engine's `dealtDamageBySourceThisTurn` of the subject of the one `dies` trigger (as Vampiric Dragon's), read from the turn log through the id
    // the creature had on the battlefield. It is a part of the event, not an intervening "if" of its own.
    const [only] = triggers;
    if (events.length !== 1 || only?.kind !== 'dies' || 'kind' in only.what) {
      return failure(ifWritten, []);
    }
    const blocked = missingFeatures(['selector:dealtDamageBySourceThisTurn']);
    if (blocked.length > 0) return failure(ifWritten, blocked);
    triggers[0] = { ...only, what: { ...only.what, dealtDamageBySourceThisTurn: true } };
  } else if (ifWritten !== undefined) {
    // D-271: "if ~ is in your graveyard" is read only here, as the intervening "if" (CR 603.4), and only for an ability that works from the graveyard (below).
    // Aerial Surveyor (CR 508.5): "defending player" is read only in an attack trigger of the creature itself, which is known here before the flags below are set.
    if (ifWritten.test.kind === 'defendingPlayerHasMore') {
      ctx.selfAttackTrigger =
        triggers.length > 0 &&
        triggers.every((t) => t.kind === 'attacks' && 'kind' in t.what && t.what.kind === 'this');
    }
    ctx.interveningCondition = true;
    const lowered = lowerCondition(ifWritten, itIsSelf, ctx);
    ctx.interveningCondition = false;
    if (!lowered.ok) return lowered;
    interveningIf = lowered.value;
    // Hidden Gibbons (CR 603.4): "When an opponent casts an instant spell, if ~ is an enchantment, it becomes a 4/4 Ape creature.": the "it" after the permanent's own condition is that permanent.
    ctx.itIsConditionSubject = ifWritten.rule === 'condition.this-is-type';
    // Kodama of the East Tree (CR 400.7): "if it wasn't put onto the battlefield with this ability": the card this ability puts onto the battlefield remembers this ability's source.
    ctx.putWithThis = ifWritten.test.kind === 'notPutWithThisAbility' && ctx.entersPermanentTrigger;
    if (ifWritten.test.kind === 'notPutWithThisAbility' && !ctx.entersPermanentTrigger) {
      return failure(ifWritten, []);
    }
    // "if you chose a creature other than ~ as your Ring-bearer" (Galadriel deck, group 1, CR 701.54a): only the tempting of the Ring chooses a creature; the engine reads it from that event.
    if (
      interveningIf.kind === 'ringBearerChosen' &&
      !triggers.every((t) => t.kind === 'ringTempted')
    ) {
      return failure(ifWritten, []);
    }
  }
  // CR 702.62b (Deep-Sea Kraken): "if this card is suspended, ... from it": "it" is the card.
  ctx.suspendedIt = interveningIf?.kind === 'thisSuspended';
  // "When ~ enters during the declare attackers step" (stage P31, D-140, CR 603.4): the step is checked as the event happens and as the
  // ability resolves, which is the engine's intervening `duringStep`, joined with any "if" the text has.
  const during = ability.trigger.during;
  if (during !== undefined) {
    const blocked = missingFeatures(['condition:duringStep']);
    if (blocked.length > 0) return failure(ability.trigger, blocked);
    if (events.length !== 1) return failure(ability.trigger);
    const step: Condition = { kind: 'duringStep', step: during };
    interveningIf =
      interveningIf === undefined ? step : { kind: 'and', terms: [step, interveningIf] };
  }
  // "Whenever ~ attacks while you don't control another Dinosaur" (stage P32, D-147, CR 603.2): a condition of the event itself, read once
  // as it happens, which is the engine's `triggerCondition` (it is not checked again as the ability resolves, unlike an "if").
  let triggerCondition: Condition | undefined;
  if (ability.trigger.whileCondition !== undefined) {
    if (events.length !== 1 || ability.modal !== undefined) return failure(ability.trigger);
    const lowered = lowerCondition(ability.trigger.whileCondition, itIsSelf, ctx);
    if (!lowered.ok) return lowered;
    triggerCondition = lowered.value;
  }
  // "• Khans — At the beginning of your upkeep, ..." (stage P34, D-152, CR 607.2d, 614.12a): the ability works while the permanent has the option
  // chosen as it entered, which the engine reads as part of the event.
  if (ability.option !== undefined) {
    const blockedOption = missingFeatures(['trigger:triggerCondition', 'condition:chosenOption']);
    if (blockedOption.length > 0) return failure(ability.trigger, blockedOption);
    const chosen: Condition = { kind: 'chosenOption', option: ability.option };
    triggerCondition =
      triggerCondition === undefined ? chosen : { kind: 'and', terms: [triggerCondition, chosen] };
  }
  // "Whenever you tap a permanent for {C}, add an additional {C}." (stage P31, D-140, CR 605.1b): a triggered mana ability, whose
  // effect is the fixed mana and nothing else.
  if (doOnce && triggers.some((t) => t.kind === 'tappedForMana' || t.kind === 'state')) {
    return failure(ability);
  }
  if (triggers.some((t) => t.kind === 'tappedForMana')) {
    return lowerTappedForMana(ability, triggers, interveningIf);
  }
  // Barbflare Gremlin: "Whenever a player taps a land for mana, if ~ is tapped, that player adds one mana of any type that land produced. Then that land deals 1 damage to that player."
  if (triggers.some((t) => t.kind === 'tapsForMana')) {
    const tapper = lowerTapperAddsMana(ability, triggers, interveningIf);
    if (tapper !== null) return tapper;
  }
  const needs: FeatureRef[] = [
    'ability:triggered',
    ...triggers.map((t): FeatureRef => `trigger:${t.kind}`),
    // A chapter ability belongs to a Saga card, whose layout the engine has to run (CR 714.1).
    ...(triggers.some((t) => t.kind === 'chapter') ? (['layout:saga'] as const) : []),
    ...(interveningIf === undefined ? [] : (['trigger:interveningIf'] as const)),
    ...(triggerCondition === undefined ? [] : (['trigger:triggerCondition'] as const)),
    ...(once ? (['ability:oncePerTurn'] as const) : []),
    ...(doOnce ? (['ability:doOnlyOnceEachTurn'] as const) : []),
    ...(foldedCounters ? (['selector:hasCounter'] as const) : []),
    // D-135: "enters untapped" and the zones a permanent left the battlefield for.
    ...(triggers.some((t) => t.kind === 'entersBattlefield' && t.tapped !== undefined)
      ? (['trigger:entersUntapped'] as const)
      : []),
    ...(triggers.some((t) => t.kind === 'leavesBattlefield' && t.to !== undefined)
      ? (['trigger:leavesToAnyOf'] as const)
      : []),
    // CR 700.4: "leave(s) the battlefield without dying".
    ...(triggers.some(
      (t) =>
        (t.kind === 'leavesBattlefield' || t.kind === 'leavesBatch') && t.withoutDying === true,
    )
      ? (['trigger:leavesWithoutDying'] as const)
      : []),
    ...(ability.modal === undefined ? [] : MODAL_NEEDS),
    // "Equipped creature" is the engine's `attached` subject (D-111).
    ...(triggers.some(hasAttachedSubject) ? (['selector:attached'] as const) : []),
  ];
  const missing = missingFeatures(needs);
  if (missing.length > 0) return failure(ability, missing);

  // CR 107.3m (Hylda group 3): "When ~ enters, draw X cards": the X is the one of the spell the permanent came from.
  ctx.entersX = triggers.every(
    (t) => t.kind === 'entersBattlefield' && 'kind' in t.what && t.what.kind === 'this',
  );
  // CR 701.37c (Death Kiss): "When ~ becomes monstrous, goad up to X target creatures": the X is the one of the monstrosity.
  ctx.monstrousX = triggers.every(
    (t) => t.kind === 'becomesMonstrous' && 'kind' in t.what && t.what.kind === 'this',
  );
  // CR 702.37e, 107.3 (Bane of the Living): "When ~ is turned face up, all creatures get -X/-X": the X is the one paid for the morph cost that turned it up.
  ctx.turnedUpX = triggers.every(
    (t) => t.kind === 'turnedFaceUp' && 'kind' in t.what && t.what.kind === 'this',
  );
  // Ghyrson Starn (CR 120.2, 603.2): "that permanent or player" is what the damage of a `sourceDealsDamage` trigger went to, which a batch ("one or more permanents and/or players")
  // does not have, and no other trigger has.
  ctx.damagedRecipient = triggers.every((t) => t.kind === 'sourceDealsDamage' && t.batch !== true);
  // A "dies" trigger of `~` itself: by the time the effect runs it is a card in a graveyard.
  // The same for "~ leaves the battlefield" (stage P18): it has left when the effect runs.
  ctx.selfGone = triggers.some(
    (t) =>
      (t.kind === 'dies' || t.kind === 'leavesBattlefield') &&
      'kind' in t.what &&
      t.what.kind === 'this',
  );
  // Stage P30 (D-135): in a trigger of `~` dying or leaving, "it" is the card the permanent became (CR 400.7).
  ctx.itIsCard = triggers.every(
    (t) =>
      (t.kind === 'dies' || t.kind === 'leavesBattlefield') &&
      'kind' in t.what &&
      t.what.kind === 'this',
  );
  ctx.itIsDamageSource = triggers.length > 0 && triggers.every((t) => t.kind === 'dealsDamage');
  // CR 509.1h, 509.3c: after a creature becomes blocked (or unblocked) it is still the same permanent in combat, which "it" names.
  ctx.itStaysInCombat =
    triggers.length > 0 &&
    triggers.every((t) => t.kind === 'becomesBlocked' || t.kind === 'becomesUnblocked');
  // Troyan 2 deck (CR 603.6c): "When ~ is put into a graveyard from anywhere": "it" is the card of the ability itself.
  ctx.selfGraveyardEntry =
    triggers.length > 0 && triggers.every((t) => t.kind === 'putIntoGraveyard' && t.self === true);
  // D-657: "When enchanted creature dies, return this card from your graveyard to the battlefield": the Aura has gone to the graveyard as well.
  ctx.auraDies = triggers.every(
    (t) => t.kind === 'dies' && 'kind' in t.what && t.what.kind === 'attached',
  );
  ctx.attachedLeaves =
    triggers.length > 0 &&
    triggers.every(
      (t) =>
        (t.kind === 'dies' || t.kind === 'leavesBattlefield') &&
        'kind' in t.what &&
        t.what.kind === 'attached',
    );
  // D-284: "it" is the card of a creature that died only when every event is `~` dying: a leave-the-battlefield trigger may find the card in any zone.
  ctx.itDied = triggers.every(
    (t) => t.kind === 'dies' && 'kind' in t.what && t.what.kind === 'this',
  );
  ctx.diesTrigger = triggers.every((t) => t.kind === 'dies');
  ctx.diesOwnGraveyard =
    triggers.length > 0 &&
    triggers.every(
      (t) =>
        t.kind === 'dies' &&
        t.graveyardOwner === 'you' &&
        'kind' in t.what &&
        (t.what.kind === 'this' || t.what.kind === 'attached'),
    );
  ctx.entersTrigger = triggers.length > 0 && triggers.every((t) => t.kind === 'entersBattlefield');
  ctx.entersAttachedCreature =
    triggers.length > 0 &&
    triggers.every((t) => t.kind === 'entersBattlefield' && t.attachedToCreature === true);
  ctx.tapsTrigger = triggers.length > 0 && triggers.every((t) => t.kind === 'becomesTapped');
  // Athreos (CR 400.7, 603.10a): "dies or is put into exile ... return that card": the card is looked for in each zone the events name.
  ctx.triggerCardZones = triggerCardZonesOf(triggers);
  ctx.damageBatchTrigger = triggers.every((t) => t.kind === 'combatDamageBatch');
  ctx.opponentsCreaturesBatchTrigger =
    triggers.length > 0 &&
    triggers.every(
      (t) =>
        t.kind === 'combatDamageBatch' &&
        typeof t.what === 'object' &&
        'controller' in t.what &&
        t.what.controller === 'opponent',
    );
  ctx.damagedPlayerCountTrigger =
    triggers.length > 0 &&
    triggers.every((t) => t.kind === 'combatDamageBatch' && t.to === 'opponents');
  ctx.exiledBatchTrigger = triggers.length > 0 && triggers.every((t) => t.kind === 'exiledBatch');
  ctx.opponentCreaturesDamagedYou =
    triggers.length > 0 &&
    triggers.every(
      (t) =>
        t.kind === 'combatDamageBatch' &&
        t.to === 'you' &&
        'controller' in t.what &&
        t.what.controller === 'opponent',
    );
  // CR 509.3d, 509.3b (Extraction Integrant, Gorgon Recluse): "that creature" of "a creature blocks ~", "~ becomes blocked by a creature" and "~ blocks or becomes blocked by a creature" is the
  // other creature of the combat, which the engine names `triggerSources` whichever of the events happened (the first event is the one of the blocker).
  ctx.blockerTrigger =
    (events[0]?.event === 'blockedBy' &&
      triggers[0]?.kind === 'becomesBlockedBy' &&
      events.every(
        (e, i) =>
          (e.event === 'blockedBy' && triggers[i]?.kind === 'becomesBlockedBy') ||
          (e.event === 'blocks' &&
            e.blockedCreature !== undefined &&
            triggers[i]?.kind === 'blocks'),
      )) ||
    (events.length === 1 &&
      events[0]?.event === 'dealtDamageBy' &&
      triggers[0]?.kind === 'dealtDamage' &&
      triggers[0].by !== undefined);
  ctx.attackedPlayersTrigger =
    triggers.length === 1 &&
    triggers[0]?.kind === 'attackBatch' &&
    triggers[0].who === 'you' &&
    triggers[0].attackedPlayers === true;
  ctx.attackBatchThose =
    triggers.length > 0 &&
    triggers.every(
      (t) =>
        t.kind === 'attackBatch' &&
        t.who === 'you' &&
        t.attackedEnchantedPlayer !== true &&
        t.eachAttackedPlayer !== true &&
        t.eachAttackedOpponent !== true &&
        t.attackedPlayers !== true &&
        (t.what === undefined ||
          JSON.stringify(t.what) === JSON.stringify({ types: ['creature'] })),
    );
  ctx.attackBatchKind =
    triggers.length > 0 &&
    triggers.every(
      (t) =>
        t.kind === 'attackBatch' &&
        t.who === 'you' &&
        t.attackedEnchantedPlayer !== true &&
        t.eachAttackedPlayer !== true &&
        t.eachAttackedOpponent !== true &&
        t.attackedPlayers !== true &&
        t.what !== undefined &&
        JSON.stringify(t.what) !== JSON.stringify({ types: ['creature'] }),
    );
  ctx.youAttackBatchTrigger =
    triggers.length > 0 && triggers.every((t) => t.kind === 'attackBatch' && t.who === 'you');
  ctx.attacksTrigger = triggers.length > 0 && triggers.every((t) => t.kind === 'attacks');
  ctx.selfAttackTrigger =
    triggers.length > 0 &&
    triggers.every((t) => t.kind === 'attacks' && 'kind' in t.what && t.what.kind === 'this');
  // Thousand-Faced Shadow (CR 603.4, 508.4): "When ~ enters, if it's attacking": the source is an attacker as the ability resolves.
  ctx.attackingSourceEntersTrigger =
    triggers.length > 0 &&
    triggers.every(
      (t) => t.kind === 'entersBattlefield' && 'kind' in t.what && t.what.kind === 'this',
    ) &&
    interveningIf?.kind === 'thisMatches' &&
    interveningIf.filter.attacking === true;
  ctx.blocksCreatureTrigger =
    triggers.length > 0 &&
    triggers.every(
      (t) =>
        t.kind === 'blocks' &&
        t.blocksCreature === true &&
        'kind' in t.what &&
        t.what.kind === 'this',
    );
  // Haunted One (CR 603.2e): a creature that "becomes tapped" is an ability about the creature itself as well; "it" is the creature that has the ability.
  ctx.selfEntersOrAttacksTrigger =
    triggers.length > 0 &&
    triggers.every(
      (t) =>
        (t.kind === 'attacks' || t.kind === 'entersBattlefield' || t.kind === 'becomesTapped') &&
        'kind' in t.what &&
        t.what.kind === 'this',
    );
  // Titan of Littjara: "shares a creature type with it" is read only where "it" is the card itself.
  // Folk Hero (CR 205.3m): a spell cast "that shares a creature type with ~" is read against the creature types of the source of the ability, whatever the trigger is.
  // Only in the trigger: "it" in the body of a cast trigger could be the spell.
  const castTrigger =
    triggers.length > 0 &&
    triggers.every((t) => t.kind === 'castSpell') &&
    !usesSharesWithSource([ability.body, ability.modal]);
  if (!ctx.selfEntersOrAttacksTrigger && !castTrigger && usesSharesWithSource(written)) {
    return failure(written);
  }
  const bodies = ability.modal === undefined ? [ability.body] : ability.modal.modes;
  const clauses = bodies.flatMap((b) => b.sentences.flatMap((s) => s.clauses));
  // "It" in the body of "becomes the target" is the spell or ability that targeted (the engine's
  // `triggerSubject`), and the binding pass cannot tell that from the permanent: not read.
  if (
    triggers.some((t) => t.kind === 'becomesTarget') &&
    clauses.some((c) =>
      nounsOfClause(c).some(
        // Issue 133: "that spell or ability" of `effect.counter-that-unless` is the spell or ability itself, which the lowering of that clause reads as `triggerSubject`.
        (n) =>
          n.det === 'triggerSubject' &&
          n.rule !== 'effect.counter-that-unless' &&
          n.rule !== 'effect.counter-that-unless-life',
      ),
    )
  ) {
    return failure(ability);
  }
  // "It" in the body of "you cast a spell" is the spell on the stack: a counter or a continuous effect on it is not
  // something the engine runs (`triggerSubject` there is a permanent, D-133). Copying it is another verb.
  // Hidden Gibbons (CR 603.4): after "if ~ is an enchantment," the "it" is that permanent, which is on the battlefield.
  if (
    !ctx.itIsConditionSubject &&
    triggers.some((t) => t.kind === 'castSpell') &&
    clauses.some(
      (c) =>
        ON_A_PERMANENT.has(c.verb) &&
        nounsOfClause(withoutManaValueAmounts(c)).some((n) => n.det === 'triggerSubject'),
    )
  ) {
    return failure(ability);
  }
  if (ability.reflexiveModal !== undefined) {
    return lowerPaidModalTriggered(
      ability,
      ability.reflexiveModal,
      triggers,
      { interveningIf, triggerCondition, once },
      ctx,
    );
  }
  if (ability.modal !== undefined)
    return lowerModalTriggered(ability, ability.modal, triggers, interveningIf, ctx);
  // "You may draw a card unless that player pays {1}": the engine's `unlessPays` has its own `optional`
  // (the question comes after the payment, CR 118.12a), so the sentence keeps it and the ability's
  // `optional` is for the other sentences.
  type Sentence = Triggered['body']['sentences'][number];
  const sentences = withoutAnyNumberOffer(ability.body.sentences);
  // "You may return ... If that land is a Plains, you may return that card to the battlefield instead." (stage P33, D-150): the two offers.
  const instead = lowerMayInstead(sentences, ctx);
  if (instead !== null) {
    if (!instead.ok) return instead;
    const [offered] = instead.value;
    if (offered === undefined) return failure(ability);
    const targets = ctx.targets.length > 0 ? { targets: [...ctx.targets] } : {};
    return {
      ok: true,
      value: triggers.map((trigger) => ({
        kind: 'triggered',
        trigger,
        ...targets,
        effect: offered,
        ...(interveningIf === undefined ? {} : { interveningIf }),
        ...(triggerCondition === undefined ? {} : { triggerCondition }),
        ...(once ? { oncePerTurn: true as const } : {}),
        // "A or B ... This ability triggers only once each turn": the abilities of the events are the one ability, with one limit.
        ...(once && triggers.length > 1 ? { sharedOnce: true as const } : {}),
        ...(doOnce ? { doOnlyOnceEachTurn: true as const } : {}),
      })),
      rule: ability.trigger.rule,
    };
  }
  const unlessSentence = (s: Sentence) =>
    s.clauses.some((c) => c.condition?.test.kind === 'unlessPays');
  // "You may pay {4}. If you do, untap ~." (stage P21): the offer and what it buys are the engine's
  // `mayPay`, which asks its own question, so neither sentence is the ability's "you may".
  const offerSentence = (s: Sentence) =>
    s.clauses.some(
      (c) =>
        c.verb === 'pay' ||
        c.verb === 'payXAtMost' ||
        c.verb === 'payXPlus' ||
        // Springheart Nantuko: the offer, what it buys and what happens without it, read as one instruction.
        c.verb === 'mayPayIfAttachedCopyElseToken',
    );
  // Death Toll deck, group D: "you may destroy another target creature. If a creature is destroyed this way, ..." is the same offer, and its sentence reads what the destroy did.
  const boughtSentence = (s: Sentence) =>
    s.condition?.test.kind === 'didPrevious' ||
    s.condition?.test.kind === 'destroyedThisWay' ||
    s.condition?.test.kind === 'exiledThisWay';
  // "You may discard a card. If you do, draw a card." and "You may exile it. When you do, ..." (stage P30, D-135): the offer is the
  // engine's `may` effect and what follows it is a `conditional` or a `reflexive`; neither sentence is the ability's "you may".
  const mayOffer = (s: Sentence, i: number) => {
    const next = sentences[i + 1];
    if (next === undefined) return false;
    // Cosima, God of the Voyage (CR 608.2c): "you may put a voyage counter on ~. If you don't, ...": the engine's `may` of the counter, and the sentence after it reads whether it was put.
    if (
      s.clauses.length === 1 &&
      // Synth Eradicator (CR 107.14, 608.2c): "you may get {E}{E}. If you don't, ...": the engine's `may` of the energy, the same way.
      (s.clauses[0]?.verb === 'addCounters' || s.clauses[0]?.verb === 'gainEnergy') &&
      s.clauses[0].optional &&
      next.condition?.test.kind === 'youDont'
    ) {
      return true;
    }
    return (
      // Ravenous Rotbelly (CR 603.12): "you may sacrifice up to three Zombies. When you sacrifice one or more Zombies this way, ...": the engine's `may` of the sacrifice, and the sentence after it reads what was sacrificed.
      (boughtSentence(next) || next.reflexive === true || next.afterSacrifice !== undefined) &&
      s.clauses.every((c) => c.optional) &&
      !offerSentence(s)
    );
  };
  // "You may play that card this turn." (stage P34): a permission, which no question of the ability answers.
  // "You may cast target instant or sorcery card from a graveyard" (D-354): the engine's `castCard` asks the question itself, so the sentence's "you may" is no
  // question of the ability's; a cast with no "you may" is not read, and stays a sentence of the ability's own (`castCard` lowers only an optional clause).
  // D-394 (group 9): "you may put it onto the battlefield" and "you may cast it without paying its mana cost" of the card an instruction before exiled: the engine's `may`
  // of that move and its `castFree` ask the question themselves, so the same holds.
  // Lorehold group 1 (CR 608.2c): "you may search ... Then if an opponent controls more lands than you, repeat this process once": each search is its own offer (the engine's `search`
  // with `optional`), asked again when the process is repeated, so the "you may" is no question of the ability as a whole.
  const repeats = sentences.some((s) => s.clauses.some((c) => c.verb === 'repeatProcess'));
  const asksItself = (c: Sentence['clauses'][number]) =>
    c.optional &&
    ((repeats && c.verb === 'search') ||
      // Lorehold group 1: "you may exile one of them from your graveyard": the engine's choice of none or one card is the question.
      c.verb === 'exileOneOfThem' ||
      // Superior Foes of Spider-Man: "you may exile the top card of your library. If you do, you may play that card until ...": the engine's `may` of the exile asks the question, and the play reads what it did.
      c.verb === 'mayExileTopPlayUntilAnother' ||
      c.verb === 'castCard' ||
      // Forgotten Cellar: "you may cast spells from your graveyard this turn" is a permission; the exile that follows it is no part of the offer.
      c.verb === 'castSpellsFromGraveyardThisTurn' ||
      c.verb === 'castThisFromGraveyard' ||
      c.verb === 'castDiscardedFromGraveyard' ||
      c.verb === 'castMovedFree' ||
      // Prismari group 3 (D-660): "you may cast up to two spells from among ...": the engine's `castFree` asks which spells, and may stop.
      c.verb === 'castFromAmong' ||
      // Scarlet Witch, Chaotic Avenger: "you may cast a Hero or noncreature spell from among cards exiled with ~ ...": the engine's `castFree` asks, and may be declined.
      c.verb === 'castLinkedHeroOrNoncreature' ||
      c.verb === 'castLinkedArtifactInstantOrSorcery' ||
      // Issue 100 (Baral and Kari Zev): "you may cast a spell ... from your hand without paying its mana cost. If you don't, ...": the engine's `castFree` asks (and may be declined).
      c.verb === 'castFree' ||
      // Vault 112: Sadistic Simulation (CR 608.2g): "you may play one of those cards without paying its mana cost": the engine's `castFree` asks, and may be declined.
      c.verb === 'playOneFree' ||
      c.verb === 'castHandOrGraveyardForLife' ||
      // Whispersteel Dagger (CR 601.2): "you may cast a creature spell from that player's graveyard this turn" is a permission, no question of the ability's.
      c.verb === 'mayCastSpellFromThatPlayersGraveyard' ||
      // Yusri, Fortune's Flame (CR 118.9): "you may cast spells from your hand this turn without paying their mana costs" is a permission, no question of the ability's.
      c.verb === 'mayCastHandFree' ||
      // Kaito, Dancing Shadow (CR 606.3): "you may activate loyalty abilities of ~ twice this turn ..." is a permission, no question of the ability's.
      c.verb === 'loyaltyTwiceThisTurn' ||
      // Urza Assembles the Titans (CR 606.3, 611.2c): "you may activate the loyalty abilities of planeswalkers you control twice this turn ..." is a permission, no question of the ability's.
      c.verb === 'planeswalkersLoyaltyTwiceThisTurn' ||
      // Issue 102 (Diviner of Mist): the engine's `castFree` of a card of the graveyard asks, and may be declined.
      c.verb === 'castChosenGraveyardSpell' ||
      // Summon: Esper Valigarmanda (issue 97): the engine's `castFree` with `paying` asks (and may be declined).
      c.verb === 'castExiledWithPaying' ||
      c.verb === 'putMovedOntoBattlefield' ||
      // T'Pring, Never Parted (CR 701.14, 608.2d): "you may have the chosen creatures fight each other": the engine's `may` of the fight asks, and the delayed draw after it reads whether it was done.
      c.verb === 'fightChosen' ||
      // Issue 103: "you may put a commander you own from the command zone onto the battlefield": the engine's choice of none or one card is the question.
      c.verb === 'putCommanderFromCommandZone' ||
      // Lt. Arex, Ever-Adapting (CR 608.2d): "you may put up to three land cards from your hand onto the battlefield tapped": the engine's choice of none up to the number is the offer.
      c.verb === 'putUpToFromHand' ||
      // Issue 102 (Teval, the Balanced Scale): "Then you may return a land card from your graveyard to the battlefield tapped": the engine's choice of none or one card is the offer.
      (c.verb === 'putFromZone' && sentences.length > 1) ||
      // D-411: "you may put a land card from among them into your hand": the engine's choice of none or one card is the question.
      c.verb === 'putFromAmong' ||
      // Undead Unleashed deck (Shadow Kin): "you may exile a creature card from among the cards milled this way": the engine's choice of none or one card is the question.
      c.verb === 'exileFromAmongMilled' ||
      // Journey to the Lost City: "you may put a land card from among those cards onto the battlefield": the engine's choice of none or one exiled card is the offer.
      c.verb === 'putFromAmongExiled' ||
      // Mole Module (CR 608.2d): "mill four cards. You may put a permanent card from among them onto the battlefield": the engine's choice of none or one milled card is the offer.
      (c.verb === 'putPermanentFromAmongExiled' && sentences.length > 1) ||
      // Zimone, Mystery Unraveler: "Otherwise, you may turn a permanent you control face up": the engine's choice of none or one face-down permanent is the offer.
      c.verb === 'turnFaceUpChosen' ||
      // Kimahri, Valiant Guardian (CR 707.9b): "Then you may have ~ become a copy of that creature, except ...": the lowering wraps the copy in the engine's `may`.
      c.verb === 'becomeCopyKeepingAbility' ||
      // Limit Break deck (Yuffie, Materia Hunter): "Then you may attach an Equipment you control to ~": the engine's choice of none or one Equipment is the offer.
      c.verb === 'attachOwnToSelf' ||
      // Heavenly Blademaster, Bruna, Light of Alabaster (CR 608.2d): "you may attach any number of Auras and Equipment you control to it": the engine's choice of none to all is the offer.
      c.verb === 'attachAnyNumberToSource' ||
      // Malcolm (CR 608.2g): the engine's `castCard` asks whether to cast the card.
      c.verb === 'castDiscarded' ||
      c.verb === 'putAurasAttachedToIt' ||
      // Death Toll deck, group D (CR 608.2c, 608.2d): "you may mill three cards. Then if ..., ...": with sentences after it that do not depend on the offer, the "you may" is the
      // engine's `may` of the mill alone (the ability's own `optional` would cover the whole effect); a trigger of the one offer keeps the ability's `optional`.
      (c.verb === 'mill' && sentences.length > 1) ||
      // Search for Azcanta (CR 608.2d, 701.27): "surveil 1. Then if you have seven or more cards in your graveyard, you may transform ~": the "you may" is the engine's `may` of the transform
      // alone (the surveil is not optional); a single sentence keeps the ability's own `optional`.
      (c.verb === 'transform' && sentences.length > 1));
  // D-660 (Ajani's Chosen): "If that enchantment is an Aura, you may attach it to the token": the offer is the `may` of the attach, which sits beside the condition (the ability's own
  // `optional` could not). Without a condition the "you may" of an attach stays the ability's.
  const conditionalAttach = (s: Sentence) =>
    s.condition !== undefined && s.clauses.every((c) => c.verb === 'attach' && c.optional);
  const permission = (s: Sentence) =>
    conditionalAttach(s) || s.clauses.every((c) => c.verb === 'mayPlay' || asksItself(c));
  // Sword of Light and Shadow (CR 608.2d): "you gain 3 life and you may return ...": the offer is the last instruction only, the engine's `may` of it (`lowerAndMay`), so the ability has no "you may" of its own.
  const andMay = (s: Sentence) => {
    const last = s.clauses[s.clauses.length - 1];
    const before = s.clauses.slice(0, -1);
    return (
      last?.optional === true &&
      before.length > 0 &&
      before.every((c) => !c.optional) &&
      before[before.length - 1]?.connector === 'and'
    );
  };
  // First Responder (CR 608.2d, 608.2h): "you may return another creature you control to its owner's hand, then put ... counters equal to that creature's power on ~": the "you may" is the
  // engine's `may` of the return alone (`lowerSentences` reads the pair), and the counters read what the return moved, so the ability has no "you may" of its own.
  const returnThen = (s: Sentence) =>
    s.clauses.length === 2 &&
    s.clauses[0]?.verb === 'return' &&
    s.clauses[0].optional &&
    s.clauses[0].connector === 'then' &&
    s.clauses[1]?.verb === 'addCounters' &&
    s.clauses[1].optional;
  // Urza Assembles the Titans (CR 701.22a, 608.2c, 608.2d): "Scry 4, then you may reveal the top card of your library. If a planeswalker card is revealed this way, ...": the segmenter makes
  // "Scry 4" a sentence of its own, and the "you may" is of the reveal alone (the lowering of `revealTopThen` wraps it in the engine's `may`), after an instruction that is always done, so the ability has no "you may" of its own.
  const thenMayReveal = (s: Sentence, i: number) => {
    const only = s.clauses.length === 1 ? s.clauses[0] : undefined;
    const before = sentences[i - 1];
    return (
      only?.optional === true &&
      only.verb === 'revealTopThen' &&
      before !== undefined &&
      before.condition === undefined &&
      before.clauses.every((c) => !c.optional)
    );
  };
  // Mistbreath Elder (CR 608.2c, 608.2d): "Otherwise, you may return ~ to its owner's hand.": the "you may" is the engine's `may` of the `else` (`lowerSentences` reads it), not a
  // question of the whole ability.
  const otherwiseMay = (s: Sentence) => s.otherwise === true && s.clauses.length === 1;
  // Firebender Ascension (CR 608.2c, 608.2d): "Then if it has four or more quest counters on it, you may copy that ability.": the "you may" is of the copy alone, under the test
  // (`lowerSentences` reads it), not of the whole ability, which puts the counter whatever the answer.
  const testedCopy = (s: Sentence) =>
    s.condition?.test.kind === 'objectMatches' &&
    s.clauses.length === 1 &&
    s.clauses[0]?.verb === 'copySpell' &&
    s.clauses[0].optional;
  // Primal Amulet (CR 608.2d): "Then if ..., you may remove those counters and transform it": the sentence's own `may` of both, behind its test (`lowerSentences` reads it).
  const shedAndTransform = (s: Sentence) =>
    s.condition !== undefined &&
    s.clauses.length === 2 &&
    s.clauses[0]?.verb === 'removeThoseCounters' &&
    s.clauses[0].optional &&
    s.clauses[1]?.verb === 'transform';
  const ownMay = (s: Sentence, i: number) =>
    !shedAndTransform(s) &&
    !otherwiseMay(s) &&
    !testedCopy(s) &&
    !permission(s) &&
    !andMay(s) &&
    !thenMayReveal(s, i) &&
    !returnThen(s) &&
    !unlessSentence(s) &&
    !offerSentence(s) &&
    !boughtSentence(s) &&
    s.reflexive !== true &&
    !mayOffer(s, i);
  const optional = sentences.some(
    (s, i) =>
      ownMay(s, i) &&
      // Forgotten Cellar: the permission is optional by itself and the replacement joined to it is no choice, so neither is a "you may" of the ability.
      s.clauses.some((c) => c.optional && !PERMISSION_AND_ITS_EXILE.has(c.verb)),
  );
  // The engine's `optional` covers the whole effect, so it cannot sit beside a condition.
  const conditional = sentences.some(
    (s) => s.condition !== undefined && !boughtSentence(s) && !testedCopy(s),
  );
  // Deathbringer Liege (CR 603.5, 608.2c): "you may destroy target creature if it's tapped" is one instruction with a test of its target, read as the ability resolves; the ability's
  // own `optional` asks the one question and the `conditional` inside it does nothing for an untapped creature, so the two sit together when that is the whole body.
  const optionalTest =
    sentences.length === 1 &&
    sentences[0]?.clauses.length === 1 &&
    sentences[0].condition?.test.kind === 'objectMatches';
  const others = sentences.filter(ownMay).flatMap((s) => s.clauses);
  // Ahoy Mateys deck, Admiral Brass (CR 608.2d, 608.2c): "you may return target ... to the battlefield. It has base power and toughness 4/4. It gains haste until end of turn.": the one
  // "you may" is of the return, and every sentence after it is about the card it returned ("it"), which does nothing when the player does not return it; so the ability's own `optional`
  // asks the one question for the whole chain.
  const [first, ...rest] = others;
  const returnChain =
    first !== undefined &&
    first.verb === 'return' &&
    first.optional &&
    rest.length > 0 &&
    rest.every((c) => {
      const objects = arg(c, 'objects');
      return (
        !c.optional &&
        (c.verb === 'setPt' || c.verb === 'grantKeyword') &&
        objects?.kind === 'noun' &&
        objects.det === 'anaphor'
      );
    });
  // Terastodon (CR 608.2d, 608.2c): "you may destroy up to three target noncreature permanents. For each permanent put into a graveyard this way, its controller creates a 3/3 ... token.":
  // the one "you may" is of the destroy, and the tokens are made only for what it put into graveyards (none when the player declines), so the ability's own `optional` asks the one question.
  const destroyChain =
    first !== undefined &&
    first.verb === 'destroy' &&
    first.optional &&
    rest.length > 0 &&
    rest.every((c) => {
      const player = arg(c, 'player');
      return (
        !c.optional &&
        c.verb === 'createToken' &&
        player?.kind === 'noun' &&
        player.det === 'controllerOf' &&
        player.of?.det === 'graveyardedThisWay'
      );
    });
  // Embodiment of Fury (CR 608.2d, 603.5): "you may have target land you control become a 3/3 Elemental creature with haste until end of turn. It's still a land.": the one "you may" is of the
  // whole animation (the types and base power and toughness, then each keyword), so the ability's own `optional` asks the one question.
  const becomeChain =
    first !== undefined &&
    first.verb === 'becomes' &&
    first.optional &&
    rest.length > 0 &&
    rest.every((c) => c.optional && c.verb === 'grantKeyword') &&
    sentences.filter(ownMay).length === 1 &&
    others.slice(0, -1).every((c) => c.connector === 'and');
  const chain = returnChain || destroyChain || becomeChain;
  // Sephiroth, Fallen Hero (CR 608.2d, 603.3d): "you may put a cell counter on target creature. Until end of turn, each modified creature you control has base power and toughness 7/5.":
  // the "you may" is of the first instruction alone (the target is chosen as the ability goes on the stack, the question is asked as it resolves), and the sentences after it are
  // not about what it did, so it is the engine's `may` of that one instruction and not the ability's own `optional`, which would also drop the rest.
  const mayFirst =
    optional &&
    !chain &&
    !conditional &&
    first !== undefined &&
    first.verb === 'addCounters' &&
    first.optional &&
    others.length > 1 &&
    rest.every((c) => !c.optional) &&
    sentences[0]?.clauses[0] === first &&
    missingFeatures(['effect:may']).length === 0;
  // Tidus, Yuna's Guardian (CR 608.2d, 603.5): "you may draw a card and proliferate": the one "you may" of one sentence is for everything it joins with "and" (the parse marks each clause of it
  // optional), so the engine's `optional`
  // of the whole ability (all or nothing) is the question. Only the one sentence of the text, its first clause the offered one, no condition, and "and" between every clause ("then" says
  // an order the text of an offer does not, and is left to its own readings).
  const mayAnd =
    optional &&
    !chain &&
    !mayFirst &&
    !conditional &&
    first?.optional === true &&
    rest.length > 0 &&
    sentences.filter(ownMay).length === 1 &&
    rest.every((c) => c.optional && c.verb === 'proliferate') &&
    others.slice(0, -1).every((c) => c.connector === 'and');
  // Knollspine Dragon (CR 608.2d): "you may discard your hand and draw cards equal to ...": one sentence whose first instruction is the optional one and which joins others with "and"
  // is one offer for the whole sentence, which is what the ability's own `optional` is.
  const mayWholeSentence =
    optional &&
    !chain &&
    !conditional &&
    sentences.length === 1 &&
    others.length > 1 &&
    first?.optional === true &&
    // Only the shape "discard ... and draw ...": the draw goes with the discard it follows. Other pairs ("draw a card and you gain 1 life", a search and its shuffle) are not read.
    first.verb === 'discard' &&
    others.slice(1).every((c) => c.verb === 'draw');
  if (
    optional &&
    !mayFirst &&
    !mayAnd &&
    !mayWholeSentence &&
    ((others.length !== 1 && !chain) || (conditional && !optionalTest))
  ) {
    return failure(ability);
  }
  // A "you may" of the whole ability beside an offer would be two questions for one effect.
  if (optional && sentences.some((s, i) => offerSentence(s) || mayOffer(s, i))) {
    return failure(ability);
  }
  // "return this card from your graveyard to your hand" (stage P34, D-152, CR 113.6b): the ability works while its card is in the graveyard.
  ctx.graveyardSource = true;
  ctx.exileSource = JSON.stringify(interveningIf ?? null).includes('"thisExiled"');
  ctx.graveyardIt = JSON.stringify(interveningIf ?? null).includes('"thisInYourGraveyard"');
  const lowered = lowerSentencesWithSpendOnly(
    sentences.map((s, i) => ({
      ...s,
      clauses: s.clauses.map((c) => ({
        ...c,
        // The sentences of an offer keep their "you may": `lowerSentences` reads it, and refuses a "you
        // may" inside what a payment buys.
        // `castCard` keeps its "you may": its lowering reads it (a cast that is not the player's choice is not run). So do the two instructions of D-394.
        optional:
          ownMay(s, i) || (permission(s) && !asksItself(c) && !conditionalAttach(s))
            ? false
            : c.optional,
      })),
    })),
    ctx,
  );
  ctx.graveyardSource = false;
  ctx.exileSource = false;
  ctx.graveyardIt = false;
  if (!lowered.ok) return lowered;
  let effects: readonly Effect[] = lowered.value;
  if (mayFirst) {
    const [head, ...tail] = effects;
    if (head?.kind !== 'addCounters') return failure(ability);
    effects = [{ kind: 'may', effect: head }, ...tail];
  }
  const [only] = effects;
  const effect: Effect =
    effects.length === 1 && only !== undefined ? only : { kind: 'sequence', effects: [...effects] };
  // CR 106.6, 702.143a (Niko Defies Destiny): mana that only foretell and spells with foretell can spend is a feature of its own.
  if (JSON.stringify(effect).includes('"spendOnly":{"foretell":true}')) {
    const blockedForetell = missingFeatures(['ability:manaSpendOnlyForetell']);
    if (blockedForetell.length > 0) return failure(ability, blockedForetell);
  }
  // CR 113.6b: an ability that says it works while its card is in the graveyard ("At the beginning of your upkeep, if ~ is in your graveyard, ...") functions only there,
  // whatever its body does. Read for a step trigger, which is about no object; the condition alone or one of several that must all hold.
  if (
    interveningIf !== undefined &&
    triggers.every((t) => t.kind === 'upkeep' || t.kind === 'step' || t.kind === 'endStep') &&
    (interveningIf.kind === 'and' ? interveningIf.terms : [interveningIf]).some(
      (term) => term.kind === 'thisInYourGraveyard',
    )
  ) {
    ctx.usedGraveyardSource = true;
  }
  // D-271 (CR 113.6b, 113.6m): "if ~ is in your graveyard" belongs to an ability that works from the graveyard, which a trigger says by what it does to its
  // own card ("return ~ from your graveyard to the battlefield") or by being a step trigger (above); any other trigger that only has the condition is not read.
  if (
    JSON.stringify(interveningIf ?? null).includes('"thisInYourGraveyard"') &&
    !ctx.usedGraveyardSource
  ) {
    return failure(ability);
  }
  // CR 702.62b, 113.6b (Nihilith): "if this card is suspended" belongs to an ability that works from exile; the trigger is about other cards (a card put into a graveyard).
  const suspended = JSON.stringify(interveningIf ?? null).includes('"thisSuspended"');
  // CR 113.6b, 603.4 (Cosima): "if ~ is exiled" is the same for a card in exile that watches other things: the trigger is about other permanents or players, never about the card itself.
  const exiled = JSON.stringify(interveningIf ?? null).includes('"thisExiled"');
  const fromExile = suspended || exiled;
  if (fromExile) {
    const blockedExile = missingFeatures(['ability:functionsInExile']);
    if (blockedExile.length > 0) return failure(ability, blockedExile);
    if (ctx.usedGraveyardSource) return failure(ability);
    if (
      suspended &&
      !triggers.every(
        (t) => t.kind === 'putIntoGraveyard' || (t.kind === 'castSpell' && t.self !== true),
      )
    ) {
      return failure(ability);
    }
    if (
      exiled &&
      (suspended ||
        triggers.some(
          (t) =>
            t.kind === 'step' ||
            ('what' in t &&
              typeof t.what === 'object' &&
              t.what !== null &&
              'kind' in t.what &&
              (t.what.kind === 'this' || t.what.kind === 'attached')) ||
            (t.kind === 'castSpell' && t.self === true),
        ))
    ) {
      return failure(ability);
    }
  }
  // Boneyard Scourge (CR 113.6b): "... while this card is in your graveyard" says so itself, besides what the body does to the card.
  if (ability.trigger.whileInGraveyard === true) ctx.usedGraveyardSource = true;
  if (ctx.usedGraveyardSource) {
    const blockedGraveyard = missingFeatures(['ability:functionsInGraveyard']);
    if (blockedGraveyard.length > 0) return failure(ability, blockedGraveyard);
    // A trigger of a card in its graveyard is about other things (CR 113.6b): "When ~ enters" would be about a card that is not on the battlefield.
    if (triggers.some((t) => 'what' in t && 'kind' in t.what)) return failure(ability);
  }
  // "none of those creatures attacked you" is about the attackers of the declaration that triggered the ability (stage P33, D-150, CR 508.1b).
  if (
    JSON.stringify([effect, interveningIf ?? null]).includes('"attackersAttackedYou"') &&
    !triggers.every((t) => t.kind === 'attackBatch')
  ) {
    return failure(ability);
  }
  // D-643 (CR 508.1b): "if two or more of those creatures are attacking you and/or planeswalkers you control" is about the attackers of the declaration that triggered the ability.
  if (
    JSON.stringify(interveningIf ?? null).includes('"attackersAtYouAtLeast"') &&
    // Whom the attackers attacked is said of another player's attack: the controller's own creatures never attack the controller.
    !triggers.every((t) => t.kind === 'attackBatch' && t.who !== 'you')
  ) {
    return failure(ability);
  }
  // D-654 (CR 603.10a): "for each Aura you controlled that was attached to it" is about the permanent that left the battlefield, which only a `dies` or `leavesBattlefield` trigger has.
  if (
    JSON.stringify(effect).includes('"aurasAttachedToTriggerSubject"') &&
    !triggers.every((t) => t.kind === 'dies' || t.kind === 'leavesBattlefield')
  ) {
    return failure(ability);
  }
  // D-653 (CR 508.6): "if that opponent has more life than another of your opponents" is about the player a "whenever a player attacks one of your opponents" trigger is about.
  if (
    JSON.stringify(interveningIf ?? null).includes('"attackedHasMoreLifeThanOtherOpponent"') &&
    !triggers.every((t) => t.kind === 'playerAttacksOpponent')
  ) {
    return failure(ability);
  }
  // The Spear of Bashenga, M'Baku (CR 725.1, 508.1b): "attacks the monarch" and "if that player is the monarch" are about the player an attack at a player was declared at.
  if (
    JSON.stringify([interveningIf ?? null, triggerCondition ?? null]).includes(
      '"attackedPlayerHasDesignation"',
    ) &&
    !triggers.every((t) => t.kind === 'attacks' && (t.at === 'opponent' || t.at === 'player'))
  ) {
    return failure(ability);
  }
  // Norn's Decree (CR 508.1b, 603.4): "if one or more players being attacked are poisoned" is about the players the declaration of an `attackBatch` trigger attacked.
  if (
    JSON.stringify(interveningIf ?? null).includes('"attackedPlayerPoisoned"') &&
    !triggers.every((t) => t.kind === 'attackBatch')
  ) {
    return failure(ability);
  }
  // Exterminator Magmarch (CR 603.4, 707.10e): "another opponent" is another than the one who controls what the spell targets, so the spell is one the controller cast that targets only a
  // permanent an opponent controls.
  if (
    JSON.stringify([effect, interveningIf ?? null]).includes('"exceptTargetController"') &&
    !triggers.every(
      (t) =>
        t.kind === 'castSpell' &&
        t.by === 'you' &&
        t.filter?.targetsOnly?.controller === 'opponent',
    )
  ) {
    return failure(ability);
  }
  // CR 113.6b (Eminence): "if ~ is in the command zone or on the battlefield" makes an ability that also works from the command zone; its trigger is about other things.
  const eminence = JSON.stringify(interveningIf ?? null).includes('"thisInCommandOrBattlefield"');
  if (eminence) {
    const blockedEminence = missingFeatures(['ability:alsoFunctionsInCommandZone']);
    if (blockedEminence.length > 0) return failure(ability, blockedEminence);
    const self = triggers.some(
      (t) =>
        'what' in t &&
        typeof t.what === 'object' &&
        t.what !== null &&
        'kind' in t.what &&
        (t.what.kind === 'this' || t.what.kind === 'attached'),
    );
    if (self || ctx.usedGraveyardSource || fromExile) return failure(ability);
  }
  // CR 113.6b: "if ~ is in the command zone" makes an ability that works only from the command zone; its trigger is about other things.
  const commandOnly = JSON.stringify(interveningIf ?? null).includes('"thisInCommandZone"');
  if (commandOnly) {
    const blockedCommand = missingFeatures(['ability:functionsInCommandZone']);
    if (blockedCommand.length > 0) return failure(ability, blockedCommand);
    if (triggers.some((t) => 'what' in t) || ctx.usedGraveyardSource || fromExile) {
      return failure(ability);
    }
  }
  const targets = ctx.targets.length > 0 ? { targets: [...ctx.targets] } : {};
  return {
    ok: true,
    value: triggers.map((trigger) => ({
      kind: 'triggered',
      trigger,
      ...targets,
      effect,
      ...(optional && !mayFirst ? { optional: true } : {}),
      ...(interveningIf === undefined ? {} : { interveningIf }),
      ...(triggerCondition === undefined ? {} : { triggerCondition }),
      ...(once ? { oncePerTurn: true as const } : {}),
      // "A or B ... This ability triggers only once each turn": the abilities of the events are the one ability, with one limit.
      ...(once && triggers.length > 1 ? { sharedOnce: true as const } : {}),
      ...(doOnce ? { doOnlyOnceEachTurn: true as const } : {}),
      ...(ctx.usedGraveyardSource ? { functionsIn: 'graveyard' as const } : {}),
      ...(fromExile ? { functionsIn: 'exile' as const } : {}),
      ...(eminence ? { alsoFunctionsInCommandZone: true as const } : {}),
      ...(commandOnly ? { functionsIn: 'command' as const } : {}),
    })),
    rule: ability.trigger.rule,
  };
}

/**
 * The body of a triggered mana ability (stage P31, D-140, CR 605.1b, 106.12): "add an additional {C}", one instruction of fixed mana,
 * with no target, condition, "you may" or other event. Anything else is refused, never run through the stack.
 */
function lowerTappedForMana(
  ability: Triggered,
  triggers: readonly Trigger[],
  interveningIf: Condition | undefined,
): LowerResult<readonly Ability[]> {
  const [sentence, ...more] = ability.body.sentences;
  const [clause, ...others] = sentence?.clauses ?? [];
  const spec = clause?.args.mana;
  if (
    triggers.length !== 1 ||
    interveningIf !== undefined ||
    ability.modal !== undefined ||
    sentence === undefined ||
    more.length > 0 ||
    others.length > 0 ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    clause === undefined ||
    clause.verb !== 'addMana' ||
    clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    clause.args.additional === undefined ||
    spec?.kind !== 'manaSpec' ||
    (spec.what.kind !== 'symbols' &&
      spec.what.kind !== 'anyColor' &&
      spec.what.kind !== 'anyCombination' &&
      spec.what.kind !== 'chosenColor' &&
      spec.what.kind !== 'producedType')
  ) {
    return failure(ability);
  }
  const [trigger] = triggers;
  if (trigger === undefined || trigger.kind !== 'tappedForMana') return failure(ability);
  // CR 605.1b, 106.12: "its controller adds" is for the controller of the land tapped (`by: 'tapper'`), and "add" for the controller of the ability (`by: 'you'`).
  if ((clause.args.controller !== undefined) !== (trigger.by === 'tapper')) return failure(ability);
  // CR 106.1b, 605.3b: one mana of any color is chosen as the mana ability that triggered this one is activated.
  if (spec.what.kind === 'anyColor' && spec.what.count !== undefined) {
    return failure(ability);
  }
  // CR 106.1b, 607.2d (Utopia Sprawl): one mana of the chosen color, for the controller of the land tapped; no count, no second color.
  if (
    spec.what.kind === 'chosenColor' &&
    (spec.what.count !== undefined ||
      spec.what.or !== undefined ||
      (trigger.by !== 'tapper' && trigger.chosenColor !== true))
  ) {
    return failure(ability);
  }
  // CR 106.12a, 605.4a: "one mana of any type that land produced" is for the controller of the ability, and the permanent it names is the kind the trigger names.
  if (spec.what.kind === 'producedType') {
    const named = spec.what.noun;
    const tappedTypes: readonly string[] = trigger.what.types ?? [];
    if (
      (trigger.by !== 'you' && trigger.what.sameNameAsLinkedExile !== true) ||
      trigger.mana !== undefined ||
      (named !== 'permanent' && !tappedTypes.includes(named))
    ) {
      return failure(ability);
    }
  }
  // CR 106.1b, 605.3b (Dawn's Reflection): each mana of "two mana in any combination of colors" is a color named as the mana ability that triggered this one is activated; no restriction.
  if (
    spec.what.kind === 'anyCombination' &&
    (spec.what.distinct !== undefined || spec.what.colors !== undefined)
  ) {
    return failure(ability);
  }
  const blocked = missingFeatures([
    'ability:triggered',
    'trigger:tappedForMana',
    'effect:addMana',
    ...(spec.what.kind === 'anyCombination' ? (['manaProduction:anyCombination'] as const) : []),
    ...(spec.what.kind === 'producedType' ? (['manaProduction:producedType'] as const) : []),
    ...(spec.what.kind === 'chosenColor' ? (['manaProduction:chosenColor'] as const) : []),
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  const mana: ManaProduction =
    spec.what.kind === 'anyColor'
      ? { kind: 'anyColor' }
      : spec.what.kind === 'anyCombination'
        ? { kind: 'anyCombination', count: spec.what.count }
        : spec.what.kind === 'producedType'
          ? { kind: 'producedType' }
          : spec.what.kind === 'chosenColor'
            ? { kind: 'chosenColor' }
            : { kind: 'fixed', mana: spec.what.symbols as ('W' | 'U' | 'B' | 'R' | 'G' | 'C')[] };
  return {
    ok: true,
    value: [{ kind: 'triggered', trigger, effect: { kind: 'addMana', mana } }],
    rule: ability.trigger.rule,
  };
}

/**
 * "Whenever a player taps a land for mana, [if ~ is tapped,] that player adds one mana of any type that land produced. Then that land deals 1 damage to that player." (Barbflare
 * Gremlin; CR 605.1b, 605.4a, 106.12a, 603.4): a triggered mana ability about whoever taps the land (`tappedForMana` by the `tapper`), whose effect is the mana and the damage, with the
 * "if" only about the permanent itself (the engine reads it when the mana ability is activated). Null when the body is not that one instruction (the ordinary lowering takes the ability).
 */
function lowerTapperAddsMana(
  ability: Triggered,
  triggers: readonly Trigger[],
  interveningIf: Condition | undefined,
): LowerResult<readonly Ability[]> | null {
  const [sentence, ...more] = ability.body.sentences;
  const [clause, ...others] = sentence?.clauses ?? [];
  // Mana Flare (CR 106.12a, 605.1b, 605.4a): "Whenever a player taps a land for mana, that player adds one mana of any type that land produced.": the mana alone, for the player who tapped.
  const spec = clause?.args.mana;
  if (
    clause?.verb === 'addMana' &&
    clause.args.controller !== undefined &&
    spec?.kind === 'manaSpec' &&
    spec.what.kind === 'producedType'
  ) {
    const [tapsTrigger] = triggers;
    if (
      triggers.length !== 1 ||
      tapsTrigger?.kind !== 'tapsForMana' ||
      tapsTrigger.who !== 'any' ||
      spec.what.noun !== 'land' ||
      !(tapsTrigger.what.types ?? []).includes('land') ||
      interveningIf !== undefined ||
      more.length > 0 ||
      others.length > 0 ||
      ability.modal !== undefined ||
      clause.optional ||
      clause.condition !== undefined ||
      clause.duration !== undefined ||
      sentence === undefined ||
      sentence.condition !== undefined ||
      sentence.where !== undefined
    ) {
      return failure(ability);
    }
    const missing = missingFeatures([
      'ability:triggered',
      'trigger:tappedForMana',
      'effect:addMana',
      'manaProduction:producedType',
    ]);
    if (missing.length > 0) return failure(ability, missing);
    return {
      ok: true,
      value: [
        {
          kind: 'triggered',
          trigger: { kind: 'tappedForMana', what: tapsTrigger.what, by: 'tapper' },
          effect: { kind: 'addMana', mana: { kind: 'producedType' } },
        },
      ],
      rule: ability.trigger.rule,
    };
  }
  if (clause?.verb !== 'tapperAddsProducedTypeThenDamage') return null;
  const amount = clause.args.amount;
  const [trigger] = triggers;
  if (
    triggers.length !== 1 ||
    trigger?.kind !== 'tapsForMana' ||
    trigger.who !== 'any' ||
    more.length > 0 ||
    others.length > 0 ||
    ability.modal !== undefined ||
    clause.optional ||
    clause.condition !== undefined ||
    amount?.kind !== 'number' ||
    (interveningIf !== undefined &&
      !(
        interveningIf.kind === 'thisMatches' &&
        Object.keys(interveningIf.filter).every((k) => k === 'tapped' || k === 'raw')
      )) ||
    sentence === undefined ||
    sentence.where !== undefined
  ) {
    return failure(ability);
  }
  const blocked = missingFeatures([
    'ability:triggered',
    'trigger:tappedForMana',
    'effect:addMana',
    'effect:dealDamage',
    'manaProduction:producedType',
    ...(interveningIf === undefined ? [] : (['trigger:interveningIf'] as const)),
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  return {
    ok: true,
    value: [
      {
        kind: 'triggered',
        trigger: { kind: 'tappedForMana', what: trigger.what, by: 'tapper' },
        ...(interveningIf === undefined ? {} : { interveningIf }),
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'addMana', mana: { kind: 'producedType' } },
            { kind: 'dealDamage', amount: amount.value, to: { kind: 'triggerPlayer' } },
          ],
        },
      },
    ],
    rule: ability.trigger.rule,
  };
}

/** Features the trigger lowerings can name, for the dimension test. */
export const TRIGGER_NEEDS: readonly FeatureRef[] = [
  'ability:triggered',
  'trigger:interveningIf',
  'trigger:triggerCondition',
  'trigger:entersBattlefield',
  'trigger:entersCausesTrigger',
  'trigger:attacksCausesTrigger',
  'trigger:dies',
  'trigger:attacks',
  'trigger:alone',
  'trigger:blocksCreature',
  'trigger:blockedFilter',
  'trigger:attacksAt',
  'trigger:dealtDamage',
  'trigger:dealtDamageNoncombat',
  'trigger:dealtDamageExcess',
  'trigger:dealtDamageFirstTime',
  'trigger:dealtDamageBySource',
  'trigger:discardedFirstTime',
  'trigger:tokenCreatedFirstTime',
  'trigger:becomesTapped',
  'trigger:becomesUntapped',
  'trigger:becomesMonstrous',
  'trigger:becomesRenowned',
  'trigger:becomesCrewed',
  'trigger:transforms',
  'trigger:mutates',
  'trigger:turnedFaceUp',
  'trigger:fights',
  'trigger:finalChapterResolves',
  'trigger:explores',
  'trigger:connives',
  'trigger:evolves',
  'trigger:blocks',
  'trigger:becomesBlocked',
  'trigger:becomesUnblocked',
  'trigger:landfall',
  'trigger:upkeep',
  'trigger:endStep',
  'trigger:permanentSacrificed',
  'trigger:castSpell',
  'trigger:becomesTarget',
  'trigger:becomesTargetActivated',
  'trigger:becomesTargetOrYou',
  'trigger:chapter',
  'ability:manaSpendOnlyForetell',
  'trigger:step',
  'trigger:drawn',
  'trigger:dealsCombatDamage',
  'trigger:dealsDamage',
  'trigger:leavesBattlefield',
  'trigger:entersUntapped',
  'trigger:leavesToAnyOf',
  'trigger:leavesWithoutDying',
  'trigger:combatDamageBatch',
  'trigger:damageBatch',
  'trigger:diesBatch',
  'trigger:leavesBatch',
  'trigger:becomesAttached',
  'trigger:becomesUnattached',
  'trigger:discarded',
  'trigger:exerted',
  'trigger:playsCard',
  'trigger:doorUnlocked',
  'trigger:roomFullyUnlocked',
  'trigger:exploits',
  'trigger:creatureExploits',
  'trigger:gainsControlOfThis',
  'trigger:losesControlOfThis',
  'static:exertOnAttack',
  'trigger:tappedForMana',
  'trigger:tapsForMana',
  'trigger:state',
  'trigger:lifeGained',
  'trigger:lifeLost',
  'trigger:noncombatDamageDealt',
  'trigger:sourceDealsDamage',
  'trigger:dealtDamageToPlayer',
  'trigger:damageToPlayerPrevented',
  'trigger:countersAdded',
  'trigger:countersPut',
  'trigger:countersRemoved',
  'trigger:attackBatch',
  'trigger:unblockedAttackBatch',
  'trigger:playerAttacksOpponent',
  'trigger:choosesTargets',
  'trigger:countersSpell',
  'trigger:entersBatch',
  'trigger:leftGraveyard',
  'trigger:exiledFromLibraryOrGraveyard',
  'trigger:commanderToCommandZone',
  'trigger:exiledBatch',
  'trigger:phasedOutBatch',
  'trigger:putIntoGraveyard',
  'trigger:castNth',
  'trigger:castFirstOfKind',
  'trigger:crimeCommitted',
  'trigger:proliferates',
  'trigger:givesGift',
  'trigger:tokenCreated',
  'trigger:activatesAbility',
  'trigger:activatesAbilityOfSource',
  'trigger:tappedBy',
  'trigger:tapBatch',
  'trigger:lifeLostBatch',
  'trigger:countersAddedBatch',
  'trigger:lifeLostDuringTheirTurn',
  'trigger:notAsAttacker',
  'trigger:entersBattlefieldFromGraveyard',
  'trigger:entersBattlefieldFromYourGraveyard',
  'trigger:scries',
  'trigger:ownShuffle',
  'trigger:surveils',
  'trigger:surveilsFirstEachTurn',
  'trigger:removesCounterWhileExiled',
  'trigger:rollsHighest',
  'trigger:rollsAtLeast',
  'trigger:rollsDice',
  'trigger:winsCoinFlip',
  'trigger:winsClash',
  'trigger:revealsDrawn',
  'trigger:becomesMonarch',
  'trigger:losesGame',
  'trigger:votingFinished',
  'ability:oncePerTurn',
  'ability:doOnlyOnceEachTurn',
  'condition:duringStep',
  'condition:chosenOption',
  'selector:attached',
  'layout:saga',
];

/** "An opponent who controls an artifact named ~ draws a card (gains life) during their turn" (Wedding Ring): the name is the card's own. */
function namedSelfActorTrigger(
  t: IrTrigger,
  kind: 'drawn' | 'lifeGained',
  ctx: LowerContext,
): LowerResult<Trigger> {
  if (ctx.cardName === '') return failure(t);
  return {
    ok: true,
    value: {
      kind,
      who: 'opponent',
      duringTheirTurn: true,
      actorControls: { types: ['artifact'], named: ctx.cardName },
    },
    rule: t.rule,
  };
}
