/**
 * The words that name the players an effect or a condition is about (D-131): "you", "each player", "you and
 * target opponent each", "its controller". Read from the `PlayerSelector`, never from a card name. Pure.
 */
import type { PlayerSelector } from '@commander-arena/engine';
import { handText } from './hand-size-text';

/** A subject as a sentence says it: lower case, and whether the verb after it stays in the plural form. */
export interface Subject {
  readonly text: string;
  /** True when the verb keeps its base form ("you draw", "you and target opponent each draw"). */
  readonly base: boolean;
}

/**
 * "you", "each player", "its controller", "target opponent", "you and target opponent each". `target` words
 * a target slot by its id ("target opponent"); a condition has none and passes a function that says so.
 */
export function playerSubject(
  player: PlayerSelector,
  target: (id: string) => string = () => 'target player',
): Subject {
  switch (player.kind) {
    case 'you':
      return { text: 'you', base: true };
    case 'eachPlayer':
      return { text: 'each player', base: false };
    case 'eachOpponent':
      return { text: 'each opponent', base: false };
    case 'eachOtherOpponent':
      // D-151: the opponents besides the player of the event.
      return { text: 'each other opponent', base: false };
    case 'eachPlayerExcept':
      // CR 102.1: every player but the ones `except` names ("its owner draws ... and each other player loses ...").
      return { text: 'each other player', base: false };
    case 'eachPlayerControlling':
      // CR 102.1: the players with a battlefield permanent of a kind ("each player who controls a creature with power 4 or greater").
      return { text: 'each player who controls one', base: false };
    case 'eachPlayerControllingMore':
      // CR 102.1: the players who control more of a kind than you.
      return { text: 'each player who controls more of them than you', base: false };
    case 'eachPlayerWithFewerThanMost':
      // CR 102.1: the players with fewer of a kind than the player with the most.
      return { text: 'each player who controls fewer of them than the most', base: false };
    case 'eachPlayerWithMost':
      // CR 102.1: the players with as many of a kind as the player with the most (a tie: each of them).
      return { text: 'each player who controls the most of them', base: false };
    case 'controllerOf':
      return { text: 'its controller', base: false };
    case 'ownerOf':
      return { text: 'its owner', base: false };
    case 'target': {
      // D-486: "any number of target players each lose 2 life": the slot says "any number of", the verb keeps its base form.
      const text = target(player.id);
      return text.startsWith('any number of target players')
        ? { text: `${text} each`, base: true }
        : { text, base: false };
    }
    case 'defendingPlayer':
      // CR 508.5, 702.86a (Annihilator): "defending player sacrifices two permanents".
      return { text: 'the defending player', base: false };
    case 'playerToYourRight':
      // Hithlain Rope: the previous player in turn order.
      return { text: 'the player to your right', base: false };
    case 'enteredChosenPlayer':
      // CR 614.12a (Stuffy Doll): the player the permanent chose as it entered.
      return { text: 'the chosen player', base: false };
    case 'otherEnteredChosenPlayer':
      // Sower of Discord (CR 614.12a): the other one of the two players the permanent chose as it entered.
      return { text: 'the other chosen player', base: false };
    case 'enchantedPlayer':
      // CR 303.4m (Fraying Sanity): the player the Aura is attached to.
      return { text: 'enchanted player', base: false };
    case 'chosenPlayer':
      // The Black Gate: the player "Choose a player with the most life or tied for most life" chose.
      return { text: 'that player', base: false };
    case 'triggerPlayer':
      // D-133: the player the event that caused the trigger is about.
      return { text: 'that player', base: false };
    case 'triggerAttackedPlayer':
      // D-648 (CR 508.6): the player attacked, "that opponent" of "whenever a player attacks one of your opponents".
      return { text: 'that opponent', base: false };
    case 'opponentsAttackingTriggerPlayer':
      // Issue 159 (CR 508.6): "each opponent attacking that player".
      return { text: 'each opponent attacking that player', base: false };
    case 'triggerAttackedPlayers':
      // CR 508.6, 603.2c (Zurzoth): the players the creatures of an attack batch trigger attack.
      return { text: 'those players', base: false };
    case 'triggerDamagedPlayers':
      // CR 603.2c: the opponents a batch of sources damaged.
      return { text: 'each of those opponents', base: false };
    case 'triggerSourceControllers':
      // CR 603.2c (Nelly Borca): the controller of each creature that dealt the combat damage of the trigger.
      return { text: 'the controller of those creatures', base: false };
    case 'declinedPlayer':
      // D-576: a player who declined a choice, named in its `otherwise` effect.
      return { text: 'the player who declined', base: false };
    case 'giftRecipient':
      // CR 702.174a (D-135): the opponent the gift was promised to.
      return { text: 'the chosen player', base: false };
    case 'discardedThisWay': {
      // D-210 (CR 701.9): "each player who discarded a card this way draws a card"; Snort: "each opponent who discarded their hand this way".
      const group = player.of?.kind === 'eachOpponent' ? 'opponent' : 'player';
      return {
        text:
          player.sharesTypeWithYours === true
            ? // Creeping Dread (CR 205.2a).
              `each ${group} who discarded a card that shares a card type with the card you discarded`
            : player.hand === true
              ? `each ${group} who discarded their hand this way`
              : `each ${group} who discarded a card this way`,
        base: false,
      };
    }
    case 'damagedThisWay':
      // CR 120.3 (Chandra, Fire of Kaladesh): the players the damage before it was dealt to.
      return { text: 'each player dealt damage this way', base: false };
    case 'sacrificedThisWay':
      // CR 701.21a: "each player who sacrificed a creature this way draws two cards".
      return { text: 'each player who sacrificed a creature this way', base: false };
    case 'couldntSacrificeThisWay':
      // CR 701.21a: "each player who can't discards a card" after a sacrifice.
      return { text: "each player who can't", base: false };
    case 'couldntDiscardThisWay':
      // CR 609.3 (Entropic Battlecruiser): "each opponent who can't loses 3 life" after a discard.
      return {
        text:
          player.of?.kind === 'eachOpponent' ? "each opponent who can't" : "each player who can't",
        base: false,
      };
    case 'actedThisWay': {
      // Kwain, Itinerant Meddler; Tempt with Discovery (CR 121.1, 701.23).
      const group = player.of?.kind === 'eachOpponent' ? 'opponent' : 'player';
      // Kynaios and Tiro of Meletis (CR 608.2d): "each opponent who didn't".
      if (player.didnt === true) return { text: `each ${group} who didn't`, base: false };
      return {
        text:
          player.act === 'drew'
            ? `each ${group} who drew a card this way`
            : player.act === 'put'
              ? `each ${group} who put a card onto the battlefield this way`
              : player.act === 'accepted'
                ? // Step Between Worlds (CR 608.2d): "each player who does".
                  `each ${group} who does`
                : `each ${group} who searched a library this way`,
        base: false,
      };
    }
    case 'putCountersThisWay':
      // CR 608.2c (Orzhov Advokist): "if a player does".
      return { text: 'each player who put counters on a creature this way', base: false };
    case 'eachPlayerByNumber':
      // Wheel of Misfortune.
      return {
        text:
          player.number === 'highest'
            ? 'each player who chose the highest number'
            : 'each player who did not choose the lowest number',
        base: false,
      };
    case 'eachPlayerWhoChose':
      // CR 101.4 (Seize the Spotlight).
      return { text: `each player who chose ${player.option}`, base: false };
    case 'eachPlayerWithoutVotes':
      // CR 701.38a (Círdan the Shipwright).
      return { text: 'each player who received no votes', base: false };
    case 'eachControllerOf':
      // CR 109.4, 102.2 (Sudden Salvation).
      return {
        text:
          player.opponentsOnly === true
            ? 'each opponent who controls one or more of those permanents'
            : 'each player who controls one or more of those permanents',
        base: false,
      };
    case 'eachOpponentWhoVoted':
      // CR 701.38a (Erestor of the Council).
      return {
        text:
          player.choice === 'same'
            ? 'each opponent who voted for a choice you voted for'
            : "each opponent who voted for a choice you didn't vote for",
        base: false,
      };
    case 'attackedPlayers':
      // D-269 (CR 508.6): "each player this creature attacked this turn loses the game".
      return { text: 'each player this creature attacked this turn', base: false };
    case 'combatDamagedByNamed':
      // CR 120.2a: "each opponent dealt combat damage this game by a creature named X loses life".
      return {
        text: `each opponent dealt combat damage this game by a creature named ${player.name}`,
        base: false,
      };
    case 'lostLifeThisTurn':
      // CR 119.3: "each opponent who lost life this turn".
      return {
        text: `${playerSubject(player.of, target).text} who lost life this turn`,
        base: false,
      };
    case 'lifeBelowHalfStarting':
      // CR 119.1, 903.7: "each opponent whose life total is less than half their starting life total".
      return {
        text: `${playerSubject(player.of, target).text} whose life total is less than half their starting life total`,
        base: false,
      };
    case 'playersWithTurnCount':
      // CR 121.1, 400.7: "each opponent who drew two or more cards this turn".
      return {
        text: `${playerSubject(player.of, target).text} who ${
          player.what === 'cardsDrawn'
            ? `drew ${player.atLeast} or more cards`
            : `had ${player.atLeast} or more lands enter the battlefield under their control`
        } this turn`,
        base: false,
      };
    case 'playersWithPoison':
      // CR 122.1: "each opponent who has three or more poison counters".
      return {
        text: `${playerSubject(player.of, target).text} who has ${player.atLeast} or more poison counters`,
        base: false,
      };
    case 'playersWithCardsInHand':
      // CR 402.1: "each opponent with no cards in hand".
      return {
        text: `${playerSubject(player.of, target).text} who has ${handText(player.compare)}`,
        base: false,
      };
    case 'combatDamagedThisTurn':
      // CR 120.2a: "each opponent who was dealt combat damage by this creature this turn".
      return {
        text: `${playerSubject(player.of, target).text} who was dealt combat damage this turn`,
        base: false,
      };
    case 'all':
      // "You and target opponent each draw": every member named once, then "each".
      return {
        text: `${player.of.map((member) => playerSubject(member, target).text).join(' and ')} each`,
        base: true,
      };
  }
}

const capital = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** "You draw", "Each player sacrifices", "You and target opponent each draw": the subject and its verb, capitalised. */
export function subjectVerb(
  player: PlayerSelector,
  verb: string,
  target?: (id: string) => string,
): string {
  const subject = playerSubject(player, target);
  return capital(`${subject.text} ${subject.base ? verb : `${verb}s`}`);
}

/** True when the selector names more than one player at a time, whose choices come in turn order (CR 101.4). */
export function namesSeveral(player: PlayerSelector): boolean {
  return player.kind === 'eachPlayer' || player.kind === 'eachOpponent' || player.kind === 'all';
}
