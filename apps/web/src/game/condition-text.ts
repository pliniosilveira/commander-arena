/**
 * The words of the conditions that read the game (D-131), composed from the `Condition` AST: "if you're the
 * monarch", "if an opponent is the monarch", "if the total power of creatures you control is 8 or greater",
 * "if the number of creature cards in your graveyard is 3 or greater". A condition the words do not cover
 * gives `null` and the caller leaves the sentence out, never guessing at it (AGENTS.md "Honesty"). Pure.
 */

import type {
  CombatStep,
  Condition,
  NumberComparison,
  PlayerSelector,
  PlayerStat,
} from '@commander-arena/engine';
import { type AmountContext, amountPhrase, UNKNOWN_AMOUNT } from './amount-text';
import { angelsConditionWords } from './angels-conditions';
import { otherAttachedWords, thisEnteredWords } from './attachment-text';
import { colorName } from './chosen';
import { dragonsConditionWords } from './dragons-conditions';
import { thingsPhrase } from './filter-text';
import { handText } from './hand-size-text';
import { playerSubject } from './player-text';
import { filterPhrase } from './trigger-text';

/** "8 or greater", "3 or less", "5": the right-hand side of a comparison. */
function comparisonWords(compare: NumberComparison, negate: boolean): string {
  if (!negate) {
    const tail =
      compare.cmp === 'atLeast' ? ' or greater' : compare.cmp === 'atMost' ? ' or less' : '';
    return `${compare.value}${tail}`;
  }
  // "is not 8 or greater" reads "is less than 8".
  switch (compare.cmp) {
    case 'atLeast':
      return `less than ${compare.value}`;
    case 'atMost':
      return `greater than ${compare.value}`;
    case 'equal':
      return `not ${compare.value}`;
  }
}

/** "you're the monarch", "an opponent is the monarch", "you're not the monarch": a player holding a designation. */
function designationWords(
  player: PlayerSelector,
  designation: string,
  negate: boolean,
): string | null {
  // Several selectors at once ("you or an opponent") have no sentence of their own here: left out, not guessed.
  if (player.kind === 'all') return null;
  // The city's blessing (CR 702.131c, D-264) is had, not "been": "you have the city's blessing".
  const blessing = designation === 'citysBlessing';
  // The initiative (CR 726.1) is had too: "you have the initiative".
  const had = blessing
    ? "the city's blessing"
    : designation === 'initiative'
      ? 'the initiative'
      : designation === 'enduringStory'
        ? 'an enduring story'
        : null;
  if (player.kind === 'you') {
    return had !== null
      ? `you ${negate ? "don't have" : 'have'} ${had}`
      : `you're ${negate ? 'not ' : ''}the ${designation}`;
  }
  // "if an opponent is the monarch": a condition about the opponents asks whether any of them is.
  const who =
    player.kind === 'eachOpponent'
      ? 'an opponent'
      : player.kind === 'eachPlayer'
        ? 'a player'
        : playerSubject(player).text;
  return had !== null
    ? `${who} ${negate ? "doesn't have" : 'has'} ${had}`
    : `${who} ${negate ? 'is not' : 'is'} the ${designation}`;
}

const OPPONENT_AHEAD: Readonly<Record<PlayerStat, string>> = {
  life: 'an opponent has more life than you',
  cardsInHand: 'an opponent has more cards in hand than you',
  creatures: 'an opponent controls more creatures than you',
  lands: 'an opponent controls more lands than you',
  radCounters: 'an opponent has more rad counters than you',
};

/** "you control a Zombie", "you control 3 or more artifacts", "you don't control a Zombie" (D-133). */
function controlsWords(
  condition: Extract<Condition, { kind: 'controlsAtLeast' }>,
  negate: boolean,
): string | null {
  const { filter, count } = condition;
  if (filter.controller !== 'you' && filter.controller !== undefined) return null;
  const things = thingsPhrase({ ...filter, controller: 'you' }, count !== 1);
  // D-145: what the permanents have comes after "you control" ("another creature with power 4 or greater").
  const at = things === null ? -1 : things.indexOf(' you control');
  if (things === null || at < 0) return null;
  const what = things.slice(0, at);
  const tail = things.slice(at + ' you control'.length);
  if (count === 1) {
    const noun = what.startsWith('other ')
      ? `another ${what.slice('other '.length)}`
      : /^[aeiou]/i.test(what)
        ? `an ${what}`
        : `a ${what}`;
    return `you ${negate ? "don't control" : 'control'} ${noun}${tail}`;
  }
  return negate
    ? `you control fewer than ${count} ${what}${tail}`
    : `you control ${count} or more ${what}${tail}`;
}

/**
 * "an opponent controls 4 or more nonbasic lands", "an opponent controls a creature" (D-135): some one opponent
 * controls that many matching permanents.
 */
function opponentControlsWords(
  condition: Extract<Condition, { kind: 'opponentControlsAtLeast' }>,
  negate: boolean,
): string | null {
  const { filter, count } = condition;
  if (filter.controller !== undefined && filter.controller !== 'opponent') return null;
  const things = thingsPhrase({ ...filter, controller: 'opponent' }, count !== 1);
  const tail = ' an opponent controls';
  if (things === null || !things.endsWith(tail)) return null;
  const what = things.slice(0, -tail.length);
  if (count === 1) {
    const noun = /^[aeiou]/i.test(what) ? `an ${what}` : `a ${what}`;
    return negate ? `no opponent controls ${noun}` : `an opponent controls ${noun}`;
  }
  return negate
    ? `no opponent controls ${count} or more ${what}`
    : `an opponent controls ${count} or more ${what}`;
}

/**
 * "it's a Zombie card", "it isn't a creature card" (D-135, CR 608.2c): the card an earlier instruction moved, or the
 * target, against a filter that describes the object and not where it is.
 */
function matchesWords(
  condition: Extract<Condition, { kind: 'objectMatches' }>,
  negate: boolean,
  ctx: AmountContext = {},
): string | null {
  const { filter } = condition;
  // D-646 (CR 202.3, 601.2i): "that spell's mana value is 5 or greater": the spell a cast trigger names, only its mana value compared.
  if (
    condition.of.kind === 'triggerSubject' &&
    ctx.spell === true &&
    filter.manaValue !== undefined &&
    Object.keys(filter).length === 1
  ) {
    const { cmp, value } = filter.manaValue;
    const bound = {
      atLeast: negate ? `less than ${value}` : `${value} or greater`,
      atMost: negate ? `greater than ${value}` : `${value} or less`,
      equal: negate ? `not ${value}` : `${value}`,
    }[cmp];
    return `that spell's mana value is ${bound}`;
  }
  // D-179: "as long as this Equipment is attached to a creature": the permanent the ability belongs to.
  if (condition.of.kind === 'attached') {
    const host = filterPhrase(filter, 'permanent');
    return host === null ? null : `this permanent ${negate ? "isn't" : 'is'} attached to ${host}`;
  }
  const phrase = filterPhrase(filter, 'card');
  if (phrase === null) return null;
  const card = filter.types !== undefined && !phrase.endsWith(' card') ? `${phrase} card` : phrase;
  // D-149: "if that land is a Plains": the permanent that triggered the ability, not a card an instruction moved.
  if (condition.of.kind === 'triggerSubject') {
    const named = filterPhrase(filter, 'permanent')?.replace(/ permanent$/, '') ?? null;
    return named === null ? null : `that permanent ${negate ? "isn't" : 'is'} ${named}`;
  }
  // D-412 (CR 608.2c): "If you put a Town card into your hand this way": the card an earlier instruction put into the hand.
  if (condition.inZone === 'hand') {
    return `you ${negate ? "don't put" : 'put'} ${card} into your hand this way`;
  }
  if (condition.inZone === 'exile') {
    return `${negate ? `no ${card.replace(/^an? /, '')}` : card} is exiled this way`;
  }
  return `it ${negate ? "isn't" : 'is'} ${card}`.replace(/^it is /, "it's ");
}

/** "you have 30 or more life", "you have at least 7 life more than your starting life total" (CR 119.1, D-133). */
function lifeWords(condition: Extract<Condition, { kind: 'lifeTotal' }>, negate: boolean): string {
  const { compare, aboveStarting } = condition;
  if (condition.player === 'opponent' && negate) {
    return lifeWords(condition, false).replace(/^an opponent has /, 'no opponent has ');
  }
  if (condition.player === 'any' && negate) {
    return lifeWords(condition, false).replace(/^a player has /, 'no player has ');
  }
  const who =
    condition.player === 'opponent'
      ? 'an opponent has'
      : condition.player === 'any'
        ? 'a player has'
        : 'you have';
  const bound = {
    atLeast: negate ? 'less than' : 'at least',
    atMost: negate ? 'more than' : 'at most',
    equal: negate ? 'other than' : 'exactly',
  }[compare.cmp];
  if (aboveStarting === true) {
    return `${who} ${bound} ${compare.value} life more than your starting life total`;
  }
  // "30 or more life" reads better than "at least 30 life" when the life total itself is compared.
  if (!negate && compare.cmp !== 'equal') {
    return `${who} ${compare.value} or ${compare.cmp === 'atLeast' ? 'more' : 'less'} life`;
  }
  return `${who} ${bound} ${compare.value} life`;
}

/** "it's untapped", "it's a Zombie creature": the permanent the condition belongs to against a filter (D-133). */
function thisWords(
  condition: Extract<Condition, { kind: 'thisMatches' }>,
  negate: boolean,
): string | null {
  const { tapped, ...rest } = condition.filter;
  if (tapped !== undefined && Object.keys(rest).length === 0) {
    const state = tapped !== negate ? 'tapped' : 'untapped';
    return `it's ${state}`;
  }
  const phrase = filterPhrase(condition.filter);
  return phrase === null ? null : `it ${negate ? "isn't" : 'is'} ${phrase}`;
}

/** The ordinals the condition `abilityResolvedTimes` says ("the second time this ability has resolved this turn"). */
const ORDINAL_TIMES: Readonly<Record<number, string>> = {
  1: 'first',
  2: 'second',
  3: 'third',
  4: 'fourth',
  5: 'fifth',
};

/** The steps of the combat phase (CR 506.1) as the cards name them: "the declare attackers step". */
export const COMBAT_STEP_WORDS: Readonly<Record<CombatStep, string>> = {
  beginningOfCombat: 'beginning of combat step',
  declareAttackers: 'declare attackers step',
  declareBlockers: 'declare blockers step',
  firstStrikeDamage: 'first-strike combat damage step',
  combatDamage: 'combat damage step',
  endOfCombat: 'end of combat step',
};

const STAT_NAMES = { power: 'power', toughness: 'toughness', manaValue: 'mana value' } as const;

/**
 * "you control the artifact with the greatest mana value or tied for the greatest mana value" (D-139): the
 * filter names one permanent of a kind, whoever controls it, so it is read without a controller.
 */
function greatestWords(
  condition: Extract<Condition, { kind: 'controlsGreatest' }>,
  negate: boolean,
): string | null {
  const thing = filterPhrase(condition.filter);
  if (thing === null || condition.filter.controller !== undefined) return null;
  const noun = thing.replace(/^an? /, '');
  const stat = STAT_NAMES[condition.stat];
  return `you ${negate ? "don't control" : 'control'} the ${noun} with the greatest ${stat} or tied for the greatest ${stat}`;
}

/** The words of "one or more" of what a `thisWay` count counts (D-358): "if you discarded an instant or sorcery card this way". */
const THIS_WAY_WORDS: Readonly<Record<string, { readonly yes: string; readonly not: string }>> = {
  discardedInstantOrSorcery: {
    yes: 'you discarded an instant or sorcery card this way',
    not: "you didn't discard an instant or sorcery card this way",
  },
  discardedCreature: {
    yes: 'a creature card was discarded this way',
    not: 'no creature card was discarded this way',
  },
  discardedArtifact: {
    yes: 'an artifact card was discarded this way',
    not: 'no artifact card was discarded this way',
  },
  discardedLand: {
    yes: 'a land card was discarded this way',
    not: 'no land card was discarded this way',
  },
  discardedNoncreature: {
    yes: 'a noncreature card was discarded this way',
    not: 'no noncreature card was discarded this way',
  },
  sacrificed: {
    yes: 'a permanent was sacrificed this way',
    not: 'no permanent was sacrificed this way',
  },
  sacrificedOwn: {
    yes: 'you sacrificed a permanent this way',
    not: "you didn't sacrifice a permanent this way",
  },
  // Lorehold group 1 (CR 701.23a): "If you search your library this way, shuffle."
  searched: {
    yes: 'you search your library this way',
    not: "you don't search your library this way",
  },
};

function wordsOf(condition: Condition, negate: boolean, ctx: AmountContext): string | null {
  switch (condition.kind) {
    case 'controlsAtLeast':
      return controlsWords(condition, negate);
    case 'controlCommander': {
      const commander = condition.yours === true ? 'your commander' : 'a commander';
      return `you ${negate ? "don't control" : 'control'} ${commander}`;
    }
    case 'lifeTotal':
      return lifeWords(condition, negate);
    case 'lifeBelowHalfStarting': {
      const who =
        condition.player === 'any'
          ? "a player's"
          : condition.player === 'opponent'
            ? "an opponent's"
            : 'your';
      const their = condition.player === undefined ? 'your' : 'their';
      const than = condition.orEqual === true ? 'less than or equal to' : 'less than';
      return `${who} life total is ${negate ? 'not ' : ''}${than} half ${their} starting life total`;
    }
    case 'thisMatches':
      return thisWords(condition, negate);
    case 'opponentControlsAtLeast':
      return opponentControlsWords(condition, negate);
    case 'objectMatches':
      return matchesWords(condition, negate, ctx);
    case 'allTargetsLegal':
      // CR 608.2b (Goblin Welder): "if both targets are still legal".
      return negate ? 'a target is no longer legal' : 'every target is still legal';
    case 'movedAtLeast':
      // CR 608.2c (Mysterious Stranger): "if two or more cards are exiled this way".
      return `${condition.count === 1 ? 'a card is' : `${condition.count} or more cards are`} exiled this way`;
    case 'movedTotalManaValue':
      // CR 202.3, 608.2c (D-662): "the total mana value of the cards exiled this way is 13 or less".
      return `the total mana value of the cards exiled this way is ${condition.compare.value} or ${condition.compare.cmp === 'atMost' ? 'less' : 'more'}`;
    case 'movedShareAllCardTypes':
      // CR 205.2a, 608.2c (Demonic Covenant): "two cards that share all their card types were milled this way".
      return negate
        ? 'no two cards that share all their card types were put there this way'
        : 'two cards that share all their card types were put there this way';
    case 'didPrevious':
      // CR 608.2c (D-135): "you may discard a card. If you do, draw a card."
      return negate ? "you don't" : 'you do';
    case 'thisWayAtLeast': {
      // CR 608.2c (D-210, D-358): what the instructions before this one did. Only one or more of the kinds the cards say are worded; any other count is left out.
      if (condition.count !== 1) return null;
      const words = THIS_WAY_WORDS[condition.what];
      if (words === undefined) return null;
      return negate ? words.not : words.yes;
    }
    case 'sacrificedAsCost':
      // CR 118.8, 603.4 (D-491): the intervening "if" of the cast trigger of a spell whose additional cost may sacrifice any number of creatures.
      return negate
        ? "you didn't sacrifice a permanent to cast it"
        : 'you sacrificed one or more permanents to cast it';
    case 'offspringPaid':
      // CR 702.175a: "if its offspring cost was paid".
      return negate ? "its offspring cost wasn't paid" : 'its offspring cost was paid';
    case 'giftPromised':
      // CR 702.174k (D-135): "if the gift was promised".
      return negate ? "the gift wasn't promised" : 'the gift was promised';
    case 'thisHarnessed':
      // CR 702.186b: "as long as this permanent is harnessed".
      return negate ? "this permanent isn't harnessed" : 'this permanent is harnessed';
    case 'thisMonstrous':
      // CR 701.37b: "as long as this permanent is monstrous".
      return negate ? "this permanent isn't monstrous" : 'this permanent is monstrous';
    case 'thisSaddled':
      // CR 702.171b: "while saddled".
      return negate ? "this creature isn't saddled" : 'this creature is saddled';
    case 'thisRenowned':
      // CR 702.112b: "as long as this creature is renowned".
      return negate ? "this creature isn't renowned" : 'this creature is renowned';
    case 'thisEnteredThisTurn':
      // D-427 (CR 400.7): "as long as this permanent entered this turn".
      return thisEnteredWords(negate);
    case 'amountIs': {
      // D-427 (CR 303.4, 301.5): "another Aura is attached to the permanent this is attached to".
      const other = otherAttachedWords(condition, negate);
      if (other !== null) return other;
      // "if an opponent has more life than you": at least one opponent is ahead (D-131).
      if (
        !negate &&
        typeof condition.amount === 'object' &&
        condition.amount.kind === 'opponentsWithMore' &&
        condition.compare.cmp === 'atLeast' &&
        condition.compare.value === 1
      ) {
        return OPPONENT_AHEAD[condition.amount.stat];
      }
      const amount = amountPhrase(condition.amount, ctx);
      return amount === UNKNOWN_AMOUNT
        ? null
        : `${amount} is ${comparisonWords(condition.compare, negate)}`;
    }
    case 'playerHasDesignation':
      if (condition.asTurnBegan === true) {
        return condition.player.kind === 'you'
          ? `you were ${negate ? 'not ' : ''}the monarch as the turn began`
          : null;
      }
      return designationWords(condition.player, condition.designation, negate);
    case 'maxSpeed': {
      // CR 702.179e: "you have max speed", "an opponent has max speed".
      if (condition.player.kind === 'all') return null;
      const who =
        condition.player.kind === 'you'
          ? 'you'
          : condition.player.kind === 'eachOpponent'
            ? 'an opponent'
            : condition.player.kind === 'eachPlayer'
              ? 'a player'
              : playerSubject(condition.player).text;
      const has = condition.player.kind === 'you' ? 'have' : 'has';
      const hasNot = condition.player.kind === 'you' ? "don't have" : "doesn't have";
      return `${who} ${negate ? hasNot : has} max speed`;
    }
    case 'controlsGreatest':
      return greatestWords(condition, negate);
    case 'ownTurnNumber':
    case 'sameNameAtLeast':
    case 'attackersAttackedYou':
      // D-149: "it's your fourth turn or later", "you control 3 or more lands with the same name", "none of those creatures attacked you".
      return angelsConditionWords(condition, negate);
    case 'enteredThisTurn':
    case 'playerDealtDamage':
    case 'combatDamagedBy':
    case 'chosenOption':
    case 'attackingMostLife':
    case 'attackersTotalPower':
      // D-151: "two or more nonland permanents entered the battlefield under your control this turn", "Khans was chosen".
      return dragonsConditionWords(condition, negate);
    case 'youLostLifeThisTurn':
      // CR 119.3 (Starlit Soothsayer, The Book of Vile Darkness): "you gained or lost life this turn", "you lost 2 or more life this turn".
      if (condition.orGained === true) {
        return `you ${negate ? "didn't gain or lose" : 'gained or lost'} life this turn`;
      }
      if (condition.atLeast <= 1) return `you ${negate ? "didn't lose" : 'lost'} life this turn`;
      return negate
        ? `you haven't lost ${condition.atLeast} or more life this turn`
        : `you lost ${condition.atLeast} or more life this turn`;
    case 'spellsCastThisTurn':
      // D-318 (CR 601.2i): "you've cast three or more spells this turn".
      // CR 601.2a (Wrangler of the Damned): "you haven't cast a spell from your hand this turn".
      if (condition.fromHand === true) {
        return `you ${negate ? "haven't" : 'have'} cast ${condition.atLeast === 1 ? 'a spell' : `${condition.atLeast} or more spells`} from your hand this turn`;
      }
      // D-444: "you've cast an instant or sorcery spell this turn", "you've cast two or more creature spells this turn".
      if (condition.ofTypes !== undefined) {
        const kinds = condition.ofTypes.join(' or ');
        const have = negate ? "haven't" : 'have';
        return condition.atLeast === 1
          ? `you ${have} cast ${/^[aeiou]/u.test(kinds) ? 'an' : 'a'} ${kinds} spell this turn`
          : `you ${have} cast ${condition.atLeast} or more ${kinds} spells this turn`;
      }
      // CR 205.2a (Lyse Hext): "you've cast two or more noncreature spells this turn": the spells with none of those card types.
      if (condition.notOfTypes !== undefined) {
        const kinds = condition.notOfTypes.map((t) => `non${t}`).join(' and ');
        return `you ${negate ? "haven't" : 'have'} cast ${condition.atLeast} or more ${kinds} spells this turn`;
      }
      return `you ${negate ? "haven't" : 'have'} cast ${condition.atLeast} or more spells this turn`;
    case 'thisInCombat':
      // CR 506.4 (Tromokratis).
      return negate
        ? "this creature isn't attacking or blocking"
        : 'this creature is attacking or blocking';
    case 'thisAttackedThisTurn':
      // CR 702.142a (Boast).
      return negate
        ? "this creature hasn't attacked this turn"
        : 'this creature attacked this turn';
    case 'thisAndOthersAttackedThisCombat':
      // CR 508.1 (Kytheon, Hero of Akros): this creature and others attacked this combat.
      return `${negate ? 'not ' : ''}this creature and at least ${condition.others} other creatures attacked this combat`;
    case 'thisDealtDamageThisTurn':
      // CR 120.3 (Chandra, Fire of Kaladesh): the damage this source dealt this turn.
      return `this ${negate ? "hasn't dealt" : 'has dealt'} ${condition.atLeast} or more damage this turn`;
    case 'yourNoncombatDamageThisTurn':
      // CR 120.2b (Temple of Power).
      return `${colorName(condition.color).toLowerCase()} sources you controlled ${negate ? "didn't deal" : 'dealt'} ${condition.atLeast} or more noncombat damage this turn`;
    case 'thisDealtCombatDamageToPlayerThisTurn':
      // CR 510.2 (Wave of Rats): this creature dealt combat damage to a player this turn.
      return `this creature ${negate ? "didn't deal" : 'dealt'} combat damage to a player this turn`;
    case 'attackedWithCreaturesThisTurn':
      // Issue 279 (CR 508.1): "you attacked with three or more creatures this turn".
      return `you ${negate ? "haven't" : 'have'} attacked with ${condition.atLeast} or more creatures this turn`;
    case 'lifeGainedThisTurn':
      // D-252, D-363 (CR 119.3, 603.4): "if you gained life this turn" (at least 1), "if you gained 3 or more life this turn".
      if (condition.atLeast <= 1) return `you ${negate ? "didn't gain" : 'gained'} life this turn`;
      return negate
        ? `you haven't gained ${condition.atLeast} or more life this turn`
        : `you gained ${condition.atLeast} or more life this turn`;
    case 'duringStep':
      // D-139 (CR 506.1): "if it's the declare attackers step".
      return `it's ${negate ? 'not ' : ''}the ${COMBAT_STEP_WORDS[condition.step]}`;
    case 'paired':
      // D-286 (CR 702.95b): "as long as this creature is paired with another creature".
      return `this creature ${negate ? "isn't" : 'is'} paired with another creature`;
    case 'soulbondReady':
      // D-286 (CR 702.95a, 603.4): the intervening "if" of the two abilities soulbond stands for.
      // One statement is negated as a whole ("it's not the case that ..."): "you don't control both ... and both aren't unpaired" would say something else.
      return `${negate ? "it's not the case that " : ''}you control both ${
        condition.with === 'another'
          ? 'this creature and another creature'
          : 'that creature and this one'
      } and both are unpaired`;
    case 'abilityActivatedTimes':
      // Dragon Whelp (CR 602.2): "if this ability has been activated four or more times this turn".
      return `this ability ${negate ? "hasn't" : 'has'} been activated ${condition.atLeast} or more times this turn`;
    case 'abilityResolvedTimes':
      // Galadriel group 1 (CR 608.2c): "if this is the second time this ability has resolved this turn".
      return `this ${negate ? 'is not' : 'is'} the ${ORDINAL_TIMES[condition.times] ?? `${condition.times}th`} time this ability has resolved this turn`;
    case 'ringBearerChosen':
      // Galadriel group 1 (CR 701.54a): "if you chose a creature other than this creature as your Ring-bearer".
      return `you ${negate ? "didn't choose" : 'chose'} a creature ${condition.other === true ? 'other than this creature ' : ''}as your Ring-bearer`;
    case 'controlsRingBearer':
      // D-196 (CR 701.54e): "if you control your Ring-bearer".
      return `you ${negate ? "don't control" : 'control'} your Ring-bearer`;
    case 'thisIsRingBearer':
      // CR 701.54e (Frodo, Adventurous Hobbit): "if this creature is your Ring-bearer".
      return `this creature ${negate ? 'is not' : 'is'} your Ring-bearer`;
    case 'ringTemptedAtLeast':
      // CR 701.54c (Frodo, Adventurous Hobbit): "if the Ring has tempted you two or more times this game".
      return negate
        ? `the Ring has tempted you fewer than ${condition.times} times this game`
        : `the Ring has tempted you ${condition.times} or more times this game`;
    case 'subjectControllerHasMore':
      // D-229 (CR 603.4): "if that player controls more lands than you".
      return `that player ${negate ? "doesn't control" : 'controls'} more ${condition.stat === 'lands' ? 'lands' : condition.stat === 'creatures' ? 'creatures' : 'cards'} than you`;
    case 'defendingPlayerHasMore':
      // Aerial Surveyor (CR 508.5, 603.4): "if defending player controls more lands than you".
      return `defending player ${negate ? "doesn't control" : 'controls'} more ${condition.stat === 'lands' ? 'lands' : condition.stat === 'creatures' ? 'creatures' : 'cards'} than you`;
    case 'triggerPlayerHasMore':
      // "if that player controls more creatures than you" (CR 603.4): the player the event is about.
      return `that player ${negate ? "doesn't control" : 'controls'} more ${condition.stat === 'lands' ? 'lands' : condition.stat === 'creatures' ? 'creatures' : 'cards'} than you`;
    case 'damagedDealtExcessThisTurn':
      // CR 120.10, 603.4 (Overclocked Electromancer): "if that creature was dealt excess damage this turn".
      return negate
        ? "that creature wasn't dealt excess damage this turn"
        : 'that creature was dealt excess damage this turn';
    case 'triggerPlayerAttackedYouLastTurn':
      // O-Kagachi (CR 508.6, 603.4): "if that player attacked you during their last turn".
      return negate
        ? "that player didn't attack you during their last turn"
        : 'that player attacked you during their last turn';
    case 'triggerPlayerTurn':
      // Tataru Taru (CR 603.4, 500.1): "if it isn't that player's turn".
      return negate ? "it isn't that player's turn" : "it's that player's turn";
    case 'opponentCardsInHand': {
      // CR 402.1 (Guul Draz Specter): "an opponent has no cards in hand".
      const text = `an opponent has ${handText(condition.compare)}`;
      return negate ? `it's not true that ${text}` : text;
    }
    case 'cardsInGraveyard': {
      // D-229 (CR 404.1): "there are fewer than eight cards in your graveyard".
      const { cmp, value } = condition.compare;
      // CR 404.1, 102.2 (Into the Story): "an opponent has seven or more cards in their graveyard".
      if (condition.player === 'anOpponent') {
        const opponentText =
          cmp === 'atMost'
            ? `an opponent has fewer than ${value + 1} cards in their graveyard`
            : cmp === 'atLeast'
              ? `an opponent has ${value} or more cards in their graveyard`
              : `an opponent has exactly ${value} cards in their graveyard`;
        return negate ? `it's not true that ${opponentText}` : opponentText;
      }
      const text =
        cmp === 'atMost'
          ? `there are fewer than ${value + 1} cards in your graveyard`
          : cmp === 'atLeast'
            ? `there are ${value} or more cards in your graveyard`
            : `there are exactly ${value} cards in your graveyard`;
      return negate ? `it's not true that ${text}` : text;
    }
    case 'cardsInLibrary': {
      // D-331 (CR 401.1): "there are no cards in your library".
      const { cmp, value } = condition.compare;
      const text =
        cmp === 'atMost'
          ? value === 0
            ? 'there are no cards in your library'
            : `there are fewer than ${value + 1} cards in your library`
          : cmp === 'atLeast'
            ? `there are ${value} or more cards in your library`
            : `there are exactly ${value} cards in your library`;
      return negate ? `it's not true that ${text}` : text;
    }
    case 'aPlayerCardsInHand': {
      // Lorehold group 3 (CR 402.1, 603.4): "a player has one or fewer cards in hand".
      const { cmp, value } = condition.compare;
      const text =
        cmp === 'atMost'
          ? `a player has ${value} or fewer cards in hand`
          : cmp === 'atLeast'
            ? `a player has ${value} or more cards in hand`
            : `a player has exactly ${value} cards in hand`;
      return negate ? `it's not true that ${text}` : text;
    }
    case 'yourTurn':
      // D-206 (CR 611.3a): "during your turn".
      return negate ? "it's not your turn" : "it's your turn";
    case 'firstEndStep':
      // CR 513.1.
      return `it's ${negate ? 'not ' : ''}the first end step of the turn`;
    case 'yourCombatPhase':
      // Issue 144 (CR 506.1): "if it's your combat phase".
      return `it's ${negate ? 'not ' : ''}${condition.first === true ? 'the first' : 'your'} combat phase${condition.first === true ? ' of your turn' : ''}`;
    case 'beforeBlockers':
      // CR 509.1 (Berserker's Frenzy): "if it's before combat or during combat before blockers are declared".
      return `it's ${negate ? 'not ' : ''}before combat or during combat before blockers are declared`;
    case 'youWereAttackedThisCombat':
      // CR 508.6 (Heavy Fog): "if you've been attacked this step".
      return `you ${negate ? 'have not' : 'have'} been attacked this combat`;
    case 'beforeAttackers':
      // CR 508.1 (Loyal Retainers): "before attackers are declared".
      return `it's ${negate ? 'not ' : ''}before attackers are declared`;
    case 'yourMainPhase':
      // D-187 (CR 505.1): "if it's your main phase".
      return `it's ${negate ? 'not ' : ''}your main phase`;
    case 'voteMost':
      // CR 701.38a: "if time gets more votes".
      return negate
        ? `${condition.option} does not get more votes`
        : `${condition.option} gets more votes`;
    case 'voteTied':
      // CR 701.38a: "if the vote is tied".
      return negate ? 'the vote is not tied' : 'the vote is tied';
    case 'allChose':
      // CR 101.4: "if each opponent chose silence".
      return negate
        ? `not every player chose ${condition.option}`
        : `each player chose ${condition.option}`;
    case 'choicesMatch':
      // CR 101.4: "if they match" (Expert-Level Safe).
      return negate ? 'the choices do not match' : 'the choices match';
    case 'clashWon':
      // CR 701.30d: "if you win" the clash.
      return negate ? 'you did not win the clash' : 'you win the clash';
    case 'dieResult': {
      // D-271 (CR 706.2, 706.3a): "if the result is 1", "if the result is 4 or more".
      const { cmp, value } = condition.compare;
      const text =
        cmp === 'atLeast'
          ? `the result is ${value} or more`
          : cmp === 'atMost'
            ? `the result is ${value} or less`
            : `the result is ${value}`;
      return negate ? `it's not true that ${text}` : text;
    }
    case 'ownsAndControlsNamed': {
      // D-278 (CR 701.42a, 603.4): "if you both own and control this creature and a creature named Bruna, the Fading Light".
      const text = `you both own and control this permanent and a ${condition.type} named ${condition.name}`;
      return negate ? `it's not true that ${text}` : text;
    }
    case 'thisInYourGraveyard':
      // D-271 (CR 113.6b, 603.4): "if this card is in your graveyard".
      return `this card is ${negate ? 'not ' : ''}in your graveyard`;
    case 'thisExiled':
      // CR 113.6b, 603.4 (Cosima): "if ~ is exiled".
      return `this card is ${negate ? 'not ' : ''}exiled`;
    case 'thisOnBattlefield':
      // CR 603.4 (Animate Dead): "if it's on the battlefield".
      return `this permanent is ${negate ? 'not ' : ''}on the battlefield`;
    case 'destroyedThisTurn': {
      // CR 701.8a (Cobra Trap): "if a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled".
      const non = condition.notTypes?.map((t) => `non${t} `).join('') ?? '';
      const kind = condition.types?.join(' ') ?? 'permanent';
      const text = `${non}${kind} under your control was destroyed this turn by a spell or ability an opponent controlled`;
      return negate ? `no ${text}` : `${/^[aeiou]/u.test(text) ? 'an' : 'a'} ${text}`;
    }
    case 'cardLeftYourGraveyard':
      // D-206 (CR 400.7): "if a card left your graveyard this turn".
      return negate
        ? 'no card left your graveyard this turn'
        : 'a card left your graveyard this turn';
    case 'manaSpentAtLeast':
      // D-206 (CR 601.2h): "if at least four mana was spent to cast it".
      return `${negate ? 'fewer than' : 'at least'} ${condition.count} mana was spent to cast it`;
    case 'manaSpentLessThanManaValue':
      // CR 601.2h, 202.3 (Ancient Cellarspawn): "if the amount of mana spent to cast it was less than its mana value".
      return `the amount of mana spent to cast it was ${negate ? 'not ' : ''}less than its mana value`;
    case 'manaSpentMoreThanSourcePower':
      // CR 601.2h, 603.4 (Liberator).
      return `the amount of mana spent to cast it was ${negate ? 'not ' : ''}greater than this creature's power`;
    case 'castFromZone':
      // D-206 (CR 601.2a): "if this spell was cast from a graveyard".
      return `this spell was ${negate ? 'not ' : ''}cast from ${condition.zone === 'graveyard' ? 'a graveyard' : `its ${condition.zone}`}`;
    case 'not':
      return wordsOf(condition.term, !negate, ctx);
    case 'and':
    case 'or': {
      // De Morgan: "not (a and b)" is "not a or not b".
      const joiner = (condition.kind === 'and') !== negate ? ' and ' : ' or ';
      const parts = condition.terms.map((term) => wordsOf(term, negate, ctx));
      return parts.some((part) => part === null) ? null : parts.join(joiner);
    }
    default:
      return null;
  }
}

/** The condition as the words after "if": null for any shape these words do not cover. */
export function gameConditionWords(condition: Condition, ctx: AmountContext = {}): string | null {
  return wordsOf(condition, false, ctx);
}
