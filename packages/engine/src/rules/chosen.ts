/**
 * Choices made as a permanent enters (D-100): "As this enters, choose a creature type", "choose a
 * color" and (D-376) "choose a card type" (CR 614.12, 614.12a), and what reads them ("of the chosen type", CR 607.2d). The options of
 * each question, the check of an answer, and where the answer is found afterwards. The answer lives on
 * the permanent (`GameObject.chosen`) and is gone when it leaves the battlefield (CR 400.7).
 */
import { CARD_TYPES, COLORS } from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import { PLANESWALKER_TYPES } from '../data/planeswalker-types';
import type { ObjectId, SeatId } from '../ids';
import type { ChosenValues, GameState } from '../state/types';
import { derive } from './derive';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { isFaceDown } from './face-down';

export type ChoiceKind =
  | 'creatureType'
  | 'color'
  | 'option'
  | 'cardType'
  | 'planeswalkerType'
  | 'lifePaid'
  | 'player'
  | 'cardName'
  | 'secretOpponent'
  | 'opponentControl'
  | 'direction'
  | 'twoPlayers'
  | 'twoColors'
  | 'eachPlayerOption';

/** The answers of "choose left or right" (CR 101.4), in the order the legal actions follow. */
export const DIRECTIONS: readonly string[] = ['left', 'right'];

/** The option of the question that stands for `seat` (`seat:<n>`), as the other player questions spell it. */
export const playerOption = (seat: SeatId): string => `seat:${seat}`;

/** The seat an option of a `player` choice stands for, or null when it is not one (`seat:<n>`, a whole number). */
export function seatOfOption(option: string): SeatId | null {
  const m = /^seat:(0|[1-9]\d*)$/u.exec(option);
  return m?.[1] === undefined ? null : Number(m[1]);
}

/** The option of a `twoPlayers` question that stands for the two seats (`seat:<a>+seat:<b>`, the lower seat first). */
export const playersOption = (a: SeatId, b: SeatId): string =>
  `${playerOption(Math.min(a, b))}+${playerOption(Math.max(a, b))}`;

/** The options of "choose two colors": each pair of different colors, `W+U` (CR 105.1). */
export const TWO_COLOR_OPTIONS: readonly string[] = COLORS.flatMap((a, i) =>
  COLORS.slice(i + 1).map((b) => `${a}+${b}`),
);

/**
 * The most a name may be: "choose a nonland card name" is free text (the engine has no list of every card), so an answer is any text of one line up to this long; a longer one is no card name
 * (the longest printed names are far shorter).
 */
export const MAX_CARD_NAME_LENGTH = 200;

/**
 * The names the question "choose a nonland card name" suggests (CR 201.2): the nonland cards of the game that every player can see, those on the battlefield, in a graveyard, in exile,
 * on the stack and in the command zone, each once, sorted. A hidden card (a hand, a library) is never listed, so the question tells nothing about it; any name may still be typed.
 * A token, a land, a face-down permanent and a card with no name are left out.
 */
export function visibleNonlandNames(state: GameState): readonly string[] {
  const names = new Set<string>();
  for (const obj of Object.values(state.objects)) {
    if (obj.card === null || obj.token !== null || isFaceDown(obj)) continue;
    if (obj.emblem === true || obj.zone === 'hand' || obj.zone === 'library') continue;
    const { name, types } = copiableValues(state, obj).characteristics;
    if (name !== '' && !types.includes('land')) names.add(name);
  }
  return [...names].sort();
}

/**
 * The names the question "choose a card name" asked as an effect resolves suggests (CR 201.4: any card name may be chosen; Predict, Conundrum Sphinx): the names of the cards `seat` owns, in
 * any zone, each once, the names that most of their cards have first, then sorted. The owner knows the cards of their own deck, so the list tells them nothing hidden, and it says nothing
 * about the order of a library. A token, an emblem and a card with no name as it is now (face down) are left out.
 */
export function ownedCardNames(state: GameState, seat: SeatId): readonly string[] {
  const counts = new Map<string, number>();
  for (const obj of Object.values(state.objects)) {
    if (obj.card === null || obj.token !== null || obj.emblem === true || obj.owner !== seat) {
      continue;
    }
    const { name } = copiableValues(state, obj).characteristics;
    if (name !== '') counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.keys()].sort((a, b) => {
    const byCount = (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
    return byCount !== 0 ? byCount : a < b ? -1 : a > b ? 1 : 0;
  });
}

/**
 * The names suggested for "a creature card name" (CR 201.4a): the creatures on the battlefield, those the opponents of `seat` control first, then the creature cards `seat` owns.
 * A player may name any card, so these are only suggestions.
 */
export function creatureCardNames(state: GameState, seat: SeatId): readonly string[] {
  const names: string[] = [];
  const onBattlefield = state.battlefield.flatMap((id) => {
    const obj = state.objects[id];
    if (obj === undefined || obj.token !== null) return [];
    const d = derive(state, obj);
    return d.types.includes('creature') && d.name !== ''
      ? [{ name: d.name, theirs: controllerOf(state, obj) !== seat }]
      : [];
  });
  for (const theirs of [true, false]) {
    for (const entry of onBattlefield) {
      if (entry.theirs === theirs && !names.includes(entry.name)) names.push(entry.name);
    }
  }
  for (const obj of Object.values(state.objects)) {
    if (obj.card === null || obj.token !== null || obj.owner !== seat) continue;
    const { name, types } = copiableValues(state, obj).characteristics;
    if (types.includes('creature') && name !== '' && !names.includes(name)) names.push(name);
  }
  return names;
}

/** The options of a question, in the fixed order its legal actions follow. */
export function optionsFor(
  what: ChoiceKind,
  named: readonly string[] = [],
  except: string | undefined = undefined,
  /** The life total of the player who pays, for `lifePaid`. */
  life = 0,
  /** The game and the player who chooses, for the questions about the game itself (`player`, `cardName`). */
  game: { readonly state: GameState; readonly seat: SeatId } | undefined = undefined,
): readonly string[] {
  // CR 614.12a: "choose a player" is any player still in the game, the chooser included, in seat order.
  if (what === 'player') {
    if (game === undefined) return [];
    return game.state.seats.flatMap((s, i) => (s.hasLost ? [] : [playerOption(i)]));
  }
  // CR 614.12a (Bitter Feud): "choose two players" is a pair of different players still in the game, the chooser may be one of them, in seat order.
  if (what === 'twoPlayers') {
    if (game === undefined) return [];
    const seats = game.state.seats.flatMap((s, i) => (s.hasLost ? [] : [i]));
    return seats.flatMap((a, i) => seats.slice(i + 1).map((b) => playersOption(a, b)));
  }
  // CR 105.1 (Seal of the Guildpact): "choose two colors" is a pair of different colors.
  if (what === 'twoColors') return TWO_COLOR_OPTIONS;
  // CR 102.2, 614.12a (Guardian Archon): "secretly choose an opponent" is any opponent of the chooser still in the game, in seat order.
  // CR 614.12a (Pendant of Prosperity): "enters under the control of an opponent of your choice" offers the same opponents.
  if (what === 'secretOpponent' || what === 'opponentControl') {
    if (game === undefined) return [];
    return game.state.seats.flatMap((s, i) =>
      s.hasLost || i === game.seat ? [] : [playerOption(i)],
    );
  }
  if (what === 'cardName') return game === undefined ? [] : visibleNonlandNames(game.state);
  // CR 101.4 (Pramikon, Sky Rampart): "choose left or right".
  if (what === 'direction') return DIRECTIONS;
  // CR 119.4, 119.4b: "pay any amount of life": 0 can always be paid, and no more than the life total.
  if (what === 'lifePaid')
    return Array.from({ length: Math.max(life, 0) + 1 }, (_, i) => String(i));
  // Cloud Key (CR 205.2a): a card type choice may list the types it offers; with none listed every card type is offered.
  if (what === 'cardType') return named.length > 0 ? named : CARD_TYPES;
  // CR 205.3j: "choose a planeswalker type" is one of the planeswalker types the rules list.
  if (what === 'planeswalkerType') return PLANESWALKER_TYPES;
  // Issue 184: "choose a color other than blue" leaves that color out.
  if (what === 'color') return COLORS.filter((c) => c !== except);
  if (what === 'eachPlayerOption') return named;
  return what === 'creatureType' ? CREATURE_TYPES : what === 'option' ? named : COLORS;
}

/**
 * Two creature type names are the same type. The rules spell two of them with a typographic apostrophe
 * (C’tan, Shi’ar); a card definition may write the plain one, and it is the same type.
 */
export function sameCreatureType(a: string, b: string): boolean {
  return a === b || a.replaceAll('’', "'") === b.replaceAll('’', "'");
}

/** The answer `option` makes to a question, or null when it is not one of its options. */
export function chosenFromOption(
  what: ChoiceKind,
  option: string,
  named: readonly string[] = [],
): ChosenValues | null {
  if (what === 'option') return named.includes(option) ? { option } : null;
  // "Each player chooses war or peace": one player's answer, which `withPlayerOption` adds to the answers before it.
  if (what === 'eachPlayerOption') return named.includes(option) ? { option } : null;
  // CR 101.4: "choose left or right": one of the two directions.
  if (what === 'direction')
    return option === 'left' || option === 'right' ? { direction: option } : null;
  // CR 614.12a: "choose a player" is one of the players the question offered (the caller checks the option list).
  if (what === 'player') {
    const seat = seatOfOption(option);
    return seat === null ? null : { player: seat };
  }
  // CR 614.12a (Bitter Feud): two different players, one of the pairs the question offered (the caller checks the option list).
  if (what === 'twoPlayers') {
    const [a, b, ...rest] = option.split('+').map(seatOfOption);
    if (
      a === undefined ||
      b === undefined ||
      a === null ||
      b === null ||
      rest.length > 0 ||
      a >= b
    ) {
      return null;
    }
    return { players: [a, b] };
  }
  if (what === 'twoColors') {
    if (!TWO_COLOR_OPTIONS.includes(option)) return null;
    const [a, b] = option.split('+').map((c) => COLORS.find((x) => x === c));
    return a === undefined || b === undefined ? null : { colors: [a, b] };
  }
  // The secret opponent only travels with the entering permanent, which keeps it as `secretChoice`, never as a public `chosen` value.
  if (what === 'secretOpponent') {
    const seat = seatOfOption(option);
    return seat === null ? null : { secretOpponent: seat };
  }
  // CR 614.12a, 110.2: the opponent under whose control the permanent enters; it only decides the controller and is not kept.
  if (what === 'opponentControl') {
    const seat = seatOfOption(option);
    return seat === null ? null : { controlOpponent: seat };
  }
  // CR 201.2: a card name is the exact text; any non-empty one-line text up to `MAX_CARD_NAME_LENGTH` is taken, the engine cannot check it against every card.
  if (what === 'cardName') {
    return option.trim() === '' ||
      option !== option.trim() ||
      option.length > MAX_CARD_NAME_LENGTH ||
      /[\r\n]/u.test(option)
      ? null
      : { cardName: option };
  }
  // CR 119.4 (pay any amount of life): the amount is one of the options the question offered (0 to the life total).
  if (what === 'lifePaid') return named.includes(option) ? { lifePaid: Number(option) } : null;
  if (what === 'creatureType')
    return CREATURE_TYPES.includes(option) ? { creatureType: option } : null;
  if (what === 'planeswalkerType')
    return PLANESWALKER_TYPES.includes(option) ? { planeswalkerType: option } : null;
  // D-376 (CR 205.2a): "choose a card type" is one of the card types the engine models (`CARD_TYPES`).
  if (what === 'cardType') {
    const cardType = CARD_TYPES.find((t) => t === option);
    return cardType === undefined ? null : { cardType };
  }
  const color = COLORS.find((c) => c === option);
  return color === undefined ? null : { color };
}

/**
 * What `source` chose as it entered: read from the object while it is in the game, from its last-known
 * information after it left (CR 113.7a, 608.2h: a triggered ability of a permanent that is gone still
 * reads what it chose). Undefined when nothing was chosen.
 */
export function chosenOf(state: GameState, source: ObjectId | null): ChosenValues | undefined {
  if (source === null) return undefined;
  return (state.objects[source] ?? state.lki[source]?.object)?.chosen;
}
