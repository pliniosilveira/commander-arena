/**
 * The wording of the `confirmOptional` question (CR 603.5 "you may", 614.12 shock lands, 702.33a
 * Kicker, 702.21a Ward, 701.23 "may search", "counter unless its controller pays"): the bar
 * prompt, the button labels and whether Cancel is offered. Six questions share the decision and are
 * told apart by `cost` and `purpose`, so their words live here, away from `model.ts`.
 */
import {
  type ConfirmOptionalDecision,
  type Cost,
  manaValue,
  type ObjectId,
  type ObjectView,
} from '@commander-arena/engine';
import { findEffect } from '../../game/artifacts-text';
import { castCardOfAbility, castCardPrompt } from '../../game/cast-card-text';
import {
  additionalWayText,
  costText,
  kickerCostPart,
  unlessCostAsk,
  unlessCostPhrase,
} from '../../game/cost-text';
import { isExtortAbility } from '../../game/describe-keywords2';
import { beholdQuality, beholdReminder } from '../../game/dragons-text';
import {
  castNowButtons,
  castNowPrompt,
  miracleRevealPrompt,
  revealDrawnPrompt,
} from '../../game/later-text';
import { giftPrompt } from '../../game/recursion-text';
import { seatNameOf } from '../../game/seat-name';
import { findUnless, inSentence, payerOf, unlessResultText } from '../../game/unless-text';
import { triggerGist } from './ability-label';
import { type Index, plural, stackName } from './lookup';

/** "Name: oracle text — do it?" (the text is the whole card's; empty for a vanilla source). */
export function optionalPrompt(sourceName: string, oracleText: string): string {
  return oracleText === '' ? `${sourceName} — do it?` : `${sourceName}: ${oracleText} — do it?`;
}

/** "Pay 2 life?" for a shock land's question. */
export function payPrompt(cost: readonly Cost[]): string {
  return `Pay ${costText(cost)}?`;
}

/**
 * The kicker question: "Pay the kicker cost {2}?" for a mana cost and "Pay the kicker cost: 3
 * life?" when life is part of it ("{1} and 1 life" for both), as the card prints "Kicker {2}" and
 * "Kicker-Pay 3 life".
 */
export function kickerPrompt(cost: readonly Cost[]): string {
  const parts = cost.map(kickerCostPart);
  if (parts.length === 0) return 'Pay the kicker cost?';
  if (cost.every((c) => c.kind === 'mana')) return `Pay the kicker cost ${parts.join('')}?`;
  return `Pay the kicker cost: ${parts.join(' and ')}?`;
}

/** The offspring question (CR 702.175a, 601.2b): "Pay the offspring cost {1}?", asked as the spell is cast. */
export function offspringPrompt(cost: readonly Cost[]): string {
  const parts = cost.map(kickerCostPart);
  const paid = parts.length === 0 ? '' : ` ${parts.join('')}`;
  return `Pay the offspring cost${paid}? You'll create a 1/1 token copy when it enters.`;
}

/** The conspire question (CR 702.78a, 601.2b): tap two untapped creatures that each share a color with the spell, to copy it, asked as the spell is cast. */
export function conspirePrompt(spellName: string): string {
  const spell = spellName === '' ? 'the spell' : spellName;
  return `Tap two untapped creatures you control that each share a color with ${spell}? When you cast it, you'll copy it and may choose new targets for the copy.`;
}

/** The buyback question (CR 702.27a, 601.2b): "Pay the buyback cost {2}?", asked as the spell is cast. */
export function buybackPrompt(cost: readonly Cost[]): string {
  const parts = cost.map(kickerCostPart);
  return parts.length === 0 ? 'Pay the buyback cost?' : `Pay the buyback cost ${parts.join('')}?`;
}

/**
 * The ward question (CR 702.21a): "Pay {2} or Lightning Bolt is countered?", "Pay 3 life or ...",
 * "Discard a card or ..." for Ward—Discard a card (D-095).
 * `subject` is the name of the spell or ability that is countered if the player does not pay.
 */
export function wardPrompt(cost: readonly Cost[], subject: string): string {
  return `${unlessCostAsk(cost)} or ${subject} is countered?`;
}

/**
 * The "counter target spell unless its controller pays" question (D-092): "Pay {3} or Lightning Bolt
 * is countered by Soft Counter?". It names the counterspell, which the title of the dialog also
 * does, so the prompt still reads when the bar alone is seen.
 */
export function counterUnlessPaysPrompt(
  cost: readonly Cost[],
  subject: string,
  counterspell: string,
): string {
  return `${unlessCostAsk(cost)} or ${subject} is countered by ${counterspell}?`;
}

/** The seat's name relative to the viewer: the questions are asked of the human, who is "you". */

/**
 * The "[do something] unless [that player] pays" question (CR 118.12a, D-111), asked of the payer:
 * "Pay {1} or Opponent draws a card?" (a "you may" effect: "Pay {1} or Opponent may draw a card?").
 * The effect is read from the ability on the stack; one the words do not know is not guessed at:
 * "Pay {1} or SYNTHETIC X's ability has its effect?".
 */
export function unlessPaysPrompt(
  cost: readonly Cost[],
  d: Pick<ConfirmOptionalDecision, 'seat' | 'source' | 'sourceName' | 'upkeep'>,
  index: Index,
  seatCount = 2,
): string {
  const ability = index.get(d.source);
  // The upkeep keywords always sacrifice the permanent itself; Cumulative upkeep's effect is not an
  // `unlessPays` on the stack, so the decision's own marker tells.
  if (d.upkeep !== undefined) return sacrificeUnlessPrompt(cost, d, index);
  const unless = ability?.ability === undefined ? null : findUnless(ability.ability.effect);
  if (unless !== null && sacrificesThis(unless)) return sacrificeUnlessPrompt(cost, d, index);
  const result =
    unless === null || ability === undefined
      ? null
      : unlessResultText(unless, ability.controller, d.seat, { viewer: d.seat, seatCount });
  return result === null
    ? `${unlessCostAsk(cost)} or ${d.sourceName}'s ability has its effect?`
    : `${unlessCostAsk(cost)} or ${inSentence(result.text)}?`;
}

const sacrificesThis = (unless: NonNullable<ReturnType<typeof findUnless>>): boolean =>
  unless.effect.kind === 'sacrifice' && unless.effect.objects.kind === 'this';

/** True when declining this unless-pays question sacrifices the permanent itself. */
function sacrificesIt(d: Pick<ConfirmOptionalDecision, 'source'>, index: Index): boolean {
  const ability = index.get(d.source)?.ability;
  const unless = ability === undefined ? null : findUnless(ability.effect);
  return unless !== null && sacrificesThis(unless);
}

/** The age counters on the permanent the upkeep ability on the stack belongs to; null when it left. */
function ageCounters(source: ObjectId, index: Index): number | null {
  const host = index.get(source)?.abilitySource;
  const count = host === undefined ? undefined : index.get(host)?.counters.age;
  return count === undefined || count <= 0 ? null : count;
}

/**
 * "[do something] unless you pay" whose effect is sacrificing the permanent itself: Echo (CR 702.30a,
 * D-127) and Cumulative upkeep (CR 702.24a) say why, "Echo: pay {1}{R} or sacrifice Name?" and
 * "Cumulative upkeep: pay {1}{1} (2 age counters) or sacrifice Name?" (the cost is the whole payment,
 * the printed cost once for each age counter); any other says "Pay {2} or sacrifice Name?".
 */
function sacrificeUnlessPrompt(
  cost: readonly Cost[],
  d: Pick<ConfirmOptionalDecision, 'source' | 'sourceName' | 'upkeep'>,
  index: Index,
): string {
  const pay = unlessCostPhrase(cost);
  if (d.upkeep === 'echo') return `Echo: ${pay} or sacrifice ${d.sourceName}?`;
  if (d.upkeep === 'cumulativeUpkeep') {
    const age = ageCounters(d.source, index);
    const counters = age === null ? '' : ` (${plural(age, 'age counter')})`;
    return `Cumulative upkeep: ${pay}${counters} or sacrifice ${d.sourceName}?`;
  }
  return `${unlessCostAsk(cost)} or sacrifice ${d.sourceName}?`;
}

/**
 * The "you may pay [cost]. If you do, [effect]" question (CR 702.101a Extort, D-120): "Pay {W/B} for
 * extort?" for Extort's expansion, "Pay {2} for SYNTHETIC X's ability?" for any other. The ability is read
 * from the stack object's own AST, never from the source's text. It is asked only when the cost can be
 * paid, so declining is the only other answer and nothing is rewound.
 */
export function mayPayPrompt(
  cost: readonly Cost[],
  d: Pick<ConfirmOptionalDecision, 'source' | 'sourceName'>,
  index: Index,
): string {
  const reason = isExtortAbility(index.get(d.source)?.ability)
    ? 'extort'
    : `${d.sourceName}'s ability`;
  return `${unlessCostAsk(cost)} for ${reason}?`;
}

/**
 * What a `cascade` question is asking (D-120, D-151): Cascade itself (CR 702.85a: declining puts the card on the bottom of the library with
 * the others), Discover N (CR 701.57a) and "exile cards until you exile a nonland card; you may cast it if its mana value is N or less"
 * (declining puts the card into your hand). Read from the effect of the ability on the stack: the `cascade` effect is Cascade's; any
 * other source is a spell or an ability whose instruction puts the card into the hand when it is not cast.
 */
export function cascadeKind(
  d: Pick<ConfirmOptionalDecision, 'source'>,
  index: Index,
): {
  readonly kind:
    | 'cascade'
    | 'discover'
    | 'cast'
    | 'spell'
    | 'revealDraw'
    | 'bottom'
    | 'exiled'
    | 'stays';
  readonly limit?: number;
} {
  const source = index.get(d.source);
  // A source the view does not hold keeps Cascade's words (the question has always been Cascade's, D-120).
  if (source === undefined) return { kind: 'cascade' };
  const effect = source.ability?.effect;
  if (effect === undefined) return { kind: 'spell' };
  if (findEffect(effect, 'cascade') !== null) return { kind: 'cascade' };
  // "Reveal the top card ... if it's a land card, you may put it onto the battlefield tapped; if it is still on top, draw a card" (Commander Spock): declining leaves it on top.
  if (findEffect(effect, 'revealTopCast')?.otherwiseTo === 'draw') return { kind: 'revealDraw' };
  // Powerbalance: a card not cast stays on top of the library.
  if (findEffect(effect, 'revealTopCast')?.otherwiseTo === 'stay') return { kind: 'stays' };
  const found = findEffect(effect, 'exileUntilCast');
  // "Discover X, where X is its toughness" has no number in the card: the limit is worked out as the ability resolves.
  if (found?.foundAtMost !== undefined) {
    return typeof found.foundAtMost === 'number'
      ? { kind: 'discover', limit: found.foundAtMost }
      : { kind: 'discover' };
  }
  // Ryan Sinclair: a card that is not cast goes to the bottom of the library with the others, and the limit is worked out as the ability resolves.
  if (found?.notCast === 'bottom') return { kind: 'bottom' };
  // Jodah: a card not cast stays in exile.
  if (found?.notCast === 'exile') return { kind: 'exiled' };
  if (typeof found?.castAtMost === 'number') return { kind: 'cast', limit: found.castAtMost };
  return { kind: 'spell' };
}

/**
 * Cascade's question (CR 702.85a, D-120): "Cascade: cast Lightning Bolt without paying its mana cost?" naming the card exiled, which
 * is public (`subject`). The same decision serves Discover and its kin (D-151), and says what declining does: "Discover 10: cast X
 * without paying its mana cost, or put it into your hand?". When the view no longer holds the card, "that card".
 */
export function cascadePrompt(
  d: Pick<ConfirmOptionalDecision, 'subject' | 'source'>,
  index: Index,
): string {
  const card = (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? 'that card';
  const ask = cascadeKind(d, index);
  switch (ask.kind) {
    case 'cascade':
      return `Cascade: cast ${card} without paying its mana cost?`;
    case 'discover':
      return `Discover${ask.limit === undefined ? '' : ` ${ask.limit}`}: cast ${card} without paying its mana cost, or put it into your hand?`;
    case 'cast':
      return `Cast ${card} without paying its mana cost (its mana value is ${ask.limit} or less), or put it into your hand?`;
    case 'spell':
      return `Cast ${card} without paying its mana cost, or put it into your hand?`;
    case 'stays':
      return `Cast ${card} without paying its mana cost? If you don't, it stays on top of your library.`;
    case 'exiled':
      return `Cast ${card} without paying its mana cost? If you don't, it stays in exile.`;
    case 'bottom':
      return `Cast ${card} without paying its mana cost? If you don't, it goes to the bottom of your library.`;
    case 'revealDraw':
      return `Cast ${card} without paying its mana cost, or put it onto the battlefield tapped if it is a land? Declining leaves it on top of your library, and you draw it.`;
  }
}

/** The button that declines the cascade question: "Don't cast it" for Cascade, "Put it into your hand" for the others (D-151). */
export function cascadeDecline(d: Pick<ConfirmOptionalDecision, 'source'>, index: Index): string {
  const kind = cascadeKind(d, index).kind;
  if (kind === 'revealDraw' || kind === 'stays') return 'Leave it';
  return kind === 'cascade' || kind === 'exiled' ? "Don't cast it" : 'Put it into your hand';
}

/**
 * The second question of an "unless that player pays" ability that says "you may" (CR 118.12a): the
 * payer did not pay, and the controller is asked whether to do it: "Opponent didn't pay {1}. Draw a
 * card?". It is a plain `confirmOptional` (no purpose), so it is told from the ability's own "you
 * may" by what the ability on the stack says: an `optional` effect of an `unlessPays` and no
 * ability-level `optional`. Null for every other plain question.
 */
export function mayEffectPrompt(
  d: ConfirmOptionalDecision,
  index: Index,
  seatCount = 2,
): string | null {
  if (d.purpose !== undefined || d.cost !== undefined) return null;
  const object = index.get(d.source);
  const ability = object?.ability;
  if (ability === undefined || ability.kind !== 'triggered' || ability.optional === true) {
    return null;
  }
  const unless = findUnless(ability.effect);
  if (unless === null || unless.optional !== true) return null;
  const seats = { viewer: d.seat, seatCount };
  const controller = object?.controller ?? d.seat;
  const payer = payerOf(unless, controller, null, seats);
  const result = unlessResultText(unless, controller, payer, seats);
  if (result === null) return null;
  // At a table of three or more the words may not know which opponent did not pay: "An opponent".
  const did = payer === null ? 'An opponent' : seatNameOf(payer, d.seat, seatCount);
  const doIt =
    result.subject === 'You'
      ? `${result.base.charAt(0).toUpperCase()}${result.base.slice(1)}`
      : `Have ${/^(Each|An) /.test(result.subject) ? result.subject.toLowerCase() : result.subject} ${result.base}`;
  return `${did} didn't ${unlessCostPhrase(unless.cost)}. ${doIt}?`;
}

/**
 * The plain "you may" of a triggered ability whose effect is a delayed ability ("When this creature dies, you may return it to the battlefield ... at the beginning of
 * your next upkeep", D-284): worded from the ability on the stack, "Name: At the beginning of your next upkeep, return it to the battlefield — do it?". The decision
 * quotes the Oracle text of the permanent the ability belongs to, which is not the ability when it was granted (the Seraph gives it to both creatures of its pair,
 * CR 613.1f): a vanilla partner would read "Grizzly Bears — do it?" and another creature's text would be quoted for it. Null for any other plain question, and for
 * an ability the view does not show or the words do not know (never guessed).
 */
export function mayDelayedPrompt(d: ConfirmOptionalDecision, index: Index): string | null {
  if (d.purpose !== undefined || d.cost !== undefined) return null;
  const object = index.get(d.source);
  const ability = object?.ability;
  if (ability?.kind !== 'triggered' || ability.optional !== true) return null;
  if (ability.effect.kind !== 'delayedTrigger') return null;
  const gist = triggerGist(ability, object);
  return gist === '' ? null : optionalPrompt(d.sourceName, gist);
}

/**
 * "You may behold a Dragon" (D-151, CR 701.4a): the plain "you may" of an ability whose effect is a `may` over a Behold, worded
 * "Behold a Dragon? Reveal a Dragon card from your hand or choose a Dragon you control on the battlefield.". Null for any other plain
 * question, and for one the view does not show the ability of (never guessed).
 */
export function mayBeholdPrompt(d: ConfirmOptionalDecision, index: Index): string | null {
  if (d.purpose !== undefined || d.cost !== undefined) return null;
  const effect = index.get(d.source)?.ability?.effect;
  const may = effect === undefined ? null : findEffect(effect, 'may');
  if (may?.effect.kind !== 'behold') return null;
  const quality = beholdQuality(may.effect.filter);
  const reminder = beholdReminder(may.effect.filter);
  return quality === null || reminder === null ? null : `Behold ${quality}? ${reminder}.`;
}

/**
 * The "may search" question (CR 608.2d, 701.23, D-096). It is asked of the player who would search,
 * who is not always the one who cast the spell ("Its controller may search their library ...":
 * the human is asked during the opponent's Path to Exile), so the prompt says whose spell it is.
 */
export function searchPrompt(sourceName: string, caster: 'you' | 'other'): string {
  return caster === 'you'
    ? `${sourceName} lets you search your library. Search?`
    : `${sourceName} (the opponent's spell) lets you search your library. Search?`;
}

/**
 * "You may put it onto the battlefield" of a card an earlier sentence of the spell chose as its target (D-403, Cosmic Rebirth: "If it has mana value 3 or less, you may put it
 * onto the battlefield. If you don't put it onto the battlefield, put it into your hand."): worded "Put Grizzly Bears onto the battlefield? If you don't, it goes into your hand.",
 * from the spell on the stack (its text and the card it targets). Null for any other plain question, and when the target is not shown (never guessed).
 */
export function mayPutOntoBattlefieldPrompt(
  d: ConfirmOptionalDecision,
  index: Index,
): string | null {
  if (d.purpose !== undefined || d.cost !== undefined) return null;
  const spell = index.get(d.source);
  if (
    spell === undefined ||
    !/you may put it onto the battlefield\. If you don['’]t put it onto the battlefield, put it into your hand/iu.test(
      spell.oracleText,
    )
  ) {
    return null;
  }
  const target = spell.targets.find((t) => t.kind === 'object');
  const card = target?.kind === 'object' ? index.get(target.id)?.name : undefined;
  return card === undefined
    ? null
    : `Put ${card} onto the battlefield? If you don't, it goes into your hand.`;
}

/**
 * The name and rules text the question quotes. A land played from the hand as the back face of a
 * modal double-faced card (`face` set, CR 712.12) is still the front face in the hand, so the
 * decision's `sourceName` and `sourceOracleText` read the front face: the face being played is
 * looked up in the card's view instead, so the dialog names the land that is entering.
 */
export function optionalSource(
  d: ConfirmOptionalDecision,
  index: Index,
): { readonly name: string; readonly text: string } {
  const face = d.face === undefined ? undefined : index.get(d.source)?.faces?.[d.face];
  return face === undefined
    ? { name: d.sourceName, text: d.sourceOracleText }
    : { name: face.name, text: face.oracleText };
}

/**
 * #44: the card a "you may" trigger is about when it reads "that card" ("Whenever you discard a
 * creature card, you may pay {2}{U}. If you do, create a copy of that card"). Several of the same
 * trigger can wait at once, and the source and its text alone do not say which card each is for.
 * Null when the ability does not read one, or the card is not in view.
 */
export function optionalSubject(d: ConfirmOptionalDecision, index: Index): ObjectView | null {
  if (d.purpose !== undefined && d.purpose !== 'mayPay') return null;
  // Sylvan Library (`payLifeOrPutOnTop`): "pay 4 life or put the card on top of your library" names the card each question is about.
  if (d.purpose === 'mayPay' && d.subject !== undefined) return index.get(d.subject) ?? null;
  const id = index.get(d.source)?.triggerSubject;
  return id === undefined ? null : (index.get(id) ?? null);
}

export interface OptionalAsk {
  readonly prompt: string;
  readonly yes: string;
  readonly no: string;
  /** True when a Cancel answer exists: the kicker question rewinds the cast (CR 733). */
  readonly cancellable: boolean;
}

/**
 * "Pay" / "Don't pay", or "Discard" / "Don't discard" when the whole cost is a discard (D-095); declining an
 * upkeep payment sacrifices the permanent, so it says "Sacrifice it" (D-127).
 */
function unlessButtons(
  cost: readonly Cost[],
  sacrifice = false,
): { readonly yes: string; readonly no: string } {
  if (sacrifice) {
    const discard = cost.length > 0 && cost.every((c) => c.kind === 'discard');
    return { yes: discard ? 'Discard' : 'Pay', no: SACRIFICE_IT };
  }
  return cost.length > 0 && cost.every((c) => c.kind === 'discard')
    ? { yes: 'Discard', no: "Don't discard" }
    : { yes: 'Pay', no: "Don't pay" };
}

/** The decline button of a payment whose alternative is sacrificing the permanent (Echo, Cumulative upkeep). */
export const SACRIFICE_IT = 'Sacrifice it';

export function optionalAsk(d: ConfirmOptionalDecision, index: Index, seatCount = 2): OptionalAsk {
  // "... put the card back or put it into your graveyard" (Explore, CR 701.44a): "yes" alone does not say which of the two it is, so the buttons name both.
  if (d.mayBin !== undefined) {
    return {
      prompt: `${d.mayBin.card} is on top of your library. Put it into your graveyard, or keep it on top?`,
      yes: 'Put into graveyard',
      no: 'Keep on top',
      cancellable: false,
    };
  }
  // "As this land enters, you may reveal a Mountain or Plains card from your hand. If you don't, it enters tapped" (D-208, CR 701.20, 701.4).
  if (d.reveal !== undefined) {
    return {
      prompt: `${d.reveal.behold === true ? 'Behold' : 'Reveal'} ${d.reveal.words}${d.reveal.behold === true ? '' : ' from your hand'}? If you don't, ${d.sourceName} enters tapped.`,
      yes: d.reveal.behold === true ? 'Behold' : 'Reveal',
      no: "Don't",
      cancellable: false,
    };
  }
  // "You may have ~ enter tapped. If you do, you get two rad counters" (CR 614.1d, 122.1i).
  if (d.mayTapForRad !== undefined) {
    const n = d.mayTapForRad.rad;
    return {
      prompt: `Have ${d.sourceName} enter tapped? If you do, you get ${n === 1 ? 'a rad counter' : `${n} rad counters`}.`,
      yes: 'Enter tapped',
      no: 'Enter untapped',
      cancellable: false,
    };
  }
  if (d.purpose === 'ward') {
    // Declining is the answer "no", so there is no Cancel: nothing is rewound (the spell resolved
    // its way here) and the engine refuses `cancel` for this question.
    const subject = d.subject === undefined ? 'that spell' : stackName(index, d.subject);
    return {
      prompt: wardPrompt(d.cost ?? [], subject),
      ...unlessButtons(d.cost ?? []),
      cancellable: false,
    };
  }
  if (d.purpose === 'counterUnlessPays') {
    // The same question as Ward's, asked of the controller of the countered spell (`seat`). Nothing
    // is rewound by declining, so there is no Cancel (the engine refuses it).
    const subject = d.subject === undefined ? 'that spell' : stackName(index, d.subject);
    return {
      prompt: counterUnlessPaysPrompt(d.cost ?? [], subject, d.sourceName),
      ...unlessButtons(d.cost ?? []),
      cancellable: false,
    };
  }
  if (d.purpose === 'unlessPays') {
    // Declining lets the effect happen; nothing is rewound, so there is no Cancel.
    return {
      prompt: unlessPaysPrompt(d.cost ?? [], d, index, seatCount),
      ...unlessButtons(d.cost ?? [], d.upkeep !== undefined || sacrificesIt(d, index)),
      cancellable: false,
    };
  }
  if (d.purpose === 'mayPay') {
    // Sylvan Library (`payLifeOrPutOnTop`): the question names a card of the hand; declining puts it on top of the library.
    const kept = d.subject === undefined ? undefined : index.get(d.subject);
    if (kept !== undefined) {
      return {
        prompt: `${unlessCostAsk(d.cost ?? [])} to keep ${kept.name} in your hand? If you don't, put it on top of your library.`,
        ...unlessButtons(d.cost ?? []),
        cancellable: false,
      };
    }
    // Declining does nothing, and nothing is rewound by it: no Cancel (the engine refuses it).
    return {
      prompt: mayPayPrompt(d.cost ?? [], d, index),
      ...unlessButtons(d.cost ?? []),
      cancellable: false,
    };
  }
  if (d.purpose === 'cascade') {
    // Declining puts the card on the bottom with the others (Cascade), or into the hand (Discover and its kin, D-151); the engine
    // refuses `cancel` here.
    return {
      prompt: cascadePrompt(d, index),
      yes: 'Cast it',
      no: cascadeDecline(d, index),
      cancellable: false,
    };
  }
  if (d.purpose === 'dredge') {
    // Dredge (CR 702.52a): "mill N cards instead of drawing and return this card"; declining draws the card (or asks about the next dredge card).
    const card = (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? d.sourceName;
    return {
      prompt: `Dredge: mill cards and return ${card} to your hand instead of drawing?`,
      yes: 'Dredge',
      no: 'Draw a card',
      cancellable: false,
    };
  }
  if (d.purpose === 'drawReveal') {
    // CR 614.1a (Abundance): "you may instead choose land or nonland and reveal cards"; declining draws the card (or asks about the next replacement).
    const card = (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? d.sourceName;
    return {
      prompt: `${card}: reveal cards until a land or nonland card instead of drawing?`,
      yes: 'Reveal cards',
      no: 'Draw a card',
      cancellable: false,
    };
  }
  if (d.purpose === 'revealDrawn') {
    // CR 701.20a: "You may reveal the first card you draw each turn as you draw it." Declining reveals nothing; the engine refuses `cancel`.
    const card = (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? d.sourceName;
    return {
      prompt: revealDrawnPrompt(card),
      yes: 'Reveal it',
      no: "Don't reveal it",
      cancellable: false,
    };
  }
  if (d.purpose === 'miracleReveal') {
    // Miracle (CR 702.94a, D-274): "reveal the card you just drew?" Declining reveals nothing; the engine refuses `cancel`.
    const card = (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? d.sourceName;
    const cost = d.cost?.flatMap((c) => (c.kind === 'mana' ? [...c.symbols] : []));
    return {
      prompt: miracleRevealPrompt(card, cost),
      yes: 'Reveal it',
      no: "Don't reveal it",
      cancellable: false,
    };
  }
  if (d.purpose === 'suspend' || d.purpose === 'madness' || d.purpose === 'miracle') {
    // Suspend's "play it without paying its mana cost", Madness's "cast it by paying its madness cost" and Miracle's "cast it by paying
    // its miracle cost" (D-128, D-274). Declining leaves the card in exile, puts it into the graveyard or leaves it in the hand; nothing is rewound.
    const card = (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? d.sourceName;
    const cost = d.cost?.flatMap((c) => (c.kind === 'mana' ? [...c.symbols] : []));
    // CR 702.35a: the life a madness cost pays besides its mana is part of what the player agrees to.
    const life = (d.cost ?? []).reduce(
      (n, c) => n + (c.kind === 'payLife' && typeof c.amount === 'number' ? c.amount : 0),
      0,
    );
    return {
      prompt: castNowPrompt(d.purpose, card, cost, life),
      ...castNowButtons(d.purpose, cost, life),
      cancellable: false,
    };
  }
  if (d.purpose === 'search') {
    const caster = index.get(d.source)?.controller;
    return {
      prompt: searchPrompt(d.sourceName, caster === d.seat ? 'you' : 'other'),
      yes: 'Search',
      no: "Don't search",
      cancellable: false,
    };
  }
  if (d.purpose === 'kicker') {
    return {
      prompt: kickerPrompt(d.cost ?? []),
      yes: 'Kick',
      no: "Don't kick",
      cancellable: true,
    };
  }
  if (d.purpose === 'exert') {
    // Exert (CR 701.43d, 508.1g): "You may exert ~ as it attacks", an optional cost of the attack. Accepting keeps the creature from untapping during its next
    // untap step; Cancel takes the whole declaration back (CR 733).
    return {
      prompt: `Exert ${d.sourceName} as it attacks? It won't untap during your next untap step.`,
      yes: 'Exert',
      no: "Don't exert",
      cancellable: true,
    };
  }
  if (d.purpose === 'buyback') {
    // Buyback (CR 702.27a, 601.2b; Galadriel group 3): asked as the spell is cast, only when the whole cost with it can be paid. Declining casts the spell without it;
    // Cancel rewinds the cast (CR 733).
    return {
      prompt: buybackPrompt(d.cost ?? []),
      yes: 'Buy back',
      no: "Don't buy back",
      cancellable: true,
    };
  }
  if (d.purpose === 'waterbend') {
    // CR 118.8, 601.2b: "you may waterbend {6}", the optional additional cost of a spell, asked as it is cast, only when the whole cost with it can be paid. Declining casts the
    // spell without it; Cancel rewinds the cast (CR 733).
    return {
      prompt: `Pay the waterbend cost ${(d.cost ?? []).map(kickerCostPart).join('')}? You can tap artifacts and creatures to help pay.`,
      yes: 'Waterbend',
      no: "Don't waterbend",
      cancellable: true,
    };
  }
  if (d.purpose === 'payLifeColorReduction') {
    // The Defiler cycle (CR 118.8, 601.2b, 601.2f): an optional additional cost of life a permanent (`subject`) gives the spell, asked as it is cast, only when the whole cost with it
    // can be paid. Paying takes colored mana off the spell; declining casts it without; Cancel rewinds the cast (CR 733).
    const permanent =
      (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? 'a permanent';
    const life = (d.cost ?? []).reduce(
      (n, c) => n + (c.kind === 'payLife' && typeof c.amount === 'number' ? c.amount : 0),
      0,
    );
    return {
      prompt: `Pay ${life} life for ${d.sourceName}? ${permanent} makes it cost less if you do.`,
      yes: `Pay ${life} life`,
      no: "Don't pay",
      cancellable: true,
    };
  }
  if (d.purpose === 'offspring') {
    // Offspring (CR 702.175a, 601.2b): asked as the spell is cast, only when the whole cost with it can be paid. Declining casts the spell without it; Cancel rewinds the
    // cast (CR 733).
    return {
      prompt: offspringPrompt(d.cost ?? []),
      yes: 'Pay',
      no: "Don't pay",
      cancellable: true,
    };
  }
  if (d.purpose === 'conspire') {
    // Conspire (CR 702.78a, 601.2b): asked once the mana is paid, only when two untapped creatures that each share a color with the spell can be tapped. Accepting taps two of
    // them (the next question asks which two when there are more) and copies the spell when it is cast; Cancel rewinds the cast (CR 733).
    return {
      prompt: conspirePrompt(d.sourceName),
      yes: 'Tap two creatures',
      no: "Don't conspire",
      cancellable: true,
    };
  }
  if (d.purpose === 'gift') {
    // Gift (CR 702.174a, D-135): "Promise Opponent a gift?" asked as the spell is cast. Declining casts it with no gift
    // (the next opponent is offered first, if there are several); Cancel rewinds the cast (CR 733).
    const spell = index.get(d.source);
    return {
      prompt: giftPrompt(
        d.giftTo === d.seat ? 'you' : 'opponent',
        spell?.types ?? [],
        d.sourceName,
        d.gift,
        d.giftTo === undefined ? 'Opponent' : seatNameOf(d.giftTo, d.seat, seatCount),
      ),
      yes: 'Gift',
      no: 'No gift',
      cancellable: true,
    };
  }
  if (d.purpose === 'searchPut') {
    // CR 608.2d, 701.23 (`search.handOrGraveyard`): "put it into your hand or graveyard": accepting is the graveyard.
    if (d.putZone === 'graveyard') {
      const found =
        (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? 'the card';
      return {
        prompt: `${d.sourceName}: put ${found} into your hand or your graveyard?`,
        yes: 'Put it into my graveyard',
        no: 'Put it into my hand',
        cancellable: false,
      };
    }
    // CR 608.2d, 701.23 (`search.mayPut`): the card found and revealed may be put onto the battlefield; otherwise it goes into the hand.
    const card = (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? 'the card';
    return {
      prompt: `${d.sourceName}: put ${card} onto the battlefield? If you don't, it goes into your hand.`,
      yes: 'Put it onto the battlefield',
      no: 'Put it into my hand',
      cancellable: false,
    };
  }
  if (d.purpose === 'anyOpponentMay') {
    // Sin Prodder (CR 608.2d, 101.4): the card another player revealed goes into their graveyard, and the source deals this player damage equal to its mana value; otherwise the next
    // opponent is asked, and when nobody accepts it goes into that player's hand. Nothing is rewound.
    const card = d.subject === undefined ? undefined : index.get(d.subject);
    const name = card?.name ?? 'the card';
    const damage = card?.manaCost === null || card === undefined ? 0 : manaValue(card.manaCost);
    return {
      prompt: `${d.sourceName}: have ${name} put into its owner's graveyard? If you do, ${d.sourceName} deals ${damage} damage to you. If no opponent does, it goes into its owner's hand.`,
      yes: `Graveyard, take ${damage} damage`,
      no: 'Let them keep it',
      cancellable: false,
    };
  }
  if (d.purpose === 'clash') {
    // CR 701.30a, 701.30c: "clash with an opponent": the card this player revealed is the top card of their library; they may put it on the bottom. Nothing is rewound.
    const card = (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? 'the card';
    return {
      prompt: `${d.sourceName}: you revealed ${card}. Put it on the bottom of your library?`,
      yes: 'Put it on the bottom',
      no: 'Leave it on top',
      cancellable: false,
    };
  }
  if (d.purpose === 'takeExiled') {
    // CR 701.13, 608.2d (Tainted Pact): the card just exiled goes into the hand, or the next one is exiled. Nothing is rewound.
    const card = (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? 'the card';
    return {
      prompt: `${d.sourceName}: you exiled ${card}. Put it into your hand? If not, the next card is exiled.`,
      yes: 'Put it into my hand',
      no: 'Exile the next card',
      cancellable: false,
    };
  }
  if (d.purpose === 'repeatProcess') {
    // CR 608.2c (Trade Secrets): "that opponent may repeat this process".
    return {
      prompt: `${d.sourceName}: repeat the process?`,
      yes: 'Repeat it',
      no: 'Stop',
      cancellable: false,
    };
  }
  if (d.purpose === 'exileMore') {
    // D-662 (CR 701.13, 608.2d): "As many times as you choose, you may exile the top card of your library": asked again after each card, with what was exiled so far.
    const exiled = (d.exiled ?? []).flatMap((id) => {
      const card = index.get(id);
      return card === undefined ? [] : [card];
    });
    const total = exiled.reduce(
      (sum, c) => sum + (c.manaCost === null ? 0 : manaValue(c.manaCost)),
      0,
    );
    return {
      prompt:
        exiled.length === 0
          ? `${d.sourceName}: exile the top card of your library?`
          : `${d.sourceName}: ${exiled.map((c) => c.name).join(', ')} exiled (total mana value ${total}). Exile the top card of your library again?`,
      yes: 'Exile the top card',
      no: 'Stop',
      cancellable: false,
    };
  }
  if (d.purpose === 'castCard') {
    // D-350 (CR 608.2g): "you may cast target instant or sorcery card from a graveyard": the riders are read from the ability on the stack. Declining leaves the
    // card in its graveyard; nothing is rewound.
    const card = (d.subject === undefined ? undefined : index.get(d.subject)?.name) ?? d.sourceName;
    return {
      prompt: castCardPrompt(card, castCardOfAbility(index.get(d.source)?.ability)),
      yes: 'Cast it',
      no: "Don't cast it (it stays in the graveyard)",
      cancellable: false,
    };
  }
  if (d.purpose === 'pairReturn') {
    // D-272: "You may return those cards to the battlefield under their owners' control": both or neither; nothing is rewound by declining.
    const names = [d.pair?.theirs, d.pair?.mine].flatMap((id) => {
      const card = id === undefined ? undefined : index.get(id);
      return card === undefined ? [] : [card.name];
    });
    return {
      prompt: `${d.sourceName}: return ${names.join(' and ')} to the battlefield under their owners' control?`,
      yes: 'Return them',
      no: "Don't return",
      cancellable: false,
    };
  }
  if (d.purpose === 'openingHand') {
    // CR 103.6: asked after the mulligans, before the first turn; nothing is rewound by declining.
    return {
      prompt: `${d.sourceName}: begin the game with it on the battlefield?`,
      yes: 'Begin on the battlefield',
      no: 'Keep in hand',
      cancellable: false,
    };
  }
  if (d.purpose === 'costChoice') {
    // "Sacrifice an artifact or creature or pay {4}" (CR 118.8, 601.2b, D-181): asked as the spell is cast, each button is one way to pay;
    // Cancel rewinds the cast (CR 733).
    const first = additionalWayText(d.cost ?? []);
    const second = additionalWayText(d.otherCost ?? []);
    if (d.moreCost !== undefined) {
      // Three ways: the first button takes the first way, the second goes on to the choice between the other two (declining asks again).
      const third = additionalWayText(d.moreCost);
      return {
        prompt: `${d.sourceName}: ${first}, ${second}, or ${third}, as an additional cost?`,
        yes: first.replace(/^./, (c) => c.toUpperCase()),
        no: `Another way: ${second} or ${third}`,
        cancellable: true,
      };
    }
    return {
      prompt: `${d.sourceName}: ${first}, or ${second}, as an additional cost?`,
      yes: first.replace(/^./, (c) => c.toUpperCase()),
      no: second.replace(/^./, (c) => c.toUpperCase()),
      cancellable: true,
    };
  }
  const behold = mayBeholdPrompt(d, index);
  if (behold !== null) {
    return { prompt: behold, yes: 'Behold', no: "Don't behold", cancellable: false };
  }
  const mayPut = mayPutOntoBattlefieldPrompt(d, index);
  if (mayPut !== null) {
    return {
      prompt: mayPut,
      yes: 'Put it onto the battlefield',
      no: 'Put it into your hand',
      cancellable: false,
    };
  }
  const mayEffect = mayEffectPrompt(d, index, seatCount);
  if (mayEffect !== null) {
    return { prompt: mayEffect, yes: 'Yes', no: 'No', cancellable: false };
  }
  const mayDelayed = mayDelayedPrompt(d, index);
  if (mayDelayed !== null) {
    return { prompt: mayDelayed, yes: 'Yes', no: 'No', cancellable: false };
  }
  if (d.cost !== undefined) {
    return { prompt: payPrompt(d.cost), yes: 'Pay', no: "Don't pay", cancellable: false };
  }
  return {
    prompt: optionalPrompt(d.sourceName, d.sourceOracleText),
    yes: 'Yes',
    no: 'No',
    cancellable: false,
  };
}
