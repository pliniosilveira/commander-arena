/**
 * The words for "As this enters, choose a creature type / a color" (CR 614.12a, D-100): the color
 * names for the engine's letters and the short and long labels of a permanent's choice, shared by
 * the board tile, the preview panel, the log and the pickers.
 */
import type { Color, ObjectView } from '@commander-arena/engine';
import { riotAnswerText, unleashAnswerText } from './keywords-text';

export const COLOR_NAMES: Readonly<Record<Color, string>> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
};

/** "Blue" for `U`; an unknown letter is returned as it is. */
export function colorName(letter: string): string {
  return COLOR_NAMES[letter as Color] ?? letter;
}

/** What `option` of a `chooseOption` answer reads as: a creature type as it is, a color by name. */
export function optionText(
  purpose:
    | 'creatureType'
    | 'color'
    | 'cardType'
    | 'planeswalkerType'
    | 'basicLandType'
    | 'lifePaid'
    | 'player'
    | 'cardName'
    | 'secretOpponent'
    | 'opponentControl'
    | 'direction'
    | 'twoPlayers'
    | 'twoColors'
    | 'eachPlayerOption'
    | 'attackTarget'
    | 'assignOpponent'
    | 'redistributeLife'
    | 'clashOpponent'
    | 'returnUnlessDraw'
    | 'villainousChoice'
    | 'playerChoice'
    | 'protector'
    | 'chooseOpponent'
    | 'standIn'
    | 'dungeonRoom'
    | 'dungeon'
    | 'option'
    | 'effect'
    | 'riot'
    | 'unleash'
    | 'vote'
    | 'protectionColor'
    | 'resolvingColor'
    | 'manaColor'
    | 'resolvingValue'
    | 'resolvingCounterKind'
    | 'resolvingCounterChange'
    | 'protectionCardType'
    | 'resolvingCardType'
    | 'resolvingCardName'
    | 'counterPick'
    | 'drawRevealKind'
    | 'commanderColor'
    | 'sector',
  option: string,
): string {
  // D-451: "gains protection from the color of your choice", answered with a color letter.
  if (
    purpose === 'color' ||
    purpose === 'commanderColor' ||
    purpose === 'protectionColor' ||
    purpose === 'resolvingColor' ||
    purpose === 'manaColor'
  ) {
    return colorName(option);
  }
  if (purpose === 'riot') return riotAnswerText(option);
  // CR 101.4, 608.2d (Decoy Gambit): `draw` has the spell's controller draw a card, `return` lets the creature go back to its owner's hand.
  if (purpose === 'returnUnlessDraw') {
    return option === 'draw' ? 'to have a card drawn' : 'to let the creature return';
  }
  if (purpose === 'unleash') return unleashAnswerText(option);
  // Reverse the Sands: "life:30" is a life total.
  if (purpose === 'redistributeLife') return `${option.slice('life:'.length)} life`;
  // Issue 81 (Dack Fayden): "seat:1" is the opponent in that seat (seats count from 0).
  if (
    purpose === 'assignOpponent' ||
    purpose === 'clashOpponent' ||
    purpose === 'playerChoice' ||
    purpose === 'player' ||
    purpose === 'secretOpponent' ||
    purpose === 'opponentControl' ||
    purpose === 'protector' ||
    purpose === 'chooseOpponent' ||
    purpose === 'standIn'
  ) {
    const seat = /^seat:(\d+)$/.exec(option)?.[1];
    return seat === undefined ? option : `player ${Number(seat) + 1}`;
  }
  // CR 614.12a (Bitter Feud): "seat:0+seat:2" is two players.
  if (purpose === 'twoPlayers') {
    const seats = [...option.matchAll(/seat:(\d+)/g)].map((m) => `player ${Number(m[1]) + 1}`);
    return seats.length === 2 ? `${seats[0]} and ${seats[1]}` : option;
  }
  // CR 105.2, 614.12a (Seal of the Guildpact): "U+R" is two colors.
  if (purpose === 'twoColors') return option.split('+').map(colorName).join(' and ');
  // D-139 (CR 508.7): "player:1" is a player (seats count from 0), "permanent:o17" a planeswalker or battle.
  if (purpose === 'attackTarget') {
    const seat = /^player:(\d+)$/.exec(option)?.[1];
    return seat === undefined ? 'a permanent' : `player ${Number(seat) + 1}`;
  }
  return option;
}

/** The noun of the choice: "creature type" or "color". */
export function purposeNoun(
  purpose:
    | 'creatureType'
    | 'color'
    | 'cardType'
    | 'planeswalkerType'
    | 'basicLandType'
    | 'lifePaid'
    | 'player'
    | 'cardName'
    | 'secretOpponent'
    | 'opponentControl'
    | 'direction'
    | 'twoPlayers'
    | 'twoColors'
    | 'eachPlayerOption'
    | 'attackTarget'
    | 'assignOpponent'
    | 'redistributeLife'
    | 'clashOpponent'
    | 'returnUnlessDraw'
    | 'villainousChoice'
    | 'playerChoice'
    | 'protector'
    | 'chooseOpponent'
    | 'standIn'
    | 'dungeonRoom'
    | 'dungeon'
    | 'option'
    | 'effect'
    | 'riot'
    | 'unleash'
    | 'replacement'
    | 'vote'
    | 'secretNumber'
    | 'numberGuess'
    | 'meldOrder'
    | 'mutatePosition'
    | 'protectionColor'
    | 'resolvingColor'
    | 'manaColor'
    | 'resolvingValue'
    | 'resolvingCounterKind'
    | 'resolvingCounterChange'
    | 'protectionCardType'
    | 'resolvingCardType'
    | 'resolvingCardName'
    | 'counterPick'
    | 'drawRevealKind'
    | 'commanderColor'
    | 'sector',
): string {
  if (purpose === 'sector') return 'sector';
  if (purpose === 'commanderColor') return 'color';
  if (purpose === 'drawRevealKind') return 'land or nonland';
  if (purpose === 'counterPick') return 'counter';
  if (purpose === 'meldOrder') return 'order of the cards';
  if (purpose === 'mutatePosition') return 'position';
  if (purpose === 'protectionColor' || purpose === 'resolvingColor' || purpose === 'manaColor')
    return 'color';
  if (purpose === 'protectionCardType') return 'card type';
  if (purpose === 'resolvingCardType') return 'permanent type';
  if (purpose === 'resolvingValue') return 'mana value';
  if (purpose === 'resolvingCounterKind') return 'kind of counter';
  if (purpose === 'resolvingCounterChange') return 'counter change';
  if (purpose === 'riot') return 'riot choice';
  if (purpose === 'unleash') return 'unleash choice';
  if (purpose === 'vote') return 'vote';
  if (purpose === 'secretNumber' || purpose === 'numberGuess') return 'number';
  if (purpose === 'replacement') return 'effect to apply first';
  if (purpose === 'attackTarget') return 'player or permanent to attack';
  if (purpose === 'assignOpponent') return 'opponent to gain control';
  if (purpose === 'redistributeLife') return 'life total';
  if (purpose === 'clashOpponent') return 'opponent to clash with';
  if (purpose === 'returnUnlessDraw') return 'draw or return';
  if (purpose === 'playerChoice' || purpose === 'player') return 'player';
  if (purpose === 'secretOpponent') return 'opponent';
  if (purpose === 'opponentControl') return 'opponent to control it';
  if (purpose === 'cardName') return 'nonland card name';
  if (purpose === 'resolvingCardName') return 'card name';
  if (purpose === 'protector') return 'protector';
  if (purpose === 'chooseOpponent') return 'opponent';
  if (purpose === 'standIn') return 'player to make the choice';
  if (purpose === 'dungeonRoom') return 'room';
  if (purpose === 'dungeon') return 'dungeon';
  if (purpose === 'option' || purpose === 'eachPlayerOption' || purpose === 'effect')
    return 'option';
  if (purpose === 'villainousChoice') return 'option';
  if (purpose === 'cardType') return 'card type';
  if (purpose === 'planeswalkerType') return 'planeswalker type';
  if (purpose === 'basicLandType') return 'basic land type';
  if (purpose === 'lifePaid') return 'amount of life to pay';
  // CR 101.4 (Pramikon, Sky Rampart): "choose left or right".
  if (purpose === 'direction') return 'direction';
  if (purpose === 'twoPlayers') return 'two players';
  if (purpose === 'twoColors') return 'two colors';
  return purpose === 'color' ? 'color' : 'creature type';
}

export interface ChosenLabel {
  /** The chip on the tile: "Elf" or "Blue". */
  readonly short: string;
  /** The chip's title: "Chosen type: Elf" or "Chosen color: Blue". */
  readonly title: string;
  /** The preview's row label: "Chosen creature type" or "Chosen color". */
  readonly heading: string;
}

/** The choice made as the permanent entered, or null when it made none (`ObjectView.chosen`). */
export function chosenLabel(
  object: Pick<ObjectView, 'chosen' | 'commanderColor'>,
): ChosenLabel | null {
  const { chosen, commanderColor } = object;
  // CR 903.4b: the color of a commander, chosen before the game began.
  if (chosen === undefined && commanderColor !== undefined) {
    const name = colorName(commanderColor);
    return { short: name, title: `Color chosen before the game: ${name}`, heading: 'Chosen color' };
  }
  if (chosen === undefined) return null;
  // CR 607.2d (Psychic Paper): the card name and creature type an Equipment chose as it became attached.
  if (chosen.cardName !== undefined && chosen.creatureType !== undefined) {
    const both = `${chosen.cardName}, ${chosen.creatureType}`;
    return { short: both, title: `Chosen name and type: ${both}`, heading: 'Chosen name and type' };
  }
  if (chosen.creatureType !== undefined) {
    return {
      short: chosen.creatureType,
      title: `Chosen type: ${chosen.creatureType}`,
      heading: 'Chosen creature type',
    };
  }
  if (chosen.color !== undefined) {
    const name = colorName(chosen.color);
    return { short: name, title: `Chosen color: ${name}`, heading: 'Chosen color' };
  }
  // CR 105.2, 614.12a (Seal of the Guildpact): "choose two colors".
  if (chosen.colors !== undefined) {
    const name = chosen.colors.map(colorName).join(' and ');
    return { short: name, title: `Chosen colors: ${name}`, heading: 'Chosen colors' };
  }
  // D-376 (CR 205.2a): "choose a card type" (Serra's Emissary).
  if (chosen.cardType !== undefined) {
    return {
      short: chosen.cardType,
      title: `Chosen card type: ${chosen.cardType}`,
      heading: 'Chosen card type',
    };
  }
  // CR 305.6: "choose a basic land type" (Multiversal Passage).
  if (chosen.basicLandType !== undefined) {
    return {
      short: chosen.basicLandType,
      title: `Chosen land type: ${chosen.basicLandType}`,
      heading: 'Chosen basic land type',
    };
  }
  // CR 205.3j: "choose a planeswalker type" (Deification).
  if (chosen.planeswalkerType !== undefined) {
    return {
      short: chosen.planeswalkerType,
      title: `Chosen planeswalker type: ${chosen.planeswalkerType}`,
      heading: 'Chosen planeswalker type',
    };
  }
  // D-151: a name from the list the card gives, as "choose Khans or Dragons" (the noun is the one `purposeNoun` uses).
  if (chosen.option !== undefined) {
    return {
      short: chosen.option,
      title: `Chosen option: ${chosen.option}`,
      heading: 'Chosen option',
    };
  }
  // CR 614.12a, 607.2d (Archangel of Strife): what each player chose, by seat.
  if (chosen.playerOptions !== undefined) {
    const each = Object.entries(chosen.playerOptions)
      .map(([seat, option]) => `player ${Number(seat) + 1}: ${option}`)
      .join(', ');
    return {
      short: each,
      title: `Chosen by each player: ${each}`,
      heading: 'Chosen by each player',
    };
  }
  // CR 614.12a, 607.2d (Sewer Nemesis): "choose a player", a seat (the web numbers the players from 1).
  if (chosen.player !== undefined) {
    const name = `player ${chosen.player + 1}`;
    return { short: name, title: `Chosen player: ${name}`, heading: 'Chosen player' };
  }
  // CR 614.12a, 607.2d (Bitter Feud): "choose two players".
  if (chosen.players !== undefined) {
    const name = `players ${chosen.players[0] + 1} and ${chosen.players[1] + 1}`;
    return { short: name, title: `Chosen players: ${name}`, heading: 'Chosen players' };
  }
  // CR 201.2, 607.2d (Phyrexian Revoker): "choose a nonland card name".
  if (chosen.cardName !== undefined) {
    return {
      short: chosen.cardName,
      title: `Chosen name: ${chosen.cardName}`,
      heading: 'Chosen card name',
    };
  }
  // CR 101.4 (Pramikon, Sky Rampart, Mystic Barrier): "choose left or right", the direction it chose.
  if (chosen.direction !== undefined) {
    const name = chosen.direction === 'left' ? 'Left' : 'Right';
    return { short: name, title: `Chosen direction: ${name}`, heading: 'Chosen direction' };
  }
  // CR 119.4, 614.12: "pay any amount of life" as it entered (Phyrexian Processor), which its ability reads.
  if (chosen.lifePaid !== undefined) {
    return {
      short: `${chosen.lifePaid} life`,
      title: `Life paid as it entered: ${chosen.lifePaid}`,
      heading: 'Life paid as it entered',
    };
  }
  return null;
}
