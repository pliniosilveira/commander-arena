/**
 * The sentences of a body (a spell's text or a triggered ability's effect) to engine effects, in
 * text order (CR 608.2c). A plain sentence lowers its clauses. "If ~ was kicked, ..." lowers to a
 * `conditional` effect, which the engine evaluates as that instruction runs. "If ~ was kicked, ...
 * instead." replaces the sentence before it, so the two become one `conditional` whose else branch
 * is the earlier sentence (CR 614.1a: "instead" replaces an event); the earlier sentence is
 * replaced as a whole, so it must be one instruction, and what is dropped when the condition holds
 * must be everything it said.
 */

import type {
  Amount,
  CardType,
  Condition,
  Cost,
  Effect,
  ObjectSelector,
  PlayerSelector,
} from '@commander-arena/engine';
import { ATTACKERS_REF } from '../ir/bind';
import {
  type IrAmount,
  type IrArg,
  type IrClause,
  type IrNoun,
  type IrSentence,
  isIrAmount,
} from '../ir/types';
import { CREATURE_TYPES } from '../rules/noun/creature-types';
import { isCostSacrificeCount, lowerAmount, lowerPtTerm } from './amounts';
import { withoutZone } from './attachments';
import { lowerAuraPerToken } from './aura-per-token';
import { lowerChooseColorMana } from './chosen-color-mana';
import { amountArg, arg, type Effects, failure, operand } from './clauses';
import { lowerCondition } from './conditions';
import { DELAYED_RETURN } from './continuous';
import { lowerCost } from './costs';
import { lowerDestroyAtEndOfCombat } from './destroy-at-end-of-combat';
import { lowerClause } from './effects';
import { lowerEnchantOnlyRider } from './enchant-only-rider';
import { lowerEntersWithCountersIfX } from './enters-with-x-counters';
import { noteExiledOwnGraveyards } from './exile-own-graveyards';
import { type FeatureRef, missingFeatures } from './features';
import { lowerMayPlayRider } from './flint-riders';
import { affectedObjects } from './groups';
import { linkImprintExiles } from './maestros-g3';
import {
  lowerTargetCreatureDies,
  lowerThatCreatureAttacksMonarch,
  lowerThatCreatureDies,
} from './monarch-delayed';
import { lowerFilter, playerSelectorOf } from './nouns';
import { lowerThoseRestriction } from './riders-b';
import type { LowerContext, LowerFailure, LowerResult } from './types';

/**
 * What a conditional sentence needs from the engine (the condition names its own features), and the
 * "unless a player pays" sentence (stage P18, D-111): the engine's `unlessPays` with a mana cost.
 */
/** The target slot `id` of the ability may take two or more objects ("up to two target creatures"). */
function pluralTarget(ctx: LowerContext, id: string): boolean {
  const max = ctx.targets.find((t) => t.id === id)?.max;
  return typeof max === 'number' && max >= 2;
}

export const SENTENCE_NEEDS: readonly FeatureRef[] = [
  'effect:conditional',
  'effect:unlessPays',
  'cost:mana',
  // D-135: "you may ... If you do", "When you do".
  'effect:may',
  'effect:reflexive',
];

/**
 * In a reflexive ability of a trigger about ~ itself, "it deals 2 damage" is the damage of the ability's own source (stage P34, D-152): the engine's
 * `triggerSubject` names the object of the trigger's event, which a reflexive ability does not have (`validateCard`), and the source it has already is
 * that object. Only a damage effect that names `triggerSubject` as its source, in the effects a reflexive ability can hold.
 */
function ownSource(effect: Effect, ctx: LowerContext): Effect {
  if (!ctx.itIsSelf) return effect;
  switch (effect.kind) {
    case 'dealDamage': {
      if (effect.from?.kind !== 'triggerSubject') return effect;
      const { from, ...rest } = effect;
      void from;
      return rest;
    }
    case 'sequence':
      return { ...effect, effects: effect.effects.map((e) => ownSource(e, ctx)) };
    default:
      return effect;
  }
}

/** One effect for a list: a single one stays bare, several are a sequence. */
function oneEffect(effects: readonly Effect[]): Effect {
  const [only] = effects;
  return effects.length === 1 && only !== undefined
    ? only
    : { kind: 'sequence', effects: [...effects] };
}

/**
 * Remembers the targets an effect sends out of the battlefield, so a later "it" is not read as the
 * permanent it was: a destroyed, exiled, sacrificed or returned target is a new object (CR 400.7).
 */
function noteRemoved(effects: readonly Effect[], ctx: LowerContext): void {
  for (const effect of effects) {
    const objects =
      effect.kind === 'destroy' || effect.kind === 'exile' || effect.kind === 'counter'
        ? effect.objects
        : effect.kind === 'sacrifice' || effect.kind === 'moveToZone'
          ? effect.objects
          : undefined;
    if (objects?.kind === 'target') ctx.removed.add(objects.id);
  }
}

/**
 * What "it" means after a move (stage P30, D-135): once a target was returned to the battlefield it is a new object (CR 400.7), which
 * the engine names `moved` for the instructions that follow ("Return target creature card from your graveyard to the battlefield. If
 * it's an Angel, put two +1/+1 counters on it."). Any other move, destroy or exile of the text replaces what `moved` is.
 */
function noteMoved(effects: readonly Effect[], ctx: LowerContext): void {
  for (const effect of effects) {
    // Praetor's Grasp, Hoarding Broodlord (CR 406.3): a card a search exiled face down is one the searcher may look at, and "you may play that card" names it.
    if (
      effect.kind === 'search' &&
      effect.destinations.length === 1 &&
      effect.destinations[0]?.unrevealed === true &&
      effect.max === 1
    ) {
      ctx.exiled = 'cards';
      ctx.exiledFaceDown = true;
      ctx.exiledLookedAt = true;
    }
    if (effect.kind !== 'moveToZone' && effect.kind !== 'destroy' && effect.kind !== 'exile') {
      continue;
    }
    // Issue 103: the commander "put onto the battlefield" from the command zone is what "it" of the next sentences is (the lowering of that clause set `ctx.searched`).
    const fromCommandZone =
      effect.kind === 'moveToZone' &&
      effect.objects.kind === 'choose' &&
      (effect.objects.filter.zone === 'command' ||
        // "You may put a creature card from your hand onto the battlefield. That creature gains haste": the card put is what "that creature" names (`lower.put-from-zone`).
        (effect.to === 'battlefield' &&
          (effect.objects.filter.zone === 'hand' || effect.objects.filter.zone === 'graveyard')));
    if (!fromCommandZone) ctx.searched = null;
    // Splash Portal (CR 400.7, 400.7j): the return of `moved` right after the exile of a target is a flicker of that target, the object the return put onto the battlefield.
    const flickeredRef =
      effect.kind === 'moveToZone' &&
      effect.to === 'battlefield' &&
      effect.objects.kind === 'moved' &&
      ctx.exiledRef !== null &&
      ctx.exiledRef !== 'self'
        ? ctx.exiledRef
        : null;
    ctx.flickered = flickeredRef !== null;
    ctx.selfMoved = effect.objects.kind === 'this';
    ctx.exiledThisCard = effect.kind === 'exile' && effect.objects.kind === 'thisCard';
    // Lorehold group 1: "that card" of "you may play that card this turn" after "exile that card from your graveyard": the card the exile moved.
    if (effect.kind === 'exile') ctx.exiled = 'cards';
    ctx.exiledRef =
      effect.kind === 'exile' && effect.objects.kind === 'target'
        ? effect.objects.id
        : // CR 400.7j (Frenetic Sliver): "Exile ~. Return it ...": the permanent with the ability is what "it" names after it was exiled.
          effect.kind === 'exile' && effect.objects.kind === 'this'
          ? 'self'
          : null;
    // Lae'zel's Acrobatics: "Exile all ...", and the exile of the returned cards, name no target: "those cards" are `moved`.
    // They stay the group through the return of `moved` to the battlefield that "exile them again" follows.
    ctx.exiledAll =
      (effect.kind === 'exile' &&
        (effect.objects.kind === 'each' || effect.objects.kind === 'moved')) ||
      (ctx.exiledAll &&
        effect.kind === 'moveToZone' &&
        effect.objects.kind === 'moved' &&
        effect.to === 'battlefield');
    // `'*'` (issue 159): the instruction put objects onto the battlefield that no target names ("Put all creature cards from all graveyards onto the battlefield"): "they"
    // are `moved`, as no target id can be '*'.
    ctx.movedOnto =
      effect.kind === 'moveToZone' && effect.to === 'battlefield'
        ? effect.objects.kind === 'target'
          ? effect.objects.id
          : (flickeredRef ?? '*')
        : null;
  }
}

/**
 * What "they", "them", "those tokens" and "the token created this way" mean after an instruction that created tokens (D-643, Prismari group 1): the tokens that instruction made,
 * the engine's `moved`, until an instruction that moves, destroys, exiles or sacrifices other objects is lowered. A token made is also remembered (`lastToken`), which
 * "create five of those tokens instead" makes more of.
 */
function noteTokensMade(effects: readonly Effect[], ctx: LowerContext): void {
  const MAKES = [
    'createToken',
    'createCopies',
    'populate',
    'copyOneOfTriggerCards',
    'copyEachOfTriggerCards',
  ];
  if (effects.some((e) => MAKES.includes(e.kind))) {
    ctx.tokensMade = true;
    const [only, gain, ...rest] = effects;
    // D-646: a token of any kind (the copy of "create five of those tokens instead", the 1/1 Elemental of "create three of those tokens instead"); one token instruction with a life
    // gain after it counts too ("Create three tapped 2/2 black Zombie creature tokens and you gain 3 life. If ..., instead create X of those tokens and you gain X life.").
    ctx.lastToken =
      only?.kind === 'createToken' &&
      (effects.length === 1 || (gain?.kind === 'gainLife' && rest.length === 0))
        ? only
        : null;
    return;
  }
  const MOVES = ['moveToZone', 'destroy', 'exile', 'sacrifice'];
  if (effects.some((e) => MOVES.includes(e.kind))) {
    ctx.tokensMade = false;
    ctx.lastToken = null;
  }
}

/**
 * What "those creatures" means after "For each creature your opponents control, create a 4/4 ... token." (stage P32, D-147, CR 608.2c): the
 * creatures counted by the token's count, until any other instruction is lowered.
 */
function noteCreated(effects: readonly Effect[], ctx: LowerContext): void {
  const [only, ...more] = effects;
  ctx.createdPer =
    only?.kind === 'createToken' &&
    more.length === 0 &&
    typeof only.count === 'object' &&
    only.count.kind === 'countOf'
      ? only.count.filter
      : null;
}

/**
 * "~ gets +X/+0 until end of turn and deals X damage to ..." (stage P31, D-140): an instruction with no subject of its own
 * (`elliptical`) has the subject of the instruction before it in the same sentence, which must be `~` (the default source of the
 * damage); after anything else, or first in its sentence, it is not lowered.
 */
function ellipsisIsSelf(clauses: readonly IrClause[], i: number): boolean {
  const before = clauses[i - 1];
  const objects = before?.args.objects;
  return (
    before?.connector === 'and' &&
    objects?.kind === 'noun' &&
    (objects.det === 'self' || objects.ref === 'self')
  );
}

/**
 * "~ deals 4 damage to any target and 3 damage to each of up to two other targets" (stage P34, D-152): the second damage has no subject; its
 * source is that of the damage before it in the same sentence, which must be the ability's own (a damage that names no source).
 */
function sameSourceHolds(clauses: readonly IrClause[], i: number): boolean {
  const before = clauses[i - 1];
  const source = before?.args.source;
  // "~ deals ..." names none, "it deals ..." names `~` itself.
  const own = source === undefined || (source.kind === 'noun' && source.ref === 'self');
  return before?.connector === 'and' && before.verb === 'dealDamage' && own;
}

/**
 * What "that token" means after "Create a 1/1 colorless Thopter artifact creature token with flying." (stage P48, D-205, CR 111.2, 400.7j): the one token
 * a `createToken` instruction made, the engine's `moved`, until an instruction that moves or makes other objects is lowered.
 */
function noteMadeToken(clause: IrClause, effects: readonly Effect[], ctx: LowerContext): void {
  const token = clause.args.token;
  if (clause.verb === 'createToken' && token?.kind === 'token' && effects.length === 1) {
    ctx.madeToken = token.ref ?? null;
    return;
  }
  const MOVES = ['moveToZone', 'destroy', 'exile', 'sacrifice', 'createToken'];
  if (effects.some((e) => MOVES.includes(e.kind))) ctx.madeToken = null;
}

/** The instructions that change what the engine's `moved` names (CR 400.7j): after one of them "those creatures" of a group control change is no longer the group it took. */
const GROUP_BREAKERS: readonly string[] = [
  'moveToZone',
  'destroy',
  'exile',
  'sacrifice',
  'createToken',
  'createCopies',
  'populate',
  'search',
  'gainControl',
];

/** The `addCounters` of the effect, under any condition on it, marked as put with the counters of the instruction before. */
function putTogether(effect: Effect): Effect {
  if (effect.kind === 'conditional') return { ...effect, effect: putTogether(effect.effect) };
  return effect.kind === 'addCounters' ? { ...effect, together: true } : effect;
}

/** The objects "they" names after an instruction: a group, or targets of which there may be two or more (a single target is "it"). */
function namedAgain(
  effect: Effect,
  before: ObjectSelector | null,
  ctx: LowerContext,
): ObjectSelector | null {
  if (effect.kind === 'gainControl' && effect.objects.kind === 'target') return effect.objects;
  if (effect.kind === 'grantKeyword' && effect.objects === before) return before;
  const objects = affectedObjects(effect);
  if (objects?.kind === 'target' && !pluralTarget(ctx, objects.id)) return null;
  return objects;
}

function lowerClauses(clauses: readonly IrClause[], ctx: LowerContext): LowerResult<Effects> {
  const effects: Effect[] = [];
  for (const [i, clause] of clauses.entries()) {
    if (clause.args.elliptical !== undefined && !ellipsisIsSelf(clauses, i)) {
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    }
    if (clause.args.sameSource !== undefined && !sameSourceHolds(clauses, i)) {
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    }
    // CR 608.2c (Grime Gorger): "for each card exiled this way" counts the cards the instruction before it exiled; after anything else it names nothing (the amount of a cost reduction
    // is read by the static ability's own lowering), so the clause is refused.
    if (
      Object.values(clause.args).some((a) => a.kind === 'exiledAsCost') &&
      !(
        ctx.lastEffectKind === 'exile' ||
        (ctx.lastEffectKind === 'moveToZone' && ctx.lastMovedToExile)
      )
    ) {
      return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    }
    const unmarked = lowerClause(clause, ctx);
    if (!unmarked.ok) return unmarked;
    // CR 608.2c, 603.2c: the clauses one rule read from one list of counters share its span, and put them at the same time ("two +1/+1 counters and a flying counter on it").
    const previous = clauses[i - 1];
    const lowered =
      previous !== undefined &&
      previous.span === clause.span &&
      previous.verb === 'addCounters' &&
      clause.verb === 'addCounters'
        ? { ...unmarked, value: unmarked.value.map(putTogether) }
        : unmarked;
    // CR 608.2d (Stinging Study): the commander mana value is chosen once, before the first effect that reads it.
    if (ctx.commanderValueZones !== null && !ctx.commanderValueAsked) {
      effects.push({ kind: 'chooseCommanderValue', zones: ctx.commanderValueZones });
      ctx.commanderValueAsked = true;
    }
    effects.push(
      ...(ctx.noEffectOnLoss
        ? lowered.value.map(
            (e): Effect => ({ kind: 'conditional', condition: { kind: 'coinFlipWon' }, effect: e }),
          )
        : lowered.value),
    );
    ctx.lowered += 1;
    // CR 608.2c (Marauding Raptor): the one object a `dealDamage` of this clause dealt damage to, which "is dealt damage this way" of a later sentence asks about.
    const damaged = lowered.value.length === 1 ? lowered.value[0] : undefined;
    ctx.damagedRef =
      damaged?.kind === 'dealDamage' &&
      (damaged.to.kind === 'target' ||
        damaged.to.kind === 'triggerSubject' ||
        damaged.to.kind === 'this')
        ? damaged.to
        : null;
    ctx.lastEffectKind = lowered.value[lowered.value.length - 1]?.kind ?? ctx.lastEffectKind;
    for (const e of lowered.value) {
      if (e.kind !== 'discard') continue;
      const oneCard =
        e.player.kind === 'you' && e.count === 1 && e.random !== true && e.unless === undefined;
      ctx.discards = ctx.discards === 'none' && oneCard ? 'oneCard' : 'other';
    }
    {
      const last = lowered.value[lowered.value.length - 1];
      if (last !== undefined) {
        ctx.lastWasDrawOffer = last.kind === 'playersMay' && last.effect.kind === 'draw';
      }
    }
    // CR 701.21a, 608.2c (Danse Macabre): "the creature you sacrificed this way" names what the last clause that sacrificed sacrificed, until another clause destroys, exiles or moves something.
    // Issue 77 (The Promise of Kahless): "You may sacrifice a Klingon or Warrior. If you do, ...": an offered sacrifice counts as well.
    if (
      lowered.value.some(
        (e) => e.kind === 'sacrifice' || (e.kind === 'may' && e.effect.kind === 'sacrifice'),
      )
    )
      ctx.sacrificedEarlier = true;
    else if (
      lowered.value.some(
        (e) => e.kind === 'destroy' || e.kind === 'exile' || e.kind === 'moveToZone',
      )
    ) {
      ctx.sacrificedEarlier = false;
    }
    // CR 608.2c: "Put a +1/+1 counter on each legendary creature you control. They gain ...": "they" is that group, only right after the counters.
    const lastLowered = lowered.value[lowered.value.length - 1];
    // Dihada (CR 608.2c): "for each card put into your graveyard this way" after a reveal whose rest went into the graveyard.
    ctx.lastLookRestMoved = lastLowered?.kind === 'lookAtTop' && lastLowered.movedIsRest === true;
    ctx.lastMovedToExile = lastLowered?.kind === 'moveToZone' && lastLowered.to === 'exile';
    // `addCounters` moves nothing, so the cards `moved` names stay those the exile before it exiled.
    ctx.movedAreExiled =
      lastLowered?.kind === 'exileTop' ||
      lastLowered?.kind === 'exile' ||
      (lastLowered?.kind === 'addCounters' && ctx.movedAreExiled);
    ctx.lastExiledEachLibrary =
      lastLowered?.kind === 'exileTop' && lastLowered.from?.kind === 'eachPlayer';
    // CR 608.2c, 611.2c: "they" and "those creatures" name the group or the two or more targets the instruction before changed where they are (`affectedObjects`); a gained
    // control of named targets too (In the Darkness Bind Them). One grant for each keyword of "They gain flying and vigilance" keeps the group.
    ctx.lastCounteredGroup =
      lastLowered === undefined ? null : namedAgain(lastLowered, ctx.lastCounteredGroup, ctx);
    // Call for Aid: "those creatures" after "gain control of all creatures target opponent controls": the permanents the group `gainControl` took (`moved`), until an instruction moves other objects.
    ctx.gainedGroup =
      lastLowered?.kind === 'gainControl' && lastLowered.objects.kind === 'each'
        ? true
        : lowered.value.some((e) => GROUP_BREAKERS.includes(e.kind))
          ? false
          : ctx.gainedGroup;
    // "becomes a 0/0 artifact creature" is `setTypes` and then `setPt` of the same target.
    const became = lowered.value.find((e) => e.kind === 'setTypes');
    ctx.becameTarget =
      became?.objects.kind === 'target' && became.duration === 'permanent'
        ? became.objects.id
        : null;
    // "its owner draws that many cards and each other player loses that much life": "other" is besides the player the instruction before it was said of.
    const lastEffect = lowered.value[lowered.value.length - 1];
    ctx.lastCastRemembered = lastEffect?.kind === 'castFree' && lastEffect.remember === true;
    ctx.lastPlayer =
      lastEffect !== undefined && 'player' in lastEffect && typeof lastEffect.player === 'object'
        ? (lastEffect.player as PlayerSelector)
        : null;
    if (lowered.value.some((e) => e.kind === 'chooseRandomFromGraveyard'))
      ctx.randomYardCard = true;
    if (lowered.value.some((e) => e.kind === 'revealTopCard')) ctx.revealedTopCard = true;
    if (
      lowered.value.some(
        (e) => e.kind === 'surveil' && (e.player === undefined || e.player.kind === 'you'),
      )
    )
      ctx.surveiledOwn = true;
    if (lowered.value.some((e) => e.kind === 'choosePlayer')) ctx.choseAPlayer = true;
    noteRemoved(lowered.value, ctx);
    if (lowered.value.some((e) => e.kind === 'createToken')) ctx.madeAToken = true;
    // CR 701.62a: "that creature" after manifest dread is the manifested one, and stays so through the counters and the turning face up that follow.
    // Cloudform (CR 701.40a): so is the creature a manifest of the top card of one library made.
    ctx.manifestedCreature = lowered.value.some((e) =>
      (e.kind === 'lookAtTop' && e.take.to === 'manifest') || e.kind === 'manifest'
        ? true
        : ctx.manifestedCreature && (e.kind === 'addCounters' || e.kind === 'turnFaceUp'),
    );
    // CR 400.7j: "return it to the battlefield, then create a Role token attached to it": the object that one return made.
    // A mill after the choice makes "those cards" the milled ones (`amount.milled-value-this-way`).
    if (lowered.value.some((e) => e.kind === 'mill')) ctx.chosenCardsSlot = null;
    ctx.returnedToBattlefield =
      lowered.value.length === 1 &&
      lowered.value[0]?.kind === 'moveToZone' &&
      lowered.value[0].to === 'battlefield' &&
      (lowered.value[0].objects.kind === 'triggerCard' ||
        lowered.value[0].objects.kind === 'target');
    noteTokensMade(lowered.value, ctx);
    noteMoved(lowered.value, ctx);
    noteExiledOwnGraveyards(clause, lowered.value, ctx);
    // Issue 104: the card the player chose from their graveyard and exiled is "that card" of the clause after it.
    // Hour of Eternity (CR 608.2c) and Shadow Kin: the cards "Exile X target creature cards from your graveyard" exiled, and the card the player chose from among the cards milled and
    // exiled, are "that card" of the clause after it.
    const sole = lowered.value.length === 1 ? lowered.value[0] : undefined;
    ctx.exiledSpellTarget =
      clause.rule === 'effect.exile-spell' &&
      sole?.kind === 'exile' &&
      sole.objects.kind === 'target'
        ? sole.objects.id
        : null;
    ctx.chosenExiled =
      ((clause.verb === 'exileChosenCard' ||
        (clause.verb === 'exileFromAmongMilled' &&
          clause.args.objects?.kind === 'noun' &&
          !clause.args.objects.plural)) &&
        lowered.value.length === 1 &&
        lowered.value[0]?.kind === 'moveToZone') ||
      // Arcane Artisan: "Target player exiles a card from their hand. ... a token that's a copy of that card": the card the player exiled.
      (clause.verb === 'exileOwnHandCard' && lowered.value[0]?.kind === 'exileOwnHandCard') ||
      (clause.args.objects?.kind === 'noun' &&
        clause.args.objects.rule === 'noun.x-target-graveyard-cards' &&
        clause.verb === 'exile' &&
        lowered.value.length === 1 &&
        lowered.value[0]?.kind === 'exile') ||
      // Gyrus, Waker of Corpses (CR 400.7j, 608.2c): "exile target creature card with lesser power from your graveyard. If you do, create a token that's a copy of that card": the one
      // card of the target that exile put into exile.
      (clause.args.objects?.kind === 'noun' &&
        clause.args.objects.rule === 'noun.target-graveyard-card' &&
        clause.args.objects.det === 'target' &&
        !clause.args.objects.plural &&
        clause.verb === 'exile' &&
        lowered.value.length === 1 &&
        lowered.value[0]?.kind === 'exile' &&
        lowered.value[0].objects.kind === 'target');
    noteCreated(lowered.value, ctx);
    noteMadeToken(clause, lowered.value, ctx);
    // D-411: "them" of a choice from among the cards milled: the clause before it was one mill of the controller's own library.
    ctx.milled =
      lowered.value.length === 1 &&
      lowered.value[0]?.kind === 'mill' &&
      lowered.value[0].player.kind === 'you';
    // Locke, Treasure Hunter: "If a land card was milled this way" after "each player mills a card".
    ctx.milledEach =
      lowered.value.length === 1 &&
      lowered.value[0]?.kind === 'mill' &&
      lowered.value[0].player.kind === 'eachPlayer';
    // Predict: "If a card with the chosen name was milled this way" after "target player mills a card".
    ctx.milledTarget =
      lowered.value.length === 1 &&
      lowered.value[0]?.kind === 'mill' &&
      lowered.value[0].player.kind === 'target';
    // Anowon, the Ruin Thief: "If the player mills at least one creature card this way": the clause before it was one mill by the player the trigger is about.
    ctx.milledTriggerPlayer =
      lowered.value.length === 1 &&
      lowered.value[0]?.kind === 'mill' &&
      lowered.value[0].player.kind === 'triggerPlayer';
    // Issue 159: "Each opponent attacking that player does the same": the clause before it was one `createToken` for the controller.
    const only = lowered.value.length === 1 ? lowered.value[0] : undefined;
    ctx.createdToken = only?.kind === 'createToken' && only.controller === undefined ? only : null;
    ctx.returnedAllFromGraveyard =
      only?.kind === 'moveToZone' &&
      only.to === 'battlefield' &&
      only.objects.kind === 'each' &&
      only.objects.filter.zone === 'graveyard'
        ? only
        : null;
    // Curse of Verbosity, Curse of Vitality: the clause before "does the same" was one plain draw or life gain by the controller.
    ctx.didForYou =
      (only?.kind === 'draw' && only.upTo === undefined && only.reveal === undefined) ||
      only?.kind === 'gainLife'
        ? only.player.kind === 'you'
          ? only
          : null
        : null;
    // Issue 159: "a creature card put into a graveyard this way": the clause before it was a destroy.
    ctx.destroyed = lowered.value.length === 1 && lowered.value[0]?.kind === 'destroy';
    // Death Toll deck (Winter): "put a permanent card from among them onto the battlefield" after the exile of any number of cards with a card type minimum.
    ctx.exiledAnyCardTypes =
      lowered.value.length === 1 &&
      lowered.value[0]?.kind === 'moveToZone' &&
      lowered.value[0].objects.kind === 'choose' &&
      lowered.value[0].objects.minCardTypes !== undefined;
    // D-412: "If you put a Town card into your hand this way": the clause before it moved cards to the hand.
    // Chrome Courier (CR 608.2c): "Put one of them into your hand and the other into your graveyard" is one `lookAtTop` taking exactly one card into the hand; the card taken is the first one
    // `moved` names, which "If you put an artifact card into your hand this way" reads.
    const takesOne =
      only?.kind === 'lookAtTop' &&
      (only.take.to === undefined || only.take.to === 'hand') &&
      only.take.min === 1 &&
      only.take.max === 1 &&
      only.take.all === undefined &&
      only.take.kinds === undefined &&
      only.take.alsoHand === undefined;
    ctx.surveiled =
      only?.kind === 'surveil' && (only.player === undefined || only.player.kind === 'you');
    ctx.movedToHand =
      takesOne ||
      (lowered.value.length === 1 &&
        lowered.value[0]?.kind === 'moveToZone' &&
        lowered.value[0].to === 'hand');
  }
  return { ok: true, value: effects, rule: clauses[0]?.rule ?? 'body.sentence' };
}

/** A sentence's failure, blamed on the first rule it used and pointing at the whole sentence. */
function refuse(sentence: IrSentence): LowerFailure {
  return {
    ok: false,
    needs: [],
    at: sentence.span,
    rule: sentence.clauses[0]?.rule ?? sentence.rule,
  };
}

/**
 * "Draw a card unless that player pays {1}" (stage P18, CR 118.12a): the engine's `unlessPays`. The
 * payer is a player the engine can name ("you", or "that player" of a trigger that names one, see
 * `LowerContext.thatPlayer`); "you may" before the instruction is the node's `optional`, asked after
 * the payment question. The cost is the mana the text names. It follows exactly one clause and no
 * "if ~ was kicked" condition.
 */
function lowerUnless(sentence: IrSentence, ctx: LowerContext): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  const test = clause?.condition?.test;
  if (clause === undefined || test?.kind !== 'unlessPays') return null;
  if (more.length > 0) return refuse(sentence);
  // "If you lose the flip, destroy target creature you control unless you pay {3} and repeat this process." (Crooked Scales, CR 608.2c, 118.12a): the unless of the clause is lowered as
  // alone, and the test of the sentence guards the result. Only the repeating payment, which an activated ability's sentence reads, comes with a test of its own.
  if (sentence.condition !== undefined) {
    if (test.repeat !== true || sentence.instead === true) return refuse(sentence);
    const { condition: _guard, ...unguarded } = sentence;
    void _guard;
    const bare = lowerUnless(unguarded, ctx);
    if (bare === null || !bare.ok) return bare ?? refuse(sentence);
    const guard = lowerCondition(sentence.condition, false, ctx);
    if (!guard.ok) return guard;
    return {
      ok: true,
      value: [{ kind: 'conditional', condition: guard.value, effect: oneEffect(bare.value) }],
      rule: bare.rule,
    };
  }
  const blocked = missingFeatures([
    'effect:unlessPays',
    'cost:mana',
    ...(test.repeat === true ? (['effect:repeatable'] as const) : []),
    // Archfiend of Spite: "unless they sacrifice that many permanents".
    ...(test.cost.some((c) => c.kind === 'sacrifice' && c.thatMany === true)
      ? (['ability:unlessSacrificeAmount'] as const)
      : []),
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const { condition: _unless, ...instruction } = clause;
  void _unless;
  const body = lowerClauses([{ ...instruction, optional: false }], ctx);
  if (!body.ok) return body;
  // Archfiend of Spite (CR 608.2c): "that many permanents" are as many as "that much life": the instruction is the loss of the damage of the trigger, nothing else.
  if (test.cost.some((c) => c.kind === 'sacrifice' && c.thatMany === true)) {
    const [only] = body.value;
    if (
      body.value.length !== 1 ||
      only?.kind !== 'loseLife' ||
      typeof only.amount !== 'object' ||
      only.amount.kind !== 'triggerDamage'
    ) {
      return refuse(sentence);
    }
  }
  // Enchanter's Bane (CR 109.4, 118.12a): "... deals damage ... to its controller unless that player sacrifices it": "that player" is the player the instruction was said of.
  const said = body.value.length === 1 ? body.value[0] : undefined;
  if (said?.kind === 'dealDamage' && said.to.kind === 'controllerOf') ctx.lastPlayer = said.to;
  // "Each player loses 4 life unless they sacrifice a nontoken creature of their choice." (Bellowing Mauler, CR 101.4, 118.12a, 608.2d): "they" are the players the instruction was said of;
  // each in turn order does the whole thing as themselves (the engine's `forEachPlayer` that runs as each: the payer and the one who loses the life are "you").
  const group = unlessGroup(test, body.value);
  const player =
    group === null ? playerSelectorOf(test.who, ctx) : { ok: true as const, value: YOU };
  if (!player.ok) return player;
  const cost: Cost[] = [];
  for (const item of test.cost) {
    // Enchanter's Bane (CR 701.21a): "unless that player sacrifices it" is the sacrifice of the one target of the ability.
    if (item.kind === 'sacrifice' && item.what.det === 'anaphor' && item.what.filter.raw === 'it') {
      const [only, ...others] = ctx.targets;
      if (only === undefined || others.length > 0) return refuse(sentence);
      cost.push({ kind: 'sacrifice', what: { kind: 'target', id: only.id } });
      continue;
    }
    const lowered = lowerCost(item, { unless: true, x: test.xIsSourcePower === true });
    if (!lowered.ok) return lowered;
    cost.push(lowered.value);
  }
  // Indulgent Tormentor (CR 118.12a): "... or pays 3 life", the other cost the player may pay.
  const orCost: Cost[] = [];
  for (const item of test.orCost ?? []) {
    const lowered = lowerCost(item, { unless: true });
    if (!lowered.ok) return lowered;
    orCost.push(lowered.value);
  }
  const effect: Effect = {
    kind: 'unlessPays',
    player: player.value,
    cost,
    ...(orCost.length === 0 ? {} : { orCosts: [orCost] }),
    effect: group === null ? oneEffect(body.value) : { ...group.effect, player: YOU },
    ...(clause.optional ? { optional: true as const } : {}),
    ...(test.repeat === true ? { repeat: true as const } : {}),
    ...(test.xIsSourcePower === true
      ? { xAmount: { kind: 'powerOf' as const, of: { kind: 'this' as const } } }
      : {}),
  };
  if (group !== null) {
    const blockedEach = missingFeatures(['effect:forEachPlayer']);
    if (blockedEach.length > 0) return { ...refuse(sentence), needs: blockedEach };
    const each: Effect = {
      kind: 'forEachPlayer',
      players: group.effect.player,
      runsAs: 'each',
      effect,
    };
    return { ok: true, value: [each], rule: clause.rule };
  }
  return { ok: true, value: [effect], rule: clause.rule };
}

const YOU = { kind: 'you' } as const;

/**
 * An "unless" sentence of a group that replaces the "unless" sentence of the same group before it when a condition holds ("... instead each opponent loses 6 life unless they discard
 * two cards", CR 608.2c): the condition is tested as the ability resolves, and only one of the two runs.
 */
function lowerInsteadUnless(
  sentence: IrSentence,
  previous: Step | undefined,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  if (sentence.instead !== true || sentence.condition === undefined) return null;
  if (sentence.clauses[0]?.condition?.test.kind !== 'unlessPays') return null;
  const [before, ...rest] = previous?.effects ?? [];
  if (before?.kind !== 'forEachPlayer' || before.effect.kind !== 'unlessPays' || rest.length > 0) {
    return null;
  }
  const { condition: _guard, instead: _instead, ...unguarded } = sentence;
  void _guard;
  void _instead;
  const bare = lowerUnless(unguarded, ctx);
  if (bare === null || !bare.ok) return bare ?? refuse(sentence);
  const [after] = bare.value;
  if (after?.kind !== 'forEachPlayer' || after.players.kind !== before.players.kind) {
    return refuse(sentence);
  }
  const guard = lowerCondition(sentence.condition, false, ctx);
  if (!guard.ok) return guard;
  return {
    ok: true,
    value: [{ kind: 'conditional', condition: guard.value, effect: after, else: before }],
    rule: bare.rule,
  };
}

/**
 * The instruction of an "unless" whose payer is "they" or "that player" of a group the instruction names ("Each player loses 4 life unless they sacrifice a creature"): one life or mill
 * effect of every player or every opponent, paid for by a sacrifice of a kind of permanent. The engine runs it for each player on their own, so the payer is that player; null for any other sentence.
 */
function unlessGroup(
  test: Extract<NonNullable<IrClause['condition']>['test'], { kind: 'unlessPays' }>,
  body: readonly Effect[],
): { readonly effect: Extract<Effect, { kind: 'loseLife' | 'gainLife' | 'mill' }> } | null {
  const [only] = body;
  if (body.length !== 1 || only === undefined) return null;
  if (test.who.det !== 'anaphor' || !/^(?:they|that player)$/iu.test(test.who.filter.raw.trim())) {
    return null;
  }
  if (test.repeat === true || (test.orCost ?? []).length > 0) return null;
  // "Each opponent loses 3 life unless they discard a card." (Court of Ambition, CR 101.4, 701.9a): a discard is paid the same way.
  if (
    test.cost.some(
      (c) => c.kind !== 'discard' && (c.kind !== 'sacrifice' || c.what.det === 'anaphor'),
    )
  ) {
    return null;
  }
  if (only.kind !== 'loseLife' && only.kind !== 'gainLife' && only.kind !== 'mill') return null;
  if (only.player.kind !== 'eachPlayer' && only.player.kind !== 'eachOpponent') return null;
  return { effect: only };
}

/**
 * "~ deals damage equal to the number of quest counters on it to up to one target creature unless that creature's controller has ~ deal that much damage to them." (Craig Boone,
 * CR 120.3, 608.2d): that controller is asked; when they accept, the damage is dealt to them instead (the engine's `playersMay` run as the player asked, whose "you" is the recipient;
 * the source stays the ability's), when they decline it is dealt to the creature. The sentence is one damage clause to an object.
 */
function lowerUnlessDealsDamage(
  sentence: IrSentence,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  const test = clause?.condition?.test;
  if (clause === undefined || test?.kind !== 'unlessDealsDamage') return null;
  if (more.length > 0 || sentence.condition !== undefined || clause.optional) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:playersMay', 'effect:dealDamage']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const { condition: _unless, ...instruction } = clause;
  void _unless;
  const body = lowerClauses([{ ...instruction, optional: false }], ctx);
  if (!body.ok) return body;
  const [damage, ...rest] = body.value;
  if (rest.length > 0 || damage?.kind !== 'dealDamage' || damage.from !== undefined) {
    return refuse(sentence);
  }
  if (damage.to.kind !== 'target') return refuse(sentence);
  const player = playerSelectorOf(test.who, ctx);
  if (!player.ok) return player;
  const effect: Effect = {
    kind: 'playersMay',
    players: player.value,
    effect: { ...damage, to: { kind: 'you' } },
    runsAs: 'chooser',
    otherwise: damage,
  };
  return { ok: true, value: [effect], rule: clause.rule };
}

/**
 * "Sacrifice it unless you return an untapped Plains you control to its owner's hand" (Karoo, D-258, CR 118.12a): "[Do something] unless [a player does
 * something else]" means "[A player may do something else]. If [that player doesn't], [do something]", so the engine's `may` of the return (a choice among the
 * matching permanents the controller controls, asked only when there is one: nothing that cannot be done is offered, CR 608.2d) and a `conditional` on "not
 * `didPrevious`" for the instruction. It follows exactly one clause that is not itself optional; the offered clause must lower to the choosing return of one
 * permanent to its owner's hand, anything else is refused (never lowered as if the clause were unconditional).
 */
function lowerUnlessReturn(sentence: IrSentence, ctx: LowerContext): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  const test = clause?.condition?.test;
  if (clause === undefined || test?.kind !== 'unlessReturn') return null;
  if (more.length > 0 || sentence.condition !== undefined || clause.optional) {
    return refuse(sentence);
  }
  const blocked = missingFeatures([
    'effect:may',
    'effect:conditional',
    'condition:didPrevious',
    'condition:not',
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const { condition: _unless, ...instruction } = clause;
  void _unless;
  const offered = lowerClauses([{ ...test.clause, optional: false }], ctx);
  if (!offered.ok) return offered;
  const [offer, ...rest] = offered.value;
  if (
    rest.length > 0 ||
    offer?.kind !== 'moveToZone' ||
    offer.to !== 'hand' ||
    offer.objects.kind !== 'choose'
  ) {
    return refuse(sentence);
  }
  const body = lowerClauses([instruction], ctx);
  if (!body.ok) return body;
  return {
    ok: true,
    value: [
      { kind: 'may', effect: offer },
      {
        kind: 'conditional',
        condition: { kind: 'not', term: { kind: 'didPrevious' } },
        effect: oneEffect(body.value),
      },
    ],
    rule: clause.rule,
  };
}

/** "it deals 4 damage": a damage clause that names no recipient (`effect.damage-it`). */
function isRecipientless(clause: IrClause): boolean {
  return clause.verb === 'dealDamage' && clause.args.to === undefined;
}

/** "search your library for up to three basic Forest cards instead of two": a search that says only the new number (`effect.search-instead`). */
function isSearchInstead(clause: IrClause): boolean {
  return clause.verb === 'searchInstead';
}

/** "exile the top three cards instead": an exile of the top cards that names no library (`effect.exile-top-instead`). */
function isLibraryless(clause: IrClause): boolean {
  return clause.verb === 'exileTopInstead';
}

/**
 * A sentence of two or more plain player instructions, each drawing cards or losing life with no "may", test or duration ("you draw a card and you lose 1 life", Tallyman of
 * Nurgle): an "instead" sentence replaces all of them as one (CR 614.1a, 608.2c), so the whole sentence is one replaceable step. The instructions touch no target and read no result of
 * an earlier one, so running none of them when the replacement applies drops everything the sentence said.
 */
function isPlainCardsAndLifeSentence(sentence: IrSentence): boolean {
  return (
    sentence.clauses.length > 1 &&
    sentence.clauses.every(
      (c) =>
        (c.verb === 'draw' || c.verb === 'loseLife') &&
        !c.optional &&
        c.condition === undefined &&
        c.duration === undefined,
    )
  );
}

/**
 * "Create three tapped 2/2 black Zombie creature tokens and you gain 3 life." (From Under the Floorboards): a plain token instruction and a plain life gain. An "instead" sentence
 * replaces both as one (CR 614.1a, 608.2c), and "create X of those tokens" in it makes more of that token (`ctx.lastToken`).
 */
function isTokensAndLifeSentence(sentence: IrSentence): boolean {
  const [make, gain, ...rest] = sentence.clauses;
  return (
    make?.verb === 'createToken' &&
    gain?.verb === 'gainLife' &&
    rest.length === 0 &&
    [make, gain].every((c) => !c.optional && c.condition === undefined && c.duration === undefined)
  );
}

interface Step {
  readonly effects: readonly Effect[];
  /** An unconditional sentence of one instruction: what an "instead" sentence can replace. */
  readonly replaceable: boolean;
  /** The target slots (`ctx.targets[from]` up to `to`) the sentence of a replaceable step declared (stage P38, D-182). */
  readonly slots?: readonly [number, number];
  /**
   * The targets an earlier instruction had already removed before this step (`ctx.removed`): an "instead" sentence replaces the step, so its own "exile it" names the
   * target as it still is, not one this step destroyed ("Destroy target attacking creature. If that creature is a Demon, exile it instead.", CR 614.1a, 400.7).
   */
  readonly removedBefore?: ReadonlySet<string>;
}

/** Whether an effect (any JSON) names the target slot `id`. */
function mentionsSlot(node: unknown, id: string): boolean {
  if (Array.isArray(node)) return node.some((n) => mentionsSlot(n, id));
  if (node === null || typeof node !== 'object') return false;
  const record = node as Record<string, unknown>;
  if (record.kind === 'target' && record.id === id) return true;
  return Object.values(record).some((n) => mentionsSlot(n, id));
}

/**
 * "Exile target artifact or enchantment. If this spell was kicked, exile target nonland permanent instead." (stage P38, D-182, CR 702.33g, 601.2c): the
 * targets a spell's kicked sentence declares are chosen only if it was kicked (`ifKicked`); the targets of the sentence it replaces, when the
 * replacement does not use them, only if it was not (`unlessKicked`: "alternative targets"). A target the replacement names again ("deals 4 damage to
 * it instead") is chosen either way. Only for a spell's own text: the targets of an ability are chosen as it triggers, whatever its condition says.
 */
function markKickedTargets(
  ctx: LowerContext,
  declared: readonly [number, number],
  replaced: Step | undefined,
  replacement: readonly Effect[] | null,
): boolean {
  if (ctx.owner !== 'spell') return false;
  let marked = false;
  for (let k = declared[0]; k < declared[1]; k += 1) {
    const spec = ctx.targets[k];
    if (spec === undefined) continue;
    ctx.targets[k] = { ...spec, ifKicked: true };
    marked = true;
  }
  if (replacement === null || replaced?.slots === undefined) return marked;
  for (let k = replaced.slots[0]; k < replaced.slots[1]; k += 1) {
    const spec = ctx.targets[k];
    if (spec !== undefined && !mentionsSlot(replacement, spec.id)) {
      ctx.targets[k] = { ...spec, unlessKicked: true };
      marked = true;
    }
  }
  return marked;
}

/**
 * The two target sets of "If the gift was promised, ... instead" are chosen after the Gift decision:
 * the new targets belong to the promised branch, and replaced targets only to the other branch unless reused.
 */
function markGiftTargets(
  ctx: LowerContext,
  declared: readonly [number, number],
  replaced: Step | undefined,
  replacement: readonly Effect[] | null,
): boolean {
  if (ctx.owner !== 'spell') return false;
  let marked = false;
  for (let k = declared[0]; k < declared[1]; k += 1) {
    const spec = ctx.targets[k];
    if (spec === undefined) continue;
    ctx.targets[k] = { ...spec, ifGiftPromised: true };
    marked = true;
  }
  if (replacement === null || replaced?.slots === undefined) return marked;
  for (let k = replaced.slots[0]; k < replaced.slots[1]; k += 1) {
    const spec = ctx.targets[k];
    if (spec === undefined || mentionsSlot(replacement, spec.id)) continue;
    ctx.targets[k] = { ...spec, ifGiftPromised: false };
    marked = true;
  }
  return marked;
}

/**
 * "Destroy target creature. It can't be regenerated." (CR 701.19c, 608.2c: later text may change the
 * meaning of earlier text, stage P21): the sentence is not an instruction of its own, it sets the engine's
 * `cantBeRegenerated` on the destroy right before it. That destroy is the one clause of the sentence before,
 * named by one operand, and the pronoun agrees with it in number ("it" a single object, "they" several; "a
 * creature destroyed this way" fits either). Anywhere else the sentence has nothing to attach to and is
 * not lowered.
 */
function lowerCantBeRegenerated(
  sentence: IrSentence,
  before: IrSentence | undefined,
  previous: Step | undefined,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'cantBeRegenerated') return null;
  if (more.length > 0 || clause.optional || sentence.condition !== undefined) {
    return refuse(sentence);
  }
  if (clause.condition !== undefined || clause.duration !== undefined) return refuse(sentence);
  // Kirtar's Wrath (CR 614.1a, 608.2c): "Destroy all creatures. They can't be regenerated. If ..., instead destroy all creatures, then create ... Creatures destroyed this way can't be
  // regenerated.": the last sentence is about the destroy of the replacement too, which is the first effect of the replacement of the conditional before it.
  const swapped = previous?.effects[0];
  if (
    before?.instead === true &&
    previous?.effects.length === 1 &&
    swapped?.kind === 'conditional' &&
    swapped.else?.kind === 'destroy' &&
    swapped.else.cantBeRegenerated === true &&
    swapped.effect.kind === 'sequence' &&
    swapped.effect.effects[0]?.kind === 'destroy' &&
    swapped.effect.effects[0].cantBeRegenerated !== true
  ) {
    const replacement = before.clauses[0];
    const plural = clause.args.plural;
    const ofMany = replacement?.verb === 'destroy' && replacement.args.objects?.kind === 'noun';
    if (!ofMany || (plural?.kind === 'flag' && plural.value !== true)) return refuse(sentence);
    if (replacement.args.objects?.kind === 'noun' && replacement.args.objects.plural !== true) {
      return refuse(sentence);
    }
    const [first, ...tail] = swapped.effect.effects;
    if (first?.kind !== 'destroy') return refuse(sentence);
    return {
      ok: true,
      value: [
        {
          ...swapped,
          effect: { ...swapped.effect, effects: [{ ...first, cantBeRegenerated: true }, ...tail] },
        },
      ],
      rule: clause.rule,
    };
  }
  const [destroy, ...others] = before?.clauses ?? [];
  const objects = destroy?.args.objects;
  const [effect, ...rest] = previous?.effects ?? [];
  if (destroy?.verb !== 'destroy' || others.length > 0 || objects?.kind !== 'noun') {
    return refuse(sentence);
  }
  if (before?.condition !== undefined || destroy.condition !== undefined || destroy.optional) {
    return refuse(sentence);
  }
  if (effect?.kind !== 'destroy' || rest.length > 0) return refuse(sentence);
  const plural = clause.args.plural;
  if (plural?.kind === 'flag' && plural.value !== objects.plural) return refuse(sentence);
  const blocked = missingFeatures(['effect:destroy']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  return { ok: true, value: [{ ...effect, cantBeRegenerated: true }], rule: clause.rule };
}

/**
 * "You may play those cards for as long as they remain exiled. If you cast a spell this way, you may spend mana as though it were mana of any color to cast it." (Brainstealer Dragon,
 * CR 609.4b): the sentence is the rider of the permission right before it: it sets the engine's `anyManaColor` on that `mayPlay`. Anywhere else it has nothing to attach to and is refused.
 */
function lowerAnyColorRider(
  sentence: IrSentence,
  previous: Step | undefined,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'anyColorRider') return null;
  if (more.length > 0 || clause.optional || sentence.condition !== undefined) {
    return refuse(sentence);
  }
  if (clause.condition !== undefined || clause.duration !== undefined) return refuse(sentence);
  const [effect, ...rest] = previous?.effects ?? [];
  if (effect?.kind !== 'mayPlay' || rest.length > 0 || effect.anyManaColor !== undefined) {
    return refuse(sentence);
  }
  return { ok: true, value: [{ ...effect, anyManaColor: true }], rule: clause.rule };
}

/**
 * "Each of them enters with an additional -1/-1 counter on it." (Aberrant Return, CR 614.1c, 122.6): the permanents the sentence before it put onto the battlefield enter with the
 * counters, a replacement effect of the entering, so the engine's `withCounters` of that `moveToZone`. Only right after a sentence whose one effect is such a move of several
 * objects (a target slot of more than one, or every one of a kind), which has no counters of its own yet.
 */
function lowerEntersWithAdditional(
  sentence: IrSentence,
  previous: Step | undefined,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'entersWithAdditionalCounters') return null;
  if (more.length > 0 || clause.optional || sentence.condition !== undefined) {
    return refuse(sentence);
  }
  if (clause.condition !== undefined || clause.duration !== undefined) return refuse(sentence);
  const count = clause.args.count;
  const counter = clause.args.counter;
  const [effect, ...rest] = previous?.effects ?? [];
  if (count?.kind !== 'number' || counter?.kind !== 'name') return refuse(sentence);
  if (effect?.kind !== 'moveToZone' || rest.length > 0) return refuse(sentence);
  if (effect.to !== 'battlefield' || effect.withCounters !== undefined) return refuse(sentence);
  // Heroic Return (CR 614.1c, 205.3m): "If a Hero enters this way, it enters with two additional +1/+1 counters on it": the counters of one permanent, when it is a creature of the type.
  const subtype = clause.args.subtype;
  if (subtype !== undefined) {
    if (subtype.kind !== 'name' || effect.objects.kind !== 'target') return refuse(sentence);
    return {
      ok: true,
      value: [
        {
          ...effect,
          withCounters: { counter: counter.name, count: count.value, ifSubtype: subtype.name },
        },
      ],
      rule: clause.rule,
    };
  }
  if (effect.objects.kind !== 'target' && effect.objects.kind !== 'each') {
    return refuse(sentence);
  }
  return {
    ok: true,
    value: [{ ...effect, withCounters: { counter: counter.name, count: count.value } }],
    rule: clause.rule,
  };
}

/** The effects a compound effect holds, each list being a sequence of its own. */
function nestedLists(effect: Effect): readonly (readonly Effect[])[] {
  switch (effect.kind) {
    case 'sequence':
      return [effect.effects];
    case 'conditional':
      return effect.else === undefined ? [[effect.effect]] : [[effect.effect], [effect.else]];
    case 'mayPay':
    case 'unlessPays':
      return [[effect.effect]];
    default:
      return [];
  }
}

/**
 * CR 702.101a: "you gain life equal to the total life lost this way" reads what the `loseLife` before it in
 * the same sequence lost, which is how the engine's `lifeLostThisWay` works (`validateCard` refuses it
 * elsewhere). True when every such amount has a `loseLife` earlier in its own list of effects, or, inside a
 * conditional, before the condition; any other compound effect is a list of its own.
 */
function lossReadsAreOrdered(effects: readonly Effect[], before = false): boolean {
  let lost = before;
  for (const effect of effects) {
    if (effect.kind === 'loseLife') lost = true;
    // Blood Tyrant (CR 608.2c): "put a +1/+1 counter on ~ for each 1 life lost this way" reads it as a count of counters.
    const amount =
      effect.kind === 'gainLife'
        ? effect.amount
        : effect.kind === 'addCounters'
          ? effect.count
          : null;
    if (typeof amount === 'object' && amount !== null && amount.kind === 'lifeLostThisWay') {
      if (!lost) return false;
    }
    // A conditional instruction runs in the same resolution ("If ~ was kicked, you gain life equal to the life lost this way"), so it reads the loss before it; other lists are of their own.
    const inherited = effect.kind === 'conditional' && lost;
    if (!nestedLists(effect).every((list) => lossReadsAreOrdered(list, inherited))) return false;
  }
  return true;
}

/**
 * "Then you may choose a token you control. If you do, each other token you control becomes a copy of that token." (Prismari group 1, D-642, CR 608.2d, 707.2): the offer and the sentence
 * after it are the engine's `chooseObjects` of one token (choosing none is declining it) and a `becomeCopy` of the others of the one chosen, which does nothing when none was chosen, so
 * "if you do" needs no test of its own. Null when the sentence is not the offer; a pair of another shape is refused, never guessed.
 */
function lowerChooseTokenPair(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'chooseTokenYouControl') return null;
  const next = sentences[i + 1];
  const [second, ...rest] = next?.clauses ?? [];
  if (
    more.length > 0 ||
    !clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    sentence.instead === true ||
    sentence.where !== undefined ||
    sentence.delayed !== undefined ||
    next === undefined ||
    next.condition?.test.kind !== 'didPrevious' ||
    next.instead === true ||
    next.where !== undefined ||
    next.reflexive === true ||
    next.delayed !== undefined ||
    second?.verb !== 'eachOtherTokenBecomesCopy' ||
    second.optional ||
    rest.length > 0
  ) {
    return refuse(sentence);
  }
  const offered = lowerClauses([{ ...clause, optional: false }], ctx);
  if (!offered.ok) return offered;
  const copied = lowerClauses([second], ctx);
  if (!copied.ok) return copied;
  return { ok: true, value: [...offered.value, ...copied.value], rule: clause.rule };
}

/**
 * "Until end of turn, whenever ~ deals combat damage to a player, draw two cards." (Lyra, Tolarian Archangel; CR 603.7, 603.7c, 510.2, 514.2): what a delayed triggered ability does, for the
 * permanent with the ability (the engine's `delayedCombatDamage` of `this`, until the end of the turn), once for each player it damages. A permanent's own ability (an activated or a triggered
 * one, never the text of a spell, whose "~" is no permanent) that does not take the permanent away; the sentence names no target of its own, and a "you may" or a "where X" in it is not read
 * inside it.
 */
function lowerCombatDamageSelfPlayerTurn(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(['effect:delayedCombatDamage']);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    ctx.owner !== 'ability' ||
    ctx.selfGone ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the ability chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  steps.push({
    effects: [
      {
        kind: 'delayedCombatDamage',
        objects: { kind: 'this' },
        until: 'endOfTurn',
        effect: oneEffect(inner.value),
      },
    ],
    replaceable: false,
  });
  return { last: i };
}

/**
 * "Until end of turn, whenever a creature you control deals combat damage to a player, put a loyalty counter on ~." (Dovin, Grand Arbiter; CR 603.7, 603.7c, 603.2c, 510.3a, 514.2): the
 * sentence is what a delayed triggered ability does, for the turn, which the engine's `delayedCombatDamageTurn` creates: it triggers for each creature of the controller that deals combat
 * damage to a player. The sentence names no target of its own, and a test, a "you may" or a "where X" in it is not read inside it.
 */
function lowerCombatDamageCreaturePlayerTurn(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(['effect:delayedCombatDamageTurn']);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    ctx.owner !== 'ability' ||
    ctx.selfGone ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the ability chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  steps.push({
    effects: [
      {
        kind: 'delayedCombatDamageTurn',
        filter: { types: ['creature'], controller: 'you' },
        effect: oneEffect(inner.value),
      },
    ],
    replaceable: false,
  });
  return { last: i };
}

/**
 * "Until end of turn, whenever he deals combat damage to an opponent, he deals that much damage to each other opponent." (Human Torch; CR 603.7, 603.7c, 510.2, 514.2): what a delayed
 * triggered ability does, for the creature with the ability (the engine's `delayedCombatDamage` of `this`, `to` `opponent`, until the end of the turn). "That much" is the combat damage the
 * creature dealt (`triggerDamage`) and "each other opponent" the opponents but the one it damaged. A triggered ability only (the creature is the one whose ability it is); the sentence names no
 * target of its own, and a "you may" or a "where X" in it is not read inside it.
 */
function lowerCombatDamageSelfOpponentTurn(
  next: IrSentence,
  ctx: LowerContext,
): LowerResult<Effects> {
  const blocked = missingFeatures(['effect:delayedCombatDamage', 'selector:eachOtherOpponent']);
  if (blocked.length > 0) return { ...refuse(next), needs: blocked };
  if (
    !ctx.triggeredBody ||
    next.where !== undefined ||
    next.reflexive === true ||
    next.instead === true ||
    next.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refuse(next);
  }
  const damage = (amount: IrAmount): IrAmount =>
    amount.kind === 'thisWay' && amount.thatMany === true
      ? { kind: 'triggerDamage', span: amount.span }
      : amount;
  const clauses = next.clauses.map((clause, n) =>
    n > 0
      ? clause
      : {
          ...clause,
          args: Object.fromEntries(
            Object.entries(clause.args).map(([key, a]) => [key, isIrAmount(a) ? damage(a) : a]),
          ),
        },
  );
  if (clauses.some((c) => thisWaysOf(c).length > 0)) return refuse(next);
  const before = ctx.targets.length;
  const inner = lowerClauses(clauses, ctx);
  if (!inner.ok) return inner;
  // What the ability does reads nothing the ability chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return refuse(next);
  return {
    ok: true,
    value: [
      {
        kind: 'delayedCombatDamage',
        objects: { kind: 'this' },
        to: 'opponent',
        until: 'endOfTurn',
        effect: oneEffect(inner.value),
      },
    ],
    rule: next.clauses[0]?.rule ?? 'sentence.delayed',
  };
}

/**
 * "You may pay {4}. If you do, untap ~." (CR 118.3, 608.2c, stage P21): the offer and the sentence after it
 * are one engine `mayPay`, the question asked as the ability resolves and the effect run only when the cost was
 * paid. The offer is one `pay` clause that "you may" made optional, followed by a sentence whose condition is
 * "if you do"; the effect is that sentence's clauses, none of them optional (the engine's `mayPay` has one
 * question). A payment with nothing after it, and an "If you do" with no payment, are refused. The cost is
 * mana (hybrid symbols too, CR 107.4e) or life, which the engine pays for a `mayPay`.
 */
function lowerMayPay(
  sentence: IrSentence,
  next: IrSentence | undefined,
  ctx: LowerContext,
  /** The sentences after the one of "When you do": they are part of that reflexive ability (CR 603.12), as in "... create a token. Sacrifice it at the beginning of the next end step." */
  rest: readonly IrSentence[] = [],
  /** Lorcan: the sentence "It's a Warlock in addition to its other types." after the one of "If you do": what the payment buys is both (CR 608.2c, 613.1d). Cadric: "That token gains haste. Sacrifice it at the beginning of the next end step." */
  tail: readonly IrSentence[] = [],
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'pay') return null;
  const offer = clause.args.cost;
  // Timothar, Baron of Bats (CR 118.3, 608.2c, 400.7): "you may pay {1} and exile it. If you do, ...": the card a dying permanent became is exiled as part of paying (`mayPay.exiling`).
  const exiled = more.length === 1 ? lowerPaidExile(more[0], ctx) : null;
  if (exiled !== null && !exiled.ok) return exiled;
  if (
    (more.length > 0 && exiled === null) ||
    !clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    offer?.kind !== 'costList'
  ) {
    return refuse(sentence);
  }
  // "You may pay {1}{U}. When you do, tap target creature an opponent controls." (Hylda deck, D-511, CR 603.12, 118.1): the reflexive ability is created by the payment itself.
  const paidReflexive = next?.reflexive === true;
  if (!paidReflexive && (next?.condition?.test.kind !== 'didPrevious' || next.instead === true)) {
    return refuse(sentence);
  }
  if (next === undefined || next.clauses.some((c) => c.optional)) return refuse(sentence);
  // Three Dog, Galaxy News DJ (CR 603.12): "When you sacrifice an Aura this way" is said after a payment that sacrificed an Aura.
  if (
    next.reflexiveBy === 'sacrificedAura' &&
    !offer.costs.some((c) => c.kind === 'sacrifice' && c.what.filter.subtypes?.includes('Aura'))
  ) {
    return refuse(next);
  }
  if (
    paidReflexive &&
    (next.instead === true || next.where !== undefined || next.condition !== undefined)
  ) {
    return refuse(next);
  }
  const cost: Cost[] = [];
  for (const item of offer.costs) {
    // D-596 (CR 107.3c, 119.4): Tivash's "pay X life, where X is ..." is an amount-defined
    // life cost, not the announced-X cost `payXLife`; resolve it from the definition in this text.
    const definedLife =
      item.kind === 'payLife' && ctx.xIs !== null
        ? (ctx.xIs.lower?.() ?? lowerAmount(ctx.xIs.amount, ctx, item.rule))
        : null;
    if (definedLife !== null) {
      if (!definedLife.ok) return definedLife;
      if (ctx.xIs !== null) ctx.xIs.used = true;
      cost.push({ kind: 'payLife', amount: definedLife.value });
      continue;
    }
    // Issue 105 (Confiscation Coup, CR 107.14, 608.2c): "an amount of {E} equal to that permanent's mana value": worked out as the offer resolves.
    if (item.kind === 'energyAmount') {
      const energy = lowerAmount(item.amount, ctx, item.rule);
      if (!energy.ok) return energy;
      cost.push({ kind: 'energyAmount', amount: energy.value });
      continue;
    }
    // Lorcan (CR 119.4, 202.3, 608.2c): "you may pay life equal to its mana value": the life is worked out once, as the offer resolves, from the card of the trigger.
    if (item.kind === 'payLife' && item.amount.kind === 'manaValueOf') {
      const life = lowerAmount(item.amount, ctx, item.rule);
      if (!life.ok) return life;
      cost.push({ kind: 'payLife', amount: life.value });
      continue;
    }
    // D-364 (CR 119.4): "you may pay that much life" is the life of a life gain trigger.
    // Issue 105 (CR 107.14): energy is paid for a `mayPay` as an `unlessPays` pays it.
    const lowered = lowerCost(item, {
      hybrid: true,
      eventLife: ctx.lifeGainTrigger === true || ctx.lifePaidTrigger === true,
      ...(item.kind === 'energy' || item.kind === 'putOpponentExile' ? { unless: true } : {}),
    });
    if (!lowered.ok) return lowered;
    cost.push(lowered.value);
  }
  const needs: FeatureRef[] = [
    'effect:mayPay',
    ...cost.map((c): FeatureRef => `cost:${c.kind}`),
    ...(exiled === null ? [] : (['ability:mayPayExiling'] as const)),
    ...(paidReflexive ? (['effect:reflexive', 'ability:reflexivePaid'] as const) : []),
  ];
  const blocked = missingFeatures(needs);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  if (paidReflexive) {
    const reflexive =
      rest.length === 0 ? lowerReflexive(next, ctx) : lowerReflexiveBody(next, rest, ctx);
    if (!reflexive.ok) return reflexive;
    if (reflexive.value.kind !== 'reflexive') return refuse(next);
    // Behemoth of Vault 0 (CR 603.12, 115.1): "you may pay an amount of {E} equal to target nonland permanent's mana value. When you do, destroy that permanent": "that permanent" is the
    // target of the ability that made the offer, not one of the reflexive ability's own.
    const carried = carryOfferTarget(reflexive.value, ctx);
    if (!carried.ok) return carried.failure ?? refuse(next);
    return {
      ok: true,
      value: [
        {
          kind: 'mayPay',
          cost,
          effect: { ...carried.value, afterPayment: true },
        },
      ],
      rule: clause.rule,
    };
  }
  // Human Torch (CR 603.7, 510.2, 514.2): "If you do, until end of turn, whenever he deals combat damage to an opponent, he deals that much damage to each other opponent.": what the
  // payment buys is a delayed ability of the creature with the ability, for the rest of the turn.
  const delayedBody =
    next.delayed?.step === 'combatDamageSelfOpponentTurn' && tail.length === 0
      ? lowerCombatDamageSelfOpponentTurn(next, ctx)
      : null;
  if (delayedBody !== null && !delayedBody.ok) return delayedBody;
  if (next.delayed !== undefined && delayedBody === null) return refuse(next);
  // Arahbo (CR 107.3c, 608.2c, 608.2h): "it ... gets +X/+X until end of turn, where X is its power": the X of the sentence the payment buys, worked out as it resolves, after the payment.
  const whereAmount = next.where;
  if (whereAmount !== undefined && (delayedBody !== null || tail.length > 0)) return refuse(next);
  const defined =
    whereAmount === undefined
      ? null
      : {
          amount: whereAmount,
          used: false,
          lower: () => {
            const outerWhere = ctx.xIs;
            ctx.xIs = null;
            try {
              return lowerAmount(whereAmount, ctx, 'body.sentence');
            } finally {
              ctx.xIs = outerWhere;
            }
          },
        };
  const outerX = ctx.xIs;
  if (defined !== null) ctx.xIs = defined;
  const bought = () => {
    if (tail[0]?.instead !== true)
      return lowerClauses([...next.clauses, ...tail.flatMap((t) => t.clauses)], ctx);
    // The "instead" sentence replaces the one the payment buys: read the two as sentences, without the "If you do" the payment already says.
    const { condition: _paid, ...body } = next;
    void _paid;
    return lowerSentences([body, ...tail], ctx);
  };
  const inner = delayedBody ?? bought();
  ctx.xIs = outerX;
  if (!inner.ok) return inner;
  if (defined !== null) {
    if (!defined.used) return refuse(next);
    ctx.xDefined = true;
  }
  if (!lossReadsAreOrdered(inner.value)) return refuse(next);
  return {
    ok: true,
    value: [
      {
        kind: 'mayPay',
        cost,
        ...(exiled === null ? {} : { exiling: exiled.value }),
        effect: oneEffect(inner.value),
      },
    ],
    rule: clause.rule,
  };
}

/**
 * The reflexive ability after a payment, with the target of the ability that made the offer that it names written as `moved` (the engine's `reflexive.carriesTarget`, Behemoth of Vault 0;
 * CR 603.12, 115.1). A reflexive ability that names none of the target is returned as it is. More than one target named, or one named by a reflexive ability that also has targets of its
 * own, is not read.
 */
function carryOfferTarget(
  reflexive: Extract<Effect, { kind: 'reflexive' }>,
  ctx: LowerContext,
):
  | { readonly ok: true; readonly value: Extract<Effect, { kind: 'reflexive' }> }
  | { readonly ok: false; readonly failure?: undefined } {
  const own = new Set((reflexive.targets ?? []).map((t) => t.id));
  const outer = ctx.targets.map((t) => t.id).filter((id) => !own.has(id));
  const text = JSON.stringify(reflexive.effect);
  const named = outer.filter((id) => text.includes(`{"kind":"target","id":"${id}"}`));
  if (named.length === 0) return { ok: true, value: reflexive };
  const [id] = named;
  if (id === undefined || named.length > 1 || own.size > 0) return { ok: false };
  const blocked = missingFeatures(['ability:reflexiveCarriesTarget', 'selector:moved']);
  if (blocked.length > 0) return { ok: false };
  const swap = JSON.parse(
    text.replaceAll(`{"kind":"target","id":"${id}"}`, '{"kind":"moved"}'),
  ) as Extract<Effect, { kind: 'reflexive' }>['effect'];
  return { ok: true, value: { ...reflexive, effect: swap, carriesTarget: true } };
}

/**
 * "...and exile it" after a payment (Timothar, Baron of Bats): the engine's `exile` of the card the dying permanent became (`triggerSubject`), which `mayPay` exiles as part of paying.
 * Null when the clause is no exile of "it"; one that is not read the way a dies trigger reads "it" is refused.
 */
function lowerPaidExile(
  clause: IrClause | undefined,
  ctx: LowerContext,
): LowerResult<Extract<Effect, { kind: 'mayPay' }>['exiling'] & object> | null {
  if (clause?.verb !== 'exile') return null;
  if (clause.condition !== undefined || clause.duration !== undefined) return failure(clause);
  // "you may pay {1} and exile it": the "may" is the payment's, so the exile itself is read as a plain instruction.
  const lowered = lowerClauses([{ ...clause, optional: false }], ctx);
  if (!lowered.ok) return lowered;
  const [only, ...rest] = lowered.value;
  if (
    only?.kind !== 'exile' ||
    rest.length > 0 ||
    only.objects.kind !== 'triggerSubject' ||
    only.until !== undefined ||
    only.linked !== undefined
  ) {
    return failure(clause);
  }
  return { ok: true, value: only.objects, rule: clause.rule };
}

/**
 * "You may pay any amount of {R}. When you do, it deals that much damage to any target." (stage P34, D-152, CR 603.12, 118.1): the offer and the
 * reflexive ability after it are one engine `payAnyAmount` of the mana symbol; the player chooses how many times to pay it, and when they paid
 * at least once the reflexive ability goes on the stack with its own targets, `triggerDamage` being the number they paid. The offer is one
 * clause that "you may" made optional; the sentence after it is "When you do," and is the last of the body. Null when the sentence is not such
 * an offer; one that does not fit is refused, never guessed.
 */
function lowerPayAnyAmount(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'payAnyAmount' && clause?.verb !== 'payAnyNumberOfTimes') return null;
  const next = sentences[i + 1];
  const mana = clause.args.mana;
  if (
    more.length > 0 ||
    !clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    mana?.kind !== 'manaSpec' ||
    mana.what.kind !== 'symbols' ||
    (clause.verb === 'payAnyAmount' && mana.what.symbols.length !== 1) ||
    mana.what.symbols.length === 0 ||
    next?.reflexive !== true ||
    next.condition !== undefined ||
    next.where !== undefined ||
    next.instead === true ||
    next.clauses.some((c) => c.optional) ||
    i + 2 < sentences.length
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:payAnyAmount', 'effect:reflexive']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const symbol = mana.what.symbols[0];
  // Issue 121 (Bloodthirsty Adversary): "pay {2}{R} any number of times": the mana of one payment, numbers and colors only.
  const perTime = clause.verb === 'payAnyNumberOfTimes';
  if (perTime && !mana.what.symbols.every((s) => /^(?:\d+|[WUBRGC])$/.test(s))) {
    return refuse(sentence);
  }
  if (!perTime && (symbol === undefined || !/^[WUBRGC]$/.test(symbol))) return refuse(sentence);
  // The targets of the reflexive ability are its own (CR 603.12).
  const before = ctx.targets.length;
  const wasPayReflexive = ctx.payReflexive;
  ctx.payReflexive = perTime;
  const after = lowerClauses(next.clauses, ctx);
  ctx.payReflexive = wasPayReflexive;
  if (!after.ok) return after;
  const own = ctx.targets.splice(before);
  const effect: Effect = {
    kind: 'payAnyAmount',
    ...(perTime
      ? { cost: [...mana.what.symbols] }
      : { symbol: symbol as 'W' | 'U' | 'B' | 'R' | 'G' | 'C' }),
    reflexive: {
      ...(own.length > 0 ? { targets: own } : {}),
      effect: ownSource(oneEffect(after.value), ctx),
    },
  };
  return { ok: true, value: [effect], rule: clause.rule };
}

/**
 * "You may pay {X}. When you do, ~ deals X damage to any target." (Rose Room Treasurer, CR 107.3f, 118.1, 603.12): the offer and the reflexive ability after it are one engine
 * `payAnyAmount` of a generic {1}, paid as many times as the player chooses (X, from none to as many as they could pay), and when they paid at least once the reflexive ability goes
 * on the stack with its own targets, X being the number they paid (`triggerDamage`). The offer is one clause that "you may" made optional; the sentence after it is "When you do," and
 * is the last of the body. Null when the sentence is not such an offer; one that does not fit is refused, never guessed.
 */
/**
 * Halo Forager (CR 107.3f, 202.3, 603.12): in the reflexive ability of "you may pay {X}", "target ... with mana value X" reads the number paid, not an X announced for a spell, so the
 * noun's `manaValueX` is the engine's `manaValueTriggerAmount`.
 */
function readsPaidAmount(clause: IrClause): IrClause {
  const args = Object.fromEntries(
    Object.entries(clause.args).map(([key, value]) => {
      if (value.kind !== 'noun' || value.filter.manaValueX !== true) return [key, value];
      const { manaValueX: _x, ...rest } = value.filter;
      void _x;
      return [key, { ...value, filter: { ...rest, manaValueTriggerAmount: true as const } }];
    }),
  );
  return { ...clause, args };
}

function lowerPayXReflexive(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'payX' && clause?.verb !== 'payXX') return null;
  // Numa, Joraga Chieftain: "pay {X}{X}" is a payment of {2} made X times, the number being X.
  const twice = clause.verb === 'payXX';
  const next = sentences[i + 1];
  if (
    more.length > 0 ||
    !clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    next?.reflexive !== true ||
    next.condition !== undefined ||
    next.where !== undefined ||
    next.instead === true ||
    // Halo Forager: "When you do, you may cast target ... from a graveyard": the cast asks for itself (its own `may`), so the optional clause is that question.
    next.clauses.some((c) => c.optional && c.verb !== 'castCard') ||
    i + 2 < sentences.length
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:payAnyAmount', 'effect:reflexive']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  // The targets of the reflexive ability are its own (CR 603.12), and the X of its text is the number paid.
  const before = ctx.targets.length;
  const wasPayXReflexive = ctx.payXReflexive;
  ctx.payXReflexive = true;
  const after = lowerClauses(next.clauses.map(readsPaidAmount), ctx);
  ctx.payXReflexive = wasPayXReflexive;
  if (!after.ok) return after;
  const own = ctx.targets.splice(before);
  const effect: Effect = {
    kind: 'payAnyAmount',
    ...(twice ? { cost: ['2'] } : { symbol: '1' as const }),
    reflexive: {
      ...(own.length > 0 ? { targets: own } : {}),
      effect: ownSource(oneEffect(after.value), ctx),
    },
  };
  return { ok: true, value: [effect], rule: clause.rule };
}

/**
 * "You may pay {X}. If you do, create X 2/2 black Astartes Warrior creature tokens with menace. X can't be greater than the amount of life you lost this turn." (Mortarion, Daemon
 * Primarch, CR 107.3f, 118.1, 119.3, 608.2c): the offer, the "If you do" after it and the limit of X are one engine `payAnyAmount` of a generic {1} with a most (`atMost`, the life the
 * controller lost this turn, read as the offer starts) and an "If you do" (`ifPaid`): the controller chooses X as the ability resolves, pays it, and when they paid at least one the
 * instruction after runs at once with X the number paid. The offer is one clause that "you may" made optional, the second sentence is "If you do," and the third, the limit, is the last
 * of the body. Null when the sentence is not such an offer followed by a limit; one that does not fit is refused, never guessed.
 */
function lowerPayXCapped(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'payX') return null;
  const next = sentences[i + 1];
  const capSentence = sentences[i + 2];
  const [cap, ...capMore] = capSentence?.clauses ?? [];
  if (cap?.verb !== 'xAtMost') return null;
  const limit = cap.args.atMost;
  if (
    more.length > 0 ||
    !clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    limit === undefined ||
    !isIrAmount(limit) ||
    capMore.length > 0 ||
    cap.optional ||
    capSentence?.condition !== undefined ||
    capSentence?.instead === true ||
    capSentence?.where !== undefined ||
    capSentence?.reflexive === true ||
    next?.condition?.test.kind !== 'didPrevious' ||
    next.instead === true ||
    next.where !== undefined ||
    next.reflexive === true ||
    next.clauses.some((c) => c.optional) ||
    i + 3 < sentences.length
  ) {
    return refuse(sentence);
  }
  // Shanna, Purifying Blade: the limit may also be the life gained this turn (CR 119.3).
  if (limit.kind !== 'controllerLifeLostThisTurn' && limit.kind !== 'lifeGainedThisTurn') {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:payAnyAmount', 'amount:x', `amount:${limit.kind}`]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const most = lowerAmount(limit, ctx, cap.rule);
  if (!most.ok) return most;
  // The X of the follow-up is the number paid, which this effect defines: the text of the ability has no X of its own to announce (CR 107.3f).
  const usedX = ctx.usesX;
  ctx.usesX = false;
  const after = lowerClauses(next.clauses, ctx);
  const readX = ctx.usesX;
  ctx.usesX = usedX;
  if (!after.ok) return after;
  if (!readX) return refuse(next);
  const effect: Effect = {
    kind: 'payAnyAmount',
    symbol: '1',
    atMost: most.value,
    ifPaid: oneEffect(after.value),
  };
  return { ok: true, value: [effect], rule: clause.rule };
}

/**
 * "You may pay {X}. If you do, create X 1/1 white Soldier creature tokens." (Decree of Justice, CR 107.3f, 118.1, 608.2c): the offer and the "If you do" after it are one engine
 * `payAnyAmount` of a generic {1} (no most: the mana the controller could pay limits X) and an "If you do" (`ifPaid`): the controller chooses X as the ability resolves, pays it,
 * and when they paid at least one the instruction after runs at once with X the number paid. The offer is one clause that "you may" made optional and the sentence after it is
 * "If you do," and the last of the body. Null when the sentence is not such an offer (a limit of X after it is `lowerPayXCapped`'s); one that does not fit is refused, never guessed.
 */
function lowerPayXIfYouDo(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'payX') return null;
  const next = sentences[i + 1];
  if (sentences[i + 2]?.clauses[0]?.verb === 'xAtMost') return null;
  if (
    more.length > 0 ||
    !clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    next?.condition?.test.kind !== 'didPrevious' ||
    next.instead === true ||
    next.where !== undefined ||
    next.reflexive === true ||
    next.clauses.some((c) => c.optional) ||
    i + 2 < sentences.length
  ) {
    return null;
  }
  const blocked = missingFeatures(['effect:payAnyAmount', 'amount:x']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  // The X of the follow-up is the number paid, which this effect defines: the text of the ability has no X of its own to announce (CR 107.3f).
  // The X of the instruction after the offer is the number paid, whatever X the trigger itself could carry (the X announced for the cycling cost of "When you cycle this card").
  // Nor is it the X of the spell the permanent came from in its own enters trigger (Taj-Nar Swordsmith), and "with mana value X or less" reads it too.
  const usedX = ctx.usesX;
  const cycleX = ctx.cycleTriggerX;
  const enteredX = ctx.entersX;
  const outerIs = ctx.xIs;
  ctx.usesX = false;
  ctx.cycleTriggerX = false;
  ctx.entersX = false;
  ctx.xPaid = true;
  ctx.xIs = {
    amount: { kind: 'x', span: next.span },
    used: false,
    lower: () => {
      ctx.usesX = true;
      return { ok: true, value: { kind: 'x' }, rule: clause.rule };
    },
  };
  const after = lowerClauses(next.clauses, ctx);
  const readX = ctx.usesX;
  ctx.usesX = usedX;
  ctx.cycleTriggerX = cycleX;
  ctx.entersX = enteredX;
  ctx.xPaid = false;
  ctx.xIs = outerIs;
  if (!after.ok) return after;
  if (!readX) return refuse(next);
  // CR 107.3f, 118.3: paying {X} with X 0 is paying, and a search for "mana value 0 or less" then still finds: the offer is its own question (`may`) and 0 is a payment.
  const searches = after.value.some((e) => e.kind === 'search');
  if (searches) {
    const missing = missingFeatures(['effect:may', 'ability:payZeroPays']);
    if (missing.length > 0) return { ...refuse(sentence), needs: missing };
  }
  const effect: Effect = {
    kind: 'payAnyAmount',
    symbol: '1',
    ...(searches ? { zeroPays: true as const } : {}),
    ifPaid: oneEffect(after.value),
  };
  return {
    ok: true,
    value: [searches ? { kind: 'may', effect } : effect],
    rule: clause.rule,
  };
}

/**
 * "You may pay {X}, where X is less than or equal to the amount of life you gained. If you do, draw X cards." (D-257, CR 107.3f, 118.1, 608.2c): the
 * offer and the sentence after it are one engine `payAnyAmount` of a generic {1} with a most (`atMost`, the life gained) and an "If you do" (`ifPaid`): the
 * controller chooses X as the ability resolves, pays it, and when they paid at least one the instruction after runs at once with X the number paid, not as
 * an ability of its own. Only in a life gain trigger, where the amount is known. The offer is one clause that "you may" made optional; the sentence after it
 * is "If you do," and the last of the body. Null when the sentence is not such an offer; one that does not fit is refused, never guessed.
 */
function lowerPayXAtMost(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'payXAtMost') return null;
  const next = sentences[i + 1];
  const limit = clause.args.atMost;
  if (
    more.length > 0 ||
    !clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    !ctx.lifeGainTrigger ||
    limit === undefined ||
    !isIrAmount(limit) ||
    next?.condition?.test.kind !== 'didPrevious' ||
    next.instead === true ||
    next.where !== undefined ||
    next.reflexive === true ||
    next.clauses.some((c) => c.optional) ||
    i + 2 < sentences.length
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:payAnyAmount', 'amount:triggerDamage', 'amount:x']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const most = lowerAmount(limit, ctx, clause.rule);
  if (!most.ok) return most;
  // The X of the follow-up is the number paid, which this effect defines: the text of the ability has no X of its own to announce (CR 107.3f).
  const usedX = ctx.usesX;
  ctx.usesX = false;
  const after = lowerClauses(next.clauses, ctx);
  const readX = ctx.usesX;
  ctx.usesX = usedX;
  if (!after.ok) return after;
  if (!readX) return refuse(next);
  const effect: Effect = {
    kind: 'payAnyAmount',
    symbol: '1',
    atMost: most.value,
    ifPaid: oneEffect(after.value),
  };
  return { ok: true, value: [effect], rule: clause.rule };
}

/**
 * "You may pay {X}{R}. If you do, it deals X damage to any target." (Flameblast Dragon, CR 107.3f, 118.1, 608.2c): the offer and the sentence after it are one engine `payAnyAmount` of a
 * generic {1} paid X times with the fixed mana of the cost (`plus`) paid once, and an "If you do" (`ifPaid`): the controller chooses X as the ability resolves, pays it, and when they paid
 * at least one the instruction after runs at once with X the number paid. The targets of that instruction are the ability's own, chosen when it went on the stack. The offer is one clause
 * that "you may" made optional; the sentence after it is "If you do," and the last of the body. Null when the sentence is not such an offer; one that does not fit is refused.
 */
function lowerPayXPlus(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'payXPlus') return null;
  const next = sentences[i + 1];
  const mana = clause.args.mana;
  if (
    more.length > 0 ||
    !clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    mana?.kind !== 'manaSpec' ||
    mana.what.kind !== 'symbols' ||
    next?.condition?.test.kind !== 'didPrevious' ||
    next.instead === true ||
    next.where !== undefined ||
    next.reflexive === true ||
    next.clauses.some((c) => c.optional) ||
    i + 2 < sentences.length
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:payAnyAmount', 'amount:x']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  // The X of the follow-up is the number paid, which this effect defines: the text of the ability has no X of its own to announce (CR 107.3f).
  const usedX = ctx.usesX;
  ctx.usesX = false;
  const after = lowerClauses(next.clauses, ctx);
  const readX = ctx.usesX;
  ctx.usesX = usedX;
  if (!after.ok) return after;
  if (!readX) return refuse(next);
  const effect: Effect = {
    kind: 'payAnyAmount',
    symbol: '1',
    plus: [...mana.what.symbols],
    ifPaid: oneEffect(after.value),
  };
  return { ok: true, value: [effect], rule: clause.rule };
}

/**
 * "You may pay one or more {E}. If you do, create an X/X ... where X is the amount of {E} paid this way." and "... When you do, ~ deals that much damage to each other creature."
 * (issue 105, CR 107.14, 118.3, 603.12, 608.2c): the offer and the sentence after it are one engine `payAnyAmount` of the energy symbol. The player chooses how many counters to pay,
 * from none to as many as they have, and when they paid at least one the next sentence runs at once with X (and "that many") the number paid ("If you do"), or goes on the stack
 * as a reflexive ability of its own with `triggerDamage` ("that much") the number paid ("When you do"). It is the last offer of the text. Null when the sentence is not such an
 * offer; one that does not fit is refused, never guessed.
 */
function lowerPayTogether(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'payTogether') return null;
  // Join forces (CR 207.2c, 608.2c): the offer and the one sentence after it that says what the total buys ("where X is the total amount of mana paid this way").
  const next = sentences[i + 1];
  if (
    more.length > 0 ||
    clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    next === undefined ||
    // Collective Voyage: the definition of X is read inside the search ("... for up to X basic land cards, where X is the total amount of mana paid this way, puts them ...").
    (next.where?.kind !== 'x' &&
      !next.clauses.some((c) => c.verb === 'search' && c.args.paidX !== undefined)) ||
    next.condition !== undefined ||
    next.instead === true ||
    next.reflexive === true ||
    next.delayed !== undefined ||
    next.clauses.some((c) => c.optional) ||
    i + 2 < sentences.length
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:payTogether', 'amount:x']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  // The X of the sentence is the total paid, which the effect defines: the spell has no X of its own to announce (CR 107.3f).
  const usedX = ctx.usesX;
  ctx.usesX = false;
  const wasPaid = ctx.paidTogether;
  ctx.paidTogether = true;
  const after = lowerClauses(next.clauses, ctx);
  ctx.paidTogether = wasPaid;
  const readX = ctx.usesX;
  ctx.usesX = usedX;
  if (!after.ok) return after;
  if (!readX) return refuse(next);
  return {
    ok: true,
    value: [{ kind: 'payTogether', after: oneEffect(after.value) }],
    rule: clause.rule,
  };
}

function lowerPayEnergyAny(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'payEnergyAny') return null;
  const next = sentences[i + 1];
  if (
    more.length > 0 ||
    !clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    next === undefined ||
    next.instead === true ||
    next.clauses.some((c) => c.optional) ||
    (next.where !== undefined && next.where.kind !== 'x')
  ) {
    return refuse(sentence);
  }
  const reflexive = next.reflexive === true;
  // "If you paid one or more {E} this way, shuffle your library, then exile that many cards from the top. You may play one of those cards ..." (Vault 112): the sentences after the
  // first one that follows the payment are more of what the payment buys, each plain (no condition, no "where", no offer of its own), and run in the same resolution after it.
  const rest = sentences.slice(i + 2);
  if (
    rest.length > 0 &&
    (reflexive ||
      rest.some(
        (r) =>
          r.condition !== undefined ||
          r.where !== undefined ||
          r.instead === true ||
          r.reflexive === true ||
          r.delayed !== undefined ||
          r.clauses.some((c) => c.optional && c.verb !== 'playOneFree'),
      ))
  ) {
    return refuse(sentence);
  }
  if (reflexive ? next.condition !== undefined : next.condition?.test.kind !== 'didPrevious') {
    return refuse(sentence);
  }
  const blocked = missingFeatures(
    reflexive
      ? ['effect:payAnyAmount', 'effect:reflexive', 'cost:energy']
      : ['effect:payAnyAmount', 'amount:x', 'cost:energy'],
  );
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  if (reflexive) {
    const before = ctx.targets.length;
    const wasPayReflexive = ctx.payReflexive;
    ctx.payReflexive = true;
    const after = lowerClauses(next.clauses, ctx);
    ctx.payReflexive = wasPayReflexive;
    if (!after.ok) return after;
    const own = ctx.targets.splice(before);
    return {
      ok: true,
      value: [
        {
          kind: 'payAnyAmount',
          symbol: 'E',
          reflexive: {
            ...(own.length > 0 ? { targets: own } : {}),
            effect: ownSource(oneEffect(after.value), ctx),
          },
        },
      ],
      rule: clause.rule,
    };
  }
  // The X of the follow-up is the number paid, which this effect defines: the text of the ability has no X of its own to announce (CR 107.3f).
  const usedX = ctx.usesX;
  ctx.usesX = false;
  const wasPayEnergyX = ctx.payEnergyX;
  ctx.payEnergyX = true;
  const after = lowerClauses([...next.clauses, ...rest.flatMap((r) => r.clauses)], ctx);
  ctx.payEnergyX = wasPayEnergyX;
  const readX = ctx.usesX;
  ctx.usesX = usedX;
  if (!after.ok) return after;
  if (!readX) return refuse(next);
  return {
    ok: true,
    value: [{ kind: 'payAnyAmount', symbol: 'E', ifPaid: oneEffect(after.value) }],
    rule: clause.rule,
  };
}

/**
 * "Starting with you, each player may choose an artifact or enchantment you don't control. Destroy each permanent chosen this way." (issue 105, Druid of Purification; CR 101.4, 608.2d,
 * 701.8): the two sentences are one engine `eachPlayerChoosesDestroy`. The permanents a player may choose are the noun of the first sentence, read from the controller of the effect.
 * Null when the sentence is not such a choice; one that does not fit is refused, never guessed.
 */
function lowerEachPlayerChoosesDestroy(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  _ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'eachPlayerMayChoose') return null;
  const next = sentences[i + 1];
  const [then, ...thenMore] = next?.clauses ?? [];
  const what = clause.args.what;
  if (
    more.length > 0 ||
    clause.optional ||
    clause.condition !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    next === undefined ||
    next.condition !== undefined ||
    next.where !== undefined ||
    next.instead === true ||
    then?.verb !== 'destroyChosenThisWay' ||
    thenMore.length > 0 ||
    what?.kind !== 'noun' ||
    i + 2 < sentences.length
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:eachPlayerChoosesDestroy']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const filter = lowerFilter(what);
  if (!filter.ok) return filter;
  return {
    ok: true,
    value: [{ kind: 'eachPlayerChoosesDestroy', filter: filter.value }],
    rule: clause.rule,
  };
}

/** The effects the engine's `may` wraps: the ones whose doing it can tell (`validateCard` refuses the others, D-135). */
const MAY_KINDS: ReadonlySet<string> = new Set([
  // D-206 (CR 701.3): "you may attach it to target creature you control. If you do, ...".
  'attach',
  'discard',
  'sacrifice',
  'exile',
  'moveToZone',
  'draw',
  'mill',
  // Generous Plunderer (CR 603.12): "you may create a Treasure token. When you do, ...".
  'createToken',
  // D-151: "you may behold a Dragon. If you do, ..." (CR 701.4).
  'behold',
  // Merciful Mandate (CR 724.2): "If it's a combat phase, you may end the combat phase."
  'endCombatPhase',
  // D-212: "you may have ~ become a copy of ... If you do, ..." (CR 707.2).
  'becomeCopy',
  // Quandrix Unlimited deck, group G (CR 122.1, 608.2c): "you may remove a +1/+1 counter from ~. If you do, ...".
  'removeCounters',
  // Mari, the Killing Quill (CR 122.1, 608.2c): "you may remove a hit counter from a card that player owns in exile. If you do, ...".
  'removeChosenCounters',
  // Issue 102 (Ob Nixilis, the Fallen, CR 119.3, 608.2c): "you may have target player lose 3 life. If you do, ...": done when some life was lost.
  'loseLife',
  // Innocuous Researcher (issue 128, CR 701.26a, 608.2c): "you may untap all lands you control. If you do, ...": done when it applied to some permanent.
  'untap',
  // Skyfisher Spider (CR 608.2c, 119.3): "you may gain 1 life for each creature card in your graveyard. If you do, ...": done when some life was gained.
  'gainLife',
  // Synth Eradicator (CR 107.14, 608.2c): "you may get {E}{E}. If you don't, ...": done when some energy was gotten.
  'gainEnergy',
  // Kitt Kanto, Mayhem Diva (CR 701.26a, 608.2c, 603.12): "you may tap two untapped creatures you control. When you do, ...": done when the permanents were tapped.
  'tap',
  // Workshop Elders (CR 608.2c, 613.1d): "you may have target noncreature artifact you control become a 0/0 artifact creature. If you do, ...": a permanent made to be such a creature is something done.
  'setTypes',
  // Aven Mimeomancer (CR 122.1, 608.2c): "you may put a feather counter on target creature. If you do, ...": done when a counter was put (the engine's `may` of `addCounters` counts them).
  'addCounters',
  // Yes Man, Personal Securitron (CR 603.12, 613.1b): "Target opponent gains control of ~. When they do, ...": done when a permanent really changed hands.
  'gainControl',
  // S.S. Botany Bay (CR 701.13, 608.2d): "You may exile a card from your graveyard."
  'exileOwnGraveyardCard',
  // Scuzzback Scrounger (CR 701.68a, 608.2c): "you may blight 1. If you do, create a Treasure token.": done when the counters were put.
  'blight',
  // Laccolith Whelp, Floral Spuzzem (CR 120.3, 701.8a, 608.2c): "you may have it deal damage to target creature" / "you may destroy target artifact defending player controls. If you do, ...": done when
  // the instruction was carried out on something (destroy: at least one permanent destroyed; damage: a recipient, even if the damage was prevented).
  'dealDamage',
  'destroy',
]);

/**
 * The instructions of an "Otherwise, ..." sentence. "Otherwise, you may return ~ to its owner's hand." (Mistbreath Elder, CR 608.2c, 608.2d): one instruction the text offers, whose
 * lowering does not ask the question itself, is the engine's `may` of it (which `validateCard` allows only for an instruction whose doing it can tell). Nothing else of the sentence
 * is read with it: another clause, a player other than the controller asked, a test or a duration is left to `lowerClauses`, which refuses an optional clause it cannot ask about.
 */
function lowerOtherwiseClauses(sentence: IrSentence, ctx: LowerContext): LowerResult<Effects> {
  const plain = lowerClauses(sentence.clauses, ctx);
  const [clause, ...more] = sentence.clauses;
  if (
    plain.ok ||
    clause === undefined ||
    more.length > 0 ||
    !clause.optional ||
    sentence.mayBy !== undefined ||
    clause.condition !== undefined ||
    clause.duration !== undefined
  ) {
    return plain;
  }
  const blocked = missingFeatures(['effect:may']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const offered = lowerClauses([{ ...clause, optional: false }], ctx);
  if (!offered.ok) return offered;
  const [only, ...rest] = offered.value;
  if (only === undefined || rest.length > 0) return plain;
  return { ok: true, value: [{ kind: 'may', effect: only }], rule: clause.rule };
}

/**
 * "..., you may sacrifice it." before "When you do, choose one —" (Gorbag of Minas Morgul; CR 603.12, 608.2d, 701.21): the offer, one optional sacrifice, as the engine's `may` of
 * it (the instruction whose doing the engine can tell). No test, "instead", "where" or other part is read in the sentence; it is refused, never guessed.
 */
export function lowerOfferSentence(sentence: IrSentence, ctx: LowerContext): LowerResult<Effect> {
  const [clause, ...more] = sentence.clauses;
  if (
    clause === undefined ||
    more.length > 0 ||
    !clause.optional ||
    sentence.condition !== undefined ||
    sentence.instead === true ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    clause.condition !== undefined ||
    clause.duration !== undefined
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:may']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const offered = lowerClauses([{ ...clause, optional: false }], ctx);
  if (!offered.ok) return offered;
  const [only, ...rest] = offered.value;
  if (only === undefined || rest.length > 0 || only.kind !== 'sacrifice') {
    return refuse(sentence);
  }
  return { ok: true, value: { kind: 'may', effect: only }, rule: clause.rule };
}

/** "Those creatures get +4/+4 until end of turn." as the first instruction of an attack batch trigger: the engine's `modifyPt` of the `triggerAttackers`. */
function lowerThoseAttackers(sentence: IrSentence, ctx: LowerContext): LowerResult<Effects> {
  const rule = sentence.clauses[0]?.rule ?? sentence.rule;
  if (sentence.condition !== undefined || sentence.clauses.some((c) => c.verb !== 'pumpThose')) {
    return refuse(sentence);
  }
  const blocked = missingFeatures([
    'effect:modifyPt',
    'duration:untilEndOfTurn',
    'selector:triggerAttackers',
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const effects: Effect[] = [];
  for (const clause of sentence.clauses) {
    const pt = arg(clause, 'pt');
    if (pt?.kind !== 'ptChange' || clause.duration?.scope !== 'untilEndOfTurn') {
      return refuse(sentence);
    }
    const power = lowerPtTerm(pt.power, pt.span, ctx, pt.rule);
    if (!power.ok) return power;
    const toughness = lowerPtTerm(pt.toughness, pt.span, ctx, pt.rule);
    if (!toughness.ok) return toughness;
    effects.push({
      kind: 'modifyPt',
      objects: { kind: 'triggerAttackers' },
      power: power.value,
      toughness: toughness.value,
      duration: 'untilEndOfTurn',
    });
  }
  return { ok: true, value: effects, rule };
}

/**
 * "Untap those creatures." (stage P64, D-217, CR 701.26a, 611.2c), "..., untap those creatures and they get an additional +2/+2 until end of turn." (Food and Fellowship deck, group B,
 * CR 611.2c, 613.4c): the permanents the sentence before it gave +N/+N or a keyword, the group it named as it resolved (`each`): untapped, and given one more change, as that group
 * stands right after it (nothing happens in between, and the group's filter does not read what the pump changed). The sentence before it is one plain sentence of that group's
 * pumps and grants, or an untap of it; after anything else "those creatures" has no group and the sentence is refused. An "if" at the front of the sentence (CR 608.2c, 603.4: tested
 * as the sentence is followed) wraps what it does in the engine's `conditional`.
 */
function lowerThoseGroup(
  sentence: IrSentence,
  before: Step | undefined,
  ctx: LowerContext,
): LowerResult<Effects> {
  if (
    sentence.clauses.length === 0 ||
    sentence.clauses.length > 2 ||
    sentence.clauses.some(
      (c) =>
        c.optional || (c.verb !== 'untapThose' && c.verb !== 'pumpThose' && c.verb !== 'tapThose'),
    ) ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined
  ) {
    return refuse(sentence);
  }
  const group = before?.effects.map((e) => {
    // Call for Aid (CR 611.2c, 400.7j): the permanents a group `gainControl` took are "those creatures": the engine's `moved`, as the filter of the group (the creatures the other
    // player controls) no longer names them once they are controlled by you.
    if (e.kind === 'gainControl') {
      if (e.objects.kind === 'target') return e.objects;
      return e.objects.kind === 'each' ? ({ kind: 'moved' } as const) : null;
    }
    // The Fifth Doctor (CR 608.2c): counters change neither what attacked nor what entered, so the group they named is the same group.
    const objects = affectedObjects(e);
    return objects?.kind === 'target' && !pluralTarget(ctx, objects.id) ? null : objects;
  });
  // Champions from Beyond (CR 508.1): with no instruction before it, "those creatures" of an attack batch trigger are the creatures the attack declared.
  if (before === undefined && ctx.attackBatchThose) {
    return lowerThoseAttackers(sentence, ctx);
  }
  const [first] = group ?? [];
  // Last Night Together: "Choose two target creatures. Untap them.": the sentence before only chose, so "them" are those targets.
  const [only, ...rest] = ctx.targets;
  if (
    (before === undefined || before.effects.length === 0) &&
    only !== undefined &&
    rest.length === 0 &&
    only.max === 2 &&
    (only.min === undefined || only.min === 2) &&
    sentence.clauses.length === 1 &&
    sentence.clauses[0]?.verb === 'untapThose' &&
    sentence.condition === undefined
  ) {
    const blocked = missingFeatures(['effect:untap']);
    if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
    return {
      ok: true,
      value: [{ kind: 'untap', objects: { kind: 'target', id: only.id } }],
      rule: sentence.rule,
    };
  }
  if (
    before === undefined ||
    first === null ||
    first === undefined ||
    !(group ?? []).every((g) => g !== null && JSON.stringify(g) === JSON.stringify(first))
  ) {
    return refuse(sentence);
  }
  const effects: Effect[] = [];
  for (const clause of sentence.clauses) {
    if (clause.verb === 'tapThose') {
      const blocked = missingFeatures(['effect:tap']);
      if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
      effects.push({ kind: 'tap', objects: first });
      continue;
    }
    if (clause.verb === 'untapThose') {
      const blocked = missingFeatures(['effect:untap']);
      if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
      effects.push({ kind: 'untap', objects: first });
      continue;
    }
    const pt = arg(clause, 'pt');
    if (pt?.kind !== 'ptChange' || clause.duration?.scope !== 'untilEndOfTurn') {
      return refuse(sentence);
    }
    const blocked = missingFeatures(['effect:modifyPt', 'duration:untilEndOfTurn']);
    if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
    // The permanents gained as a group are `moved`, which a pump does not name.
    if (first.kind !== 'each' && first.kind !== 'target') return refuse(sentence);
    const power = lowerPtTerm(pt.power, pt.span, ctx, pt.rule);
    if (!power.ok) return power;
    const toughness = lowerPtTerm(pt.toughness, pt.span, ctx, pt.rule);
    if (!toughness.ok) return toughness;
    effects.push({
      kind: 'modifyPt',
      objects: first,
      power: power.value,
      toughness: toughness.value,
      duration: 'untilEndOfTurn',
    });
  }
  const rule = sentence.clauses[0]?.rule ?? sentence.rule;
  if (sentence.condition === undefined) return { ok: true, value: effects, rule };
  const blocked = missingFeatures(SENTENCE_NEEDS);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const condition = lowerCondition(sentence.condition, false, ctx);
  if (!condition.ok) return condition;
  return {
    ok: true,
    value: [{ kind: 'conditional', condition: condition.value, effect: oneEffect(effects) }],
    rule,
  };
}

/**
 * "Put two +1/+1 counters on it at the beginning of the next end step." (Foe-Razer Regent, CR 603.7, 603.7c, 122.6): the counters instruction the clause reads, as the engine's
 * `delayedTrigger` at the end step. Only counters on the permanent the trigger is about ("it", `triggerSubject`), which the engine binds as the ability is created; any other object is
 * refused, never guessed.
 */
function lowerCountersAtEndStep(sentence: IrSentence, ctx: LowerContext): LowerResult<Effects> {
  const [clause, ...more] = sentence.clauses;
  if (
    clause === undefined ||
    more.length > 0 ||
    clause.optional ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:delayedTrigger', 'effect:addCounters']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const lowered = lowerClauses([{ ...clause, verb: 'addCounters' }], ctx);
  if (!lowered.ok) return lowered;
  const [only, ...rest] = lowered.value;
  if (only?.kind !== 'addCounters' || rest.length > 0 || only.objects.kind !== 'triggerSubject') {
    return refuse(sentence);
  }
  return {
    ok: true,
    value: [{ kind: 'delayedTrigger', at: { step: 'endStep', whose: 'each' }, effect: only }],
    rule: clause.rule,
  };
}

/** The instructions a spell may offer with "you may" and nothing after it (stage P63, D-216). */
const LONE_MAY_KINDS: ReadonlySet<string> = new Set(['shuffle', 'mill']);

/**
 * "You may search your library for a Plains card and put it onto the battlefield tapped. Then if an opponent controls more lands than you, repeat this process once." (Lorehold group 1,
 * CR 608.2d, 701.23): a "you may" search that a later "repeat this process" does again. Each search asks for itself (the engine's `search` with `optional`: a declined search is not a search,
 * CR 701.23a), so the offer is on the search and not on the ability. Null when the sentence is not one offered search or no sentence of the text repeats; a search that is more than that is
 * refused, never guessed.
 */
function lowerOfferedSearch(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'search' || !clause.optional) return null;
  // An activated ability has no "you may" of its own (Demolition Field), so there the lone offer is the search's.
  if (
    !ctx.activatedBody &&
    !sentences.some((s) => s.clauses.some((c) => c.verb === 'repeatProcess'))
  ) {
    return null;
  }
  if (
    more.length > 0 ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined
  ) {
    return refuse(sentence);
  }
  const lowered = lowerClauses([{ ...clause, optional: false }], ctx);
  if (!lowered.ok) return lowered;
  const [only, ...rest] = lowered.value;
  // The search of another player has its own "may" (`optional` already); only the controller's own is offered here.
  if (
    only?.kind !== 'search' ||
    rest.length > 0 ||
    only.optional === true ||
    only.player.kind !== 'you'
  ) {
    return refuse(sentence);
  }
  return { ok: true, value: [{ ...only, optional: true }], rule: clause.rule };
}

/**
 * "Then if an opponent controls more lands than you, repeat this process once." (Lorehold group 1, CR 608.2c): the instruction before it is done again, once, when the test holds. The
 * process is the one sentence before it, which is not a choice of targets (a second choice of targets would be another question); a text that repeats more than one sentence is refused,
 * as the words do not say how far back "this process" goes. The test is read as the instruction comes up (the engine's `conditional`). Only "once".
 */
function lowerRepeatAnyNumber(
  sentence: IrSentence,
  steps: readonly Step[],
  ctx: LowerContext,
): LowerResult<Effects> {
  const [clause, ...more] = sentence.clauses;
  const effects = steps.flatMap((s) => s.effects);
  if (
    clause === undefined ||
    more.length > 0 ||
    clause.condition !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    effects.length === 0 ||
    // A choice of targets in the process would be asked again, which no text says; the process is without any.
    ctx.targets.length > 0
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures([
    'effect:repeatable',
    'effect:repeatProcess',
    'effect:playersMay',
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  return {
    ok: true,
    value: [
      {
        kind: 'repeatable',
        effect: {
          kind: 'sequence',
          effects: [
            ...effects,
            { kind: 'playersMay', players: { kind: 'you' }, effect: { kind: 'repeatProcess' } },
          ],
        },
      },
    ],
    rule: clause.rule,
  };
}

function lowerRepeatProcess(
  sentence: IrSentence,
  steps: readonly Step[],
  ctx: LowerContext,
): LowerResult<Effects> {
  const [clause, ...more] = sentence.clauses;
  if (
    clause === undefined ||
    more.length > 0 ||
    clause.optional ||
    clause.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    steps.length !== 1
  ) {
    return refuse(sentence);
  }
  const [process] = steps;
  // A choice of targets in the process would be asked again, which no text says; the process is without any.
  if (process === undefined || process.effects.length === 0 || ctx.targets.length > 0) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:conditional']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const again = oneEffect(process.effects);
  // "Repeat this process six more times." (Death Toll deck, group C, Professor Onyx): the process is done again that many more times, one after the other.
  const times = arg(clause, 'times');
  if (times !== undefined && (times.kind !== 'number' || sentence.condition !== undefined)) {
    return refuse(sentence);
  }
  if (sentence.condition === undefined) {
    return {
      ok: true,
      value: Array.from({ length: times?.kind === 'number' ? times.value : 1 }, () => again),
      rule: clause.rule,
    };
  }
  const condition = lowerCondition(sentence.condition, false, ctx);
  if (!condition.ok) return condition;
  return {
    ok: true,
    value: [{ kind: 'conditional', condition: condition.value, effect: again }],
    rule: clause.rule,
  };
}

/**
 * "Create a 1/1 black and green Insect creature token, then mill a card. If an Insect card was milled this way, put a loyalty counter on ~ and repeat this process." (Death Toll deck,
 * group C, Grist, the Hunger Tide; CR 608.2c): the sentence before it is the process, the test of this sentence is when it is done again, after what is put before "repeat". The
 * engine's `repeatWhile`. The process is the one sentence before it, ending in a mill of the controller's library (so that it ends), with no choice of targets; a sentence with no test, or
 * one that repeats more than one sentence, is refused.
 */
/** The offer "you may exile three cards from your graveyard" (`may` of a `moveToZone` to exile, of cards the controller chooses in their graveyard). */
function isGraveyardExileOffer(effect: Effect | undefined): boolean {
  return (
    effect?.kind === 'may' &&
    effect.effect.kind === 'moveToZone' &&
    effect.effect.to === 'exile' &&
    effect.effect.objects.kind === 'choose' &&
    effect.effect.objects.filter.zone === 'graveyard' &&
    effect.effect.objects.filter.controller === 'you'
  );
}

/**
 * "You may put a land card from your hand onto the battlefield. If you do, ... repeat this process." (Cultivator Colossus): each pass takes a land card out of the hand and puts it
 * onto the battlefield, so the repeat ends (`validateCard` asks the same).
 */
function isHandLandOffer(effect: Effect | undefined): boolean {
  const offer = effect?.kind === 'may' ? effect.effect : effect;
  return (
    offer?.kind === 'moveToZone' &&
    offer.to === 'battlefield' &&
    offer.objects.kind === 'choose' &&
    offer.objects.filter.zone === 'hand' &&
    offer.objects.filter.controller === 'you' &&
    offer.objects.filter.types?.join() === 'land' &&
    offer.objects.anyNumber === undefined &&
    offer.objects.count === undefined &&
    (effect?.kind === 'may' || offer.objects.optional === true)
  );
}

function lowerRepeatWhile(
  sentence: IrSentence,
  steps: readonly Step[],
  ctx: LowerContext,
): LowerResult<Effects> {
  const clauses = sentence.clauses;
  const last = clauses[clauses.length - 1];
  const [process] = steps;
  if (
    last === undefined ||
    sentence.condition === undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    clauses.some((c) => c.optional || c.condition !== undefined) ||
    process === undefined
  ) {
    return refuse(sentence);
  }
  // CR 608.2c, 115.10 (Sphinx's Tutelage): "target opponent mills two cards. If ..., repeat this process.": the target was chosen once, when the ability was put on the stack, and each
  // pass mills that same player; so a target is allowed when the only thing the process does with it is the mill that ends it. Any other choice of targets would be asked again.
  const processLast = process.effects[process.effects.length - 1];
  const targetedMill =
    ctx.targets.length === 1 &&
    steps.length === 1 &&
    process.effects.length === 1 &&
    processLast?.kind === 'mill' &&
    processLast.player.kind === 'target';
  if (ctx.targets.length > 0 && !targetedMill) return refuse(sentence);
  // Each pass takes cards out of a library, so the repeat ends (`validateCard` asks the same): a mill, or cards drawn before a clash (CR 701.30d, Hoarder's Greed).
  const processEffects = process.effects;
  const endsInMillOrClash =
    steps.length === 1 &&
    (processEffects[processEffects.length - 1]?.kind === 'mill' ||
      (processEffects[processEffects.length - 1]?.kind === 'clash' &&
        processEffects.some((e) => e.kind === 'draw')));
  // Squirreled Away deck, group 4 (Insatiable Frugivore): "Create a Food token, then you may exile three cards from your graveyard. If you do, repeat this process.": the whole of the
  // ability before the sentence is the process, and it ends in the offer of exiling cards of the graveyard, so each pass takes cards out of it and the repeat ends (`validateCard` asks the same).
  const all = steps.flatMap((step) => step.effects);
  const endsInOffer =
    all.length > 0 &&
    (isGraveyardExileOffer(all[all.length - 1]) || (all.length === 1 && isHandLandOffer(all[0])));
  if (!endsInMillOrClash && !endsInOffer) return refuse(sentence);
  const blocked = missingFeatures(['effect:repeatWhile']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  // The condition is read as the clause before it was lowered, which is the mill of the process (`ctx.milled`). "If you do" after the offer that ends the process is what the offer did.
  const needsOffer = sentence.condition.test.kind === 'didPrevious';
  if (needsOffer !== endsInOffer) return refuse(sentence);
  const didBlocked = needsOffer ? missingFeatures(['condition:didPrevious']) : [];
  if (didBlocked.length > 0) return { ...refuse(sentence), needs: didBlocked };
  const condition: LowerResult<Condition> = needsOffer
    ? { ok: true, value: { kind: 'didPrevious' }, rule: sentence.condition.rule }
    : lowerCondition(sentence.condition, false, ctx);
  if (!condition.ok) return condition;
  const beforeClauses = clauses.slice(0, -1);
  const before =
    beforeClauses.length === 0
      ? { ok: true as const, value: [], rule: last.rule }
      : lowerClauses(beforeClauses, ctx);
  if (!before.ok) return before;
  const effect: Effect = {
    kind: 'repeatWhile',
    effects: endsInMillOrClash ? process.effects : all,
    condition: condition.value,
    ...(before.value.length === 0 ? {} : { beforeAgain: before.value }),
  };
  return { ok: true, value: [effect], rule: last.rule };
}

/**
 * "You gain 3 life and you may return up to one target creature card from your graveyard to your hand." (Sword of Light and Shadow, CR 608.2d, 603.5): instructions that happen, then
 * one the controller may decline as it comes up: the engine's `may` of that last instruction (one of `MAY_KINDS`), after the others. Nothing follows the offer and no clause before it
 * is optional; null when the sentence is not such a one, a reading that does not fit is refused.
 */
function lowerAndMay(sentence: IrSentence, ctx: LowerContext): LowerResult<Effects> | null {
  const offer = sentence.clauses[sentence.clauses.length - 1];
  const before = sentence.clauses.slice(0, -1);
  if (
    offer === undefined ||
    before.length === 0 ||
    !offer.optional ||
    before.some((c) => c.optional) ||
    before[before.length - 1]?.connector !== 'and'
  ) {
    return null;
  }
  if (
    sentence.condition !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    offer.condition !== undefined ||
    offer.duration !== undefined
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:may']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const done = lowerClauses(before, ctx);
  if (!done.ok) return done;
  const offered = lowerClauses([{ ...offer, optional: false }], ctx);
  if (!offered.ok) return offered;
  const [only, ...more] = offered.value;
  if (only === undefined || more.length > 0 || !MAY_KINDS.has(only.kind)) return refuse(sentence);
  return {
    ok: true,
    value: [...done.value, { kind: 'may', effect: only }],
    rule: sentence.clauses[0]?.rule ?? sentence.rule,
  };
}

/**
 * "You may return another creature you control to its owner's hand, then put a number of +1/+1 counters equal to that creature's power on ~." (First Responder, CR 608.2d, 608.2h,
 * 113.7a, 400.7): the engine's `may` of the choosing return, then the counters, whose amount reads the returned creature as it last was on the battlefield (`movedFrom`; a declined
 * offer returns nothing, so the amount is 0). The "you may" of the trigger covers both clauses as the text is read; the second is not a question of its own. Only as the first
 * instruction of the body, where nothing before it can have moved something the amount would read; null when the sentence is not such an offer, any other reading is refused.
 */
function lowerMayShedAndTransform(
  sentence: IrSentence,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [shed, turn, ...more] = sentence.clauses;
  if (
    shed?.verb !== 'removeThoseCounters' ||
    turn?.verb !== 'transform' ||
    more.length > 0 ||
    !shed.optional
  ) {
    return null;
  }
  if (
    sentence.condition === undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    [shed, turn].some((c) => c.condition !== undefined || c.duration !== undefined)
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:may', 'effect:transform']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const guard = lowerCondition(sentence.condition, false, ctx);
  if (!guard.ok) return guard;
  const lowered = lowerClauses(
    [shed, turn].map((c) => ({ ...c, optional: false })),
    ctx,
  );
  if (!lowered.ok) return lowered;
  if (lowered.value.length !== 2) return refuse(sentence);
  return {
    ok: true,
    value: [
      {
        kind: 'conditional',
        condition: guard.value,
        effect: { kind: 'may', effect: { kind: 'sequence', effects: lowered.value } },
      },
    ],
    rule: shed.rule,
  };
}

function lowerMayReturnThen(sentence: IrSentence, ctx: LowerContext): LowerResult<Effects> | null {
  const [offer, then, ...more] = sentence.clauses;
  if (
    offer?.verb !== 'return' ||
    then?.verb !== 'addCounters' ||
    more.length > 0 ||
    !offer.optional ||
    !then.optional ||
    offer.connector !== 'then'
  ) {
    return null;
  }
  const objects = offer.args.objects;
  if (
    sentence.condition !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    offer.condition !== undefined ||
    offer.duration !== undefined ||
    then.condition !== undefined ||
    then.duration !== undefined ||
    ctx.lowered > 0 ||
    objects?.kind !== 'noun' ||
    objects.ref === undefined
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:may', 'selector:movedFrom']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const returned = lowerClauses([{ ...offer, optional: false }], ctx);
  if (!returned.ok) return returned;
  const [only, ...rest] = returned.value;
  if (only?.kind !== 'moveToZone' || only.objects.kind !== 'choose' || rest.length > 0) {
    return refuse(sentence);
  }
  ctx.movedFromRef = objects.ref;
  const counters = lowerClauses([{ ...then, optional: false }], ctx);
  ctx.movedFromRef = null;
  if (!counters.ok) return counters;
  const [put, ...others] = counters.value;
  if (put?.kind !== 'addCounters' || others.length > 0) return refuse(sentence);
  return { ok: true, value: [{ kind: 'may', effect: only }, put], rule: offer.rule };
}

/**
 * "You may shuffle." (Ponder, stage P63, D-216, CR 608.2d, 701.24): a sentence of one optional instruction, with no "if you do" after it, is the engine's `may`
 * of that instruction, asked as it comes up. Only the instructions of `LONE_MAY_KINDS`; null when the sentence is not such an offer.
 */
function lowerLoneMay(
  sentence: IrSentence,
  ctx: LowerContext,
  next?: IrSentence,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  // Cosima, God of the Voyage (CR 608.2c, 608.2d, 122.6): "you may put a voyage counter on ~. If you don't, ...": the counter put is the one instruction the question is about, and the sentence after
  // it (`lowerYouDont`) reads whether it was put (the engine's `may` of `addCounters` counts the counters put).
  if (
    clause?.verb === 'addCounters' &&
    clause.optional &&
    more.length === 0 &&
    next?.condition?.test.kind === 'youDont'
  ) {
    const blockedCounter = missingFeatures(['effect:may']);
    if (blockedCounter.length > 0) return { ...refuse(sentence), needs: blockedCounter };
    if (
      sentence.condition !== undefined ||
      sentence.instead === true ||
      sentence.where !== undefined ||
      sentence.reflexive === true ||
      sentence.delayed !== undefined ||
      sentence.mayBy !== undefined ||
      clause.condition !== undefined ||
      clause.duration !== undefined
    ) {
      return refuse(sentence);
    }
    const put = lowerClauses([{ ...clause, optional: false }], ctx);
    if (!put.ok) return put;
    const [counters, ...others] = put.value;
    if (counters?.kind !== 'addCounters' || others.length > 0) return refuse(sentence);
    return { ok: true, value: [{ kind: 'may', effect: counters }], rule: clause.rule };
  }
  // T'Pring, Never Parted (CR 701.14, 608.2d): "You may have the chosen creatures fight each other." before the delayed draw of the creatures that fought: the engine's `may` of the `fight`,
  // whose doing "if you do" reads (CR 701.14b: nothing fights unless both are still creatures on the battlefield).
  if (
    clause?.verb === 'fightChosen' &&
    clause.optional &&
    more.length === 0 &&
    next?.delayed?.step === 'fightersDie'
  ) {
    if (
      sentence.condition !== undefined ||
      sentence.instead === true ||
      sentence.where !== undefined ||
      sentence.reflexive === true ||
      sentence.delayed !== undefined ||
      sentence.mayBy !== undefined ||
      clause.condition !== undefined ||
      clause.duration !== undefined
    ) {
      return refuse(sentence);
    }
    const blockedFight = missingFeatures(['effect:may']);
    if (blockedFight.length > 0) return { ...refuse(sentence), needs: blockedFight };
    const fight = lowerClauses([{ ...clause, optional: false }], ctx);
    if (!fight.ok) return fight;
    const [fightOnly, ...fightRest] = fight.value;
    if (fightOnly?.kind !== 'fight' || fightRest.length > 0) return refuse(sentence);
    return { ok: true, value: [{ kind: 'may', effect: fightOnly }], rule: clause.rule };
  }
  // Merciful Mandate (CR 724.2, 608.2d): "If it's a combat phase, you may end the combat phase.": the engine's `may` of `endCombatPhase`, under the test of the phase.
  if (clause?.verb === 'endCombatPhase' && clause.optional && more.length === 0) {
    if (
      (sentence.condition !== undefined && sentence.condition.test.kind !== 'yourCombatPhase') ||
      sentence.instead === true ||
      sentence.where !== undefined ||
      sentence.reflexive === true ||
      sentence.delayed !== undefined ||
      clause.condition !== undefined ||
      clause.duration !== undefined
    ) {
      return refuse(sentence);
    }
    const blockedEnd = missingFeatures(['effect:may', 'effect:conditional']);
    if (blockedEnd.length > 0) return { ...refuse(sentence), needs: blockedEnd };
    const end = lowerClauses([{ ...clause, optional: false }], ctx);
    if (!end.ok) return end;
    const [endOnly, ...endRest] = end.value;
    if (endOnly?.kind !== 'endCombatPhase' || endRest.length > 0) return refuse(sentence);
    const offer: Effect = { kind: 'may', effect: endOnly };
    if (sentence.condition === undefined) return { ok: true, value: [offer], rule: clause.rule };
    const guard = lowerCondition(sentence.condition, false, ctx);
    if (!guard.ok) return guard;
    return {
      ok: true,
      value: [{ kind: 'conditional', condition: guard.value, effect: offer }],
      rule: clause.rule,
    };
  }
  // Karn, the Great Creator (CR 608.2d): "you may reveal ... or choose ... Put that card into your hand": the choice of no card is the declined offer, so no `may` of its own is asked.
  if (clause?.verb === 'takeOwnedArtifactFromExile' && clause.optional && more.length === 0) {
    if (sentence.condition !== undefined || sentence.instead === true) return refuse(sentence);
    return lowerClauses([{ ...clause, optional: false }], ctx);
  }
  // Firebender Ascension (CR 608.2c, 608.2d): "Then if it has four or more quest counters on it, you may copy that ability.": the engine's `may` of the copy, under the test of the counters.
  if (
    clause?.verb === 'copySpell' &&
    clause.optional &&
    more.length === 0 &&
    sentence.condition?.test.kind === 'objectMatches' &&
    sentence.instead !== true &&
    sentence.where === undefined &&
    sentence.reflexive !== true &&
    sentence.delayed === undefined &&
    clause.condition === undefined &&
    clause.duration === undefined
  ) {
    const blockedCopy = missingFeatures(['effect:may', 'effect:conditional']);
    if (blockedCopy.length > 0) return { ...refuse(sentence), needs: blockedCopy };
    const guard = lowerCondition(sentence.condition, false, ctx);
    if (!guard.ok) return guard;
    const copy = lowerClauses([{ ...clause, optional: false }], ctx);
    if (!copy.ok) return copy;
    const [copyOnly, ...copyRest] = copy.value;
    if (copyOnly?.kind !== 'copySpell' || copyRest.length > 0) return refuse(sentence);
    return {
      ok: true,
      value: [
        { kind: 'conditional', condition: guard.value, effect: { kind: 'may', effect: copyOnly } },
      ],
      rule: clause.rule,
    };
  }
  // Issue 100 (CR 608.2g): "..., you may cast a spell ... without paying its mana cost": the free cast asks the controller itself (and may be declined), so the "you may" of the
  // trigger that made the clause optional is already said by the engine's `castFree`, not a `may` of its own (whose answer `didPrevious` could not read).
  if (
    (clause?.verb === 'castFree' ||
      clause?.verb === 'castHandOrGraveyardForLife' ||
      clause?.verb === 'castChosenGraveyardSpell' ||
      // Summon: Esper Valigarmanda (CR 608.2g): "You may cast an instant or sorcery card exiled with ~, and mana of any type can be spent to cast that spell."
      clause?.verb === 'castExiledWithPaying' ||
      // Mind's Dilation (CR 608.2g): "If it's a nonland card, you may cast it without paying its mana cost" after the exile of the top card: the engine's `castFree` of that card, under the test.
      (clause?.verb === 'castMovedFree' && sentence.condition?.test.kind === 'objectMatches')) &&
    clause.optional &&
    more.length === 0
  ) {
    // Death Toll deck, group D (CR 608.2c): "Then if there are twenty or more cards in your graveyard, you may play the exiled card without paying its mana cost.": a test of the
    // game the sentence starts with, which the engine's `conditional` runs the free cast under (the cast is the controller's to decline, as with no test). Any other test (what an
    // offer before it did, a kicker) is still refused here, never guessed.
    const test = sentence.condition?.test.kind;
    const stateTest =
      test === 'cardsInGraveyard' ||
      test === 'amountIs' ||
      test === 'control' ||
      // The card the exile of the top card took ("it"): read when the instruction comes up.
      (clause.verb === 'castMovedFree' && test === 'objectMatches');
    if (
      (sentence.condition !== undefined && !stateTest) ||
      sentence.instead === true ||
      // Epistolary Librarian (CR 107.3c): the "where X is ..." of a free cast limited to "mana value X or less" is read by the lowering of the cast itself.
      (sentence.where !== undefined && clause.verb !== 'castFree')
    ) {
      return refuse(sentence);
    }
    let guard: Condition | null = null;
    if (sentence.condition !== undefined) {
      const blocked = missingFeatures(['effect:conditional']);
      if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
      const lowered = lowerCondition(sentence.condition, false, ctx);
      if (!lowered.ok) return lowered;
      guard = lowered.value;
    }
    const play = clause.args.play;
    const offered =
      play?.kind !== 'flag'
        ? clause
        : {
            ...clause,
            args: {
              ...clause.args,
              mayWritten: { kind: 'flag' as const, value: true, span: play.span, rule: play.rule },
            },
          };
    // The lowering of `castMovedFree` asks for the "you may", which is the engine's own question (`acceptsOptional`).
    const cast = lowerClauses(
      [clause.verb === 'castMovedFree' ? offered : { ...offered, optional: false }],
      ctx,
    );
    if (!cast.ok || guard === null) return cast;
    return {
      ok: true,
      value: [{ kind: 'conditional', condition: guard, effect: oneEffect(cast.value) }],
      rule: cast.rule,
    };
  }
  // Springheart Nantuko (CR 118.3, 608.2c): "you may pay {1}{G} if ~ is attached to a creature you control. If you do, ... If you didn't create a token this way, ...": the payment is the
  // offer itself (the engine's `mayPay`, which asks its own question), so it is not wrapped in a `may`; the lowering requires the "you may" (`offered`).
  if (clause?.verb === 'mayPayIfAttachedCopyElseToken' && clause.optional && more.length === 0) {
    if (
      sentence.condition !== undefined ||
      sentence.instead === true ||
      sentence.where !== undefined
    ) {
      return refuse(sentence);
    }
    const offered = { kind: 'flag' as const, value: true, span: clause.span, rule: clause.rule };
    return lowerClauses([{ ...clause, optional: false, args: { ...clause.args, offered } }], ctx);
  }
  // Limit Break deck (Yuffie, Materia Hunter; CR 608.2d, 701.3): "Then you may attach an Equipment you control to ~.": the choice of none or one Equipment is the offer itself (the engine's
  // `chooseObjects` of up to one, and an `attach` of nothing does nothing), so it is not wrapped in a `may`.
  if (clause?.verb === 'attachOwnToSelf' && clause.optional && more.length === 0) {
    if (
      sentence.condition !== undefined ||
      sentence.instead === true ||
      sentence.where !== undefined
    ) {
      return refuse(sentence);
    }
    return lowerClauses([{ ...clause, optional: false }], ctx);
  }
  // Issue 102 (Teval, the Balanced Scale): "Then you may return a land card from your graveyard to the battlefield tapped.": a card chosen from the graveyard, the choice of none or one is
  // the offer itself (the engine's `moveToZone` of a `choose` with `optional`), so it is not wrapped in a `may`.
  if (clause?.verb === 'putFromZone' && clause.optional && more.length === 0) {
    // Mr. Foxglove (CR 608.2c): "If you didn't draw cards this way, you may put a creature card from your hand onto the battlefield.": what the draw before it did, the engine's
    // `conditional` around the offer. Any other test is still refused here, never guessed.
    const test = sentence.condition?.test.kind;
    if (
      (sentence.condition !== undefined && test !== 'notDrewThisWay') ||
      sentence.instead === true ||
      sentence.where !== undefined
    ) {
      return refuse(sentence);
    }
    let guard: Condition | null = null;
    if (sentence.condition !== undefined) {
      const blocked = missingFeatures(['effect:conditional']);
      if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
      const lowered = lowerCondition(sentence.condition, false, ctx);
      if (!lowered.ok) return lowered;
      guard = lowered.value;
    }
    const may = { kind: 'flag' as const, value: true, span: clause.span, rule: clause.rule };
    const put = lowerClauses([{ ...clause, optional: false, args: { ...clause.args, may } }], ctx);
    if (!put.ok || guard === null) return put;
    return {
      ok: true,
      value: [{ kind: 'conditional', condition: guard, effect: oneEffect(put.value) }],
      rule: put.rule,
    };
  }
  if (
    clause === undefined ||
    more.length > 0 ||
    !clause.optional ||
    (clause.verb !== 'shuffle' && clause.verb !== 'mill')
  ) {
    return null;
  }
  const blocked = missingFeatures(['effect:may']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  if (
    sentence.condition !== undefined ||
    sentence.instead === true ||
    sentence.where !== undefined
  ) {
    return refuse(sentence);
  }
  const lowered = lowerClauses([{ ...clause, optional: false }], ctx);
  if (!lowered.ok) return lowered;
  const [only, ...rest] = lowered.value;
  if (only === undefined || rest.length > 0 || !LONE_MAY_KINDS.has(only.kind)) {
    return refuse(sentence);
  }
  return { ok: true, value: [{ kind: 'may', effect: only }], rule: clause.rule };
}

/**
 * "You may discard a card. If you do, draw a card." and "You may exile it. When you do, return target creature card from your
 * graveyard to your hand." (stage P30, D-135, CR 608.2c, 603.12, 701.48a): the offer is the engine's `may` of one instruction, and
 * the sentence after it is a `conditional` on `didPrevious` (what the offer did, counted: an empty hand discards nothing) or a
 * `reflexive` triggered ability (CR 603.12), which chooses its own targets when it goes on the stack. The offer is one sentence whose
 * instructions the text made optional with "you may", the answer to it is asked as it comes up (`confirmOptional`). Null when the
 * sentence is not such an offer (the offer to pay is `lowerMayPay`'s); a reading that does not fit is refused, never guessed.
 */
function lowerMay(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): (LowerResult<Effects> & { readonly last?: number }) | null {
  const next = sentences[i + 1];
  // Death Toll deck, group D (CR 608.2c, 701.8): "you may destroy another target creature. If a creature is destroyed this way, ...": the sentence after the offer runs when
  // the destroy really destroyed a permanent.
  const destroyed = next?.condition?.test.kind === 'destroyedThisWay';
  // CR 608.2c, 400.7j (Deathgorge Scavenger): "you may exile target card from a graveyard. If a creature card is exiled this way, ...": the sentence after the offer tests the card the exile moved.
  const exiled = next?.condition?.test.kind === 'exiledThisWay';
  // Ravenous Rotbelly (CR 603.12): "you may sacrifice up to three Zombies. When you sacrifice one or more Zombies this way, ...": the offer is the engine's `may`, and `lowerAfterSacrifice` reads the sentence after it.
  const sacrificed = next?.afterSacrifice !== undefined;
  const follows =
    next?.condition?.test.kind === 'didPrevious' ||
    next?.reflexive === true ||
    destroyed ||
    exiled ||
    sacrificed;
  // The sentence after the offer may ask the players itself ("If you do, each opponent may ..."): `lowerPlayersMay` reads it.
  if (next === undefined || !follows) return null;
  // Strax (CR 603.12, 701.13): "Choose a player at random. When you do, ...": the choice is not offered, it is made, and the reflexive ability's "that player" is the player chosen.
  const [first, ...others] = sentence.clauses;
  if (
    next?.reflexive === true &&
    sentences.length === i + 2 &&
    others.length === 0 &&
    first?.verb === 'choosePlayerAtRandom' &&
    !first.optional
  ) {
    const chosen = lowerClauses(sentence.clauses, ctx);
    if (!chosen.ok) return chosen;
    const then = lowerReflexive(next, ctx, true);
    if (!then.ok) return then;
    return { ok: true, value: [...chosen.value, then.value], rule: first.rule, last: i + 1 };
  }
  // Ancient Brass Dragon (CR 603.12, 706.2): "roll a d20. When you do, ...": the roll is not offered, it is made, and the reflexive ability reads its result.
  if (
    next?.reflexive === true &&
    sentences.length === i + 2 &&
    others.length === 0 &&
    first?.verb === 'roll' &&
    !first.optional
  ) {
    const blocked = missingFeatures(['effect:reflexive', 'ability:reflexiveRoll']);
    if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
    const rolled = lowerClauses(sentence.clauses, ctx);
    if (!rolled.ok) return rolled;
    const then = lowerReflexiveBody(next, [], ctx);
    if (!then.ok) return then;
    if (then.value.kind !== 'reflexive') return refuse(next);
    return {
      ok: true,
      value: [...rolled.value, { ...then.value, afterRoll: true }],
      rule: first.rule,
      last: i + 1,
    };
  }
  if (
    !sentence.clauses.every((c) => c.optional) ||
    sentence.clauses.some((c) => c.verb === 'pay')
  ) {
    return null;
  }
  if (exiled) {
    // The condition reads the one object the exile moved: the offer must be one exile of a target (anything else is refused, never guessed).
    const [only] = sentence.clauses;
    if (sentence.clauses.length !== 1 || only?.verb !== 'exile') return refuse(sentence);
  }
  if (destroyed) {
    // The condition says "a creature": the engine counts every permanent the destroy destroyed, so the offer must name creatures only (anything else is refused, never guessed).
    const [only] = sentence.clauses;
    const objects = only?.args.objects;
    if (
      sentence.clauses.length !== 1 ||
      only?.verb !== 'destroy' ||
      objects?.kind !== 'noun' ||
      objects.filter.types?.join() !== 'creature' ||
      objects.filter.anyOf !== undefined
    ) {
      return refuse(sentence);
    }
  }
  const reflexive = next.reflexive === true;
  const followNeeds: readonly FeatureRef[] = sacrificed
    ? ['effect:reflexive']
    : [
        reflexive ? 'effect:reflexive' : 'condition:didPrevious',
        ...(reflexive ? [] : (['effect:conditional'] as const)),
      ];
  const blocked = missingFeatures(['effect:may', ...followNeeds]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  if (sentence.condition !== undefined || sentence.instead === true) return refuse(sentence);
  // Armix, Filigree Thrasher (CR 107.3c, 603.12): "..., where X is ..." of the reflexive ability defines the X its own clauses read (read below), as it does in `lowerDoneReflexive`.
  // Bebop, Skull & Crossbones (CR 107.3c, 122.1; ruling: X is calculated only once): "you may draw X cards, where X is the number of counters on ~. If you do, you lose X life.": the number
  // of counters on the permanent itself, which an offer to draw cards cannot change, so reading it again for the sentence after the offer gives the same number.
  const stableWhere =
    !reflexive &&
    sentence.where?.kind === 'countersOn' &&
    sentence.where.of.det === 'self' &&
    sentence.where.counter === undefined &&
    sentence.clauses.every((c) => c.verb === 'draw');
  if (
    (sentence.where !== undefined && !stableWhere) ||
    (next.where !== undefined &&
      !reflexive &&
      (next.mayBy !== undefined || next.clauses.some((c) => c.verb === 'repeatProcessAgain'))) ||
    next.instead === true
  ) {
    return refuse(next);
  }
  // Barrowgoyf (CR 608.2d): "If you do, you may put a creature card from among them into your hand": the choice of none or one card is the offer of the sentence (`lower.put-from-among`).
  // Strefan, Maurer Progenitor (CR 608.2d): "If you do, you may put a Vampire card from your hand onto the battlefield tapped and attacking": the engine's choice of none or one card (the
  // `moveToZone` of a `choose` with `optional`) is the offer itself, so a put after "if you do" is not wrapped in a `may` of its own.
  // Living Lore (CR 608.2g): "you may sacrifice it. If you do, you may cast the exiled card without paying its mana cost": the engine's `castFree` asks the controller itself and may be
  // declined, so its "you may" is no `may` of its own, as in a trigger that offers the cast.
  if (
    next.clauses.some(
      (c) =>
        c.optional &&
        c.verb !== 'putFromAmong' &&
        c.verb !== 'exileFromAmongMilled' &&
        c.verb !== 'putFromZone' &&
        c.verb !== 'castFree' &&
        // Kaito, Dancing Shadow (CR 606.3): "If you do, you may activate loyalty abilities of ~ twice this turn ...": a permission, no question.
        c.verb !== 'loyaltyTwiceThisTurn',
    )
  ) {
    return refuse(next);
  }
  if (reflexive && next.clauses.some((c) => c.verb === 'putFromZone' && c.optional)) {
    return refuse(next);
  }
  // A reflexive ability is the last effect of its sequence (`validateCard`): the sentences after the one of "When you do" are part of it (Kitt Kanto, Mayhem Diva: "... gains trample
  // until end of turn. Goad that creature."), as they are for `lowerMayPay`.
  const reflexiveRest = reflexive ? sentences.slice(i + 2) : [];
  const offered = lowerClauses(
    // Lorehold group 1: "you may exile one of them from your graveyard" keeps its "you may": the engine's choice of none or one card is that offer.
    sentence.clauses.map((c) => ({
      ...c,
      // Issue 104: "you may exile a creature card from your graveyard" is a choice of none or one card, the offer itself.
      // Death Toll deck (Winter): "you may exile any number of cards from your graveyard with four or more card types among them" is the same kind of offer (none, or the cards chosen).
      optional:
        (c.verb === 'exileOneOfThem' ||
          c.verb === 'exileChosenCard' ||
          // Undead Unleashed deck (Shadow Kin): "you may exile a creature card from among the cards milled this way. If you do, ...": the choice of none or one card is the offer.
          c.verb === 'exileFromAmongMilled' ||
          c.verb === 'exileGraveyardCardTypes') &&
        c.optional,
    })),
    ctx,
  );
  if (!offered.ok) return offered;
  const [only, ...more] = offered.value;
  // "You may tap X untapped Myr you control. If you do, ..." (stage P31, D-140, CR 701.26a): the choice of any number of them is the
  // offer itself (tapping none is declining it, and is not "doing it"), so the tap is not wrapped in a question of its own.
  const chooseAny =
    (only?.kind === 'tap' && only.objects.kind === 'choose' && only.objects.anyNumber) ||
    only?.kind === 'exileFromTriggerCards' ||
    // Nightshade Assassin (CR 701.20a, 608.2d): "you may reveal X black cards in your hand. If you do, ...": the choice of any number of the cards (none is declining) is the offer itself.
    (only?.kind === 'handCards' && (only.anyNumber === true || only.upTo === true)) ||
    (only?.kind === 'moveToZone' &&
      only.to === 'exile' &&
      only.objects.kind === 'choose' &&
      only.objects.optional === true);
  // "you may destroy ... If a creature is destroyed this way": checked above to be a destroy of creatures, which is the offer here, and not an offer "if you do" may read.
  const mayDestroy = destroyed && only?.kind === 'destroy';
  if (
    only === undefined ||
    more.length > 0 ||
    (!MAY_KINDS.has(only.kind) && !chooseAny && !mayDestroy)
  ) {
    return refuse(sentence);
  }
  const may: Effect = chooseAny ? only : { kind: 'may', effect: only };
  // The offer is a sacrifice the controller chooses: what the sentence after it names is checked against it by `lowerAfterSacrifice`, which reads that sentence next.
  if (sacrificed) {
    if (only.kind !== 'sacrifice') return refuse(sentence);
    return { ok: true, value: [may], rule: sentence.clauses[0]?.rule ?? sentence.rule, last: i };
  }
  // Squirreled Away deck, group 4 (Insatiable Frugivore): "..., then you may exile three cards from your graveyard. If you do, repeat this process.": the sentence after the offer is the
  // repeat of the whole process, which `lowerRepeatWhile` reads with the offer, so only the offer is taken here.
  if (!reflexive && next.clauses.some((c) => c.verb === 'repeatProcessAgain')) {
    return { ok: true, value: [may], rule: sentence.clauses[0]?.rule ?? sentence.rule, last: i };
  }
  if (!reflexive && next.mayBy !== undefined) {
    // "You may sacrifice a creature. If you do, each opponent may sacrifice a permanent of their choice that shares a card type with it. For each opponent who doesn't, ..." (Meren deck,
    // Braids; CR 608.2c, 608.2d, 101.4): the sentence after the offer asks the players, in turn order, and what is done for those who decline is the sentence after that.
    const asking = lowerPlayersMay(next, sentences, i + 1, ctx, true);
    if (asking === null) return refuse(next);
    if (!asking.result.ok) return asking.result;
    return {
      ok: true,
      value: [
        may,
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: oneEffect(asking.result.value),
        },
      ],
      rule: sentence.clauses[0]?.rule ?? sentence.rule,
      last: asking.last,
    };
  }
  if (!reflexive) {
    // "Tap X untapped Myr you control. If you do, ~ gets +X/+0 ...": X is the number tapped (the engine's `thisWay` `tapped`).
    const tapX = sentence.clauses.some(
      (c) =>
        c.verb === 'tapChosen' &&
        c.args.objects?.kind === 'noun' &&
        c.args.objects.count?.kind === 'x',
    );
    // Nightshade Assassin (CR 107.3, 701.20a): "you may reveal X black cards in your hand. If you do, target creature gets -X/-X": X is the number of cards revealed (the engine's `moved`).
    const revealX = sentence.clauses.some(
      (c) =>
        c.verb === 'revealAnyFromHand' &&
        c.args.objects?.kind === 'noun' &&
        c.args.objects.count?.kind === 'x',
    );
    const outer = ctx.xIs;
    if (tapX) {
      ctx.xIs = {
        amount: { kind: 'thisWay', what: 'tapped', words: [], span: next.span },
        used: false,
      };
    }
    if (revealX) ctx.xIs = { amount: { kind: 'movedCount', span: next.span }, used: false };
    // Disciple of Freyalise (CR 107.3c, 608.2c): "you may sacrifice another creature. If you do, you gain X life and draw X cards, where X is that creature's power.": the ", where X is"
    // of the sentence after the offer defines the X its clauses read, worked out as they resolve.
    const whereAmount = next.where;
    if (whereAmount !== undefined && tapX) return refuse(next);
    const defined =
      whereAmount === undefined
        ? null
        : {
            amount: whereAmount,
            used: false,
            lower: () => {
              const outerWhere = ctx.xIs;
              ctx.xIs = null;
              try {
                return lowerAmount(whereAmount, ctx, 'body.sentence');
              } finally {
                ctx.xIs = outerWhere;
              }
            },
          };
    if (defined !== null) ctx.xIs = defined;
    // Barrowgoyf (CR 701.17a, 608.2c): "you may mill that many cards. If you do, you may put a creature card from among them into your hand": "them" are the cards of the offered mill.
    ctx.milled = only.kind === 'mill' && only.player.kind === 'you';
    const after = lowerClauses(
      next.clauses.map((c) =>
        c.verb === 'putFromZone' && c.optional
          ? {
              ...c,
              optional: false,
              args: {
                ...c.args,
                may: { kind: 'flag' as const, value: true, span: c.span, rule: c.rule },
              },
            }
          : // Living Lore: the free cast is the controller's to decline, which the engine's `castFree` asks itself (`mayWritten` says the text offered it).
            c.verb === 'castFree' && c.optional
            ? {
                ...c,
                optional: false,
                args: {
                  ...c.args,
                  mayWritten: { kind: 'flag' as const, value: true, span: c.span, rule: c.rule },
                },
              }
            : c,
      ),
      ctx,
    );
    ctx.milled = false;
    ctx.xIs = outer;
    if (!after.ok) return after;
    if (defined !== null) {
      if (!defined.used) return refuse(next);
      ctx.xDefined = true;
    }
    // "If a creature is destroyed this way": what the destroy counted, not whether the offer was accepted (an indestructible target is accepted and not destroyed).
    const test = next.condition === undefined ? null : lowerCondition(next.condition, false, ctx);
    const readsTest = destroyed || exiled;
    if (readsTest && (test === null || !test.ok)) return test ?? refuse(next);
    const conditional: Effect = {
      kind: 'conditional',
      condition: readsTest && test?.ok === true ? test.value : { kind: 'didPrevious' },
      effect: oneEffect(after.value),
    };
    return {
      ok: true,
      value: [may, conditional],
      rule: sentence.clauses[0]?.rule ?? sentence.rule,
    };
  }
  const whereAmount = next.where;
  const defined =
    whereAmount === undefined
      ? null
      : {
          amount: whereAmount,
          used: false,
          lower: () => {
            const outerWhere = ctx.xIs;
            ctx.xIs = null;
            try {
              return lowerAmount(whereAmount, ctx, 'body.sentence');
            } finally {
              ctx.xIs = outerWhere;
            }
          },
        };
  const outerX = ctx.xIs;
  if (defined !== null) ctx.xIs = defined;
  if (defined !== null && reflexiveRest.length > 0) return refuse(next);
  const effect =
    reflexiveRest.length === 0
      ? lowerReflexive(next, ctx)
      : lowerReflexiveBody(next, reflexiveRest, ctx);
  ctx.xIs = outerX;
  if (!effect.ok) return effect;
  if (defined !== null) {
    if (!defined.used) return refuse(next);
    ctx.xDefined = true;
  }
  return {
    ok: true,
    value: [may, effect.value],
    rule: sentence.clauses[0]?.rule ?? sentence.rule,
    ...(reflexiveRest.length > 0 ? { last: sentences.length - 1 } : {}),
  };
}

/**
 * "If it has mana value 3 or less, you may put it onto the battlefield. If you don't put it onto the battlefield, put it into your hand." (Cosmic Rebirth, D-403, CR 608.2c,
 * 608.2d, 400.3): two sentences, the first an offer to put a card a target phrase of the text named onto the battlefield (with a test before it, or without), the second what is done
 * when that did not happen: the player declined, the test failed (the offer was never made) or the card could not enter. So the effect is the engine's `may` of the move and a
 * `conditional` on "not `didPrevious`" for the other instruction; with a test the whole is `conditional(test, [may(A), conditional(not didPrevious, B)], else B)`, so that when the
 * test fails the second sentence is done without anything of the offer to read (`didPrevious` after an offer that was not made would read what an earlier instruction did).
 * Null when the sentence after is not "If you don't put it onto the battlefield, ..."; a pair of another shape is refused, never guessed.
 */
function lowerMayElse(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const next = sentences[i + 1];
  if (next?.condition?.test.kind !== 'notPutOntoBattlefield') return null;
  const [offer, ...more] = sentence.clauses;
  const [other, ...moreOther] = next.clauses;
  if (
    offer === undefined ||
    other === undefined ||
    more.length > 0 ||
    moreOther.length > 0 ||
    !offer.optional ||
    other.optional ||
    offer.verb !== 'putMovedOntoBattlefield' ||
    other.verb !== 'putItIntoHand' ||
    offer.condition !== undefined ||
    offer.duration !== undefined ||
    sentence.instead === true ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    next.instead === true ||
    next.where !== undefined ||
    next.reflexive === true ||
    next.delayed !== undefined ||
    next.mayBy !== undefined
  ) {
    return refuse(next);
  }
  const blocked = missingFeatures([
    'effect:may',
    'effect:conditional',
    'condition:didPrevious',
    'condition:not',
  ]);
  if (blocked.length > 0) return { ...refuse(next), needs: blocked };
  const test =
    sentence.condition === undefined ? undefined : lowerCondition(sentence.condition, false, ctx);
  if (test !== undefined && !test.ok) return test;
  const offered = lowerClauses([{ ...offer, optional: false }], ctx);
  if (!offered.ok) return offered;
  const instead = lowerClauses([other], ctx);
  if (!instead.ok) return instead;
  const [move, ...rest] = offered.value;
  const [otherwise, ...restOther] = instead.value;
  if (
    move === undefined ||
    otherwise === undefined ||
    rest.length > 0 ||
    restOther.length > 0 ||
    !MAY_KINDS.has(move.kind)
  ) {
    return refuse(sentence);
  }
  const offerThenOther: Effect[] = [
    { kind: 'may', effect: move },
    {
      kind: 'conditional',
      condition: { kind: 'not', term: { kind: 'didPrevious' } },
      effect: otherwise,
    },
  ];
  const value: Effect[] =
    test === undefined
      ? offerThenOther
      : [
          {
            kind: 'conditional',
            condition: test.value,
            effect: { kind: 'sequence', effects: offerThenOther },
            else: otherwise,
          },
        ];
  return { ok: true, value, rule: offer.rule };
}

/**
 * "Return that card to the battlefield under its owner's control. If you do, discard cards equal to that creature's toughness." (Vanish into Memory; CR 603.7c, 608.2c, 400.7): the
 * sentence after a delayed return of the card an exile moved, folded into the delayed ability as a `conditional` on `didPrevious`. Its one instruction is a discard by the controller of
 * a number read from "that creature", the permanent the return put onto the battlefield (`moved` in the ability). Null when the next sentence is not "If you do"; any other shape refused.
 */
function lowerDelayedIfYouDo(
  done: Effects,
  next: IrSentence | undefined,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  if (next?.condition?.test.kind !== 'didPrevious') return null;
  const [move, ...more] = done;
  // Spinal Embrace (CR 701.21a, 608.2c, 608.2h, 113.7a): "At the beginning of the next end step, sacrifice it. If you do, you gain life equal to its toughness.": the second sentence is part of
  // the delayed ability, run only when the sacrifice happened; "its toughness" is that of the permanent as it last was on the battlefield, the engine's `sacrificed`.
  if (move?.kind === 'sacrifice' && move.objects.kind === 'target') {
    if (
      more.length > 0 ||
      next.delayed !== undefined ||
      next.where !== undefined ||
      next.reflexive === true ||
      next.instead === true ||
      next.mayBy !== undefined ||
      next.clauses.some((c) => c.optional)
    ) {
      return refuse(next);
    }
    const blockedSacrificed = missingFeatures([
      'effect:conditional',
      'condition:didPrevious',
      'selector:sacrificed',
    ]);
    if (blockedSacrificed.length > 0) return { ...refuse(next), needs: blockedSacrificed };
    const target = move.objects;
    const gain = lowerClauses(next.clauses, ctx);
    if (!gain.ok) return gain;
    const [life, ...restGain] = gain.value;
    if (
      life?.kind !== 'gainLife' ||
      restGain.length > 0 ||
      life.player.kind !== 'you' ||
      typeof life.amount !== 'object' ||
      life.amount.kind !== 'toughnessOf' ||
      life.amount.of.kind !== 'target' ||
      life.amount.of.id !== target.id
    ) {
      return refuse(next);
    }
    const gained: Effect = { ...life, amount: { kind: 'toughnessOf', of: { kind: 'sacrificed' } } };
    return {
      ok: true,
      value: [move, { kind: 'conditional', condition: { kind: 'didPrevious' }, effect: gained }],
      rule: gain.rule,
    };
  }
  if (
    move?.kind !== 'moveToZone' ||
    move.objects.kind !== 'moved' ||
    move.to !== 'battlefield' ||
    more.length > 0 ||
    next.delayed !== undefined ||
    next.where !== undefined ||
    next.reflexive === true ||
    next.instead === true ||
    next.mayBy !== undefined ||
    next.clauses.some((c) => c.optional)
  ) {
    return refuse(next);
  }
  const blocked = missingFeatures(['effect:conditional', 'condition:didPrevious']);
  if (blocked.length > 0) return { ...refuse(next), needs: blocked };
  const then = lowerClauses(next.clauses, ctx);
  if (!then.ok) return then;
  const [discard, ...rest] = then.value;
  if (
    discard?.kind !== 'discard' ||
    rest.length > 0 ||
    discard.player.kind !== 'you' ||
    typeof discard.count !== 'object' ||
    discard.count.kind !== 'toughnessOf' ||
    discard.count.of.kind !== 'target'
  ) {
    return refuse(next);
  }
  const returned: Effect = {
    ...discard,
    count: { kind: 'toughnessOf', of: { kind: 'moved' } },
  };
  return {
    ok: true,
    value: [move, { kind: 'conditional', condition: { kind: 'didPrevious' }, effect: returned }],
    rule: then.rule,
  };
}

/**
 * "At the beginning of the next end step, put it on the bottom of your library. When you do, draw a card." (U.S.S. Farragut, Bold Explorer; CR 603.7c, 603.12, 401.3): the sentence of
 * "When you do" after a delayed put of the card an instruction before it put onto the battlefield (`moved`) into a library is the reflexive ability that put creates when it moved a card
 * (`ifMoved`, carrying it). Its one instruction is a draw by the controller. Null when the next sentence is not a reflexive one; any other shape is refused, never guessed.
 */
function lowerDelayedReflexive(
  done: Effects,
  next: IrSentence | undefined,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  if (next?.reflexive !== true) return null;
  const [move, ...more] = done;
  if (
    move?.kind !== 'moveToZone' ||
    move.objects.kind !== 'moved' ||
    move.to !== 'library' ||
    more.length > 0 ||
    next.condition !== undefined ||
    next.delayed !== undefined ||
    next.where !== undefined ||
    next.instead === true ||
    next.mayBy !== undefined ||
    next.clauses.some((c) => c.optional)
  ) {
    return refuse(next);
  }
  const blocked = missingFeatures(['effect:reflexive', 'ability:reflexiveIfMoved']);
  if (blocked.length > 0) return { ...refuse(next), needs: blocked };
  const effect = lowerReflexive(next, ctx);
  if (!effect.ok) return effect;
  if (
    effect.value.kind !== 'reflexive' ||
    effect.value.targets !== undefined ||
    effect.value.effect.kind !== 'draw'
  ) {
    return refuse(next);
  }
  return {
    ok: true,
    value: [move, { ...effect.value, ifMoved: true, carriesMoved: true }],
    rule: effect.rule,
  };
}

/**
 * "At the beginning of your next upkeep, you may cast that card without paying its mana cost." (Power Pack, CR 603.7, 603.7c, 608.2g): a delayed ability at the controller's upkeep whose
 * effect is the free cast of the card the instruction before it exiled (`moved`, bound as the ability is made), with the rider "If that spell would be put into your graveyard, exile it
 * instead." of the sentence after it as `exileInstead`. Null when the sentence is not such an offer; one of another shape is refused, never guessed.
 */
function lowerDelayedCastFree(
  sentence: IrSentence,
  next: IrSentence | undefined,
  step: string,
  whose: string,
): (LowerResult<Effects> & { rider?: boolean }) | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'castMovedFree' || !clause.optional) return null;
  const rider = next?.clauses.length === 1 && next.clauses[0]?.verb === 'castExileInstead';
  if (
    more.length > 0 ||
    step !== 'upkeep' ||
    whose !== 'you' ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.mayBy !== undefined ||
    (rider &&
      (next.condition !== undefined ||
        next.delayed !== undefined ||
        next.where !== undefined ||
        next.reflexive === true ||
        next.instead === true ||
        next.mayBy !== undefined))
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:delayedTrigger', 'effect:castFree', 'selector:moved']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  return {
    ok: true,
    rider,
    value: [
      {
        kind: 'delayedTrigger',
        at: { step: 'upkeep', whose: 'you' },
        effect: {
          kind: 'castFree',
          objects: { kind: 'moved' },
          ...(rider ? { exileInstead: true as const } : {}),
        },
      },
    ],
    rule: clause.rule,
  };
}

/**
 * "Exile another target creature you control. You may return that card to the battlefield under its owner's control. If you don't, at the beginning of the next end step, return that card
 * to the battlefield under its owner's control with a vigilance counter and a lifelink counter on it." (Gilraen, Dúnedain Protector; CR 608.2c, 608.2d, 603.7c, 400.7, 122.6): the offer
 * is the engine's `may` of the return of the card the exile before it moved; the sentence after it, for the player who did not (declined, or the card could not come back), is a
 * `conditional` on "not `didPrevious`" of a delayed return of the same card, which the exile moved and the declined offer left as it was (`moved` is the exiled card, bound as the delayed
 * ability is made). Null when the sentence is not such an offer; a pair of another shape is refused, never guessed.
 */
function lowerOfferedReturnElse(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  steps: readonly Step[],
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const next = sentences[i + 1];
  const [offer, ...more] = sentence.clauses;
  if (
    next?.condition?.test.kind !== 'youDont' ||
    offer?.verb !== 'return' ||
    !offer.optional ||
    next.delayed === undefined
  ) {
    return null;
  }
  const [other, ...moreOther] = next.clauses;
  const exiled = steps[steps.length - 1]?.effects.some((e) => e.kind === 'exile');
  if (
    more.length > 0 ||
    other === undefined ||
    moreOther.length > 0 ||
    other.optional ||
    other.verb !== 'return' ||
    exiled !== true ||
    offer.condition !== undefined ||
    other.condition !== undefined ||
    sentence.condition !== undefined ||
    sentence.instead === true ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    next.instead === true ||
    next.where !== undefined ||
    next.reflexive === true ||
    next.mayBy !== undefined ||
    next.delayed.step !== 'endStep'
  ) {
    return refuse(next);
  }
  const blocked = missingFeatures([
    'effect:may',
    'effect:conditional',
    'effect:delayedTrigger',
    'condition:didPrevious',
    'condition:not',
  ]);
  if (blocked.length > 0) return { ...refuse(next), needs: blocked };
  // Both sentences name the card the one exile moved: the offer must not make the second forget it.
  const exiledRef = ctx.exiledRef;
  const offered = lowerClauses([{ ...offer, optional: false }], ctx);
  if (!offered.ok) return offered;
  ctx.exiledRef = exiledRef;
  const later = lowerClauses([other], ctx);
  if (!later.ok) return later;
  const [move, ...rest] = offered.value;
  const [back, ...restBack] = later.value;
  if (
    move?.kind !== 'moveToZone' ||
    move.objects.kind !== 'moved' ||
    rest.length > 0 ||
    back?.kind !== 'moveToZone' ||
    back.objects.kind !== 'moved' ||
    restBack.length > 0
  ) {
    return refuse(next);
  }
  return {
    ok: true,
    value: [
      { kind: 'may', effect: move },
      {
        kind: 'conditional',
        condition: { kind: 'not', term: { kind: 'didPrevious' } },
        effect: {
          kind: 'delayedTrigger',
          at: { step: next.delayed.step, whose: next.delayed.whose },
          effect: back,
        },
      },
    ],
    rule: offer.rule,
  };
}

/** The one-clause "return it" of the card the exile before it moved, at the next end step, as `DELAYED_RETURN` lowers it; null for anything else (the general path reads it). */
function returnOfExiled(
  sentence: IrSentence,
  step: string,
  whose: string,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [only, ...rest] = sentence.clauses;
  if (step !== 'endStep' || whose !== 'each' || only?.verb !== 'return' || rest.length > 0) {
    return null;
  }
  const what = only.args.objects;
  const to = only.args.to;
  if (
    what?.kind !== 'noun' ||
    what.det !== 'anaphor' ||
    what.ref === undefined ||
    what.ref !== ctx.exiledRef ||
    to?.kind !== 'zoneSpec' ||
    to.zone !== 'battlefield' ||
    to.whose === undefined ||
    // Any other word of the destination (counters, face down, attacking) is not dropped: left to the general path, which refuses it.
    Object.keys(to).some(
      (k) => !['kind', 'zone', 'whose', 'tapped', 'counters', 'span', 'rule'].includes(k),
    )
  ) {
    return null;
  }
  const blocked = missingFeatures(['effect:delayedTrigger', 'effect:moveToZone', 'selector:moved']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  return DELAYED_RETURN.lower({ ...only, verb: 'delayedReturn' }, ctx);
}

/**
 * "You may put a land card from among them into your hand. If you don't, put a +1/+1 counter on this creature." (Ainok Wayfarer, Blanchwood Prowler, Airlift Chaplain; D-411, CR 608.2c,
 * 608.2d): the sentence after a choice from among the cards a mill moved says what is done when no card was put into the hand: the player declined, no card matched or nothing was
 * milled. The choice is the offer itself (it starts what "if you do" reads again, `rules/move-choice.ts`), so the second sentence is a `conditional` on "not `didPrevious`". Null
 * when the sentence is not "If you don't"; one that does not follow such a choice is refused, never guessed.
 */
function lowerYouDont(
  sentence: IrSentence,
  previous: Step | undefined,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const test = sentence.condition?.test.kind;
  if (test !== 'youDont' && test !== 'youCant') return null;
  // "If the player can't" is of a sacrifice another player makes: `lowerYouCant`'s.
  if (saidOfThePlayer(sentence)) return null;
  const last = previous?.effects[previous.effects.length - 1];
  // "If you don't" follows an offer ("you may put ..."), "If you can't" a mandatory choice ("put ..."): declining an offer is not being unable (CR 608.2d), so each reads only its own.
  const afterChoice =
    previous?.effects.length === 1 &&
    last?.kind === 'moveToZone' &&
    last.objects.kind === 'choose' &&
    // Hakbal of the Surging Soul (CR 608.2c, 608.2d): "you may put a land card from your hand onto the battlefield. If you don't, draw a card.": the choice among the cards of the hand is
    // the offer too; the engine restarts what "if you don't" reads as the offer is made (`rules/move-choice.ts`) and counts the card put onto the battlefield.
    (last.objects.fromMoved === true ||
      (last.objects.filter.zone === 'hand' && last.to === 'battlefield')) &&
    (last.objects.optional === true) === (test === 'youDont');
  // "If you can't" after anything but a mandatory choice from among the cards a mill moved (a sacrifice, Eldrazi Monument) is `lowerYouCant`'s.
  if (test === 'youCant' && !afterChoice) return null;
  // Issue 100 (Baral and Kari Zev, CR 608.2c, 608.2g): "You may cast a spell ... without paying its mana cost. If you don't, ...": the free cast is the offer (it starts what "if you do" reads
  // again, `rules/cast-free.ts`), and "you don't" is that no spell was cast: declined, or none could be.
  const afterFreeCast =
    test === 'youDont' &&
    previous?.effects.length === 1 &&
    last?.kind === 'castFree' &&
    last.max === undefined;
  // Chandra, Torch of Defiance (CR 608.2c, 608.2g): "You may cast that card. If you don't, ...": the cast of the exiled card is the offer, and "you don't" is that no spell was cast (declined, or it
  // could not be cast: a land, nothing to pay with).
  const afterCastCard =
    test === 'youDont' && previous?.effects.length === 1 && last?.kind === 'castCard';
  // Cosima, God of the Voyage (CR 608.2c, 122.6): "You may put a voyage counter on ~. If you don't, ...": the counter put is the offer, and "you don't" is that none was put (declined, or it could not be).
  // The same for energy (Synth Eradicator).
  const afterMayCounter =
    test === 'youDont' &&
    previous?.effects.length === 1 &&
    last?.kind === 'may' &&
    // Synth Eradicator (CR 107.14, 608.2c): "You may get {E}{E}. If you don't, you may play that card this turn.": the energy gotten is the offer.
    (last.effect.kind === 'addCounters' || last.effect.kind === 'gainEnergy');
  if (
    !(afterChoice || afterFreeCast || afterCastCard || afterMayCounter) ||
    sentence.instead === true ||
    (sentence.where !== undefined && !afterMayCounter) ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    // Kellan, the Kid (CR 608.2c, 608.2d): "If you don't, you may put a land card from your hand onto the battlefield." after a free cast: the second offer is a choice of its own,
    // the choice of a card that may be none (the "you may" of `effect.put-from-hand`).
    sentence.clauses.some((c) => c.optional && !(afterFreeCast && c.verb === 'putFromZone'))
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['condition:didPrevious', 'effect:conditional', 'condition:not']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const clauses = sentence.clauses.map(
    (c): IrClause =>
      c.optional
        ? {
            ...c,
            optional: false,
            args: { ...c.args, may: { kind: 'flag', value: true, span: c.span, rule: c.rule } },
          }
        : c,
  );
  // "..., where X is the number of voyage counters on it." (Cosima, CR 107.3c, 608.2c): the "where" of the sentence defines the X its instructions read (`lowerSentences` reads it for each sentence).
  const after = lowerClauses(clauses, ctx);
  if (!after.ok) return after;
  // "... create a token. It gains haste until end of turn.": the tokens made inside the conditional are what "it" of the next sentence names (the engine's `moved`, empty when none was made).
  if (after.value.some((e) => e.kind === 'createToken' || e.kind === 'createCopies')) {
    ctx.tokensMade = true;
  }
  return {
    ok: true,
    value: [
      {
        kind: 'conditional',
        condition: { kind: 'not', term: { kind: 'didPrevious' } },
        effect: oneEffect(after.value),
      },
    ],
    rule: sentence.clauses[0]?.rule ?? sentence.rule,
  };
}

/**
 * "Mill three cards, then return a land card or Elf card from your graveyard to your hand. If you can't, draw a card." (Roots of Wisdom, CR 608.2c, 608.2d, 404.1): the sentence after a
 * mandatory choice from the controller's whole graveyard, put into the hand, says what is done when no card was returned: the graveyard held none of the kind. The choice is what
 * "If you can't" reads (`startsDid`: what `didPrevious` counts starts again as it is made, so the mill before it does not count), so the sentence is a `conditional` on "not
 * `didPrevious`" and the choice before it is marked. Null when the sentence is not "If you can't" after such a choice (the other readings are `lowerYouDont`'s and `lowerYouCant`'s).
 */
function lowerYouCantAfterReturn(
  sentence: IrSentence,
  steps: readonly Step[],
  ctx: LowerContext,
): { readonly rewritten: Step; readonly result: LowerResult<Effects> } | null {
  const previous = steps[steps.length - 1];
  if (
    sentence.condition?.test.kind !== 'youCant' ||
    saidOfThePlayer(sentence) ||
    previous === undefined
  ) {
    return null;
  }
  const last = previous.effects[previous.effects.length - 1];
  if (
    last?.kind !== 'moveToZone' ||
    last.to !== 'hand' ||
    last.objects.kind !== 'choose' ||
    last.objects.filter.zone !== 'graveyard' ||
    last.objects.optional !== undefined ||
    last.objects.fromMoved !== undefined ||
    last.objects.chosenBy !== undefined ||
    last.objects.alsoGraveyard !== undefined ||
    last.objects.anyNumber !== undefined ||
    last.objects.fromAnyGraveyard !== undefined ||
    last.objects.players !== undefined
  ) {
    return null;
  }
  if (
    sentence.instead === true ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    sentence.clauses.some((c) => c.optional)
  ) {
    return { rewritten: previous, result: refuse(sentence) };
  }
  const blocked = missingFeatures([
    'condition:didPrevious',
    'effect:conditional',
    'condition:not',
    'ability:chooseStartsDid',
  ]);
  if (blocked.length > 0) {
    return { rewritten: previous, result: { ...refuse(sentence), needs: blocked } };
  }
  const after = lowerClauses(sentence.clauses, ctx);
  if (!after.ok) return { rewritten: previous, result: after };
  const marked: Effect = { ...last, objects: { ...last.objects, startsDid: true } };
  return {
    rewritten: { ...previous, effects: [...previous.effects.slice(0, -1), marked] },
    result: {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: { kind: 'not', term: { kind: 'didPrevious' } },
          effect: oneEffect(after.value),
        },
      ],
      rule: sentence.clauses[0]?.rule ?? sentence.rule,
    },
  };
}

/** "If the player can't, ..." (Wasitora), as against "If you can't, ...". */
function saidOfThePlayer(sentence: IrSentence): boolean {
  const test = sentence.condition?.test;
  return test?.kind === 'youCant' && test.thePlayer === true;
}

/**
 * "Sacrifice a creature. If you can't, sacrifice ~." (Eldrazi Monument, CR 608.2c, 701.21a): the sentence after a sacrifice the controller chooses says what is done when that
 * sacrifice sacrificed nothing: they controlled no such permanent, or an effect forbids sacrificing it (CR 701.21a, 101.2). It is a `conditional` on "not at least one permanent
 * sacrificed this way" (`thisWayAtLeast`), read when the instruction runs. "That player sacrifices a creature of their choice. If the player can't, ..." (Wasitora, Nekoru Queen)
 * is the same about the one player the sacrifice asks (the player of the trigger's event or a target). Null when the sentence is neither; one that does not follow such a
 * sacrifice is refused, never guessed.
 */
function lowerYouCant(
  sentence: IrSentence,
  previous: Step | undefined,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const test = sentence.condition?.test;
  if (test?.kind !== 'youCant') return null;
  // "If you can't sacrifice a creature, ..." (Xathrid Demon, CR 608.2c) names the sacrifice, so it may follow a sentence that goes on after it ("sacrifice a creature, then
  // each opponent loses ..."): the one sacrifice of that sentence, of a creature.
  const named = test.creature === true;
  const sacrifices = previous?.effects.filter((e) => e.kind === 'sacrifice') ?? [];
  const last = named ? sacrifices[0] : previous?.effects[previous.effects.length - 1];
  const afterSacrifice =
    (named
      ? sacrifices.length === 1 &&
        previous?.effects[0] === last &&
        last?.kind === 'sacrifice' &&
        last.objects.kind === 'choose' &&
        last.objects.filter.types?.length === 1 &&
        last.objects.filter.types[0] === 'creature'
      : previous?.effects.length === 1) &&
    last?.kind === 'sacrifice' &&
    last.objects.kind === 'choose' &&
    (saidOfThePlayer(sentence)
      ? last.player?.kind === 'triggerPlayer' || last.player?.kind === 'target'
      : last.player === undefined) &&
    last.exploit === undefined;
  if (
    !afterSacrifice ||
    sentence.instead === true ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    sentence.clauses.some((c) => c.optional)
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures([
    'condition:thisWayAtLeast',
    'effect:conditional',
    'condition:not',
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const after = lowerClauses(sentence.clauses, ctx);
  if (!after.ok) return after;
  return {
    ok: true,
    value: [
      {
        kind: 'conditional',
        condition: {
          kind: 'not',
          term: { kind: 'thisWayAtLeast', what: 'sacrificed', count: 1 },
        },
        effect: oneEffect(after.value),
      },
    ],
    rule: sentence.clauses[0]?.rule ?? sentence.rule,
  };
}

/**
 * "If you don't, create First Mate Ragavan, a legendary 2/1 red Monkey Pirate creature token. It gains haste until end of turn." (issue 100, CR 608.2c, 611.2a): the sentence after the
 * "If you don't" conditional that makes a token and says what the token gains. The tokens exist only inside that conditional, so what they gain is done there (the engine's `moved`
 * means the tokens made). Null when the sentence is not such a rider; one that does not fit is refused, never guessed.
 */
function lowerTokenRiderOfYouDont(
  sentence: IrSentence,
  previous: Step | undefined,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [only] = previous?.effects ?? [];
  if (
    previous?.effects.length !== 1 ||
    only?.kind !== 'conditional' ||
    only.condition.kind !== 'not' ||
    only.condition.term.kind !== 'didPrevious' ||
    !ctx.tokensMade ||
    sentence.condition !== undefined ||
    sentence.clauses.some((c) => c.optional) ||
    !sentence.clauses.every((c) => c.verb === 'grantKeywordToMade' || c.verb === 'grantKeyword')
  ) {
    return null;
  }
  const lowered = lowerClauses(sentence.clauses, ctx);
  if (!lowered.ok) return lowered;
  // Only what the tokens made gain: a keyword granted to `moved`, which is those tokens here.
  if (!lowered.value.every((e) => e.kind === 'grantKeyword' && e.objects.kind === 'moved')) {
    return refuse(sentence);
  }
  const inner = only.effect;
  const effects =
    inner.kind === 'sequence' ? [...inner.effects, ...lowered.value] : [inner, ...lowered.value];
  return {
    ok: true,
    value: [{ ...only, effect: { kind: 'sequence', effects } }],
    rule: lowered.rule,
  };
}

/**
 * The reflexive triggered ability of a sentence that starts with "When you do," (CR 603.12): its targets are its own, it knows nothing of the targets of
 * the ability that created it.
 */
function lowerReflexive(
  next: IrSentence,
  ctx: LowerContext,
  /** Strax: the sentence before chose a player at random, who is "that player" here. */
  ofChosen = false,
): LowerResult<Effect> {
  const before = ctx.targets.length;
  // Strax (CR 603.12): "that player controls" of the targets is the player chosen at random before; it reads nothing else of that player.
  const outerPlayer = ctx.thatPlayer;
  if (ofChosen) {
    ctx.thatPlayer = { selector: { kind: 'chosenPlayer' }, needs: ['selector:chosenPlayer'] };
  }
  // Craig Boone: "... unless that creature's controller has ~ deal that much damage to them" is read by its own lowering, never by the clause's own.
  // Three Dog (CR 707.2, 303.4f): "for each other attacking creature you control, create a token that's a copy of that Aura attached to that creature" is read by its own lowering.
  const after =
    lowerUnlessDealsDamage(next, ctx) ??
    lowerAuraPerToken(next, undefined, refuse) ??
    lowerClauses(next.clauses, ctx);
  ctx.thatPlayer = outerPlayer;
  if (!after.ok) return after;
  const own = ctx.targets.splice(before);
  if (ofChosen && JSON.stringify(after.value).includes('"chosenPlayer"')) return refuse(next);
  return {
    ok: true,
    value: {
      kind: 'reflexive',
      ...(own.length > 0 ? { targets: own } : {}),
      effect: ownSource(oneEffect(after.value), ctx),
      ...(ofChosen ? { chosenAsTriggerPlayer: true as const } : {}),
      // Loamcrafter Faun (CR 603.12, 701.9): "up to that many target ..." after a discard counts the cards discarded, so the ability is created only when there was one.
      ...(own.some((t) => t.upToThatMany === 'discarded')
        ? { ifThisWay: 'discarded' as const }
        : {}),
    },
    rule: next.clauses[0]?.rule ?? next.rule,
  };
}

/**
 * The reflexive ability of "When you do, create a token that's a copy of target permanent you control, ... Sacrifice it at the beginning of the next end step." (issue 105, CR 603.12): the
 * sentences after the one of "When you do" say what the same ability does next, so the token they name is the one it created. Its targets are its own.
 */
function lowerReflexiveBody(
  first: IrSentence,
  rest: readonly IrSentence[],
  ctx: LowerContext,
): LowerResult<Effect> {
  const before = ctx.targets.length;
  const { reflexive: _reflexive, ...plain } = first;
  void _reflexive;
  const body = lowerSentences([plain, ...rest], ctx);
  if (!body.ok) return body;
  const own = ctx.targets.splice(before);
  return {
    ok: true,
    value: {
      kind: 'reflexive',
      ...(own.length > 0 ? { targets: own } : {}),
      effect: ownSource(oneEffect(body.value), ctx),
    },
    rule: first.clauses[0]?.rule ?? first.rule,
  };
}

/**
 * "Draw a card, then discard a card. When you discard a nonland card this way, put two charge counters on up to one target artifact." (Federation Fleet deck, group D, Seven of Nine,
 * Tertiary Adjunct; CR 603.12, 608.2c): the engine's `reflexive` ability with `ifThisWay` of `discardedNonland`, created when the discards before it in this resolution discarded a nonland card;
 * its targets are its own. It is the last sentence of the text and follows a plain instruction of the controller that discards. Any other shape is refused, never guessed.
 */
function lowerAfterDiscard(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const refused = (needs?: readonly FeatureRef[]): StepResult => ({
    stopped: needs === undefined ? refuse(sentence) : { ...refuse(sentence), needs },
  });
  if (
    i !== sentences.length - 1 ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refused();
  }
  const discards = steps
    .flatMap((s) => s.effects)
    .some(
      (e) =>
        (e.kind === 'discard' && e.player.kind === 'you') ||
        // Narset of the Ancient Way: "then you may discard a card": the discard is the controller's offer.
        (e.kind === 'may' && e.effect.kind === 'discard' && e.effect.player.kind === 'you'),
    );
  if (!discards) return refused();
  const blocked = missingFeatures(['effect:reflexive']);
  if (blocked.length > 0) return refused(blocked);
  // "that card's mana value" is the card discarded, of either wording (a nonland card: Narset of the Ancient Way; CR 202.3, 608.2c).
  ctx.discardedCardValue = true;
  const effect = lowerReflexive(sentence, ctx);
  ctx.discardedCardValue = false;
  if (!effect.ok) return { stopped: effect };
  if (effect.value.kind !== 'reflexive') return refused();
  steps.push({
    effects: [
      {
        ...effect.value,
        ifThisWay: sentence.afterDiscard === 'any' ? 'discarded' : 'discardedNonland',
      },
    ],
    replaceable: false,
  });
  return { last: i };
}

/**
 * "You may sacrifice up to three Zombies. When you sacrifice one or more Zombies this way, each opponent sacrifices that many creatures of their choice." (Ravenous Rotbelly; CR 603.12, 701.21a,
 * 608.2c): the engine's `reflexive` ability with `ifThisWay` of `sacrificed`, created when the sacrifice before it took at least one permanent; its targets are its own and "that many" is the
 * number sacrificed this way (the `thisWay` amount, fixed as the ability is created). The kind the sentence names must be the one the sacrifice before it chose among, which is the controller's
 * own "you may sacrifice" offer. It is the last sentence of the text; any other shape is refused, never guessed.
 */
function lowerAfterSacrifice(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const refused = (needs?: readonly FeatureRef[]): StepResult => ({
    stopped: needs === undefined ? refuse(sentence) : { ...refuse(sentence), needs },
  });
  const named = sentence.afterSacrifice;
  if (
    named === undefined ||
    i !== sentences.length - 1 ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refused();
  }
  // The offer before it: the controller's own "you may sacrifice ..." of the permanents the sentence names.
  // Nyssa of Traken (CR 701.21a): "sacrifice any number of artifacts." is no offer: the choice of none is its refusal.
  const last = steps[steps.length - 1]?.effects.at(-1);
  const offer = last?.kind === 'may' ? last.effect : last;
  if (
    offer?.kind !== 'sacrifice' ||
    offer.objects.kind !== 'choose' ||
    offer.player !== undefined
  ) {
    return refused();
  }
  const kind = lowerFilter(named);
  if (!kind.ok) return { stopped: kind };
  const { controller: _you, ...chosenKind } = kind.value;
  void _you;
  if (JSON.stringify(chosenKind) !== JSON.stringify(offer.objects.filter)) return refused();
  const blocked = missingFeatures(['effect:reflexive']);
  if (blocked.length > 0) return refused(blocked);
  // "that many" after the offer is the number the sacrifice took, whichever wrapper the offer has.
  const before = ctx.lastEffectKind;
  ctx.lastEffectKind = 'sacrifice';
  const effect = lowerReflexive(sentence, ctx);
  ctx.lastEffectKind = before;
  if (!effect.ok) return { stopped: effect };
  if (effect.value.kind !== 'reflexive') return refused();
  steps.push({ effects: [{ ...effect.value, ifThisWay: 'sacrificed' }], replaceable: false });
  return { last: i };
}

/**
 * "Draw a card, then each other player may draw a card. Whenever a card is drawn this way, ~ deals 5 damage to target opponent chosen at random from among your opponents." (Explosion of
 * Riches; CR 603.12, 121.1, 115.1): the engine's `reflexive` ability with `ifThisWay` of `cardsDrawn` and `perThisWay`, one made for each card the instructions before it drew; its targets
 * are its own. It is the last sentence of the text and follows a `playersMay` that draws. Any other shape is refused, never guessed.
 */
function lowerAfterDraw(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const refused = (needs?: readonly FeatureRef[]): StepResult => ({
    stopped: needs === undefined ? refuse(sentence) : { ...refuse(sentence), needs },
  });
  if (
    i !== sentences.length - 1 ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refused();
  }
  const draws = steps
    .flatMap((s) => s.effects)
    .some((e) => e.kind === 'playersMay' && e.effect.kind === 'draw');
  if (!draws) return refused();
  const blocked = missingFeatures(['effect:reflexive', 'ability:reflexivePerThisWay']);
  if (blocked.length > 0) return refused(blocked);
  const effect = lowerReflexive(sentence, ctx);
  if (!effect.ok) return { stopped: effect };
  if (effect.value.kind !== 'reflexive') return refused();
  // Only a random target is read here: a target a player chooses would be asked once for each card drawn.
  if (!(effect.value.targets ?? []).every((t) => t.random === true)) return refused();
  steps.push({
    effects: [{ ...effect.value, ifThisWay: 'cardsDrawn', perThisWay: true }],
    replaceable: false,
  });
  return { last: i };
}

/**
 * "Scry 1, then exile the top card of your library. You may play that card this turn. When you exile a card this way, target creature you control gets +X/+0 until end of turn, where X is
 * that card's mana value." (Cait Sith, Fortune Teller; CR 603.12, 701.13, 202.3): the engine's `reflexive` ability with `ifMoved` and `carriesMoved`, created when the exile of the top
 * card before it moved a card; its targets are its own and "that card" is the card exiled. It is the last sentence of the text and follows an `exileTop` of the controller. Any other shape
 * is refused, never guessed.
 */
function lowerAfterExile(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const refused = (needs?: readonly FeatureRef[]): StepResult => ({
    stopped: needs === undefined ? refuse(sentence) : { ...refuse(sentence), needs },
  });
  if (
    i !== sentences.length - 1 ||
    sentence.condition !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refused();
  }
  const exiles = steps
    .flatMap((s) => s.effects)
    .some((e) => e.kind === 'exileTop' && e.from === undefined);
  if (!exiles || ctx.exiled !== 'top') return refused();
  const blocked = missingFeatures(['effect:reflexive']);
  if (blocked.length > 0) return refused(blocked);
  const effect = lowerReflexive(sentence, ctx);
  if (!effect.ok) return { stopped: effect };
  if (effect.value.kind !== 'reflexive') return refused();
  steps.push({
    effects: [{ ...effect.value, ifMoved: true, carriesMoved: true }],
    replaceable: false,
  });
  return { last: i };
}

/**
 * "Return target permanent card in an opponent's graveyard to the battlefield under their control. When that permanent enters, return up to one target permanent card with equal or lesser mana
 * value from your graveyard to the battlefield." (Jailbreak; CR 603.12, 400.7, 202.3): the engine's `reflexive` ability with `ifMoved` and `carriesMoved`, created when the card put onto the
 * battlefield by the instruction before it entered; its targets are its own and "that permanent" is the permanent that entered (`moved`). It is the last sentence of the text and follows a
 * `moveToZone` of a target card to the battlefield. Any other shape is refused, never guessed.
 */
function lowerAfterEnters(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const refused = (needs?: readonly FeatureRef[]): StepResult => ({
    stopped: needs === undefined ? refuse(sentence) : { ...refuse(sentence), needs },
  });
  if (
    i !== sentences.length - 1 ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refused();
  }
  const returns = steps
    .flatMap((s) => s.effects)
    .some((e) => e.kind === 'moveToZone' && e.to === 'battlefield' && e.objects.kind === 'target');
  if (!returns) return refused();
  const blocked = missingFeatures(['effect:reflexive']);
  if (blocked.length > 0) return refused(blocked);
  ctx.afterMoved = true;
  const effect = lowerReflexive(sentence, ctx);
  ctx.afterMoved = false;
  if (!effect.ok) return { stopped: effect };
  if (effect.value.kind !== 'reflexive') return refused();
  steps.push({
    effects: [{ ...effect.value, ifMoved: true, carriesMoved: true }],
    replaceable: false,
  });
  return { last: i };
}

/**
 * "Reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest on the bottom of your library in a random order. When you reveal a
 * creature card this way, put X +1/+1 counters on target creature you control, where X is the mana value of that card." (Yuna's Whistle; CR 603.12, 701.20, 202.3): the engine's `reflexive` ability
 * with `ifMoved`, `ifMovedMatches` of the card type the words name and `carriesMoved`, created when the card found is of that type; its targets are its own and "that card" is the card found. It is the
 * last sentence of the text and follows a `revealUntil` of the controller's own library that puts the card found into the hand. Any other shape is refused, never guessed.
 */
const REVEAL_TYPES: readonly string[] = [
  'artifact',
  'creature',
  'enchantment',
  'instant',
  'land',
  'planeswalker',
  'sorcery',
];

function lowerAfterReveal(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const refused = (needs?: readonly FeatureRef[]): StepResult => ({
    stopped: needs === undefined ? refuse(sentence) : { ...refuse(sentence), needs },
  });
  const type = sentence.afterReveal;
  if (
    type === undefined ||
    !REVEAL_TYPES.includes(type) ||
    i !== sentences.length - 1 ||
    sentence.condition !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refused();
  }
  const reveal = steps
    .flatMap((s) => s.effects)
    .find((e) => e.kind === 'revealUntil' && e.from === undefined && e.put === 'hand');
  if (reveal?.kind !== 'revealUntil' || reveal.filter.types?.length !== 1) return refused();
  if (!reveal.filter.types.includes(type as 'creature')) return refused();
  const blocked = missingFeatures(['effect:reflexive']);
  if (blocked.length > 0) return refused(blocked);
  // "that card" is the card found, which the reflexive ability carries as `moved` (the same reading as the exile of the top card).
  const before = ctx.exiled;
  ctx.exiled = 'top';
  const effect = lowerReflexive(sentence, ctx);
  ctx.exiled = before;
  if (!effect.ok) return { stopped: effect };
  if (effect.value.kind !== 'reflexive') return refused();
  steps.push({
    effects: [
      {
        ...effect.value,
        ifMoved: true,
        carriesMoved: true,
        ifMovedMatches: { types: [type as 'creature'] },
      },
    ],
    replaceable: false,
  });
  return { last: i };
}

/**
 * "Put a quest counter on ~. When you do, if it has four or more quest counters on it, put a +1/+1 counter on target creature you control. It gains trample until end of turn."
 * (Earthbender Ascension; CR 603.12, 603.4, 122.1): the engine's `reflexive` ability with `ifThisWay` of `countersPut` (created when the counter was really put) and the intervening "if" as
 * `sourceHasCounter`, read as the ability is created and again as it resolves. The sentences after it are part of the same ability. It follows an `addCounters` of that kind on the source
 * and is the end of the text; any other shape is refused, never guessed.
 */
function lowerAfterCounters(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const refused = (needs?: readonly FeatureRef[]): StepResult => ({
    stopped: needs === undefined ? refuse(sentence) : { ...refuse(sentence), needs },
  });
  const lead = sentence.afterCounters;
  const [{ reflexive: _reflexive, afterCounters: _lead, ...plain }, ...rest] = [
    sentence,
    ...sentences.slice(i + 1),
  ] as [IrSentence, ...IrSentence[]];
  void _reflexive;
  void _lead;
  if (
    lead === undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refused();
  }
  const previous = steps[steps.length - 1]?.effects ?? [];
  const put = previous[previous.length - 1];
  if (
    put?.kind !== 'addCounters' ||
    put.objects.kind !== 'this' ||
    put.counter !== lead.counter ||
    put.perController === true ||
    put.perObject === true
  ) {
    return refused();
  }
  const blocked = missingFeatures(['effect:reflexive', 'condition:sourceHasCounter']);
  if (blocked.length > 0) return refused(blocked);
  const body = lowerReflexiveBody({ ...plain }, rest, ctx);
  if (!body.ok) return { stopped: body };
  if (body.value.kind !== 'reflexive') return refused();
  steps.push({
    effects: [
      {
        ...body.value,
        ifThisWay: 'countersPut',
        interveningIf: { kind: 'sourceHasCounter', counter: lead.counter, atLeast: lead.atLeast },
      },
    ],
    replaceable: false,
  });
  return { last: sentences.length - 1 };
}

/**
 * "You may exile a Human you control and an artifact you control. If you do, ..." (Fugitive of the Judoon, CR 608.2c, 608.2d): two different permanents, one of each kind, chosen as
 * the ability resolves and exiled together; the sentence after "If you do" happens only when both were chosen.
 */
function lowerExileOneOfEach(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
  steps: Step[],
  stop: (failed: LowerFailure) => StepResult,
): StepResult {
  const [clause, ...more] = sentence.clauses;
  const next = sentences[i + 1];
  const names = ['first', 'second'].map((key) => clause?.args[key]);
  if (
    clause === undefined ||
    more.length > 0 ||
    !clause.optional ||
    sentence.condition !== undefined ||
    next?.condition?.test.kind !== 'didPrevious' ||
    next.instead === true ||
    next.clauses.some((c) => c.optional)
  ) {
    return stop(refuse(sentence));
  }
  const blocked = missingFeatures([
    'effect:may',
    'effect:chooseObjects',
    'effect:exile',
    'effect:conditional',
    'condition:chosenAtLeast',
  ]);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  const after = lowerClauses(next.clauses, ctx);
  if (!after.ok) return stop(after);
  const id = 'oneOfEach';
  const choices = names.map((name, at): Effect | null => {
    if (name?.kind !== 'name') return null;
    const word = name.name;
    return {
      kind: 'chooseObjects',
      id,
      filter:
        word.charAt(0) === word.charAt(0).toUpperCase()
          ? { subtypes: [word], controller: 'you' }
          : { types: [word as CardType], controller: 'you' },
      count: 1,
      exactly: true,
      ...(at === 0 ? {} : { append: true as const }),
    };
  });
  const [a, b] = choices;
  if (a === null || a === undefined || b === null || b === undefined) return stop(refuse(sentence));
  steps.push({
    effects: [
      {
        kind: 'may',
        effect: {
          kind: 'sequence',
          effects: [
            a,
            b,
            {
              kind: 'conditional',
              condition: { kind: 'chosenAtLeast', id, count: 2 },
              effect: {
                kind: 'sequence',
                effects: [{ kind: 'exile', objects: { kind: 'chosen', id } }, ...after.value],
              },
            },
          ],
        },
      },
    ],
    replaceable: false,
  });
  return { last: i + 1 };
}

/**
 * "When this land enters, sacrifice it. When you do, search your library for a basic Forest card, put it onto the battlefield tapped, then
 * shuffle and you gain 1 life." (stage P36, D-178, CR 603.12): the reflexive ability of an instruction that is not an offer. The first sentence is one
 * plain instruction of a kind the engine can tell was done (`sacrifice`, a move, a draw, ...), the first of its body so that nothing earlier is
 * counted as something it did; the sentence after it is the reflexive ability, which the engine creates when the instruction was done, so a land
 * that was no longer there to sacrifice makes none. Null when the sentences are not of this shape; a body of this shape that cannot be run is refused.
 */
function lowerDoneReflexive(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): (LowerResult<Effects> & { readonly last?: number }) | null {
  const next = sentences[i + 1];
  if (next?.reflexive !== true || i !== 0) return null;
  const [clause, ...more] = sentence.clauses;
  if (clause === undefined || clause.optional) return null;
  if (more.length > 0 || clause.condition !== undefined || clause.duration !== undefined) {
    return refuse(sentence);
  }
  // "Target opponent gains control of ~. When they do, ..." (Yes Man): the player who gains control is the one the instruction named, and only a gain of control is "they do".
  if (next.reflexiveBy === 'they' && clause.args.player === undefined) return refuse(next);
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true
  ) {
    return refuse(sentence);
  }
  // Dream Eater (CR 701.25a, 603.12): "Surveil 4. When you do, you may return target ... to its owner's hand.": the reflexive ability of a surveil may hold one instruction that its
  // controller may decline (the question is asked as it resolves, after the target is chosen). Any other reflexive ability refuses an offer.
  const offered =
    clause.verb === 'surveil' && next.clauses.length === 1 && next.clauses[0]?.optional;
  if (next.instead === true || (offered !== true && next.clauses.some((c) => c.optional))) {
    return refuse(next);
  }
  // A reflexive ability is the last effect of its sequence (`validateCard`); the sentences after the one of "When you do" are its own body, which only the exile of a graveyard before it reads
  // (`lowerExiledReflexive`).
  const body = sentences.slice(i + 2);
  if (body.length > 0) {
    const verb = sentence.clauses[0]?.verb;
    if (verb !== 'exile' && verb !== 'amass') return refuse(next);
    const lowered =
      verb === 'amass'
        ? lowerAmassReflexive(sentence, next, body, ctx)
        : lowerExiledReflexive(sentence, next, body, ctx);
    return lowered.ok ? { ...lowered, last: i + 1 + body.length } : lowered;
  }
  const blocked = missingFeatures(['effect:reflexive']);
  if (blocked.length > 0) return { ...refuse(next), needs: blocked };
  const done = lowerClauses(sentence.clauses, ctx);
  if (!done.ok) return done;
  const [only, ...rest] = done.value;
  // Issue 89 (Forum Filibuster, CR 603.12): "Create a 2/1 token. When you do, ...": a token created is something done.
  const madeToken = only?.kind === 'createToken';
  // CR 701.25a: a surveil is done when the player looked at the cards and arranged them (the engine's `performed`, which `arrange` sets), even when it put none into the graveyard.
  // CR 603.12 (Auron, Venerated Guardian): "Put a +1/+1 counter on it. When you do, ...": a counter put is something done.
  // Earth Rumble: "Earthbend 2. When you do, ...": the land bent and the counters put on it are something done.
  const putCounter = only?.kind === 'addCounters' || only?.kind === 'earthbend';
  // Foray of Orcs (CR 603.12, 701.47a): "Amass Orcs 2. When you do, ...": the ability is created when the amass chose an Army, and carries it ("the amassed Army").
  const amassed = only?.kind === 'amass';
  if (
    only === undefined ||
    rest.length > 0 ||
    !(MAY_KINDS.has(only.kind) || madeToken || putCounter || amassed || only.kind === 'surveil')
  ) {
    return refuse(sentence);
  }
  // Tip the Scales (CR 107.3c, 603.12): "When you do, all creatures get -X/-X until end of turn, where X is the sacrificed creature's toughness.": the "where X is" of the
  // reflexive sentence defines the X its clauses read, as the main loop does for a sentence of its own.
  const whereAmount = next.where;
  const defined =
    whereAmount === undefined
      ? null
      : {
          amount: whereAmount,
          used: false,
          lower: () => {
            const outer = ctx.xIs;
            ctx.xIs = null;
            try {
              return lowerAmount(whereAmount, ctx, 'body.sentence');
            } finally {
              ctx.xIs = outer;
            }
          },
        };
  const outerX = ctx.xIs;
  if (defined !== null) ctx.xIs = defined;
  // Yannik, Scavenging Sentinel (CR 603.12, 608.2h): "the exiled creature" of the reflexive ability after "exile another creature you control until ~ leaves the battlefield" is that creature.
  const outerExiled = ctx.exiledCreature;
  const exilesUntilLeaves = only?.kind === 'moveToZone' && only.untilSourceLeaves === true;
  ctx.exiledCreature = exilesUntilLeaves;
  const outerAmassed = ctx.amassReflexive;
  ctx.amassReflexive = amassed;
  // "When you do, you may ...": the offer is the engine's `may` around the instruction, asked as it resolves (CR 603.5); the reflexive ability still chooses its targets as it goes on the stack.
  const effect = lowerReflexive(
    offered === true
      ? { ...next, clauses: next.clauses.map((c) => ({ ...c, optional: false })) }
      : next,
    ctx,
  );
  ctx.exiledCreature = outerExiled;
  ctx.amassReflexive = outerAmassed;
  ctx.xIs = outerX;
  if (!effect.ok) return effect;
  if (offered === true && effect.value.kind === 'reflexive') {
    const blockedMay = missingFeatures(['effect:may']);
    if (blockedMay.length > 0) return { ...refuse(next), needs: blockedMay };
    return {
      ok: true,
      value: [only, { ...effect.value, effect: { kind: 'may', effect: effect.value.effect } }],
      rule: clause.rule,
    };
  }
  if (defined !== null) {
    if (!defined.used) return refuse(next);
    ctx.xDefined = true;
  }
  // "..., where X is the exiled creature's power" (Yannik, Scavenging Sentinel; CR 603.12, 608.2h, 113.7a): the ability carries the permanent the exile before it chose, as it last was.
  if (
    exilesUntilLeaves &&
    effect.value.kind === 'reflexive' &&
    JSON.stringify(effect.value).includes('"movedFrom"')
  ) {
    const blockedMovedFrom = missingFeatures(['ability:reflexiveMovedFrom']);
    if (blockedMovedFrom.length > 0) return { ...refuse(next), needs: blockedMovedFrom };
    return {
      ok: true,
      value: [only, { ...effect.value, carriesMovedFrom: true }],
      rule: clause.rule,
    };
  }
  // "... attached to that token" in the reflexive ability is the token made before it: the ability carries what that resolution made (`moved`).
  if (
    madeToken &&
    effect.value.kind === 'reflexive' &&
    JSON.stringify(effect.value).includes('"moved"')
  ) {
    const blockedMoved = missingFeatures(['ability:reflexiveMoved']);
    if (blockedMoved.length > 0) return { ...refuse(next), needs: blockedMoved };
    return {
      ok: true,
      value: [only, { ...effect.value, carriesMoved: true }],
      rule: clause.rule,
    };
  }
  // Foray of Orcs (CR 603.12, 701.47a, 701.47b): the ability is created when the amass chose an Army (`ifMoved`) and carries that Army (`carriesMoved`), even when no counter was put on it.
  if (amassed && effect.value.kind === 'reflexive') {
    const blockedMoved = missingFeatures(['ability:reflexiveIfMoved']);
    if (blockedMoved.length > 0) return { ...refuse(next), needs: blockedMoved };
    return {
      ok: true,
      value: [only, { ...effect.value, carriesMoved: true, ifMoved: true }],
      rule: clause.rule,
    };
  }
  if (amassed) return refuse(next);
  // A reflexive ability that does not read the token knows nothing of it: only an effect that reads it follows a token.
  if (madeToken) return refuse(next);
  return { ok: true, value: [only, effect.value], rule: clause.rule };
}

/**
 * "Then if ~ has no time counters on it, exile it. When you do, take an extra turn after this one." (Regenerations Restored, CR 603.12, 608.2c, 122.1): the exile is under a condition, and the
 * reflexive ability after it is created when the exile moved the permanent (`ifMoved`, carrying it), so it belongs inside the condition with the exile: nothing is created when the test
 * fails or the permanent was no longer there to exile. "Then if it has three or more doom counters on it, sacrifice ~. When you do, it deals 6 damage to each creature." (Lavabrink Floodgates,
 * CR 603.12, 701.21a; ruling: it triggers only if the sacrifice was done while this ability resolved) is the same with a sacrifice: the reflexive ability is created when this resolution
 * sacrificed a permanent (`ifThisWay` `sacrificed`), and it belongs inside the condition with the sacrifice, so a permanent sacrificed some other way, or the counters put some other way,
 * never create it. It is the last sentence of the text. Null when the sentences are not of this shape; any other reading is refused, never guessed.
 */
function lowerConditionalExileReflexive(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): (LowerResult<Effects> & { readonly last?: number }) | null {
  const next = sentences[i + 1];
  if (next?.reflexive !== true || sentence.condition === undefined) return null;
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'exile' && clause?.verb !== 'sacrifice') return null;
  if (
    i + 2 !== sentences.length ||
    more.length > 0 ||
    clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    next.where !== undefined ||
    next.instead === true ||
    next.condition !== undefined ||
    next.clauses.some((c) => c.optional)
  ) {
    return refuse(sentence);
  }
  const sacrifices = clause.verb === 'sacrifice';
  const blocked = missingFeatures([
    'effect:reflexive',
    'effect:conditional',
    ...(sacrifices ? [] : (['ability:reflexiveIfMoved'] as const)),
  ]);
  if (blocked.length > 0) return { ...refuse(next), needs: blocked };
  const condition = lowerCondition(sentence.condition, false, ctx);
  if (!condition.ok) return condition;
  const done = lowerClauses(sentence.clauses, ctx);
  if (!done.ok) return done;
  const [only, ...rest] = done.value;
  if (only?.kind !== clause.verb || rest.length > 0) return refuse(sentence);
  const effect = lowerReflexive(next, ctx);
  if (!effect.ok) return effect;
  if (effect.value.kind !== 'reflexive') return refuse(next);
  return {
    ok: true,
    value: [
      {
        kind: 'conditional',
        condition: condition.value,
        effect: {
          kind: 'sequence',
          effects: [
            only,
            sacrifices
              ? { ...effect.value, ifThisWay: 'sacrificed' }
              : { ...effect.value, ifMoved: true, carriesMoved: true },
          ],
        },
      },
    ],
    rule: clause.rule,
    last: i + 1,
  };
}

/**
 * "Exile each opponent's graveyard. When you do, choose up to one target creature card exiled this way. Create a token that's a copy of that card, except ..." (Espers to Magicite, CR 603.12,
 * 400.7j): the engine's `exile` of the cards the first sentence names, and a `reflexive` ability created when that exile moved a card (`ifMoved`), carrying the cards it exiled (`carriesMoved`):
 * the sentence of "When you do" and the sentences after it are the ability's own body, its target the "card exiled this way". Any other shape is refused, never guessed: the body must choose
 * its target by `exiledThisWay` (a reflexive ability that carries the cards cannot read them otherwise).
 */
function lowerExiledReflexive(
  sentence: IrSentence,
  next: IrSentence,
  body: readonly IrSentence[],
  ctx: LowerContext,
): LowerResult<Effects> {
  if (
    sentence.clauses.length !== 1 ||
    sentence.clauses.some((c) => c.condition !== undefined || c.duration !== undefined) ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    next.instead === true ||
    next.where !== undefined ||
    next.condition !== undefined ||
    [next, ...body].some((s) => s.clauses.some((c) => c.optional) || s.delayed !== undefined)
  ) {
    return refuse(next);
  }
  const blocked = missingFeatures(['effect:reflexive', 'ability:reflexiveIfMoved']);
  if (blocked.length > 0) return { ...refuse(next), needs: blocked };
  const done = lowerClauses(sentence.clauses, ctx);
  if (!done.ok) return done;
  const [only, ...rest] = done.value;
  if (only?.kind !== 'exile' || rest.length > 0 || only.objects.kind !== 'each') {
    return refuse(sentence);
  }
  const effect = lowerReflexiveBody(next, body, ctx);
  if (!effect.ok) return effect;
  if (
    effect.value.kind !== 'reflexive' ||
    !JSON.stringify(effect.value.targets ?? null).includes('"exiledThisWay":true')
  ) {
    return refuse(next);
  }
  return {
    ok: true,
    value: [only, { ...effect.value, carriesMoved: true, ifMoved: true }],
    rule: sentence.clauses[0]?.rule ?? sentence.rule,
  };
}

/**
 * "When ~ enters, amass Orcs 2. When you do, until end of turn, gain control of target nonlegendary creature an opponent controls with power less than or equal to the amassed Army's
 * power. Untap that creature. It gains haste until end of turn." (Grishnákh, Brash Instigator; CR 603.12, 701.47a): the engine's `amass` and a `reflexive` ability created when it
 * chose an Army (`ifMoved`), carrying that Army (`carriesMoved`); the sentences from "When you do" on are the ability's own body, its target chosen by `powerAtMostMoved` (the only way
 * a reflexive ability that carries the Army reads it). Any other shape is refused, never guessed.
 */
function lowerAmassReflexive(
  sentence: IrSentence,
  next: IrSentence,
  body: readonly IrSentence[],
  ctx: LowerContext,
): LowerResult<Effects> {
  if (
    sentence.clauses.length !== 1 ||
    sentence.clauses.some((c) => c.condition !== undefined || c.duration !== undefined) ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    next.instead === true ||
    next.where !== undefined ||
    next.condition !== undefined ||
    [next, ...body].some((s) => s.clauses.some((c) => c.optional) || s.delayed !== undefined)
  ) {
    return refuse(next);
  }
  const blocked = missingFeatures(['effect:reflexive', 'ability:reflexiveIfMoved']);
  if (blocked.length > 0) return { ...refuse(next), needs: blocked };
  const done = lowerClauses(sentence.clauses, ctx);
  if (!done.ok) return done;
  const [only, ...rest] = done.value;
  if (only?.kind !== 'amass' || rest.length > 0) return refuse(sentence);
  const effect = lowerReflexiveBody(next, body, ctx);
  if (!effect.ok) return effect;
  if (
    effect.value.kind !== 'reflexive' ||
    !JSON.stringify(effect.value.targets ?? null).includes('"powerAtMostMoved":true')
  ) {
    return refuse(next);
  }
  return {
    ok: true,
    value: [only, { ...effect.value, carriesMoved: true, ifMoved: true }],
    rule: sentence.clauses[0]?.rule ?? sentence.rule,
  };
}

/**
 * "You may cast the exiled card without paying its mana cost. If you do, return ~ to its owner's hand." (Smuggler's Buggy, CR 608.2c, 608.2g, 118.9): the engine's `castFree` of the card a
 * linked ability exiled (which asks the question itself and counts the spell cast as done, `performed`), then a `conditional` on `didPrevious` of the instructions of the sentence after it. Null
 * when the sentence is not one offered free cast followed by "If you do"; any other shape of either sentence is refused, never guessed.
 */
function lowerCastFreeThenIfDo(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [cast, ...more] = sentence.clauses;
  const next = sentences[i + 1];
  if (cast?.verb !== 'castFree' || !cast.optional || next?.condition?.test.kind !== 'didPrevious') {
    return null;
  }
  if (next.reflexive === true) return null;
  if (
    more.length > 0 ||
    sentence.condition !== undefined ||
    sentence.instead === true ||
    sentence.where !== undefined ||
    sentence.delayed !== undefined ||
    sentence.reflexive === true ||
    sentence.otherwise === true ||
    cast.condition !== undefined ||
    next.instead === true ||
    next.where !== undefined ||
    next.delayed !== undefined ||
    next.otherwise === true ||
    next.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures([
    'effect:castFree',
    'condition:didPrevious',
    'effect:conditional',
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  // The trigger's "you may" is the offer the engine's `castFree` asks itself, as `lowerLoneMay` reads it.
  const offered = lowerClauses(
    [
      {
        ...cast,
        optional: false,
        args: {
          ...cast.args,
          mayWritten: { kind: 'flag', value: true, span: cast.span, rule: cast.rule },
        },
      },
    ],
    ctx,
  );
  if (!offered.ok) return offered;
  const [only, ...extra] = offered.value;
  if (only?.kind !== 'castFree' || only.objects.kind !== 'linkedExile' || extra.length > 0) {
    return refuse(sentence);
  }
  const after = lowerClauses(next.clauses, ctx);
  if (!after.ok) return after;
  return {
    ok: true,
    value: [
      only,
      { kind: 'conditional', condition: { kind: 'didPrevious' }, effect: oneEffect(after.value) },
    ],
    rule: cast.rule,
  };
}

/**
 * "If you cast a spell this way, put a +1/+1 counter on ~." (Helmut Zemo, Mastermind, CR 608.2c, 608.2g): the sentence after the engine's `castCard` (the offer to cast the target card, which asks
 * the question itself and counts the cast as done when it is accepted), a `conditional` on `didPrevious` of its instructions. Only right after exactly one `castCard`; null when the sentence is
 * not that condition, and any other shape of it is refused, never guessed.
 */
function lowerIfCastThisWay(
  sentence: IrSentence,
  previous: Step | undefined,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  if (sentence.condition?.test.kind !== 'castThisWay') return null;
  const [effect, ...rest] = previous?.effects ?? [];
  if (
    effect?.kind !== 'castCard' ||
    rest.length > 0 ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.where !== undefined ||
    sentence.delayed !== undefined ||
    sentence.otherwise === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['condition:didPrevious', 'effect:conditional']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const after = lowerClauses(sentence.clauses, ctx);
  if (!after.ok) return after;
  return {
    ok: true,
    value: [
      { kind: 'conditional', condition: { kind: 'didPrevious' }, effect: oneEffect(after.value) },
    ],
    rule: sentence.clauses[0]?.rule ?? sentence.rule,
  };
}

/** The effects whose doing the engine can tell without a "may" (`didPrevious` reads them, D-139): those of `may`, and a tap. */
const DONE_KINDS: ReadonlySet<string> = new Set([...MAY_KINDS, 'tap']);

/**
 * "When there are four or more page counters on ~, exile it. If you do, you gain 4 life." (stage P31, D-140, CR 608.2c): "if you do"
 * after an instruction that is not an offer asks whether it was done (the permanent may have left before the ability resolved, and then
 * it is not exiled). The sentence before is one plain instruction of a kind the engine can tell was done, and this one a `conditional`
 * on `didPrevious` of plain instructions. Null when the sentence is not "If you do" or what came before is not such an instruction.
 */
function lowerIfDone(
  sentence: IrSentence,
  before: IrSentence | undefined,
  previous: Step | undefined,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  if (sentence.condition?.test.kind !== 'didPrevious' || sentence.reflexive === true) return null;
  const [clause, ...more] = before?.clauses ?? [];
  const [effect, ...rest] = previous?.effects ?? [];
  // Liliana, Heretical Healer (CR 608.2c, 400.7j, 712.14a; rules text unchecked): "Exile ~, then return her to the battlefield transformed under her owner's control. If you do, create a
  // 2/2 black Zombie creature token.": the flicker is an exile and the return of what it exiled, so "if you do" is whether the permanent is on the battlefield again (the object the return
  // made, `moved`). Any other offer in either sentence is refused, never guessed.
  if (
    before !== undefined &&
    clause?.verb === 'flicker' &&
    more.length === 0 &&
    effect?.kind === 'exile' &&
    rest.length === 1 &&
    rest[0]?.kind === 'moveToZone' &&
    rest[0].objects.kind === 'moved' &&
    rest[0].to === 'battlefield' &&
    previous?.effects.length === 2
  ) {
    // Ghostly Flicker's kin: "if you do" after a flicker of a group is not read (which of the cards came back is not one question); only the one permanent is.
    const flickered = operand(clause, 'objects');
    if (flickered?.kind !== 'noun' || flickered.plural) return refuse(sentence);
    if (
      clause.optional ||
      clause.condition !== undefined ||
      before.condition !== undefined ||
      before.reflexive === true ||
      sentence.instead === true ||
      sentence.where !== undefined ||
      sentence.clauses.some((c) => c.optional)
    ) {
      return refuse(sentence);
    }
    const blockedFlicker = missingFeatures([
      'effect:conditional',
      'condition:objectMatches',
      'ability:objectMatchesOnBattlefield',
    ]);
    if (blockedFlicker.length > 0) return { ...refuse(sentence), needs: blockedFlicker };
    const afterFlicker = lowerClauses(sentence.clauses, ctx);
    if (!afterFlicker.ok) return afterFlicker;
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: {
            kind: 'objectMatches',
            of: { kind: 'moved' },
            filter: {},
            inZone: 'battlefield',
          },
          effect: oneEffect(afterFlicker.value),
        },
      ],
      rule: sentence.clauses[0]?.rule ?? sentence.rule,
    };
  }
  if (
    before === undefined ||
    clause === undefined ||
    more.length > 0 ||
    clause.optional ||
    clause.condition !== undefined ||
    before.condition !== undefined ||
    before.reflexive === true ||
    effect === undefined ||
    rest.length > 0 ||
    !DONE_KINDS.has(effect.kind)
  ) {
    return null;
  }
  if (sentence.instead === true || sentence.where !== undefined) return refuse(sentence);
  // "Return it to its owner's hand. If you do, you may search your library for a Plains card, ..." (CR 608.2c, 701.23a): the offer is the engine's `search` with `optional`
  // (a declined search is not a search), asked only when the instruction before was done. Any other optional clause is refused.
  const [only, ...others] = sentence.clauses;
  const offeredSearch =
    only?.verb === 'search' && only.optional && others.length === 0 ? only : undefined;
  if (offeredSearch === undefined && sentence.clauses.some((c) => c.optional)) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['condition:didPrevious', 'effect:conditional']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  if (offeredSearch !== undefined) {
    const searched = lowerClauses([{ ...offeredSearch, optional: false }], ctx);
    if (!searched.ok) return searched;
    const [search, ...extra] = searched.value;
    if (
      search?.kind !== 'search' ||
      extra.length > 0 ||
      search.optional === true ||
      search.player.kind !== 'you'
    ) {
      return refuse(sentence);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: { ...search, optional: true },
        },
      ],
      rule: offeredSearch.rule,
    };
  }
  const after = lowerClauses(sentence.clauses, ctx);
  if (!after.ok) return after;
  return {
    ok: true,
    value: [
      { kind: 'conditional', condition: { kind: 'didPrevious' }, effect: oneEffect(after.value) },
    ],
    rule: sentence.clauses[0]?.rule ?? sentence.rule,
  };
}

/**
 * "If you haven't cast a spell this turn, you may cast that card. If you do, you can't cast additional spells this turn." (Conduit of Worlds, CR 608.2c, 608.2g, 101.2): the offer
 * of the engine's `castCard` under the test of the first sentence, and the instruction of the second, which runs only when the card was cast (`didPrevious`, which the
 * accepted cast sets). Null when the sentence is not an offer to cast "that card" under a condition, followed by "If you do"; any other shape of either sentence is refused.
 */
function lowerCastThenIfDo(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [cast, ...more] = sentence.clauses;
  if (cast?.verb !== 'castThatCard' || sentence.condition === undefined) return null;
  const next = sentences[i + 1];
  if (next?.condition?.test.kind !== 'didPrevious' || next.reflexive === true) return null;
  if (
    more.length > 0 ||
    sentence.instead === true ||
    sentence.where !== undefined ||
    sentence.delayed !== undefined ||
    sentence.reflexive === true ||
    sentence.otherwise === true ||
    next.instead === true ||
    next.where !== undefined ||
    next.delayed !== undefined ||
    next.otherwise === true ||
    next.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(SENTENCE_NEEDS);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const condition = lowerCondition(sentence.condition, false, ctx);
  if (!condition.ok) return condition;
  const offered = lowerClauses([cast], ctx);
  if (!offered.ok) return offered;
  const after = lowerClauses(next.clauses, ctx);
  if (!after.ok) return after;
  return {
    ok: true,
    value: [
      {
        kind: 'conditional',
        condition: condition.value,
        effect: {
          kind: 'sequence',
          effects: [
            ...offered.value,
            {
              kind: 'conditional',
              condition: { kind: 'didPrevious' },
              effect: oneEffect(after.value),
            },
          ],
        },
      },
    ],
    rule: cast.rule,
  };
}

/**
 * The sentence "If ~ was kicked, it deals 4 damage instead.": the earlier damage with a new
 * amount, for the same recipients. Only after one sentence that is one damage effect, so that
 * what "it deals" refers to is one thing.
 */
function ellipticalDamage(
  sentence: IrSentence,
  clause: IrClause,
  previous: Step,
  ctx: LowerContext,
): LowerResult<Effects> {
  const [base] = previous.effects;
  if (previous.effects.length !== 1 || base?.kind !== 'dealDamage') return refuse(sentence);
  const missing = missingFeatures(['effect:dealDamage']);
  if (missing.length > 0) return { ...refuse(sentence), needs: missing };
  const amount = amountArg(clause, 'amount', ctx);
  if (!amount.ok) return amount;
  const unpreventable = arg(clause, 'unpreventable') !== undefined;
  if (unpreventable) {
    // CR 615.12 (Urza's Rage): "... to that permanent or player": the one target the damage before was dealt to.
    if (base.to.kind !== 'target') return refuse(sentence);
    const blocked = missingFeatures(['ability:dealDamageUnpreventable']);
    if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  }
  return {
    ok: true,
    value: [
      { ...base, amount: amount.value, ...(unpreventable ? { unpreventable: true as const } : {}) },
    ],
    rule: clause.rule,
  };
}

/**
 * The sentence "If this spell's additional cost was paid, exile the top three cards instead.": the earlier exile of the top cards of the controller's library with a new number.
 * Only after one sentence that is one such exile (CR 701.13), which says whose library the elliptical words mean.
 */
function ellipticalExileTop(
  sentence: IrSentence,
  clause: IrClause,
  previous: Step,
  ctx: LowerContext,
): LowerResult<Effects> {
  const [base] = previous.effects;
  if (previous.effects.length !== 1 || base?.kind !== 'exileTop' || base.from !== undefined) {
    return refuse(sentence);
  }
  if (base.faceDown === true || base.linked === true) return refuse(sentence);
  const count = amountArg(clause, 'count', ctx);
  if (!count.ok) return count;
  return { ok: true, value: [{ ...base, count: count.value }], rule: clause.rule };
}

/**
 * The sentence "If there are two or more instant and/or sorcery cards in your graveyard, search your library for up to three basic Forest cards instead of two.": the earlier search of the
 * controller's library with a new number of cards. Only after one sentence that is one such search (CR 701.23), of the same cards, for the number the new one replaces, with a place
 * for every card found beyond it (the `rest` of its destinations: "put one onto the battlefield tapped and the rest into your hand"), which says what is done with the cards found.
 */
function ellipticalSearch(
  sentence: IrSentence,
  clause: IrClause,
  previous: Step,
): LowerResult<Effects> {
  const [base] = previous.effects;
  const cards = arg(clause, 'cards');
  const instead = arg(clause, 'instead');
  if (previous.effects.length !== 1 || base?.kind !== 'search') return refuse(sentence);
  if (cards?.kind !== 'noun' || cards.count?.kind !== 'number') return refuse(sentence);
  if (instead === undefined || !isIrAmount(instead) || instead.kind !== 'number') {
    return refuse(sentence);
  }
  if (base.player.kind !== 'you' || base.zones !== undefined || base.maxAmount !== undefined) {
    return refuse(sentence);
  }
  if (!base.destinations.some((d) => d.count === 'rest')) return refuse(sentence);
  if (base.max !== instead.value || cards.count.value <= base.max) return refuse(sentence);
  const { sharedLandType, anyNumberTotalManaValue, anyNumber, manaValueAtMostX, ...single } =
    cards.filter;
  if (
    sharedLandType !== undefined ||
    anyNumberTotalManaValue !== undefined ||
    anyNumber !== undefined ||
    manaValueAtMostX !== undefined
  ) {
    return refuse(sentence);
  }
  const filter = lowerFilter({ ...cards, filter: withoutZone(single) });
  if (!filter.ok) return filter;
  if (JSON.stringify(filter.value) !== JSON.stringify(base.filter)) return refuse(sentence);
  return { ok: true, value: [{ ...base, max: cards.count.value }], rule: clause.rule };
}

/** The kind of the amount of the cards a draw instruction draws, if the clause is one with an amount. */
function drawnAmountKind(clause: IrClause | undefined): string | undefined {
  const amount = clause?.args.amount;
  return amount !== undefined && isIrAmount(amount) ? amount.kind : undefined;
}

/** True for "counters removed this way" of the kind the cost of the ability removed all of, with no removal of counters among the instructions before it. */
function countsCostRemoval(
  amount: Extract<IrAmount, { kind: 'thisWay' }>,
  ctx: LowerContext,
  before: readonly IrClause[],
): boolean {
  if (amount.what !== 'countersRemoved' || ctx.costRemovedAll === null) return false;
  const [kind, noun] = amount.words;
  return (
    (noun !== 'counter' || kind === ctx.costRemovedAll) &&
    !before.some((earlier) => /^remove/u.test(earlier.verb))
  );
}

/** The `thisWay` amounts a clause reads, wherever in its amounts they are (a token's count, a draw's count, ...). */
function thisWaysOf(clause: IrClause): Extract<IrAmount, { kind: 'thisWay' }>[] {
  const out: Extract<IrAmount, { kind: 'thisWay' }>[] = [];
  const visit = (amount: IrAmount): void => {
    switch (amount.kind) {
      case 'thisWay':
        out.push(amount);
        break;
      case 'half':
      case 'multiple':
      case 'minus':
        visit(amount.of);
        break;
      case 'difference':
      case 'extreme':
      case 'sum':
        amount.of.forEach(visit);
        break;
      default:
        break;
    }
  };
  for (const arg of Object.values(clause.args)) {
    if (isIrAmount(arg)) visit(arg);
    else if (arg.kind === 'token') visit(arg.count);
  }
  return out;
}

/** What kind of permanent a noun names: its card types, or "creature" for a creature type ("all Zombies"). */
export function kindOfNoun(noun: IrNoun): string {
  const types = noun.filter.types ?? [];
  if (types.length > 0) return types.join(' ');
  const subtypes = noun.filter.subtypes ?? [];
  return subtypes.length > 0 && subtypes.every((s) => CREATURE_TYPES.has(s)) ? 'creature' : '';
}

/** Whether `earlier` is an instruction of the kind `amount` counts, and says what the words of the amount say. */
function countsWhatHappened(
  amount: Extract<IrAmount, { kind: 'thisWay' }>,
  earlier: IrClause,
): boolean {
  const kindOf = kindOfNoun;
  const names = (what: IrArg | undefined): readonly string[] =>
    what?.kind === 'noun'
      ? [kindOf(what)]
      : what?.kind === 'nounList'
        ? what.items.map(kindOf)
        : [];
  // "that many" (stage P30): the number of whatever the instruction before it sacrificed, however it chose what to sacrifice.
  // Stage P34 (D-152): or the cards of "discard any number of cards".
  if (amount.thatMany === true) {
    return (
      earlier.verb === 'sacrifice' ||
      // Issue 121 (Bloodthirsty Adversary): "pay {2}{R} any number of times. When you pay this cost one or more times, put that many +1/+1 counters": the number of times paid.
      earlier.verb === 'payAnyNumberOfTimes' ||
      // Chandra, Legacy of Fire: "Remove a loyalty counter from each of any number of permanents you control. Exile that many cards": the counters removed.
      earlier.verb === 'removeCounterFromEachChosen' ||
      (earlier.verb === 'discard' &&
        (earlier.args.anyNumber !== undefined ||
          earlier.args.upTo !== undefined ||
          earlier.args.allCards !== undefined))
    );
  }
  const [word] = amount.words;
  switch (amount.what) {
    case 'sacrificed': {
      // "Each other player sacrifices a creature of their choice. ... for each creature sacrificed this way."
      // CR 701.21a (Nahiri's Lithoforming): or the controller's own "Sacrifice X lands. For each land sacrificed this way, ...": a choice of permanents (`a`), not "sacrifice ~".
      const chosenByController =
        earlier.args.player === undefined &&
        earlier.args.objects?.kind === 'noun' &&
        earlier.args.objects.det === 'a';
      return (
        earlier.verb === 'sacrifice' &&
        (earlier.args.player !== undefined || chosenByController) &&
        (word === 'permanent' || names(earlier.args.objects).every((n) => n === word))
      );
    }
    case 'phasedOutCreatures':
      // Out of Time (CR 702.26a, 608.2c): a `phaseOut` of creatures before it in the same text.
      return earlier.verb === 'untapAllThenPhaseOut' && word === 'creature';
    case 'goadedCount':
      // Kaima, the Fractured Calm (CR 701.15a, 608.2c): "for each creature goaded this way": a `goad` before it in the same text.
      return earlier.verb === 'goad';
    case 'goadedPower':
      // Havoc Eater (CR 701.15a, 608.2c): "the total power of creatures goaded this way": a `goad` before it in the same text.
      return earlier.verb === 'goad';
    case 'destroyedValue':
      // Death Toll deck, group D (CR 202.3, 608.2h): "the total mana value of permanents destroyed this way": every permanent a `destroy` before it destroyed.
      return earlier.verb === 'destroy';
    case 'destroyedCreaturesOfAffected':
      // Deadly Tempest (CR 608.2c): "the number of creatures they controlled that were destroyed this way": a `destroy` of creatures before it.
      return (
        earlier.verb === 'destroy' && names(earlier.args.objects).every((n) => n === 'creature')
      );
    case 'destroyedNontokenCreatures':
    case 'destroyedNonartifactCreatures':
    case 'destroyedOwnNontoken':
    case 'destroyedOwnCreatures':
      // Stage P68 (D-230): "for each nontoken creature you controlled that was destroyed this way": a `destroy` of creatures before it.
      return (
        earlier.verb === 'destroy' && names(earlier.args.objects).every((n) => n === 'creature')
      );
    case 'destroyed':
      return (
        earlier.verb === 'destroy' &&
        (word === 'permanent' || names(earlier.args.objects).every((n) => n === word))
      );
    case 'tapped':
      // "X" after "tap X untapped Myr you control" (stage P31): the number the tap chose; "for each creature tapped this way" names the kind it tapped.
      return (
        earlier.verb === 'tapChosen' &&
        (word === undefined ||
          word === 'permanent' ||
          names(earlier.args.objects).every((n) => n === word))
      );
    case 'exiledArtifactOrLandCards':
    case 'exiledCreatureCards':
      // Grey Host Reinforcements (CR 608.2c): "the number of creature cards exiled this way": an `exile` before it in the same text.
      // Journey to the Lost City: or "exile the top four cards of your library" (`exileTop`), whose cards are the ones "those cards" names.
      return earlier.verb === 'exile' || earlier.verb === 'exileTop';
    case 'exiledCreatures':
      // Issue 81 (Sunfall): "where X is the number of creatures exiled this way": an `exile` before it in the same text.
      return earlier.verb === 'exile';
    case 'discardedTypeCount':
    // Issue 81 (Occult Epiphany): "for each card type among cards discarded this way": a `discard` before it in the same text.
    case 'discardedGreatest':
    // Scythe Specter (CR 202.3, 608.2c): "equal to that mana value" of the greatest card discarded this way: a `discard` before it in the same text.
    case 'discardedMost':
    // Issue 279 (Windfall): "the greatest number of cards a player discarded this way": a `discard` before it in the same text.
    case 'discarded':
      // Issue 244 (Syphon Mind): "for each card discarded this way": the cards a `discard` before it made the players discard.
      return earlier.verb === 'discard';
    case 'returnedToHand': {
      // The Eagles Are Coming! (CR 608.2c): "for each creature returned to your hand this way": a return to the hand before it, of a target slot.
      const to = earlier.args.to;
      return earlier.verb === 'return' && to?.kind === 'zoneSpec' && to.zone === 'hand';
    }
    case 'returned':
      // Revival Experiment (CR 608.2c): "for each card returned this way": the cards the return of one card per permanent type before it put onto the battlefield.
      return earlier.verb === 'returnOnePerPermanentType';
    case 'countersRemoved': {
      // Issue 114 (Coalition Relic, CR 122.1): "for each charge counter removed this way" counts only after a removal of all the counters of that kind ("remove all charge counters").
      const [kind, noun] = amount.words;
      if (noun === 'counter') {
        const removedKind = earlier.args.counter;
        return (
          earlier.verb === 'removeAllCounters' &&
          removedKind?.kind === 'counterSpec' &&
          removedKind.name === kind
        );
      }
      // Nexus Mentality: "for each counter removed this way": a `remove all counters` before it. Eventide's Shadow: "the number of counters removed this way" after counters the
      // controller chose to remove.
      return (
        earlier.verb === 'removeAllCounters' ||
        earlier.verb === 'removeChosenCounters' ||
        earlier.verb === 'removeCounterFromEachChosen'
      );
    }
    case 'objectsDamaged':
    case 'excessDamageDealt':
    // Issue 144 (Goblin Negotiation): "tokens equal to the amount of excess damage dealt to that creature this way": a `dealDamage` before it.
    case 'damageDealt':
      // Issue 159: "you gain life equal to the damage dealt this way": a `dealDamage` before it.
      return earlier.verb === 'dealDamage';
    case 'landCardsToGraveyard':
      // Eumidian Wastewaker (CR 701.9, 701.21): "for each land card put into a graveyard this way": the discards and sacrifices before it, here the discard-or-sacrifice of the players.
      return (
        earlier.verb === 'eachDiscardOrSacrifice' ||
        earlier.verb === 'discard' ||
        earlier.verb === 'sacrifice'
      );
    case 'milledCreature':
    case 'milledLand':
    case 'milledValue':
      // Stage P52 (D-210): "equal to the total mana value of those cards": the cards a mill before it milled.
      // Command the Dreadhorde (CR 202.3, 608.2c): or the cards an "any number of target ... cards in graveyards" sentence before it chose (the lowering reads them as that slot's targets).
      return (
        earlier.verb === 'mill' ||
        (earlier.verb === 'chooseTarget' &&
          earlier.args.what?.kind === 'noun' &&
          earlier.args.what.rule === 'noun.any-number-target-cards-in-graveyards')
      );
    case 'cardsRevealed':
      // Audacious Reshapers (CR 701.20a, 608.2c): "the number of cards revealed this way": a `revealUntil` before it in the same text.
      return earlier.verb === 'revealUntil';
    case 'cardsDrawn':
      // Communal Brewing (CR 121.1): "for each card drawn this way": a `draw` before it in the same text, whoever draws.
      return earlier.verb === 'draw';
    case 'playersDrew': {
      // The engine counts the players who drew in an earlier `draw`: "opponent who drew" only fits a draw by opponents.
      const who = earlier.args.player;
      if (earlier.verb !== 'draw' || who?.kind !== 'noun') return false;
      return (
        amount.who === 'player' ||
        who.det === 'eachOpponent' ||
        (who.det === 'target' && who.filter.player === 'opponent')
      );
    }
  }
}

/**
 * "... for each creature sacrificed this way", "for each opponent who drew a card this way" (CR 608.2c): the amount
 * reads what an earlier instruction of the same list did, so it needs one that is not under a condition, of that kind
 * and about what the words say. Every other place for it is refused here (the engine's `validateCard` also refuses it,
 * but only the grammar can tell that the words name the wrong thing).
 */
function thisWaysAreSupported(
  sentences: readonly IrSentence[],
  ctx: LowerContext,
): IrSentence | null {
  const before: IrClause[] = [];
  for (const sentence of sentences) {
    // "If the player doesn't, you mill three cards, then ... equal to the total mana value of those cards" (stage P52, D-210): the sentence is what a
    // "may have you" sentence does otherwise, run whole, so its own instructions count each other.
    const otherwise = sentence.condition?.test.kind === 'declined';
    // "You may discard all the cards in your hand. If you do, draw that many cards." (CR 608.2c): the sentence of "if you do" runs only when the offer before it was done,
    // and then counts what that offer did (a declined offer leaves the counts at 0).
    const afterOffer = sentence.condition?.test.kind === 'didPrevious';
    // Journey to the Lost City (CR 706.3, 608.2c): a row of a die results table, "If the result is 10 to 19, ..., for each creature card among those cards", counts what an instruction
    // before the roll did; the result only chooses which row runs, so the earlier instruction (not under a condition) is still the one counted.
    const test = sentence.condition?.test;
    const dieRow =
      test?.kind === 'dieResult' ||
      (test?.kind === 'and' && test.terms.every((t) => t.test.kind === 'dieResult'));
    for (const clause of sentence.clauses) {
      for (const amount of thisWaysOf(clause)) {
        if (
          (sentence.condition !== undefined && !otherwise && !afterOffer && !dieRow) ||
          clause.condition !== undefined
        ) {
          return sentence;
        }
        // D-586 (CR 602.2b, 701.21a): "for each artifact sacrificed this way" in an ability whose cost sacrifices one or more artifacts counts that cost. An instruction
        // of the text that also sacrifices makes the words ambiguous, so it is refused, never guessed.
        if (isCostSacrificeCount(amount, ctx)) {
          if (before.some((earlier) => earlier.verb === 'sacrifice')) return sentence;
          continue;
        }
        // Hero of Bretagard (CR 603.2c): in the first instruction of an `exiledBatch` trigger "that many" is how many cards and permanents the batch exiled (`triggerDamage`, read by `lowerAmount`).
        if (
          amount.thatMany === true &&
          ctx.exiledBatchTrigger &&
          before.length === 0 &&
          clause === sentence.clauses[0]
        ) {
          continue;
        }
        // Hunter's Insight (CR 510.2): in the first instruction of the delayed ability "that many" is the damage dealt; `lowerCombatDamageThatCreatureTurn` rewrites it and refuses any left.
        if (
          amount.thatMany === true &&
          sentence.delayed?.step === 'combatDamageThatCreatureTurn' &&
          clause === sentence.clauses[0]
        ) {
          continue;
        }
        // Issue 105 (CR 107.14, 608.2c): "If you do, put that many +1/+1 counters" after "you may pay one or more {E}" counts the energy paid, which `lowerPayEnergyAny` reads.
        if (
          amount.thatMany === true &&
          afterOffer &&
          before.filter((earlier) => earlier.verb !== 'shuffle').at(-1)?.verb === 'payEnergyAny'
        ) {
          continue;
        }
        // Hordewing Skaab (CR 603.2c, 608.2c): "If you do, discard that many cards" after "you may draw cards equal to the number of opponents dealt damage this way" counts the same
        // opponents; `lowerAmount` reads it as `triggerDamagedPlayerCount`.
        if (
          amount.thatMany === true &&
          afterOffer &&
          ctx.damagedPlayerCountTrigger &&
          before.at(-1)?.verb === 'draw' &&
          drawnAmountKind(before.at(-1)) === 'triggerDamagedPlayerCount'
        ) {
          continue;
        }
        // Vish Kal (CR 602.2b, 122.1): "for each +1/+1 counter removed this way" counts what the cost "Remove all +1/+1 counters from ~" of the ability took off, which `lowerAmount`
        // reads (`countersRemovedAsCost`); no instruction of the text removed any.
        if (countsCostRemoval(amount, ctx, before)) continue;
        if (!before.some((earlier) => countsWhatHappened(amount, earlier))) return sentence;
      }
      if (
        (sentence.condition === undefined || otherwise || afterOffer) &&
        clause.condition === undefined
      ) {
        before.push(clause);
      }
    }
  }
  return null;
}

/**
 * "If this spell's madness cost was paid, it deals X damage divided as you choose among those permanents and/or players instead." (Avacyn's Judgment, CR 601.2d, 608.2c, 702.35a): the
 * division of the sentence before it keeps its targets; when the spell was cast for its madness cost the caster divides the new amount instead (the engine's
 * `TargetSpec.divide.ifCastFor`, read as the spell is cast, because the division is announced with the targets). The sentence before it is one divided damage of the spell's own text
 * ("~ deals 2 damage divided as you choose among any number of targets."). Anything else is refused, never guessed.
 */
function lowerDividedInstead(
  sentence: IrSentence,
  clause: IrClause,
  previous: Step | undefined,
  ctx: LowerContext,
): LowerResult<Effects> {
  const [base, ...rest] = previous?.effects ?? [];
  const test = sentence.condition?.test;
  if (
    sentence.clauses.length !== 1 ||
    (test?.kind !== 'madnessCostPaid' && test?.kind !== 'xAtLeast') ||
    sentence.where !== undefined ||
    clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    ctx.owner !== 'spell' ||
    previous?.replaceable !== true ||
    base?.kind !== 'dealDividedDamage' ||
    rest.length > 0
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures([
    'effect:dealDividedDamage',
    test.kind === 'xAtLeast' ? 'condition:xAtLeast' : 'condition:castForAlternative',
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const index = ctx.targets.findIndex((t) => t.id === base.to.id);
  const spec = ctx.targets[index];
  if (
    spec?.divide === undefined ||
    spec.divide.ifCastFor !== undefined ||
    spec.divide.ifXAtLeast !== undefined
  ) {
    return refuse(sentence);
  }
  ctx.readAsCast = true;
  let total: Amount;
  try {
    const amount = amountArg(clause, 'amount', ctx);
    if (!amount.ok) return amount;
    total = amount.value;
  } finally {
    ctx.readAsCast = false;
  }
  ctx.targets[index] = {
    ...spec,
    divide: {
      ...spec.divide,
      // "If X is 6 or more, ... twice X damage ... instead": the X announced decides which total is divided.
      ...(test.kind === 'xAtLeast'
        ? { ifXAtLeast: { value: test.atLeast, total } }
        : { ifCastFor: { alternative: 'madness' as const, total } }),
    },
  };
  return { ok: true, value: [base], rule: clause.rule };
}

/**
 * "If the creature you control has trample, excess damage is dealt to that creature's controller instead." (stage P32, D-147, CR 702.19b,
 * 120.3, 614.1a): the sentence says how the damage of the sentence before it is dealt when the creature that deals it has trample, which
 * the engine's `dealDamage` carries as `trampleExcess` (each creature recipient takes lethal damage and the rest goes to its controller).
 * The damage before it is one bite (`from` a target creature, `to` a target); the condition is that same creature having trample and the
 * recipient is the controller of the creature bitten. Anything else is refused, never guessed.
 */
function lowerTrampleExcess(
  sentence: IrSentence,
  previous: Step | undefined,
): LowerResult<Effects> {
  const [clause, ...more] = sentence.clauses;
  const test = sentence.condition?.test;
  const to = clause?.args.to;
  const [base, ...rest] = previous?.effects ?? [];
  if (
    clause === undefined ||
    more.length > 0 ||
    test?.kind !== 'objectMatches' ||
    to?.kind !== 'noun' ||
    to.det !== 'controllerOf' ||
    clause.optional ||
    clause.condition !== undefined ||
    clause.duration !== undefined ||
    sentence.where !== undefined ||
    previous?.replaceable !== true ||
    base?.kind !== 'dealDamage' ||
    rest.length > 0 ||
    base.from?.kind !== 'target' ||
    base.to.kind !== 'target' ||
    base.trampleExcess === true
  ) {
    return refuse(sentence);
  }
  // The condition names the creature that deals the damage and its keyword, the recipient is the controller of the creature bitten.
  const keywords = test.filter.keywords ?? [];
  const onlyTrample =
    keywords.length === 1 &&
    keywords[0] === 'trample' &&
    Object.keys(test.filter).every((k) => k === 'keywords' || k === 'raw');
  if (!onlyTrample || test.who.ref !== base.from.id || to.of?.ref !== base.to.id) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['effect:dealDamage', 'selector:keywords']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  return { ok: true, value: [{ ...base, trampleExcess: true }], rule: clause.rule };
}

/** The engine features of "When you next cast an instant or sorcery spell this turn, copy that spell." (D-336). */
export const NEXT_CAST_NEEDS: readonly FeatureRef[] = ['effect:delayedCast', 'effect:copySpell'];

/**
 * "When you next cast an instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy." (D-336, CR 603.7, 603.7a, 603.7b, 514.2):
 * the sentence is what a delayed triggered ability does, created as the spell or ability resolves, on the next cast by its controller of a spell the lead names; the
 * engine's `delayedCast`. The only thing it can do is copy the spell that was cast (the engine's own limit, `validateCard`); a test, a "you may" or any other
 * instruction in the sentence is not read inside it.
 */
function lowerNextCast(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(NEXT_CAST_NEEDS);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  const spell = sentence.delayed?.spell;
  if (
    spell === undefined ||
    sentence.condition !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const lowered = lowerDelayedCast(sentence, spell, ctx);
  if (!lowered.ok) return stop(lowered);
  steps.push({ effects: [lowered.value], replaceable: false });
  // Ride the Avalanche (CR 107.3c): the "where X is ..." of the sentence is read by the clauses, which the loop that set it checks.
  return { last: i, ...(sentence.where === undefined ? {} : { whereRead: true as const }) };
}

/** What "Whenever a creature dies this turn, ..." needs of the engine (Massacre Girl). */
export const CREATURE_DIES_NEEDS: readonly FeatureRef[] = ['effect:delayedDiesTurn'];

/**
 * "Whenever a creature dies this turn, each creature other than ~ gets -1/-1 until end of turn." (Massacre Girl, CR 603.7, 603.7c, 603.10a, 700.4): the sentence is what a delayed
 * triggered ability does, for the turn, which the engine's `delayedDiesTurn` creates as the instructions before it have been done. The sentence names no target of its own, and a
 * test, a "you may" or a "where X" in it is not read inside it.
 */
function lowerCreatureDies(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(CREATURE_DIES_NEEDS);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  // Infested Thrinax (CR 603.7, 700.4): "Until end of turn, whenever a nontoken creature you control dies, ...": the creatures the noun describes, as they were on the battlefield.
  const named = sentence.delayed?.spell;
  const dying = named === undefined ? undefined : lowerFilter(named);
  if (dying !== undefined && !dying.ok) return stop(dying);
  const { zone: _zone, ...onBattlefield } = dying?.value ?? { types: ['creature' as const] };
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const effect: Effect = {
    kind: 'delayedDiesTurn',
    filter: onBattlefield,
    effect: oneEffect(inner.value),
  };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/**
 * "Whenever a creature that fought this way dies this turn, you draw a card." (T'Pring, Never Parted; CR 701.14, 603.7, 603.7c, 603.10a, 608.2c): the sentence before it is the optional
 * fight of two targets (the engine's `may` of `fight`). Under "if you do" (`didPrevious`: the fight happened, CR 701.14b) a delayed ability is created for each of the two creatures that
 * triggers when it dies before the end of the turn. What it does is a single draw of the controller, naming no target.
 */
function lowerFightersDie(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(['effect:delayedDies', 'effect:conditional', 'effect:may']);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const offer = steps[steps.length - 1]?.effects;
  const only = offer?.length === 1 ? offer[0] : undefined;
  if (
    only?.kind !== 'may' ||
    only.effect?.kind !== 'fight' ||
    only.effect.fighters.kind !== 'target' ||
    only.effect.against.kind !== 'target'
  ) {
    return stop(refuse(sentence));
  }
  const { fighters, against } = only.effect;
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const draw = oneEffect(inner.value);
  if (draw.kind !== 'draw' || draw.player.kind !== 'you') return stop(refuse(sentence));
  steps.push({
    effects: [
      {
        kind: 'conditional',
        condition: { kind: 'didPrevious' },
        effect: {
          kind: 'sequence',
          effects: [fighters, against].map(
            (objects): Effect => ({ kind: 'delayedDies', objects, targets: [], effect: draw }),
          ),
        },
      },
    ],
    replaceable: false,
  });
  return { last: i };
}

/**
 * "~ deals X damage divided as you choose among any number of target creatures. Whenever a creature dealt damage this way dies this turn, populate." (Ghired's Belligerence; CR 603.7,
 * 603.7c, 120.3, 615.6): the sentence before it is a damage effect to chosen targets, and a delayed ability is created for each of the creatures it really dealt damage to (the engine's
 * `delayedDies` with `ifDamageDealt`), triggering when it dies before the end of the turn, for any reason. What it does names no target of its own, and a test, a "you may" or a "where X"
 * in the sentence is not read inside it.
 */
function lowerDamagedDie(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(['effect:delayedDies', 'ability:delayedDiesIfDamageDealt']);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const damaging = steps[steps.length - 1]?.effects.at(-1);
  if (
    (damaging?.kind !== 'dealDividedDamage' && damaging?.kind !== 'dealDamage') ||
    (damaging.to.kind !== 'target' && damaging.to.kind !== 'each')
  ) {
    return stop(refuse(sentence));
  }
  // "A creature dealt damage this way": the recipients are creatures only (a player, a planeswalker or a card in a graveyard is not one).
  const recipient = damaging.to;
  const named =
    recipient.kind === 'target' ? ctx.targets.find((t) => t.id === recipient.id) : undefined;
  const creaturesOnly = (types: readonly string[] | undefined): boolean =>
    types !== undefined && types.length > 0 && types.every((t) => t === 'creature');
  if (
    recipient.kind === 'target'
      ? named?.what.kind !== 'object' || !creaturesOnly(named.what.filter.types)
      : recipient.kind !== 'each' || !creaturesOnly(recipient.filter?.types)
  ) {
    return stop(refuse(sentence));
  }
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  steps.push({
    effects: [
      {
        kind: 'delayedDies',
        objects: damaging.to,
        ifDamageDealt: true,
        effect: oneEffect(inner.value),
      },
    ],
    replaceable: false,
  });
  return { last: i };
}

/** What "Whenever a nontoken creature an opponent controls enters this turn, ..." needs of the engine (Theoretical Duplication). */
export const PERMANENT_ENTERS_NEEDS: readonly FeatureRef[] = ['effect:delayedEntersTurn'];

/**
 * "Whenever a nontoken creature an opponent controls enters this turn, create a token that's a copy of that creature." (Theoretical Duplication, CR 603.7, 603.7c, 603.6a): the sentence
 * is what a delayed triggered ability does, for the turn, which the engine's `delayedEntersTurn` creates as the instructions before it have been done; the permanent that enters is
 * `triggerSubject`. The sentence names no target of its own, and a test, a "you may" or a "where X" in it is not read inside it.
 */
function lowerPermanentEnters(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(PERMANENT_ENTERS_NEEDS);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  const subject = sentence.delayed?.spell;
  if (
    subject === undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const filter = lowerFilter(subject);
  if (!filter.ok) return stop(filter);
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const { zone: _zone, ...battlefield } = filter.value;
  const effect: Effect = {
    kind: 'delayedEntersTurn',
    filter: battlefield,
    effect: oneEffect(inner.value),
  };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/** What "Whenever you gain life this turn, ..." needs of the engine (Vizkopa Guildmage). */
export const LIFE_GAIN_TURN_NEEDS: readonly FeatureRef[] = ['effect:delayedLifeGainTurn'];

/**
 * "Whenever you gain life this turn, each opponent loses that much life." (Vizkopa Guildmage, CR 603.7, 119.9): the sentence is what a delayed triggered ability does, for the turn
 * (`delayedLifeGainTurn`); "that much" is the life gained, so the instructions are lowered as the body of a life gain trigger. It names no target of its own, and a test, a
 * "you may" or a "where X" in it is not read inside it.
 */
function lowerLifeGainTurn(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(LIFE_GAIN_TURN_NEEDS);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const before = ctx.targets.length;
  const wasLifeGain = ctx.lifeGainTrigger;
  ctx.lifeGainTrigger = true;
  const inner = lowerClauses(sentence.clauses, ctx);
  ctx.lifeGainTrigger = wasLifeGain;
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const effect: Effect = { kind: 'delayedLifeGainTurn', effect: oneEffect(inner.value) };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/** What "Whenever a creature blocks this turn, ..." needs of the engine (Noxious Assault). */
export const CREATURE_BLOCKS_NEEDS: readonly FeatureRef[] = ['effect:delayedBlocksTurn'];

/**
 * "Whenever a creature blocks this turn, its controller gets a poison counter." (Noxious Assault, CR 603.7, 603.7c, 509.1g, 514.2): the sentence is what a delayed triggered ability
 * does, for the turn, which the engine's `delayedBlocksTurn` creates as the instructions before it have been done; the creature that blocks is `triggerSubject`. The sentence names no
 * target of its own, and a test, a "you may" or a "where X" in it is not read inside it.
 */
function lowerCreatureBlocks(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(CREATURE_BLOCKS_NEEDS);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  const subject = sentence.delayed?.spell;
  if (
    subject === undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const filter = lowerFilter(subject);
  if (!filter.ok) return stop(filter);
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const { zone: _zone, ...battlefield } = filter.value;
  const effect: Effect = {
    kind: 'delayedBlocksTurn',
    filter: battlefield,
    effect: oneEffect(inner.value),
  };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/**
 * "Until end of turn, whenever a creature deals combat damage to you, destroy that creature and create a 2/1 red Klingon Warrior creature token with haste." (Right of Vengeance, issue 77,
 * CR 603.7, 603.7c, 510.2, 514.2): the sentence is what a delayed triggered ability does, for the turn, which the engine's `delayedCombatDamageTurn` of `to` `you` creates; the creature
 * that dealt the damage, whoever controls it, is `triggerSubject`. The sentence names no target of its own, and a test, a "you may" or a "where X" in it is not read inside it.
 */
function lowerCombatDamageToYouTurn(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(['effect:delayedCombatDamageTurn']);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  const subject = sentence.delayed?.spell;
  if (
    subject === undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const filter = lowerFilter(subject);
  if (!filter.ok) return stop(filter);
  const { zone: _zone, controller, ...battlefield } = filter.value;
  // "A creature you control deals combat damage to you" is not English: a controller narrowed here is another wording.
  if (controller !== undefined) return stop(refuse(sentence));
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const effect: Effect = {
    kind: 'delayedCombatDamageTurn',
    filter: battlefield,
    to: 'you',
    effect: oneEffect(inner.value),
  };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/** What "Whenever a creature attacks this turn, ..." needs of the engine (Indulge). */
export const CREATURE_ATTACKS_NEEDS: readonly FeatureRef[] = ['effect:delayedAttacksTurn'];

/**
 * "Whenever a creature you control attacks this turn, create a ... token that's tapped and attacking." (Indulge, CR 603.7, 603.7c, 508.1, 514.2): the sentence is what a delayed triggered ability
 * does, for the turn, which the engine's `delayedAttacksTurn` creates as the instructions before it have been done; the creature that attacks is `triggerSubject`. The sentence names no
 * target of its own, and a test, a "you may" or a "where X" in it is not read inside it.
 */
function lowerCreatureAttacks(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(CREATURE_ATTACKS_NEEDS);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  const subject = sentence.delayed?.spell;
  if (
    subject === undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const filter = lowerFilter(subject);
  if (!filter.ok) return stop(filter);
  const before = ctx.targets.length;
  // A token "tapped and attacking" enters the combat the creature attacks in (`enterAttacking`, CR 508.4).
  const savedFlag = ctx.delayedAttackTrigger;
  ctx.delayedAttackTrigger = true;
  const inner = lowerClauses(sentence.clauses, ctx);
  ctx.delayedAttackTrigger = savedFlag;
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const { zone: _zone, ...battlefield } = filter.value;
  const effect: Effect = {
    kind: 'delayedAttacksTurn',
    filter: battlefield,
    effect: oneEffect(inner.value),
  };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/** What "Until your next turn, whenever either of those creatures deals combat damage, ..." needs of the engine (Tamiyo, Field Researcher). */
export const COMBAT_DAMAGE_UNTIL_NEXT_TURN_NEEDS: readonly FeatureRef[] = [
  'effect:delayedCombatDamage',
  'selector:target',
  'duration:untilYourNextTurn',
];

/**
 * "Choose up to two target creatures. Until your next turn, whenever either of those creatures deals combat damage, you draw a card." (Tamiyo, Field Researcher; CR 603.7, 603.7c,
 * 603.7e, 510.2, 500.1): the sentence is what a delayed triggered ability does, one for each creature the target slot before it chose, which the engine's `delayedCombatDamage`
 * with `to` `any` and `until` `yourNextTurn` creates. "Those creatures" (or "that creature") is the one target slot of creatures of the text, of more than one creature (or of one);
 * with none, or several, there is nothing sure to say it of. The sentence names no target of its own, and a test, a "you may" or a "where X" in it is not read inside it.
 */
function lowerCombatDamageUntilNextTurn(
  sentence: IrSentence,
  those: 'one' | 'several' | 'perOpponent',
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(COMBAT_DAMAGE_UNTIL_NEXT_TURN_NEEDS);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const slots = ctx.targets.filter(
    (t) => t.what.kind === 'object' && (t.what.filter.types ?? []).includes('creature'),
  );
  const [slot] = slots;
  if (slots.length !== 1 || slot === undefined || ctx.targets.length !== 1) {
    return stop(refuse(sentence));
  }
  const max = slot.max ?? 1;
  // Kang Dynasty: "any of those creatures" is the creatures a slot with a target for each opponent chose (`onePerOpponent`), and the damage is to a player.
  if (those === 'perOpponent') {
    if (slot.onePerOpponent !== true) return stop(refuse(sentence));
  } else if (those === 'several' ? max < 2 : max !== 1) return stop(refuse(sentence));
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const effect: Effect = {
    kind: 'delayedCombatDamage',
    objects: { kind: 'target', id: slot.id },
    ...(those === 'perOpponent' ? {} : { to: 'any' as const }),
    until: 'yourNextTurn',
    effect: oneEffect(inner.value),
  };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/**
 * "Choose target creature you control. Whenever that creature deals combat damage to a player or planeswalker this turn, draw that many cards." (Hunter's Insight; CR 603.7, 603.7c, 514.2):
 * the sentence is what a delayed triggered ability does, for the creature the one target slot before it chose, which the engine's `delayedCombatDamage` with `to` `playerOrPlaneswalker`
 * and `until` `endOfTurn` creates. The sentence names no target of its own, and a test, a "you may" or a "where X" in it is not read inside it.
 */
function lowerCombatDamageThatCreatureTurn(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(['effect:delayedCombatDamage', 'selector:target']);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const slots = ctx.targets.filter(
    (t) => t.what.kind === 'object' && (t.what.filter.types ?? []).includes('creature'),
  );
  const [slot] = slots;
  if (slots.length !== 1 || slot === undefined || ctx.targets.length !== 1) {
    return stop(refuse(sentence));
  }
  if ((slot.max ?? 1) !== 1 || (slot.min ?? 1) !== 1) return stop(refuse(sentence));
  const before = ctx.targets.length;
  // CR 510.2, 603.2 ("draw that many cards"): in the first instruction "that many" is the combat damage the creature dealt, the amount of the event (`triggerDamage`); after any other
  // instruction it may count what that one did, so it is left for the lowering to refuse.
  const damage = (amount: IrAmount): IrAmount =>
    amount.kind === 'thisWay' && amount.thatMany === true
      ? { kind: 'triggerDamage', span: amount.span }
      : amount;
  const clauses = sentence.clauses.map((clause, n) =>
    n > 0
      ? clause
      : {
          ...clause,
          args: Object.fromEntries(
            Object.entries(clause.args).map(([key, a]) => [key, isIrAmount(a) ? damage(a) : a]),
          ),
        },
  );
  if (clauses.some((c) => thisWaysOf(c).length > 0)) return stop(refuse(sentence));
  const inner = lowerClauses(clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const effect: Effect = {
    kind: 'delayedCombatDamage',
    objects: { kind: 'target', id: slot.id },
    to: 'playerOrPlaneswalker',
    until: 'endOfTurn',
    effect: oneEffect(inner.value),
  };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/**
 * "Whenever you attack with exactly two creatures, those creatures gain first strike until end of turn, then draw a card. Whenever either of those creatures deals combat damage to a
 * player this combat, put a +1/+1 counter on it." (Love on the Battlefield; CR 603.7, 603.7c, 510.2): the sentence is what a delayed triggered ability does, one for each creature the
 * attack batch trigger named ("those creatures", the engine's `triggerAttackers`), until the end of the combat, which the engine's `delayedCombatDamage` creates; the creature that dealt
 * the damage is `triggerSubject` of what it does. Only in an attack batch trigger whose creatures are named; the sentence names no target of its own, and a test, a "you may" or a
 * "where X" in it is not read inside it.
 */
function lowerCombatDamageThoseAttackers(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(['effect:delayedCombatDamage', 'selector:triggerAttackers']);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    !ctx.eachMentions.has(ATTACKERS_REF) ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const effect: Effect = {
    kind: 'delayedCombatDamage',
    objects: { kind: 'triggerAttackers' },
    effect: oneEffect(inner.value),
  };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/** What "Whenever one or more creatures you control deal combat damage to one or more players this turn, ..." needs of the engine (Forth Eorlingas!). */
export const COMBAT_DAMAGE_BATCH_NEEDS: readonly FeatureRef[] = [
  'effect:delayedCombatDamageBatchTurn',
];

/**
 * "Whenever one or more creatures you control deal combat damage to one or more players this turn, you become the monarch." (Forth Eorlingas!, CR 603.7, 603.7c, 603.2c, 510.2): the
 * sentence is what a delayed triggered ability does, for the turn, which the engine's `delayedCombatDamageBatchTurn` creates. The sentence names no target of its own, and a test, a
 * "you may" or a "where X" in it is not read inside it.
 */
function lowerCombatDamageBatch(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(COMBAT_DAMAGE_BATCH_NEEDS);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const effect: Effect = {
    kind: 'delayedCombatDamageBatchTurn',
    filter: { types: ['creature'], controller: 'you' },
    effect: oneEffect(inner.value),
  };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/** What "Whenever a creature you control deals combat damage to that player this turn, ..." needs of the engine (issue 144). */
export const COMBAT_DAMAGE_TO_PLAYER_NEEDS: readonly FeatureRef[] = [
  'effect:delayedCombatDamageToPlayer',
  'selector:target',
];

/**
 * "Choose target opponent. Whenever a creature you control deals combat damage to that player this turn, create a tapped Treasure token." (issue 144, CR 603.7, 603.7c, 510.3a): the
 * sentence is what a delayed triggered ability does, for damage to the one player the target slot before it chose, which the engine's `delayedCombatDamageToPlayer` fixes as it is made.
 * The sentence names no target of its own, and a test, a "you may" or a "where X" in it is not read inside it.
 */
function lowerCombatDamageToThatPlayer(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  const blocked = missingFeatures(COMBAT_DAMAGE_TO_PLAYER_NEEDS);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return stop(refuse(sentence));
  }
  // "That player" is the one player a target slot of this text names: with none, or two, there is nobody to say it of.
  const players = ctx.targets.filter((t) => t.what.kind === 'player');
  const [slot] = players;
  if (players.length !== 1 || slot === undefined) return stop(refuse(sentence));
  const before = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return stop(inner);
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return stop(refuse(sentence));
  const effect: Effect = {
    kind: 'delayedCombatDamageToPlayer',
    filter: { types: ['creature'], controller: 'you' },
    player: { kind: 'target', id: slot.id },
    effect: oneEffect(inner.value),
  };
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/**
 * The `delayedCast` of a "When you next cast ..." sentence (D-336, Quandrix Unlimited group E): what it does is copying the spell that was cast, or the controller's own
 * instructions (draw, gain life) with an X that is the X of the spell cast ("a spell with {X} in its mana cost": "gain half X life, rounded down"). Also the extra effect of a mana ability.
 */
export function lowerDelayedCast(
  sentence: IrSentence,
  spell: NonNullable<IrSentence['delayed']>['spell'],
  ctx: LowerContext,
): LowerResult<Effect> {
  if (
    spell === undefined ||
    sentence.condition !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return refuse(sentence);
  }
  const filter = lowerFilter(spell);
  if (!filter.ok) return filter;
  // An X in what the spell does is the X of the spell cast (CR 107.3), only when the spell is one with an {X} in its mana cost.
  const before = ctx.castTriggerX;
  ctx.castTriggerX = filter.value.xInManaCost === true;
  // CR 603.7c (Ride the Avalanche): "that spell" of what the delayed ability does is the spell whose casting triggered it, as in a cast trigger.
  const castBefore = ctx.castTrigger;
  ctx.castTrigger = true;
  const targetsBefore = ctx.targets.length;
  const inner = lowerClauses(sentence.clauses, ctx);
  ctx.castTriggerX = before;
  ctx.castTrigger = castBefore;
  // CR 603.3d (Showdown of the Skalds): the targets of what the delayed ability does are its own, not the spell's that made it.
  const own = ctx.targets.splice(targetsBefore);
  if (!inner.ok) return inner;
  const effect = oneEffect(inner.value);
  const onlyCopy =
    (effect.kind === 'copySpell' || effect.kind === 'spellGainsKeyword') &&
    effect.spell.kind === 'triggerSubject';
  const onlyOwn = inner.value.every(
    (e) => e.kind === 'draw' || e.kind === 'gainLife' || e.kind === 'spellEntersWithCounters',
  );
  // CR 608.2d, 707.2 (Summon: Good King Mog XII): a choice of a permanent of the controller's, and a token that is a copy of the one chosen.
  const [choice, copy, ...rest] = inner.value;
  const copiesChosen =
    choice?.kind === 'chooseObjects' &&
    copy?.kind === 'createToken' &&
    copy.token.kind === 'copyOf' &&
    copy.token.object.kind === 'chosen' &&
    copy.token.object.id === choice.id &&
    rest.length === 0;
  // CR 122.1, 603.3d: counters on the one object a target of the ability names.
  const countersOnTarget =
    inner.value.length === 1 &&
    effect.kind === 'addCounters' &&
    effect.objects.kind === 'target' &&
    own.length === 1 &&
    own[0]?.id === effect.objects.id;
  // CR 603.3d, 611.2a (Rediscover the Way): "target creature you control gains double strike until end of turn": a keyword until end of turn for the one object a target of the ability names.
  const keywordOnTarget =
    inner.value.length === 1 &&
    effect.kind === 'grantKeyword' &&
    effect.objects.kind === 'target' &&
    effect.duration === 'untilEndOfTurn' &&
    own.length === 1 &&
    own[0]?.id === effect.objects.id;
  if (own.length > 0 && !countersOnTarget && !keywordOnTarget) return refuse(sentence);
  if (!(onlyCopy || onlyOwn || copiesChosen || countersOnTarget || keywordOnTarget)) {
    return refuse(sentence);
  }
  return {
    ok: true,
    value: {
      kind: 'delayedCast',
      filter: filter.value,
      effect,
      ...(own.length > 0 ? { targets: own } : {}),
      ...(sentence.delayed?.repeat === true ? { repeat: true as const } : {}),
    },
    rule: sentence.rule,
  };
}

/**
 * "At the beginning of that combat, untap all creatures you control." (stage P41, D-188, CR 603.7, 500.8): the sentence is what a delayed triggered
 * ability of the combat phase the sentence before it added does. The sentence before it must be that one instruction (the engine's `extraCombat`, with
 * nothing of its own to do at the beginning), and what is done at the beginning one group untap, which the engine runs; anything else is refused.
 */
function lowerAtThatCombat(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const before = steps[steps.length - 1];
  const added = before?.effects[before.effects.length - 1];
  if (
    before === undefined ||
    before.effects.length !== 1 ||
    added?.kind !== 'extraCombat' ||
    added.atBeginning !== undefined ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional)
  ) {
    return { stopped: refuse(sentence) };
  }
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return { stopped: inner };
  const [untap, ...rest] = inner.value;
  if (untap?.kind !== 'untap' || rest.length > 0) return { stopped: refuse(sentence) };
  steps.pop();
  steps.push({ effects: [{ ...added, atBeginning: untap }], replaceable: false });
  return { last: i };
}

/**
 * "At the beginning of each combat this turn, untap all creatures that attacked this turn." (Full Throttle, CR 603.7, 603.7b, 514.2): the engine's `delayedTrigger` with `eachThisTurn`,
 * at the beginning of combat of each player's turn (only this turn's are left); what it does is one group untap, which the engine runs. Anything else is refused.
 */
function lowerEachCombatThisTurn(
  sentence: IrSentence,
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional)
  ) {
    return { stopped: refuse(sentence) };
  }
  const blocked = missingFeatures(['effect:delayedTrigger']);
  if (blocked.length > 0) return { stopped: { ...refuse(sentence), needs: blocked } };
  const inner = lowerClauses(sentence.clauses, ctx);
  if (!inner.ok) return { stopped: inner };
  const [untap, ...rest] = inner.value;
  if (untap?.kind !== 'untap' || untap.objects.kind !== 'each' || rest.length > 0) {
    return { stopped: refuse(sentence) };
  }
  steps.push({
    effects: [
      {
        kind: 'delayedTrigger',
        at: { step: 'beginCombat', whose: 'each' },
        eachThisTurn: true,
        effect: untap,
      },
    ],
    replaceable: false,
  });
  return { last: i };
}

/** How lowering one sentence went: it stopped, or the index of the last sentence it consumed. */
type StepResult =
  | { readonly stopped: LowerFailure }
  | {
      readonly last: number;
      /** The "where X is ..." of the last sentence a step took was read by the step itself (a reflexive ability, CR 603.12). */
      readonly whereRead?: true;
    };

/**
 * One sentence of a body (and the one after it, when an offer to pay takes both): pushes what it lowers onto `steps`.
 * An X the sentence defines ("..., where X is the number of Zombies you control") is `ctx.xIs` while it runs.
 */
/**
 * "That player faces a villainous choice — A, or B." (Damocles Base, CR 701.55a, 701.55b): the player of the trigger chooses one of the two options and all actions of the chosen one are
 * performed (any option may be chosen even when it is impossible, CR 701.55b: the engine's `chooseOne` offers both). The engine's `chooseOne` with that player as the chooser; each option is
 * the effects its sentence lowers to, with no targets of its own. Only the player of the trigger ("that player"): one player at a time (CR 701.55d for several players is not read).
 */
function lowerVillainous(
  sentence: IrSentence,
  villainous: NonNullable<IrSentence['villainous']>,
  ctx: LowerContext,
): LowerResult<Effects> {
  const blocked = missingFeatures(['effect:chooseOne']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  if (
    ctx.thatPlayer === null ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined
  ) {
    return refuse(sentence);
  }
  const needsPlayer = missingFeatures(ctx.thatPlayer.needs);
  if (needsPlayer.length > 0) return { ...refuse(sentence), needs: needsPlayer };
  const targets = ctx.targets.length;
  const options: Extract<Effect, { kind: 'chooseOne' }>['options'][number][] = [];
  for (const [index, option] of villainous.options.entries()) {
    const lowered = lowerSentences([option], ctx);
    if (!lowered.ok) return lowered;
    const [only] = lowered.value;
    if (only === undefined || ctx.targets.length !== targets) return refuse(sentence);
    options.push({
      label: villainous.labels[index] ?? '',
      effect: lowered.value.length === 1 ? only : { kind: 'sequence', effects: [...lowered.value] },
    });
  }
  return {
    ok: true,
    value: [{ kind: 'chooseOne', options, chooser: ctx.thatPlayer.selector }],
    rule: sentence.rule,
  };
}

function lowerStep(
  sentences: readonly IrSentence[],
  i: number,
  steps: Step[],
  ctx: LowerContext,
): StepResult {
  const sentence = sentences[i];
  if (sentence === undefined) return { last: i };
  if (sentence.villainous !== undefined) {
    const chosen = lowerVillainous(sentence, sentence.villainous, ctx);
    if (!chosen.ok) return { stopped: chosen };
    steps.push({ effects: chosen.value, replaceable: false });
    return { last: i };
  }
  const [first] = sentence.clauses;
  if (first === undefined) return { stopped: refuse(sentence) };
  const stop = (failed: LowerFailure): StepResult => ({ stopped: failed });
  // "When they do, ..." (Yes Man, Personal Securitron, CR 603.12): the reflexive ability of a gain of control by the player the instruction named, which `lowerDoneReflexive` reads and nothing else.
  const theyDo = sentences[i + 1];
  if (theyDo?.reflexiveBy === 'they' && first.verb !== 'gainControl') return stop(refuse(theyDo));
  // "When you discard a nonland card this way, ..." (Federation Fleet deck, group D, CR 603.12): the reflexive ability of the discards before it.
  if (sentence.afterDiscard !== undefined)
    return lowerAfterDiscard(sentence, sentences, i, steps, ctx);
  // "When you sacrifice one or more Zombies this way, ..." (Ravenous Rotbelly, CR 603.12): the reflexive ability of the sacrifice the offer before it made.
  if (sentence.afterSacrifice !== undefined)
    return lowerAfterSacrifice(sentence, sentences, i, steps, ctx);
  // "When you exile a card this way, ..." (Cait Sith, Fortune Teller, CR 603.12): the reflexive ability of the exile of the top card before it.
  if (sentence.afterExile === true) return lowerAfterExile(sentence, sentences, i, steps, ctx);
  // "When that permanent enters, ..." (Jailbreak, CR 603.12): the reflexive ability of the card the sentence before it put onto the battlefield.
  if (sentence.afterEnters === true) return lowerAfterEnters(sentence, sentences, i, steps, ctx);
  // "When you do, if it has four or more quest counters on it, ..." (Earthbender Ascension, CR 603.12, 603.4): the reflexive ability of the counter put before it.
  if (sentence.afterCounters !== undefined)
    return lowerAfterCounters(sentence, sentences, i, steps, ctx);
  // "Whenever a card is drawn this way, ..." (Explosion of Riches, CR 603.12): one reflexive ability for each card the "may draw" before it drew.
  if (sentence.afterDraw === true) return lowerAfterDraw(sentence, sentences, i, steps, ctx);
  // "When you reveal a creature card this way, ..." (Yuna's Whistle, CR 603.12): the reflexive ability of the reveal before it.
  if (sentence.afterReveal !== undefined)
    return lowerAfterReveal(sentence, sentences, i, steps, ctx);
  // "Then you may have ~ become a copy of that creature, except its name is ~ and it has vigilance and this ability." (Kimahri, Valiant Guardian, CR 707.9b): one offered copy, the engine's
  // `may` of the `becomeCopy` the lowering makes, after the instructions before it.
  if (first.verb === 'becomeCopyKeepingAbility') {
    if (
      sentence.clauses.length !== 1 ||
      sentence.condition !== undefined ||
      sentence.where !== undefined ||
      sentence.reflexive === true ||
      sentence.instead === true ||
      sentence.delayed !== undefined
    ) {
      return stop(refuse(sentence));
    }
    const offered = lowerClauses(sentence.clauses, ctx);
    if (!offered.ok) return stop(offered);
    steps.push({ effects: offered.value, replaceable: false });
    return { last: i };
  }
  // Fugitive of the Judoon: "You may exile a Human you control and an artifact you control. If you do, ...".
  if (first.verb === 'exileOneOfEach')
    return lowerExileOneOfEach(sentence, sentences, i, ctx, steps, stop);
  // "Roll a four-sided die." (D-271, CR 706.3b): the result is read by the instructions after the roll in the same sequence, so a roll is a plain sentence of
  // its own: not under a condition, an "otherwise", a delayed trigger, a question to a player or a reflexive ability, where the engine would not keep it for them.
  if (
    sentence.clauses.some((c) => c.verb === 'roll') &&
    (sentence.condition !== undefined ||
      sentence.otherwise === true ||
      sentence.delayed !== undefined ||
      sentence.reflexive === true ||
      sentence.mayBy !== undefined ||
      sentence.instead === true ||
      sentence.where !== undefined ||
      sentence.clauses.some((c) => c.optional || c.condition !== undefined))
  ) {
    return stop(refuse(sentence));
  }
  // "Draw a card if your life total is greater than your starting life total. Otherwise, you gain 2 life." (D-253, CR 608.2c): the `else` of the
  // conditional instruction before it. Only a plain sentence of its own; the one before it must be a conditional with no `else` yet.
  if (sentence.otherwise === true) {
    const previous = steps[steps.length - 1];
    const before = previous?.effects.length === 1 ? previous.effects[0] : undefined;
    if (
      before?.kind !== 'conditional' ||
      before.else !== undefined ||
      sentence.condition !== undefined ||
      sentence.instead === true ||
      sentence.where !== undefined ||
      sentence.delayed !== undefined ||
      sentence.reflexive === true
    ) {
      return stop(refuse(sentence));
    }
    // "Otherwise, you may pay {X}. When you do, ~ deals X damage to any target." (Rose Room Treasurer, CR 608.2c, 603.12): the offer and its reflexive ability are the `else`.
    const otherPayX = lowerPayXReflexive(sentence, sentences, i, ctx);
    if (otherPayX !== null) {
      if (!otherPayX.ok) return stop(otherPayX);
      steps.pop();
      steps.push({
        effects: [{ ...before, else: oneEffect(otherPayX.value) }],
        replaceable: false,
      });
      return { last: i + 1 };
    }
    // "Otherwise, you may cast it without paying its mana cost." (D-394, CR 608.2c): a clause the text made optional is lowered only by an instruction that asks the question
    // itself (`acceptsOptional`: the engine's `castFree`); any other optional clause makes `lowerClauses` fail, so it is never run as if it were not a choice.
    const other = lowerOtherwiseClauses(sentence, ctx);
    if (!other.ok) return stop(other);
    // "If it was a creature card, create a Rogue. If it was a land card, create a Treasure. Otherwise, you gain 3 life." (Misfortune Teller, CR 608.2c, 205.2): after a run of
    // conditional instructions that each test the same object (they do not exclude each other: a card that is both a creature and a land does both), "otherwise" is
    // for the case where none of the tests held, so it is its own conditional on the negation of all of them, not the `else` of the last one.
    const run: Extract<Effect, { kind: 'conditional' }>[] = [];
    for (let k = steps.length - 1; k >= 0; k--) {
      const only = steps[k]?.effects.length === 1 ? steps[k]?.effects[0] : undefined;
      if (only?.kind !== 'conditional' || only.else !== undefined) break;
      run.unshift(only);
    }
    const head = run[0];
    // "If each opponent chose silence, ... If each opponent chose snitch, ... Otherwise, ..." (Prisoner's Dilemma): the same, for the tests of one choice.
    const same =
      run.every(
        (c) =>
          c.condition.kind === 'objectMatches' &&
          head?.condition.kind === 'objectMatches' &&
          JSON.stringify(c.condition.of) === JSON.stringify(head.condition.of),
      ) || run.every((c) => c.condition.kind === 'allChose');
    if (run.length >= 2 && same) {
      steps.push({
        effects: [
          {
            kind: 'conditional',
            condition: { kind: 'not', term: { kind: 'or', terms: run.map((c) => c.condition) } },
            effect: oneEffect(other.value),
          },
        ],
        replaceable: false,
      });
      return { last: i };
    }
    steps.pop();
    steps.push({
      effects: [{ ...before, else: oneEffect(other.value) }],
      replaceable: false,
    });
    return { last: i };
  }
  // "At the beginning of your next end step, ~ deals 2 damage to each opponent ..." (stage P34, D-152, CR 603.7): the engine's `delayedTrigger`.
  // Bumi, Unleashed (CR 508.1c, 506.1): "Only land creatures can attack during that combat phase.": the combat phase the sentence before it added (the engine's `extraCombat`, with
  // no restriction of its own yet) gets `onlyAttackers`; anything else is refused.
  if (sentence.clauses.some((c) => c.verb === 'onlyLandCreaturesAttackThatCombat')) {
    const before = steps[steps.length - 1];
    const added = before?.effects[before.effects.length - 1];
    if (
      before === undefined ||
      added?.kind !== 'extraCombat' ||
      added.onlyAttackers !== undefined ||
      sentence.clauses.length !== 1 ||
      sentence.delayed !== undefined ||
      sentence.condition !== undefined ||
      sentence.where !== undefined ||
      sentence.reflexive === true ||
      sentence.instead === true ||
      sentence.clauses.some((c) => c.optional)
    ) {
      return stop(refuse(sentence));
    }
    steps.pop();
    steps.push({
      ...before,
      effects: [...before.effects.slice(0, -1), { ...added, onlyAttackers: { types: ['land'] } }],
    });
    return { last: i };
  }
  // Last Night Together (CR 508.1c): "Only the chosen creatures can attack during that combat phase.": the combat phase just added, for the targets chosen.
  if (sentence.clauses.some((c) => c.verb === 'onlyChosenAttackThatCombat')) {
    const before = steps[steps.length - 1];
    const added = before?.effects[before.effects.length - 1];
    const chosen = ctx.targets[0]?.id;
    if (
      before === undefined ||
      chosen === undefined ||
      ctx.targets.length !== 1 ||
      added?.kind !== 'extraCombat' ||
      added.onlyAttackers !== undefined ||
      added.onlyChosen !== undefined ||
      sentence.clauses.length !== 1 ||
      sentence.delayed !== undefined ||
      sentence.condition !== undefined ||
      sentence.clauses.some((c) => c.optional)
    ) {
      return stop(refuse(sentence));
    }
    steps.pop();
    steps.push({
      ...before,
      effects: [
        ...before.effects.slice(0, -1),
        { ...added, onlyChosen: { kind: 'target', id: chosen } },
      ],
    });
    return { last: i };
  }
  if (sentence.delayed !== undefined) {
    const { step, whose } = sentence.delayed;
    // "there's an additional combat phase after this phase. At the beginning of that combat, untap all creatures you control." (stage P41, D-188, CR 603.7,
    // 500.8): what happens at the beginning of the combat phase the sentence before it added; it is the engine's `extraCombat` with `atBeginning`.
    if (step === 'thatCombat') return lowerAtThatCombat(sentence, i, steps, ctx);
    if (step === 'eachCombatThisTurn') return lowerEachCombatThisTurn(sentence, i, steps, ctx);
    // "When you next cast an instant or sorcery spell this turn, copy that spell." (D-336, CR 603.7, 603.7a): the engine's `delayedCast`.
    if (step === 'nextCast') return lowerNextCast(sentence, i, steps, ctx);
    if (step === 'combatDamageToThatPlayer')
      return lowerCombatDamageToThatPlayer(sentence, i, steps, ctx);
    if (step === 'combatDamageBatch') return lowerCombatDamageBatch(sentence, i, steps, ctx);
    if (step === 'creatureDies') return lowerCreatureDies(sentence, i, steps, ctx);
    if (step === 'fightersDie') return lowerFightersDie(sentence, i, steps, ctx);
    if (step === 'damagedDie') return lowerDamagedDie(sentence, i, steps, ctx);
    if (step === 'permanentEnters') return lowerPermanentEnters(sentence, i, steps, ctx);
    if (step === 'lifeGainThisTurn') return lowerLifeGainTurn(sentence, i, steps, ctx);
    if (step === 'creatureBlocks') return lowerCreatureBlocks(sentence, i, steps, ctx);
    if (step === 'combatDamageToYouTurn')
      return lowerCombatDamageToYouTurn(sentence, i, steps, ctx);
    if (step === 'creatureAttacks') return lowerCreatureAttacks(sentence, i, steps, ctx);
    if (step === 'combatDamageThoseAttackers') {
      return lowerCombatDamageThoseAttackers(sentence, i, steps, ctx);
    }
    if (step === 'combatDamageThatCreatureTurn') {
      return lowerCombatDamageThatCreatureTurn(sentence, i, steps, ctx);
    }
    if (
      step === 'thatCreatureAttacksMonarchTurn' ||
      step === 'thatCreatureDiesTurn' ||
      step === 'targetCreatureDiesTurn'
    ) {
      const deps = { lowerClauses, refuse, oneEffect };
      const delayedEffect =
        step === 'thatCreatureDiesTurn'
          ? lowerThatCreatureDies(sentence, ctx, deps)
          : step === 'targetCreatureDiesTurn'
            ? lowerTargetCreatureDies(sentence, ctx, deps)
            : lowerThatCreatureAttacksMonarch(sentence, ctx, deps);
      if ('failed' in delayedEffect) return stop(delayedEffect.failed);
      steps.push({ effects: [delayedEffect.effect], replaceable: false });
      return { last: i };
    }
    if (step === 'combatDamageUntilNextTurn') {
      return lowerCombatDamageUntilNextTurn(
        sentence,
        sentence.delayed.those ?? 'several',
        i,
        steps,
        ctx,
      );
    }
    if (step === 'combatDamageSelfPlayerTurn') {
      return lowerCombatDamageSelfPlayerTurn(sentence, i, steps, ctx);
    }
    if (step === 'combatDamageCreaturePlayerTurn') {
      return lowerCombatDamageCreaturePlayerTurn(sentence, i, steps, ctx);
    }
    // Human Torch: only what a payment bought (`lowerMayPay`) is read; on its own the sentence is not.
    if (step === 'combatDamageSelfOpponentTurn') return stop(refuse(sentence));
    const blocked = missingFeatures(['effect:delayedTrigger']);
    if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
    // Power Pack (CR 603.7c, 608.2g, 614.1a): "At the beginning of your next upkeep, you may cast that card without paying its mana cost. If that spell would be put into your graveyard,
    // exile it instead.": the offer is the engine's `castFree` of the card the instruction before it exiled, made as a delayed ability; the rider after it is its `exileInstead`.
    const castOffer = lowerDelayedCastFree(sentence, sentences[i + 1], step, whose);
    if (castOffer !== null) {
      if (!castOffer.ok) return stop(castOffer);
      steps.push({ effects: castOffer.value, replaceable: false });
      return { last: castOffer.rider ? i + 1 : i };
    }
    // A test or a "you may" of the sentence is not read inside what a delayed ability does.
    if (
      sentence.condition !== undefined ||
      sentence.where !== undefined ||
      sentence.reflexive === true ||
      sentence.instead === true ||
      sentence.clauses.some((c) => c.optional)
    ) {
      return stop(refuse(sentence));
    }
    // "At the beginning of the next end step, return it to the battlefield tapped under its owner's control." (Mystifying Maze, CR 603.7, 603.7c, 400.7): the card the exile before it moved,
    // which `effect.return-delayed` reads in the other word order.
    const back = returnOfExiled(sentence, step, whose, ctx);
    if (back !== null) {
      if (!back.ok) return stop(back);
      steps.push({ effects: back.value, replaceable: false });
      return { last: i };
    }
    const inner = lowerClauses(sentence.clauses, ctx);
    if (!inner.ok) return stop(inner);
    // Vanish into Memory (CR 603.7, 603.7c, 608.2c): "... return that card to the battlefield under its owner's control. If you do, discard cards equal to that creature's
    // toughness.": the second sentence is part of what the delayed ability does, run only when the card came back; "that creature" is then the permanent it returned (ruling
    // 2017-03-14: its toughness just after it returns), what `moved` names in the ability.
    const ifDone =
      lowerDelayedIfYouDo(inner.value, sentences[i + 1], ctx) ??
      lowerDelayedReflexive(inner.value, sentences[i + 1], ctx);
    if (ifDone !== null && !ifDone.ok) return stop(ifDone);
    const effect: Effect = {
      kind: 'delayedTrigger',
      at: { step, whose },
      effect: oneEffect(ifDone === null ? inner.value : ifDone.value),
    };
    steps.push({ effects: [effect], replaceable: false });
    return { last: ifDone === null ? i : i + 1 };
  }
  // "You may search your library for a Plains card and put it onto the battlefield tapped. Then if an opponent controls more lands than you, repeat this process once." (Lorehold group 1).
  const offeredSearch = lowerOfferedSearch(sentence, sentences, ctx);
  if (offeredSearch !== null) {
    if (!offeredSearch.ok) return stop(offeredSearch);
    steps.push({ effects: offeredSearch.value, replaceable: false });
    return { last: i };
  }
  // "..., put a loyalty counter on ~ and repeat this process." (Death Toll deck, group C, Grist, the Hunger Tide).
  if (sentence.clauses.some((c) => c.verb === 'repeatProcessAgain')) {
    const last = sentence.clauses[sentence.clauses.length - 1];
    if (last?.verb !== 'repeatProcessAgain') return stop(refuse(sentence));
    const repeated = lowerRepeatWhile(sentence, steps, ctx);
    if (!repeated.ok) return stop(repeated);
    // The process is the one step before it, or (an offer that exiles from the graveyard) every step of the ability.
    steps.splice(0, steps.length);
    steps.push({ effects: repeated.value, replaceable: false });
    return { last: i };
  }
  // "You may repeat this process any number of times." (Ad Nauseam): the text before it is the process.
  if (first.verb === 'repeatProcessAnyNumber') {
    const repeated = lowerRepeatAnyNumber(sentence, steps, ctx);
    if (!repeated.ok) return stop(repeated);
    steps.splice(0, steps.length);
    steps.push({ effects: repeated.value, replaceable: false });
    return { last: i };
  }
  if (first.verb === 'repeatProcess') {
    const repeated = lowerRepeatProcess(sentence, steps, ctx);
    if (!repeated.ok) return stop(repeated);
    steps.push({ effects: repeated.value, replaceable: false });
    return { last: i };
  }
  // "You may pay any amount of {R}. When you do, it deals that much damage to any target." (stage P34, D-152, CR 603.12, 118.1).
  // Issue 105 (Druid of Purification): "Starting with you, each player may choose ... Destroy each permanent chosen this way."
  const eachChoose = lowerEachPlayerChoosesDestroy(sentence, sentences, i, ctx);
  if (eachChoose !== null) {
    if (!eachChoose.ok) return stop(eachChoose);
    steps.push({ effects: eachChoose.value, replaceable: false });
    return { last: i + 1 };
  }
  // Issue 105: "You may pay one or more {E}. If you do, ..." and "When you do, ...".
  const payEnergy = lowerPayEnergyAny(sentence, sentences, i, ctx);
  if (payEnergy !== null) {
    if (!payEnergy.ok) return stop(payEnergy);
    steps.push({ effects: payEnergy.value, replaceable: false });
    return {
      last: sentences.length - 1,
      ...(sentences[i + 1]?.where === undefined ? {} : { whereRead: true as const }),
    };
  }
  const payXCapped = lowerPayXCapped(sentence, sentences, i, ctx);
  if (payXCapped !== null) {
    if (!payXCapped.ok) return stop(payXCapped);
    steps.push({ effects: payXCapped.value, replaceable: false });
    return { last: i + 2 };
  }
  const payTogether = lowerPayTogether(sentence, sentences, i, ctx);
  if (payTogether !== null) {
    if (!payTogether.ok) return stop(payTogether);
    steps.push({ effects: payTogether.value, replaceable: false });
    // Its "where X is the total ..." is read here: the X is the one the payment makes.
    return { last: i + 1, whereRead: true };
  }
  const payXIfYouDo = lowerPayXIfYouDo(sentence, sentences, i, ctx);
  if (payXIfYouDo !== null) {
    if (!payXIfYouDo.ok) return stop(payXIfYouDo);
    steps.push({ effects: payXIfYouDo.value, replaceable: false });
    return { last: i + 1 };
  }
  const payXReflexive = lowerPayXReflexive(sentence, sentences, i, ctx);
  if (payXReflexive !== null) {
    if (!payXReflexive.ok) return stop(payXReflexive);
    steps.push({ effects: payXReflexive.value, replaceable: false });
    return { last: i + 1 };
  }
  const payX = lowerPayXAtMost(sentence, sentences, i, ctx);
  if (payX !== null) {
    if (!payX.ok) return stop(payX);
    steps.push({ effects: payX.value, replaceable: false });
    return { last: i + 1 };
  }
  const payPlus = lowerPayXPlus(sentence, sentences, i, ctx);
  if (payPlus !== null) {
    if (!payPlus.ok) return stop(payPlus);
    steps.push({ effects: payPlus.value, replaceable: false });
    return { last: i + 1 };
  }
  const payAny = lowerPayAnyAmount(sentence, sentences, i, ctx);
  if (payAny !== null) {
    if (!payAny.ok) return stop(payAny);
    steps.push({ effects: payAny.value, replaceable: false });
    return { last: i + 1 };
  }
  const additional = lowerEntersWithAdditional(sentence, steps[steps.length - 1]);
  if (additional !== null) {
    if (!additional.ok) return stop(additional);
    steps.pop();
    steps.push({ effects: additional.value, replaceable: false });
    return { last: i };
  }
  // The First Tyrannic War: "If its mana cost contains {X}, it enters with a number of +1/+1 counters on it equal to ...", the counters of the move before it.
  const ifX = lowerEntersWithCountersIfX(sentence, steps[steps.length - 1], ctx, refuse);
  if (ifX !== null) {
    if (!ifX.ok) return stop(ifX);
    steps.pop();
    steps.push({ effects: ifX.value, replaceable: false });
    return { last: i };
  }
  const anyColor = lowerAnyColorRider(sentence, steps[steps.length - 1]);
  if (anyColor !== null) {
    if (!anyColor.ok) return stop(anyColor);
    steps.pop();
    steps.push({ effects: anyColor.value, replaceable: false });
    return { last: i };
  }
  const mayPlayRider = lowerMayPlayRider(sentence, steps[steps.length - 1], refuse);
  if (mayPlayRider !== null) {
    if (!mayPlayRider.ok) return stop(mayPlayRider);
    steps.pop();
    steps.push({ effects: mayPlayRider.value, replaceable: false });
    return { last: i };
  }
  const auraPerToken = lowerAuraPerToken(sentence, steps[steps.length - 1], refuse);
  if (auraPerToken !== null) {
    if (!auraPerToken.ok) return stop(auraPerToken);
    steps.push({ effects: auraPerToken.value, replaceable: false });
    return { last: i };
  }
  const enchantOnly = lowerEnchantOnlyRider(sentence, steps[steps.length - 1], refuse);
  if (enchantOnly !== null) {
    if (!enchantOnly.ok) return stop(enchantOnly);
    steps.pop();
    steps.push({ effects: enchantOnly.value, replaceable: false });
    return { last: i };
  }
  const regenerated = lowerCantBeRegenerated(sentence, sentences[i - 1], steps[steps.length - 1]);
  if (regenerated !== null) {
    if (!regenerated.ok) return stop(regenerated);
    // The destroy stays one instruction an "instead" sentence can replace (Kirtar's Wrath); the sentence that marks the replacement too is not replaceable.
    const stays = steps[steps.length - 1]?.replaceable === true;
    steps.pop();
    steps.push({
      effects: regenerated.value,
      replaceable: stays && sentences[i - 1]?.instead !== true,
    });
    return { last: i };
  }
  // "Choose a color. Target player adds three mana of the chosen color for each artifact sacrificed this way." (D-585, CR 608.2d, 106.4, 605.1a): the two sentences are one `chooseOne`.
  const chosenColor = lowerChooseColorMana(sentence, sentences, i, ctx);
  if (chosenColor !== null) {
    if (!chosenColor.ok) return stop(chosenColor);
    steps.push({ effects: chosenColor.value, replaceable: false });
    return { last: i + 1 };
  }
  // "Each player may discard a card." and "Target opponent may have you draw three cards. If the player doesn't, ..." (stage P52, D-210, CR 608.2d, 101.4).
  const asking = lowerPlayersMay(sentence, sentences, i, ctx);
  if (asking !== null) {
    if (!asking.result.ok) return stop(asking.result);
    steps.push({ effects: asking.result.value, replaceable: false });
    // Willie Lumpkin: the offer to draw that "If they do" asks about.
    const offered = asking.result.value[asking.result.value.length - 1];
    ctx.lastWasDrawOffer = offered?.kind === 'playersMay' && offered.effect.kind === 'draw';
    // A "where X is ..." of the sentence a declined offer runs is read there (`lowerPlayersMay`).
    return { last: asking.last, ...(asking.last > i ? { whereRead: true as const } : {}) };
  }
  if (sentence.condition?.test.kind === 'declined') return stop(refuse(sentence));
  // "You may return that card to the battlefield under its owner's control. If you don't, at the beginning of the next end step, return that card ..." (Gilraen, CR 608.2c, 603.7c).
  const returnOrLater = lowerOfferedReturnElse(sentence, sentences, i, steps, ctx);
  if (returnOrLater !== null) {
    if (!returnOrLater.ok) return stop(returnOrLater);
    steps.push({ effects: returnOrLater.value, replaceable: false });
    return { last: i + 1 };
  }
  // "If it has mana value 3 or less, you may put it onto the battlefield. If you don't put it onto the battlefield, put it into your hand." (D-403, CR 608.2c, 608.2d).
  const putOrElse = lowerMayElse(sentence, sentences, i, ctx);
  if (putOrElse !== null) {
    if (!putOrElse.ok) return stop(putOrElse);
    steps.push({ effects: putOrElse.value, replaceable: false });
    return { last: i + 1 };
  }
  // "If you haven't cast a spell this turn, you may cast that card. If you do, you can't cast additional spells this turn." (Conduit of Worlds, CR 608.2c, 608.2g).
  // "You may cast the exiled card without paying its mana cost. If you do, return ~ to its owner's hand." (Smuggler's Buggy, CR 608.2c).
  const castFreeThen = lowerCastFreeThenIfDo(sentence, sentences, i, ctx);
  if (castFreeThen !== null) {
    if (!castFreeThen.ok) return stop(castFreeThen);
    steps.push({ effects: castFreeThen.value, replaceable: false });
    return { last: i + 1 };
  }
  const castThen = lowerCastThenIfDo(sentence, sentences, i, ctx);
  if (castThen !== null) {
    if (!castThen.ok) return stop(castThen);
    steps.push({ effects: castThen.value, replaceable: false });
    return { last: i + 1 };
  }
  // Issue 100: "... If you don't, create a token. It gains haste until end of turn.": the rider is about the token, which is made only when the player did not, so it joins that instruction.
  const rider = lowerTokenRiderOfYouDont(sentence, steps[steps.length - 1], ctx);
  if (rider !== null) {
    if (!rider.ok) return stop(rider);
    steps.pop();
    steps.push({ effects: rider.value, replaceable: false });
    return { last: i };
  }
  // "Mill three cards, then return a land card or Elf card from your graveyard to your hand. If you can't, draw a card." (Roots of Wisdom, CR 608.2c).
  const cantReturn = lowerYouCantAfterReturn(sentence, steps, ctx);
  if (cantReturn !== null) {
    if (!cantReturn.result.ok) return stop(cantReturn.result);
    steps.pop();
    steps.push(cantReturn.rewritten, { effects: cantReturn.result.value, replaceable: false });
    return { last: i };
  }
  // "You may put a land card from among them into your hand. If you don't, put a +1/+1 counter on this creature." (D-411, CR 608.2c).
  const notTaken = lowerYouDont(sentence, steps[steps.length - 1], ctx);
  if (notTaken !== null) {
    if (!notTaken.ok) return stop(notTaken);
    steps.push({ effects: notTaken.value, replaceable: false });
    return { last: i };
  }
  // "Sacrifice a creature. If you can't, sacrifice ~." (Eldrazi Monument, CR 608.2c, 701.21a).
  const cantSacrifice = lowerYouCant(sentence, steps[steps.length - 1], ctx);
  if (cantSacrifice !== null) {
    if (!cantSacrifice.ok) return stop(cantSacrifice);
    steps.push({ effects: cantSacrifice.value, replaceable: false });
    return { last: i };
  }
  // "Then you may choose a token you control. If you do, each other token you control becomes a copy of that token." (Prismari group 1, D-642).
  const chosenToken = lowerChooseTokenPair(sentence, sentences, i, ctx);
  if (chosenToken !== null) {
    if (!chosenToken.ok) return stop(chosenToken);
    steps.push({ effects: chosenToken.value, replaceable: false });
    return { last: i + 1 };
  }
  // Issue 105 (Saheeli, Radiant Creator): the sentences that follow "When you do, ..." belong to that reflexive ability.
  const afterReflexive = sentences[i + 1]?.reflexive === true ? sentences.slice(i + 2) : [];
  // Lorcan (CR 608.2c, 613.1d): "you may pay life equal to its mana value. If you do, put it onto the battlefield under your control. It's a Warlock in addition to its other types.":
  // the last sentence is about what the payment put onto the battlefield, so it is part of what the payment buys.
  const tail: IrSentence[] = [];
  if (afterReflexive.length === 0 && sentences[i + 1]?.reflexive !== true) {
    // Cadric, Soul Kindler (CR 608.2c, 111.1, 603.7): "If you do, create a token that's a copy of it. That token gains haste. Sacrifice it at the beginning of the next end step.": the
    // sentences about the tokens the payment made (`grantKeywordToMade`, `sacrificeAtEndStepMade`) are part of what the payment buys.
    const makes = sentences[i + 1]?.clauses.some((c) => c.verb === 'createToken') === true;
    // Emiel the Blessed (CR 608.2c, 614.1a): "If you do, put a +1/+1 counter on it. If it's a Unicorn, put two +1/+1 counters on it instead.": the sentence replaces what the payment buys.
    const replacing = sentences[i + 2];
    if (replacing?.instead === true && replacing.condition !== undefined) tail.push(replacing);
    for (let j = i + 2 + tail.length; j < sentences.length; j += 1) {
      const more = sentences[j];
      const verb = more?.clauses[0]?.verb;
      if (
        more?.clauses.length !== 1 ||
        more.condition !== undefined ||
        !(
          // Timothar, Baron of Bats: "It gains \"When ~ deals combat damage to a player, ...\"" is about the token the payment bought.
          ((verb === 'becomesInAddition' || verb === 'grantAbilityPermanently') &&
            tail.length === 0 &&
            j === i + 2) ||
          (makes && (verb === 'grantKeywordToMade' || verb === 'sacrificeAtEndStepMade')) ||
          // Inalla (CR 608.2c, 603.7c): "... The token gains haste. Exile it at the beginning of the next end step.": "it" is the token the gain before it was about.
          (verb === 'exileAtEndStep' && tail.at(-1)?.clauses[0]?.verb === 'grantKeywordToMade')
        )
      ) {
        break;
      }
      tail.push(more);
    }
  }
  const offered = lowerMayPay(sentence, sentences[i + 1], ctx, afterReflexive, tail);
  if (offered !== null) {
    if (!offered.ok) return stop(offered);
    steps.push({ effects: offered.value, replaceable: false });
    return {
      last: afterReflexive.length > 0 ? sentences.length - 1 : i + 1 + tail.length,
      ...(sentences[i + 1]?.where !== undefined ? { whereRead: true as const } : {}),
    };
  }
  // Primal Amulet: "Then if there are four or more charge counters on it, you may remove those counters and transform it."
  const shed = lowerMayShedAndTransform(sentence, ctx);
  if (shed !== null) {
    if (!shed.ok) return stop(shed);
    steps.push({ effects: shed.value, replaceable: false });
    return { last: i };
  }
  // "You may discard a card. If you do, draw a card." and "You may exile it. When you do, ..." (stage P30, D-135, CR 608.2c, 603.12).
  const asked = lowerMay(sentence, sentences, i, ctx);
  if (asked !== null) {
    if (!asked.ok) return stop(asked);
    steps.push({ effects: asked.value, replaceable: false });
    const askedLast = asked.last ?? i + 1;
    return {
      last: askedLast,
      ...(askedLast > i && sentences[askedLast]?.where !== undefined
        ? { whereRead: true as const }
        : {}),
    };
  }
  // "You may return another creature you control to its owner's hand, then put ... counters equal to that creature's power on ~." (First Responder, CR 608.2h, 113.7a).
  const returnThen = lowerMayReturnThen(sentence, ctx);
  if (returnThen !== null) {
    if (!returnThen.ok) return stop(returnThen);
    steps.push({ effects: returnThen.value, replaceable: false });
    return { last: i };
  }
  // "You may shuffle." (stage P63, D-216, CR 608.2d): an offer nothing follows, so nothing asks whether it was done.
  const lone = lowerLoneMay(sentence, ctx, sentences[i + 1]);
  if (lone !== null) {
    if (!lone.ok) return stop(lone);
    steps.push({ effects: lone.value, replaceable: false });
    return { last: i };
  }
  // "You gain 3 life and you may return ..." (Sword of Light and Shadow, CR 608.2d): an offer after instructions of the same sentence.
  const andMay = lowerAndMay(sentence, ctx);
  if (andMay !== null) {
    if (!andMay.ok) return stop(andMay);
    steps.push({ effects: andMay.value, replaceable: false });
    return { last: i };
  }
  // "When this land enters, sacrifice it. When you do, ..." (stage P36, D-178, CR 603.12): the reflexive ability of an instruction that is not an offer.
  const reflexed = lowerDoneReflexive(sentence, sentences, i, ctx);
  if (reflexed !== null) {
    if (!reflexed.ok) return stop(reflexed);
    steps.push({ effects: reflexed.value, replaceable: false });
    return {
      last: reflexed.last ?? i + 1,
      ...(sentences[i + 1]?.where === undefined ? {} : { whereRead: true as const }),
    };
  }
  // "Then if ~ has no time counters on it, exile it. When you do, take an extra turn after this one." (Regenerations Restored, CR 603.12): the reflexive ability of an exile under a condition.
  const conditionalExile = lowerConditionalExileReflexive(sentence, sentences, i, ctx);
  if (conditionalExile !== null) {
    if (!conditionalExile.ok) return stop(conditionalExile);
    steps.push({ effects: conditionalExile.value, replaceable: false });
    return { last: conditionalExile.last ?? i + 1 };
  }
  // "creatures you control get +1/+1 until end of turn. Untap those creatures." (stage P64, D-217, CR 611.2c): the group the instruction before it named.
  if (first.verb === 'untapThose' || first.verb === 'pumpThose' || first.verb === 'tapThose') {
    const untapped = lowerThoseGroup(sentence, steps[steps.length - 1], ctx);
    if (!untapped.ok) return stop(untapped);
    steps.push({ effects: untapped.value, replaceable: false });
    return { last: i };
  }
  // "Whenever a creature you control fights, put two +1/+1 counters on it at the beginning of the next end step." (Foe-Razer Regent, CR 603.7, 603.7c, 122.6).
  if (first.verb === 'addCountersAtEndStep') {
    const delayed = lowerCountersAtEndStep(sentence, ctx);
    if (!delayed.ok) return stop(delayed);
    steps.push({ effects: delayed.value, replaceable: false });
    return { last: i };
  }
  // "Whenever ~ blocks or becomes blocked by a nonblack creature, destroy that creature at end of combat." (Gorgon Recluse, CR 603.7, 603.7c, 701.8, 511.1).
  // "When ~ blocks, return it to its owner's hand at end of combat." (Wall of Junk): the same, for a return.
  // "When ~ attacks or blocks, sacrifice it at end of combat." (Mardu Blazebringer), "... remove a +1/+1 counter from it at end of combat." (Clockwork Beetle): the same, for the permanent itself.
  if (
    first.verb === 'destroyAtEndOfCombat' ||
    first.verb === 'returnAtEndOfCombat' ||
    first.verb === 'sacrificeAtEndOfCombat' ||
    first.verb === 'removeCountersSelfAtEndOfCombat' ||
    first.verb === 'addCountersAtEndOfCombat'
  ) {
    const delayed = lowerDestroyAtEndOfCombat(sentence, ctx);
    if (!delayed.ok) return stop(delayed);
    steps.push({ effects: delayed.value, replaceable: false });
    return { last: i };
  }
  // "Goad all creatures your opponents control. Until your next turn, those creatures can't block." (Riders of Rohan deck, group B, CR 611.2c): the group the goad before it named.
  if (first.verb === 'restrictThose') {
    const restricted = lowerThoseRestriction(sentence, steps[steps.length - 1]);
    if (!restricted.ok) return stop(restricted);
    steps.push({ effects: restricted.value, replaceable: false });
    return { last: i };
  }
  // "Exile it. If you do, you gain 4 life." (stage P31, D-140, CR 608.2c): what an instruction the engine can tell was done did.
  const done = lowerIfDone(sentence, sentences[i - 1], steps[steps.length - 1], ctx);
  if (done !== null) {
    if (!done.ok) return stop(done);
    steps.push({ effects: done.value, replaceable: false });
    return { last: i };
  }
  // "You may cast target instant or sorcery card ... from your graveyard. ... If you cast a spell this way, put a +1/+1 counter on ~." (Helmut Zemo, Mastermind, CR 608.2c, 608.2g).
  const castThisWay = lowerIfCastThisWay(sentence, steps[steps.length - 1], ctx);
  if (castThisWay !== null) {
    if (!castThisWay.ok) return stop(castThisWay);
    steps.push({ effects: castThisWay.value, replaceable: false });
    return { last: i };
  }
  // An "If you do" that no offer came before is a test on what the player did, which there is nothing to test.
  if (sentence.condition?.test.kind === 'didPrevious' || sentence.reflexive === true) {
    return stop({ ...refuse(sentence), needs: missingFeatures(['condition:didPrevious']) });
  }
  // "If you're the monarch, instead each opponent loses 6 life unless they discard two cards." (Court of Ambition, CR 608.2c, 614.1a).
  const insteadUnless = lowerInsteadUnless(sentence, steps[steps.length - 1], ctx);
  if (insteadUnless !== null) {
    if (!insteadUnless.ok) return stop(insteadUnless);
    steps.pop();
    steps.push({ effects: insteadUnless.value, replaceable: false });
    return { last: i };
  }
  const unless = lowerUnless(sentence, ctx);
  if (unless !== null) {
    if (!unless.ok) return stop(unless);
    steps.push({ effects: unless.value, replaceable: false });
    return { last: i };
  }
  const unlessDeals = lowerUnlessDealsDamage(sentence, ctx);
  if (unlessDeals !== null) {
    if (!unlessDeals.ok) return stop(unlessDeals);
    steps.push({ effects: unlessDeals.value, replaceable: false });
    return { last: i };
  }
  const unlessReturn = lowerUnlessReturn(sentence, ctx);
  if (unlessReturn !== null) {
    if (!unlessReturn.ok) return stop(unlessReturn);
    steps.push({ effects: unlessReturn.value, replaceable: false });
    return { last: i };
  }
  if (sentence.condition === undefined) {
    const slotsFrom = ctx.targets.length;
    const removedBefore = new Set(ctx.removed);
    const lowered = lowerClauses(sentence.clauses, ctx);
    if (!lowered.ok) return stop(lowered);
    steps.push({
      removedBefore,
      effects: lowered.value,
      // "Roll a d6. If the result is 6, draw a card instead." (D-271, CR 706.3b, 608.2c): a roll is not replaced by the sentence after it, which reads its
      // result: as the else of that sentence the roll would run after the test, with no result to read.
      replaceable:
        (sentence.clauses.length === 1 && first.verb !== 'roll') ||
        isPlainCardsAndLifeSentence(sentence) ||
        isTokensAndLifeSentence(sentence),
      slots: [slotsFrom, ctx.targets.length],
    });
    return { last: i };
  }
  // "If the creature you control has trample, excess damage is dealt to that creature's controller instead." (stage P32, D-147).
  if (sentence.instead === true && first.verb === 'excessDamage') {
    const joined = lowerTrampleExcess(sentence, steps[steps.length - 1]);
    if (!joined.ok) return stop(joined);
    steps.pop();
    steps.push({ effects: joined.value, replaceable: false });
    return { last: i };
  }
  if (first.verb === 'excessDamage') return stop(refuse(sentence));
  // "If this spell's madness cost was paid, it deals X damage divided as you choose among those permanents and/or players instead.": the new total of the earlier division.
  if (first.verb === 'dealDividedDamageInstead') {
    if (sentence.instead !== true) return stop(refuse(sentence));
    const joined = lowerDividedInstead(sentence, first, steps[steps.length - 1], ctx);
    if (!joined.ok) return stop(joined);
    steps.pop();
    steps.push({ effects: joined.value, replaceable: false });
    return { last: i };
  }
  const blocked = missingFeatures(SENTENCE_NEEDS);
  if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  // Lily Bowen (CR 608.2c): "its" in a trailing "if its power is 16 or less" is `~` when every noun the instructions of the sentence name is `~` itself.
  const namesOnlySelf =
    sentence.condition.test.kind === 'subjectStat' &&
    sentence.clauses.every((c) => {
      const nouns = Object.values(c.args).filter((a) => a?.kind === 'noun');
      return nouns.length > 0 && nouns.every((n) => n.kind === 'noun' && n.det === 'self');
    });
  // Tribute to the World Tree (CR 608.2c): "draw a card if its power is 3 or greater": instructions that name no object (a player is not one), so "its" can only be the permanent the
  // trigger is about; the condition lowering reads it so only in a trigger about a permanent entering.
  const namesNoObject =
    sentence.condition.test.kind === 'subjectStat' &&
    sentence.clauses.every((c) =>
      Object.values(c.args).every(
        (a) =>
          a?.kind !== 'noun' || (a.kind === 'noun' && (a.det === 'you' || a.det === 'players')),
      ),
    );
  ctx.sentenceNamesNoObject = namesNoObject;
  // Desolation Giant (CR 702.33d, 614.1a): in the body of an enters trigger of the permanent itself, "if it was kicked" is about that permanent, whatever the instruction before it destroyed.
  const kickedItself =
    sentence.condition.test.kind === 'kicked' && ctx.itIsSelf && ctx.entersTrigger;
  let condition = lowerCondition(sentence.condition, namesOnlySelf || kickedItself, ctx);
  ctx.sentenceNamesNoObject = false;
  // Deathbringer Liege (CR 608.2c): "destroy target creature if it's tapped": "it" is the target the clause itself names, which exists only once the clause is lowered.
  const lateTest =
    !condition.ok && sentence.condition.test.kind === 'objectMatches' && sentence.instead !== true;
  if (!condition.ok && !lateTest) return stop(condition);
  const previous = steps[steps.length - 1];
  if (sentence.instead !== true) {
    const targetsBefore = ctx.targets.length;
    // "If you cast ~ during your main phase, you may exile up to one other target ...": one optional exile of a target; the question is asked as it resolves (the engine's
    // `may`, CR 608.2d) and the target is chosen as the spell is cast (CR 601.2c).
    const [only] = sentence.clauses;
    const mayExile =
      sentence.clauses.length === 1 && only?.optional === true && only.verb === 'exile';
    if (mayExile) {
      const blocked = missingFeatures(['effect:may']);
      if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
    }
    const lowerOnce = lowerClauses(
      mayExile && only !== undefined ? [{ ...only, optional: false }] : sentence.clauses,
      ctx,
    );
    if (!lowerOnce.ok) return stop(lowerOnce);
    if (lateTest) condition = lowerCondition(sentence.condition, namesOnlySelf, ctx);
    if (!condition.ok) return stop(condition);
    const [exiled, ...others] = lowerOnce.value;
    if (mayExile && (exiled === undefined || others.length > 0)) return stop(refuse(sentence));
    const lowered = {
      ...lowerOnce,
      value:
        mayExile && exiled !== undefined
          ? [{ kind: 'may' as const, effect: exiled }]
          : lowerOnce.value,
    };
    // "If the gift was promised, return target creature card ...": the slot exists only if the gift was promised (CR 702.174m).
    if (sentence.condition.test.kind === 'giftPromised') {
      for (let k = targetsBefore; k < ctx.targets.length; k += 1) {
        const spec = ctx.targets[k];
        if (spec !== undefined) ctx.targets[k] = { ...spec, ifGiftPromised: true };
      }
    }
    // "If this spell was kicked, destroy target creature.": the slot exists only if the spell was kicked (CR 702.33g).
    if (
      sentence.condition.test.kind === 'kicked' &&
      markKickedTargets(ctx, [targetsBefore, ctx.targets.length], undefined, null)
    ) {
      const blocked = missingFeatures(['ability:ifKicked']);
      if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
    }
    // "If you cast ~ during your main phase, you may exile up to one other target ...": the slot exists only if the spell was cast in its controller's main phase (CR 601.2c).
    if (sentence.condition.test.kind === 'castInOwnMainPhase') {
      if (ctx.owner !== 'spell') return stop(refuse(sentence));
      const blocked = missingFeatures(['ability:ifCastInOwnMain']);
      if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
      for (let k = targetsBefore; k < ctx.targets.length; k += 1) {
        const spec = ctx.targets[k];
        if (spec !== undefined) ctx.targets[k] = { ...spec, ifCastInOwnMain: true };
      }
    }
    const effect: Effect = {
      kind: 'conditional',
      condition: condition.value,
      effect: oneEffect(lowered.value),
    };
    steps.push({ effects: [effect], replaceable: false });
    return { last: i };
  }
  // "You may discard a card. If you do, draw a card. If a creature card was discarded this way, draw two cards instead." (Lukka, Wayward Bonder; CR 608.2c, 614.1a, unchecked):
  // "instead" replaces the one instruction of the "If you do" sentence before it, so the replacement is a test inside that sentence's own `conditional`.
  const inner = previous?.effects[previous.effects.length - 1];
  if (
    previous !== undefined &&
    !previous.replaceable &&
    inner?.kind === 'conditional' &&
    inner.condition.kind === 'didPrevious' &&
    inner.else === undefined &&
    inner.effect.kind === 'draw' &&
    sentence.clauses.length === 1 &&
    first.verb === 'draw' &&
    condition.ok
  ) {
    const slots = ctx.targets.length;
    const swapped = lowerClauses(sentence.clauses, ctx);
    if (!swapped.ok) return stop(swapped);
    const [draw, ...extra] = swapped.value;
    if (draw?.kind !== 'draw' || extra.length > 0 || ctx.targets.length !== slots) {
      return stop(refuse(sentence));
    }
    const folded: Effect = {
      kind: 'conditional',
      condition: inner.condition,
      effect: { kind: 'conditional', condition: condition.value, effect: draw, else: inner.effect },
    };
    steps.pop();
    steps.push({
      effects: [...(previous?.effects.slice(0, -1) ?? []), folded],
      replaceable: false,
    });
    return { last: i };
  }
  // Fatal Push (CR 608.2c, 614.1a): "Destroy target creature if it has mana value 2 or less. Destroy that creature if it has mana value 4 or less instead if <test>.": the
  // sentence before is itself a test of the same creature, and the replacement destroys the same one.
  const bound = boundedDestroy(sentence, previous);
  if (bound === null && (previous === undefined || !previous.replaceable)) {
    return stop(refuse(sentence));
  }
  if (previous === undefined) return stop(refuse(sentence));
  if (!condition.ok) return stop(condition);
  const slotsFrom = ctx.targets.length;
  const replacement =
    sentence.clauses.length === 1 && first.verb === 'counterThatSpell' && ctx.owner === 'spell'
      ? counterEarlierSpell(sentence, previous)
      : sentence.clauses.length === 1 && isRecipientless(first)
        ? ellipticalDamage(sentence, first, previous, ctx)
        : sentence.clauses.length === 1 && isLibraryless(first)
          ? ellipticalExileTop(sentence, first, previous, ctx)
          : sentence.clauses.length === 1 && isSearchInstead(first)
            ? ellipticalSearch(sentence, first, previous)
            : lowerReplacement(sentence, previous, ctx);
  if (!replacement.ok) return stop(replacement);
  if (bound !== null) {
    const [only, ...others] = replacement.value;
    if (
      others.length > 0 ||
      only?.kind !== 'destroy' ||
      JSON.stringify(only.objects) !== JSON.stringify(bound)
    ) {
      return stop(refuse(sentence));
    }
  }
  // "If this spell was kicked, exile target nonland permanent instead.": the slots of each way (CR 702.33g, 601.2c).
  if (
    sentence.condition.test.kind === 'kicked' &&
    markKickedTargets(ctx, [slotsFrom, ctx.targets.length], previous, replacement.value)
  ) {
    const blocked = missingFeatures(['ability:ifKicked']);
    if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  }
  if (
    sentence.condition.test.kind === 'giftPromised' &&
    markGiftTargets(ctx, [slotsFrom, ctx.targets.length], previous, replacement.value)
  ) {
    const blocked = missingFeatures(['ability:ifGiftPromised']);
    if (blocked.length > 0) return stop({ ...refuse(sentence), needs: blocked });
  }
  const effect: Effect = {
    kind: 'conditional',
    condition: condition.value,
    effect: oneEffect(replacement.value),
    else: oneEffect(previous.effects),
  };
  steps.pop();
  steps.push({ effects: [effect], replaceable: false });
  return { last: i };
}

/**
 * The creature a test-bounded destroy names when `sentence` is the second test-bounded destroy that replaces it (Fatal Push), or null when it is not that pair: the step before is
 * one `conditional` on a test of an object with no `else` whose effect is a destroy, and the sentence's own test includes a test of the object too.
 */
function boundedDestroy(sentence: IrSentence, previous: Step | undefined): ObjectSelector | null {
  const test = sentence.condition?.test;
  const [effect, ...rest] = previous?.effects ?? [];
  if (
    test?.kind !== 'and' ||
    !test.terms.some((t) => t.test.kind === 'objectMatches') ||
    sentence.clauses.length !== 1 ||
    sentence.clauses[0]?.verb !== 'destroy' ||
    rest.length > 0 ||
    effect?.kind !== 'conditional' ||
    effect.else !== undefined ||
    effect.condition.kind !== 'objectMatches' ||
    effect.effect.kind !== 'destroy'
  ) {
    return null;
  }
  return effect.effect.objects;
}

/**
 * "Counter target noncreature spell unless its controller pays {1}. If ..., counter that spell instead." (Stubborn Denial; CR 701.6, 614.1a, 608.2c): in a spell's own text "that
 * spell" is the target of the counter before it, not the spell of a trigger. Only after one instruction that counters a single declared target.
 */
function counterEarlierSpell(sentence: IrSentence, previous: Step): LowerResult<Effects> {
  const [only, ...more] = previous.effects;
  if (
    more.length > 0 ||
    (only?.kind !== 'counterUnlessPays' && only?.kind !== 'counter') ||
    only.objects.kind !== 'target'
  ) {
    return refuse(sentence);
  }
  return {
    ok: true,
    value: [{ kind: 'counter', objects: only.objects }],
    rule: sentence.rule,
  };
}

/**
 * The clauses of an "instead" sentence (CR 614.1a): they replace the step before them, so a target that step removed is still there for them to name ("exile it instead").
 * What the step removed stays removed for the sentences after both.
 */
function lowerReplacement(
  sentence: IrSentence,
  previous: Step,
  ctx: LowerContext,
): LowerResult<Effects> {
  if (previous.removedBefore === undefined) return lowerClauses(sentence.clauses, ctx);
  const after = new Set(ctx.removed);
  ctx.removed.clear();
  for (const id of previous.removedBefore) ctx.removed.add(id);
  const lowered = lowerClauses(sentence.clauses, ctx);
  for (const id of after) ctx.removed.add(id);
  return lowered;
}

/** A word that names the controller of the ability in its text (CR 608.2d): "you", "your", "you've", "yourself". */
const CONTROLLER_WORD = /\byou(?:r|rs|rself|'(?:ve|re|ll|d))?\b/iu;

/**
 * A word that is relative to the controller too: "an opponent" and "an opponent's" are the opponents of the controller (CR 102.2), and the engine would read them as the opponents of the
 * asked player (`runsAs: 'chooser'`); "another player" and "other players" are the players but the controller. The selector of the sentence ("each opponent may") is not tested, only its clauses.
 */
const OTHER_PLAYER_WORD = /\b(?:opponents?|another player|other players?)\b/iu;

/**
 * "Each player may discard a card." and "Target opponent may have you draw three cards. If the player doesn't, you mill three cards." (stage P52, D-210, CR 608.2d,
 * 101.4): the players the sentence names are asked, in turn order, whether to do its clauses; with "have you" the controller does them, otherwise the player asked is "you"
 * in them. A sentence "If the player doesn't, ..." right after it says what is done for a player who declines. Anything else about the sentence (a test, a "where",
 * an "instead") is refused, never guessed. Null when the sentence asks nobody.
 */
function lowerPlayersMay(
  sentence: IrSentence,
  sentences: readonly IrSentence[],
  i: number,
  ctx: LowerContext,
  /** The sentence starts with "If you do," after an offer (`lowerMay`, Braids): that condition is the offer's, and the effect is wrapped by the caller. */
  afterOffer = false,
): { readonly result: LowerResult<Effects>; readonly last: number } | null {
  const by = sentence.mayBy;
  if (by === undefined) return null;
  const refused = (result: LowerResult<Effects>) => ({ result, last: i });
  const blocked = missingFeatures(['effect:playersMay']);
  if (blocked.length > 0) return refused({ ...refuse(sentence), needs: blocked });
  // CR 608.2c (Selvala, Heart of the Wilds): "Its controller may draw a card if its power is greater than each other creature's power": a test at the end of the sentence is read as the
  // instruction comes up, before the player is asked, so the offer is the `then` of a `conditional`. A test that reads what was declined or done before it is not one of these.
  const trailing =
    !afterOffer &&
    sentence.condition !== undefined &&
    sentence.condition.test.kind !== 'declined' &&
    sentence.condition.test.kind !== 'didPrevious'
      ? sentence.condition
      : undefined;
  if (
    (afterOffer
      ? sentence.condition?.test.kind !== 'didPrevious'
      : sentence.condition !== undefined && trailing === undefined) ||
    sentence.instead === true ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.clauses.some((c) => c.optional)
  ) {
    return refused(refuse(sentence));
  }
  // "If that player doesn't" (Palantír of Orthanc) names the one player asked: after a question put to several players it is not told which.
  if (
    sentences[i + 1]?.condition?.rule === 'condition.that-player-declines' &&
    by.who.det !== 'target' &&
    by.who.det !== 'triggerActor'
  ) {
    return refused(refuse(sentence));
  }
  const players = playerSelectorOf(by.who, ctx);
  if (!players.ok) return refused(players);
  // D-287: with no "have you" the player asked does the instruction, as "you" (`runsAs: 'chooser'`): a rule that reads "you" or "your" of the controller refuses then.
  const askedActs = !by.haveYou;
  // A word of the text that says "you" or "your" is the controller (CR 608.2d), which the engine would run as the asked player: the sentence, and the "if they don't" sentence
  // that follows it, are not read then, whatever clause or amount says it. Without the text of the ability (a quotation lowered on its own) it cannot be told, so it is refused.
  // Braids: the sentence "For each opponent who doesn't, ..." is run by the engine as the controller, with "that player" the opponent who declined (`playerMay`, `declinedBy`), so
  // its "you" is the controller's and it is read; after an offer ("If you do, each opponent may ...") the words before the clauses are the offer's own condition, not the asked
  // player's instruction.
  if (askedActs) {
    const next = sentences[i + 1];
    const declinedAfter =
      next?.condition?.test.kind === 'declined' &&
      next.condition.rule !== 'condition.each-opponent-declines';
    // Rakdos, Patron of Chaos (issue 685): after "target opponent may ...", one player asked, "If they don't, you draw two cards." is what the controller does for the player who declined
    // (`otherwise` is run by the controller, never as the player asked: rules/effects.ts, `declinedBy`), so its "you" is the controller's. After a sentence that asks several players the
    // words stay refused (which "you" is meant is not told).
    // Charismatic Conqueror: "they may tap that permanent. If they don't, you create ...": "they" is the one player the trigger names (the controller of the permanent that entered).
    const oneAsked = by.who.det === 'target' || by.who.det === 'triggerActor';
    const spans = [
      ...(afterOffer ? [] : [sentence]),
      ...sentence.clauses,
      ...(declinedAfter && !oneAsked && next !== undefined ? [next, ...next.clauses] : []),
    ];
    const start = Math.min(...spans.map((n) => n.span.start));
    const end = Math.max(...spans.map((n) => n.span.end));
    // Ludevic, Necro-Alchemist: the test at the end of the sentence is read by the controller, outside what the asked player does, so its "you" is the controller's.
    const acted =
      trailing === undefined
        ? ctx.text.slice(start, end)
        : ctx.text.slice(start, trailing.span.start) + ctx.text.slice(trailing.span.end, end);
    if (ctx.text === '' || CONTROLLER_WORD.test(acted)) {
      return refused(refuse(sentence));
    }
    // D-287: the same for a word relative to the controller that is not "you": "each opponent may draw a card for each creature an opponent controls" counts the creatures of the
    // opponents of the asked player. Only the clauses are read, not the selector.
    const clauses = [
      ...sentence.clauses,
      ...(next?.condition?.test.kind === 'declined' ? next.clauses : []),
    ];
    if (clauses.some((c) => OTHER_PLAYER_WORD.test(ctx.text.slice(c.span.start, c.span.end)))) {
      return refused(refuse(sentence));
    }
  }
  const wasAsked = ctx.askedActs;
  ctx.askedActs = askedActs;
  const asked0 = lowerClauses(sentence.clauses, ctx);
  // Curse of Chaos (CR 608.2c, 608.2d): "That attacking player may discard a card. If the player does, they draw a card.": the one player asked does the second sentence too, when
  // they did what the first offered (`didPrevious` after it, run as that player). Only for one player asked who acts, and a sentence with nothing else to it.
  const following = sentences[i + 1];
  const thenDoes =
    following?.condition?.rule === 'condition.asked-player-does' ? following : undefined;
  let body = asked0;
  if (thenDoes !== undefined) {
    const oneActs =
      askedActs && (by.who.det === 'target' || by.who.det === 'triggerActor') && !afterOffer;
    if (
      !oneActs ||
      thenDoes.instead === true ||
      thenDoes.where !== undefined ||
      thenDoes.mayBy !== undefined ||
      thenDoes.reflexive === true ||
      thenDoes.delayed !== undefined ||
      thenDoes.clauses.some((c) => c.optional) ||
      missingFeatures(['effect:conditional']).length > 0 ||
      (ctx.text !== '' &&
        thenDoes.clauses.some((c) =>
          CONTROLLER_WORD.test(ctx.text.slice(c.span.start, c.span.end)),
        ))
    ) {
      ctx.askedActs = wasAsked;
      return refused(refuse(thenDoes));
    }
    const wasDeclined = ctx.declinedPlayer;
    ctx.declinedPlayer = true;
    const then = lowerClauses(thenDoes.clauses, ctx);
    ctx.declinedPlayer = wasDeclined;
    if (!then.ok) {
      ctx.askedActs = wasAsked;
      return refused(then);
    }
    if (asked0.ok) {
      body = {
        ...asked0,
        value: [
          ...asked0.value,
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: oneEffect(then.value),
          },
        ],
      };
    }
  }
  ctx.askedActs = wasAsked;
  if (!body.ok) return refused(body);
  if (thenDoes !== undefined) {
    const asked: Effect = {
      kind: 'playersMay',
      players: players.value,
      effect: oneEffect(body.value),
      runsAs: 'chooser',
    };
    return {
      result: { ok: true, value: [asked], rule: sentence.clauses[0]?.rule ?? sentence.rule },
      last: i + 1,
    };
  }
  const next = sentences[i + 1];
  const declines = next?.condition?.test.kind === 'declined';
  let otherwise: Effect | undefined;
  // "For each opponent who doesn't" (Braids) says something only about a sentence that asked each opponent: for the players of any other sentence it would also run for a player who is no opponent.
  if (
    declines &&
    next?.condition?.rule === 'condition.each-opponent-declines' &&
    players.value.kind !== 'eachOpponent'
  ) {
    return refused(refuse(next));
  }
  if (declines && next !== undefined) {
    // Palantír of Orthanc (CR 107.3c, 608.2h): "you mill X cards, where X is ..." of the sentence a declined offer runs: X is read by the controller as it resolves, so a sentence
    // the asked player does does not take it.
    const whereAmount = next.where;
    if (
      next.instead === true ||
      (whereAmount !== undefined && (whereAmount.kind === 'x' || askedActs)) ||
      next.mayBy !== undefined ||
      next.reflexive === true ||
      next.delayed !== undefined ||
      next.clauses.some((c) => c.optional)
    ) {
      return refused(refuse(next));
    }
    // Death Toll deck, group C (Professor Onyx): "Each opponent may discard a card. If they don't, they lose 3 life.": "they" is the player who declined, not every player asked
    // (the engine's `declinedPlayer`, D-576), which is who "they" and "that player" name while the sentence of "if they don't" is lowered.
    const wasDeclined = ctx.declinedPlayer;
    ctx.declinedPlayer = !by.haveYou;
    const defined =
      whereAmount === undefined
        ? null
        : {
            amount: whereAmount,
            used: false,
            lower: () => {
              const outerWhere = ctx.xIs;
              ctx.xIs = null;
              try {
                return lowerAmount(whereAmount, ctx, 'body.sentence');
              } finally {
                ctx.xIs = outerWhere;
              }
            },
          };
    const outerX = ctx.xIs;
    if (defined !== null) ctx.xIs = defined;
    const other = lowerClauses(next.clauses, ctx);
    ctx.xIs = outerX;
    ctx.declinedPlayer = wasDeclined;
    if (!other.ok) return refused(other);
    if (defined !== null) {
      if (!defined.used) return refused(refuse(next));
      ctx.xDefined = true;
    }
    otherwise = oneEffect(other.value);
  }
  // Borderland Explorer (CR 701.23i, 101.4): "Each player who discarded a card this way may search their library for a basic land card, ...": the players asked, in turn order, say yes or
  // no, and those who accept search together, so it is the engine's group `search` with `optional` and not one `playersMay` per player (the cards found are revealed together).
  const lone = body.value.length === 1 ? body.value[0] : undefined;
  if (
    !by.haveYou &&
    otherwise === undefined &&
    trailing === undefined &&
    lone?.kind === 'search' &&
    lone.player.kind === 'you' &&
    lone.optional !== true
  ) {
    return {
      result: {
        ok: true,
        value: [{ ...lone, player: players.value, optional: true }],
        rule: sentence.clauses[0]?.rule ?? sentence.rule,
      },
      last: i,
    };
  }
  const asked: Effect = {
    kind: 'playersMay',
    players: players.value,
    effect: oneEffect(body.value),
    ...(by.haveYou ? {} : { runsAs: 'chooser' as const }),
    ...(otherwise === undefined ? {} : { otherwise }),
  };
  let effect: Effect = asked;
  if (trailing !== undefined) {
    const missing = missingFeatures(['effect:conditional']);
    if (missing.length > 0) return refused({ ...refuse(sentence), needs: missing });
    const test = lowerCondition(trailing, false, ctx);
    if (!test.ok) return refused(test);
    effect = { kind: 'conditional', condition: test.value, effect: asked };
  }
  return {
    result: { ok: true, value: [effect], rule: sentence.clauses[0]?.rule ?? sentence.rule },
    last: declines ? i + 1 : i,
  };
}

/**
 * "You may return target nonland permanent card from your graveyard to your hand. If that land is a Plains, you may return that card to the
 * battlefield instead." (stage P33, D-150, CR 608.2c, 614.1a): two sentences, the second a test that offers another instruction in place of
 * the first. The offer is the engine's `may` of that instruction; when the test holds the player is asked about the instruction instead, and
 * when the player declines it the first instruction is offered after all (an optional replacement that is not used leaves the event as it
 * was); when it does not hold the first instruction is. So the effect is `conditional(test, [may(B), conditional(not didPrevious, A)], else A)`,
 * with A in a `may` when the first sentence says "you may". Only for a triggered ability's body (a spell has no choices of its own), and
 * only for these two sentences of one instruction each, of the kinds the engine can tell were done. Null when the body is not of this
 * shape; a body of this shape that cannot be run is refused, never guessed.
 */
export function lowerMayInstead(
  sentences: readonly IrSentence[],
  ctx: LowerContext,
): LowerResult<Effects> | null {
  const [first, second, ...rest] = sentences;
  if (first === undefined || second === undefined || rest.length > 0) return null;
  const [a, ...moreA] = first.clauses;
  const [b, ...moreB] = second.clauses;
  if (
    a === undefined ||
    b === undefined ||
    second.instead !== true ||
    second.condition === undefined ||
    !b.optional
  ) {
    return null;
  }
  if (
    moreA.length > 0 ||
    moreB.length > 0 ||
    first.condition !== undefined ||
    first.where !== undefined ||
    first.instead === true ||
    first.reflexive === true ||
    second.where !== undefined ||
    second.reflexive === true ||
    a.condition !== undefined ||
    b.condition !== undefined ||
    second.condition.test.kind === 'didPrevious'
  ) {
    return refuse(second);
  }
  const blocked = missingFeatures([
    'effect:may',
    'effect:conditional',
    'effect:conditional',
    'condition:didPrevious',
    'condition:not',
  ]);
  if (blocked.length > 0) return { ...refuse(second), needs: blocked };
  // The first instruction's targets are declared before the condition and the second instruction read them.
  const base = lowerClauses([{ ...a, optional: false }], ctx);
  if (!base.ok) return base;
  const condition = lowerCondition(second.condition, false, ctx);
  if (!condition.ok) return condition;
  const instead = lowerClauses([{ ...b, optional: false }], ctx);
  if (!instead.ok) return instead;
  const [baseEffect, ...baseMore] = base.value;
  const [insteadEffect, ...insteadMore] = instead.value;
  if (
    baseEffect === undefined ||
    insteadEffect === undefined ||
    baseMore.length > 0 ||
    insteadMore.length > 0 ||
    !MAY_KINDS.has(insteadEffect.kind) ||
    (a.optional && !MAY_KINDS.has(baseEffect.kind))
  ) {
    return refuse(second);
  }
  const original: Effect = a.optional ? { kind: 'may', effect: baseEffect } : baseEffect;
  const effect: Effect = {
    kind: 'conditional',
    condition: condition.value,
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'may', effect: insteadEffect },
        {
          kind: 'conditional',
          condition: { kind: 'not', term: { kind: 'didPrevious' } },
          effect: original,
        },
      ],
    },
    else: original,
  };
  return { ok: true, value: [effect], rule: a.rule };
}

/**
 * Lowers the sentences of a body. A condition about "it" is not lowered here: in a spell or a
 * body sentence "it" may be any object, so only "~ was kicked" is. A sentence that ends ", where X is ..." defines X
 * for its own clauses (stage P28, CR 107.3c); a definition that no clause reads is refused, and so is one on the
 * sentence an offer to pay takes along ("If you do, ..."), which would need two meanings of X.
 */
/** The sentence without the range of its row (D-525): what the lowering of a row reads. */
function withoutRow(sentence: IrSentence): IrSentence {
  const { dieRow: _row, ...rest } = sentence;
  void _row;
  return rest;
}

/** The number a row of a results table says X is ("20 | X is three."), or null when the row says anything else. */
function rowX(sentence: IrSentence): number | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'dieRowX' || more.length > 0 || sentence.condition !== undefined)
    return null;
  const value = clause.args.value;
  return value?.kind === 'number' ? value.value : null;
}

/**
 * The text of a die roll with its results table (D-525, CR 706.3, 706.3a, 706.3b): "Roll a d20. 1—9 | Tap all creatures your opponents control. 10—19 | ..." The sentences before
 * the first row are the roll, whose effect is the last of them (`rollDie`: the die this table reads); each row is the sentences from its range up to the next one, lowered as the
 * text of a spell of their own, and becomes the `conditional` of the engine whose condition is the result being in the row's range. The rows must be exactly the table of the die: the first
 * starts at 1, each starts right after the one before it, and the last ends at the sides of the die, so that every result has one row (a table with a gap or an overlap is
 * not read).
 */
function lowerDieTable(
  sentences: readonly IrSentence[],
  first: number,
  ctx: LowerContext,
): LowerResult<Effects> {
  let preface = sentences.slice(0, first);
  const lead = preface[0];
  if (lead === undefined) return refuse(sentences[first] as IrSentence);
  // Wand of Wonder (CR 706.3a, 107.3c): rows that only say what X is ("1—9 | X is one.") belong to the last sentence before the table, which reads X: that sentence is lowered once
  // for each row, and the sentences before it once.
  const defined = sentences.slice(first).map(rowX);
  const tableOfX = defined.every((x) => x !== null);
  const xSentence = tableOfX ? preface[preface.length - 1] : undefined;
  if (tableOfX) preface = preface.slice(0, -1);
  const roll = lowerSentences(preface, ctx);
  if (!roll.ok) return roll;
  const sides = ctx.dieSides;
  const rolled = tableOfX
    ? roll.value.filter((e) => e.kind === 'rollDie').length === 1
    : roll.value[roll.value.length - 1]?.kind === 'rollDie';
  if (sides === null || !rolled) return refuse(lead);
  const blocked = missingFeatures(['effect:conditional', 'condition:dieResult', 'condition:and']);
  if (blocked.length > 0) return { ...refuse(lead), needs: blocked };
  const effects: Effect[] = [...roll.value];
  let expected = 1;
  let i = first;
  while (i < sentences.length) {
    const head = sentences[i];
    const range = head?.dieRow;
    if (head === undefined || range === undefined) return refuse(sentences[i] ?? lead);
    let end = i + 1;
    while (end < sentences.length && sentences[end]?.dieRow === undefined) end += 1;
    // "15+ | ...": every result from 15 up. After a roll with a modifier the result may be above the sides of the die, so the table has no last number and its last row is the open one
    // (Danse Macabre, CR 706.2); after a plain roll it ends at the sides.
    const to =
      range.open === true ? (ctx.dieModified ? Number.POSITIVE_INFINITY : sides) : range.to;
    if (range.from !== expected || to < range.from) return refuse(head);
    if (!ctx.dieModified && to > sides) return refuse(head);
    if (range.open === true && end !== sentences.length) return refuse(head);
    expected = to + 1;
    // The rows are alternatives: each reads "this way" as the text before the table left it (CR 706.3a).
    const sacrificedBefore = ctx.sacrificedEarlier;
    // Only one row runs, so what one row moved away is still there for the next row to name (Song of Inspiration: "Return those cards to your hand" in two rows).
    const removedBefore = new Set(ctx.removed);
    let row: LowerResult<Effects>;
    if (xSentence === undefined) row = lowerSentences(sentences.slice(i, end).map(withoutRow), ctx);
    else {
      const x = { value: defined[i - first] as number, used: false };
      const before = ctx.lastEffectKind;
      ctx.dieTableX = x;
      row = lowerSentences([xSentence], ctx);
      ctx.dieTableX = null;
      ctx.lastEffectKind = before;
      // A table of an X that nothing reads is not read.
      if (row.ok && !x.used) return refuse(head);
    }
    ctx.sacrificedEarlier = sacrificedBefore;
    ctx.removed.clear();
    for (const id of removedBefore) ctx.removed.add(id);
    if (!row.ok) return row;
    // Revivify (CR 706.3, 608.2c): "those cards" of the next row are the cards of a graveyard this row moved all of, selected again, since this row is not the one that runs.
    const [only] = row.value;
    ctx.dieRowGroup =
      row.value.length === 1 &&
      only?.kind === 'moveToZone' &&
      only.objects.kind === 'each' &&
      only.objects.filter.zone === 'graveyard'
        ? only.objects.filter
        : null;
    const atLeast: Condition = {
      kind: 'dieResult',
      compare: { cmp: 'atLeast', value: range.from },
    };
    const atMost: Condition = { kind: 'dieResult', compare: { cmp: 'atMost', value: range.to } };
    const condition: Condition =
      range.open === true
        ? atLeast
        : range.from === range.to
          ? { kind: 'dieResult', compare: { cmp: 'equal', value: range.from } }
          : range.from === 1
            ? atMost
            : !ctx.dieModified && range.to === sides
              ? atLeast
              : { kind: 'and', terms: [atLeast, atMost] };
    effects.push({ kind: 'conditional', condition, effect: oneEffect(row.value) });
    i = end;
  }
  ctx.dieRowGroup = null;
  // A modified roll must end with its open row; a plain one at the sides of the die.
  if (ctx.dieModified ? expected !== Number.POSITIVE_INFINITY : expected !== sides + 1) {
    return refuse(sentences[sentences.length - 1] ?? lead);
  }
  return { ok: true, value: effects, rule: 'body.sentence' };
}

/**
 * "Create X 1/1 white Soldier creature tokens. If X is 5 or more, destroy all other creatures." (issue 233, CR 608.2c): in a spell, "other" in "destroy all other creatures" names
 * nothing of the spell itself (it is no permanent), so it can only mean the tokens an instruction before it created; the engine's `each` with `except` of `moved` says so. A
 * spell that has no such instruction before it leaves "other" without an antecedent, and the whole text is refused (null), never guessed.
 */
function otherThanCreated(effects: readonly Effect[]): Effect[] | null {
  let created = false;
  let broken = false;
  const rewrite = (effect: Effect): Effect => {
    if (effect.kind === 'createToken') {
      created = true;
      return effect;
    }
    if (effect.kind === 'conditional') {
      return {
        ...effect,
        effect: rewrite(effect.effect),
        ...(effect.else === undefined ? {} : { else: rewrite(effect.else) }),
      };
    }
    if (
      effect.kind === 'destroy' &&
      'filter' in effect.objects &&
      effect.objects.filter.other === true
    ) {
      if (!created) {
        broken = true;
        return effect;
      }
      const { other: _other, ...filter } = effect.objects.filter;
      void _other;
      return { ...effect, objects: { kind: 'each', filter, except: { kind: 'moved' } } };
    }
    return effect;
  };
  const out = effects.map(rewrite);
  return broken ? null : out;
}

/**
 * Issue 105 (Lightning Runner, Rampaging Aetherhood; CR 608.2c): "You get {E}{E}, then you may pay eight {E}." says two instructions in one sentence: what comes before the
 * offer, and the offer. They are read as the two sentences they are, the offer keeping the sentence's other words, so the offer is lowered with the sentence after it.
 */
function splitBeforeOffer(sentences: readonly IrSentence[]): readonly IrSentence[] {
  const out: IrSentence[] = [];
  for (const sentence of sentences) {
    const last = sentence.clauses[sentence.clauses.length - 1];
    const lead = sentence.clauses.slice(0, -1);
    const offers = last?.optional === true && (last.verb === 'pay' || last.verb === 'payEnergyAny');
    if (
      !offers ||
      lead.length === 0 ||
      lead.some((c) => c.optional) ||
      sentence.condition !== undefined ||
      sentence.where !== undefined ||
      sentence.delayed !== undefined
    ) {
      out.push(sentence);
      continue;
    }
    out.push({ ...sentence, clauses: lead }, { ...sentence, clauses: [last] });
  }
  return out;
}

/**
 * CR 701.9 (Nantuko Cultivator): "you may discard any number of cards" says what "discard any number of cards" says: the player may choose none, so the offer is not
 * asked on its own. The clause loses its `optional`.
 */
export function withoutAnyNumberOffer(sentences: readonly IrSentence[]): readonly IrSentence[] {
  const offer = (c: IrClause) =>
    c.optional && c.verb === 'discard' && c.args.anyNumber !== undefined;
  return sentences.map((s) =>
    s.clauses.some(offer)
      ? {
          ...s,
          clauses: s.clauses.map((c) => {
            if (!offer(c)) return c;
            // Loamcrafter Faun: "you may discard one or more land cards" is read as the same offer (the player chooses, and may choose none); "one or more" with no "you may" is a
            // discard of at least one, which that choice does not say, so such a clause keeps its argument and the lowering refuses it.
            const { oneOrMore: _one, ...args } = c.args;
            void _one;
            return { ...c, args, optional: false };
          }),
        }
      : s,
  );
}

/** Every `chosenType` flag inside the value as `chosenCardType` (a filter that reads the card type a resolving choice made, not a creature type). */
function asChosenCardType(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(asChosenCardType);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) =>
      key === 'chosenType' && child === true
        ? ['chosenCardType', true]
        : [key, asChosenCardType(child)],
    ),
  );
}

/**
 * "Choose a permanent type. Return all cards of the chosen type from your graveyard to your hand." (Creeping Renaissance, CR 110.4, 608.2d): "the chosen type" after a choice of a permanent type
 * is that card type, the engine's `chosenCardType`; the words of the line do not say which kind of type, so the instructions after the choice are read as the choice made.
 */
function withPermanentTypeChoice(result: LowerResult<Effects>): LowerResult<Effects> {
  if (!result.ok) return result;
  const at = result.value.findIndex((e) => e.kind === 'chooseCreatureType' && e.permanentType);
  if (at < 0) return result;
  return {
    ...result,
    value: [
      ...result.value.slice(0, at + 1),
      ...(asChosenCardType(result.value.slice(at + 1)) as Effects),
    ],
  };
}

export function lowerSentences(
  input: readonly IrSentence[],
  ctx: LowerContext,
): LowerResult<Effects> {
  return withPermanentTypeChoice(lowerSentencesRaw(input, ctx));
}

function lowerSentencesRaw(input: readonly IrSentence[], ctx: LowerContext): LowerResult<Effects> {
  const sentences = splitBeforeOffer(withoutAnyNumberOffer(input));
  // D-525 (CR 706.3): the rows of a results table make the whole text of the roll one ability.
  const firstRow = sentences.findIndex((s) => s.dieRow !== undefined);
  if (firstRow >= 0) return lowerDieTable(sentences, firstRow, ctx);
  // CR 105.1, 608.2d (Oona): "Choose a color." is run only when something after it reads the color chosen ("of the chosen color"); one that nothing reads, or that "that color" reads
  // in a way the engine does not run, is reported with the choice the engine cannot make, never run for nothing.
  const asksColor = sentences.find((s) => s.clauses.some((c) => c.verb === 'chooseColor'));
  if (asksColor !== undefined) {
    const text = JSON.stringify(sentences);
    // The readers: a noun "of the chosen color" (`chosen: 'color'`), a count of the cards of the chosen color (`exiledOfChosenColor`) and the mana "of the chosen color" (`addManaChosenColor`).
    if (!text.includes('"chosen":"color"') && !text.includes('ChosenColor"')) {
      return { ...refuse(asksColor), needs: ['selector:colorChoice'] };
    }
  }
  const steps: Step[] = [];
  ctx.discardTogether = JSON.stringify(sentences).includes('"discardedGreatest":true');
  const unordered = thisWaysAreSupported(sentences, ctx);
  if (unordered !== null) return refuse(unordered);
  let currentX: LowerContext['xIs'] = null;
  for (let i = 0; i < sentences.length; i += 1) {
    const sentence = sentences[i];
    if (sentence === undefined) break;
    const definedXCost = sentence.clauses
      .map((clause) => clause.args.cost)
      .find((cost) => cost?.kind === 'costList');
    const costAmount =
      definedXCost?.kind === 'costList'
        ? definedXCost.costs.find((cost) => cost.kind === 'payLife' && cost.definesX === true)
        : undefined;
    const whereAmount =
      sentence.where ?? (costAmount?.kind === 'payLife' ? costAmount.amount : undefined);
    const defined =
      whereAmount === undefined
        ? null
        : {
            amount: whereAmount,
            used: false,
            lower: () => {
              // The amount as the engine reads it, with X not defined while it is lowered (it would be read as itself).
              const outer = ctx.xIs;
              ctx.xIs = null;
              try {
                return lowerAmount(whereAmount, ctx, 'body.sentence');
              } finally {
                ctx.xIs = outer;
              }
            },
          };
    if (defined !== null) currentX = defined;
    ctx.xIs = currentX;
    const result = lowerStep(sentences, i, steps, ctx);
    ctx.xIs = null;
    if ('stopped' in result) return result.stopped;
    if (defined !== null && !defined.used) return refuse(sentence);
    if (defined !== null) ctx.xDefined = true;
    if (
      result.last > i &&
      sentences[result.last]?.where !== undefined &&
      !('whereRead' in result && result.whereRead === true)
    ) {
      return refuse(sentence);
    }
    i = result.last;
  }
  const flat = steps.flatMap((s) => s.effects);
  const last = sentences[sentences.length - 1];
  // Issue 233 (Martial Coup): "destroy all other creatures" in a spell leaves out the tokens an instruction before it created, not the spell.
  const effects = ctx.owner === 'spell' ? otherThanCreated(flat) : linkImprintExiles(flat);
  if (last !== undefined && (effects === null || !lossReadsAreOrdered(effects))) {
    return refuse(last);
  }
  return { ok: true, value: effects ?? [], rule: 'body.sentence' };
}
