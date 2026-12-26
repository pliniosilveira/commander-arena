/**
 * The pure parts of the "choose a creature type / a color" question (D-100, CR 614.12a): the prompt,
 * the short list of suggestions, the search filter and the highlighted row. The dialog
 * (`OptionDialog.tsx`) only draws what these return, so the rules are unit tested without a DOM.
 */
import type { ChooseOptionDecision, GameView, ObjectView } from '@commander-arena/engine';
import { purposeNoun } from '../../game/chosen';
import { lifePaidPrompt } from './life-paid';
import { namedOptionPrompt } from './option-names';

/** "As SYNTHETIC Rally Banner enters, choose a creature type." */
export function optionPrompt(
  d: Pick<ChooseOptionDecision, 'purpose' | 'sourceName'> &
    Partial<
      Pick<
        ChooseOptionDecision,
        | 'options'
        | 'riotSoFar'
        | 'replacement'
        | 'vote'
        | 'seat'
        | 'meldOrder'
        | 'forCost'
        | 'addsCounters'
        | 'standInFor'
        | 'lifeFor'
      >
    >,
): string {
  // Issue 81 (Dack Fayden): "choose a different opponent" for each permanent put onto the battlefield.
  if (d.purpose === 'assignOpponent') {
    return `Choose a different opponent to gain control of a permanent (${d.sourceName}).`;
  }
  // Reverse the Sands: which of the life totals a player receives (seats are numbered from 1).
  if (d.purpose === 'redistributeLife') {
    const who = d.lifeFor === undefined || d.lifeFor === d.seat ? 'you' : `player ${d.lifeFor + 1}`;
    return `Choose the life total ${who} receive${who === 'you' ? '' : 's'} (${d.sourceName}).`;
  }
  // CR 701.30b: "clash with an opponent".
  if (d.purpose === 'clashOpponent') return `Choose an opponent to clash with (${d.sourceName}).`;
  // CR 101.4, 608.2d (Decoy Gambit): the opponent whose creature a spell would return chooses to have its controller draw a card instead (the dialog names the creature).
  if (d.purpose === 'returnUnlessDraw') {
    return `Choose for ${d.sourceName}: have its controller draw a card, or return your creature to its owner's hand.`;
  }
  // CR 608.2d, 801.5b: "an opponent separates / chooses / copies ...": the controller chooses which opponent.
  if (d.purpose === 'chooseOpponent') return `Choose an opponent (${d.sourceName}).`;
  // CR 800.4g: a player who has left the game had a choice to make; the controller chooses who makes it instead.
  if (d.purpose === 'standIn') {
    const left = d.standInFor === undefined ? 'A player' : `Player ${d.standInFor + 1}`;
    return `${left} left the game before making a choice for ${d.sourceName}. Choose the player who makes it instead.`;
  }
  // CR 701.49b, 309.5a: the room to move a venture marker into; the options are the names of the rooms.
  if (d.purpose === 'dungeonRoom')
    return `Choose the room to move your venture marker into (${d.sourceName}).`;
  // CR 701.49a, 701.49c: the dungeon to put into the command zone; the options are the names of the dungeons.
  if (d.purpose === 'dungeon') return 'Choose the dungeon to venture into.';
  // CR 310.9a: "its controller chooses a player to be its protector".
  if (d.purpose === 'protector') return `Choose a protector for ${d.sourceName}.`;
  // The Black Gate (CR 608.2d): "Choose a player with the most life or tied for most life"; Slithermuse (CR 102.2): "choose an opponent". The options say which players are on offer.
  if (d.purpose === 'playerChoice') return `Choose a player (${d.sourceName}).`;
  // CR 614.12a, 607.2d: "As ~ enters, choose a player" / "choose a nonland card name".
  if (d.purpose === 'player') return `As ${d.sourceName} enters, choose a player.`;
  if (d.purpose === 'cardName') return `As ${d.sourceName} enters, choose a nonland card name.`;
  // CR 201.4 (Predict, Conundrum Sphinx): "choose a card name" as the effect resolves; any card name.
  if (d.purpose === 'resolvingCardName') return `Choose a card name (${d.sourceName}).`;
  // D-151: a choice among names the card gives, or the chapter a Saga with read ahead starts with.
  if (
    (d.purpose === 'option' ||
      d.purpose === 'cardType' ||
      d.purpose === 'effect' ||
      d.purpose === 'villainousChoice' ||
      d.purpose === 'riot' ||
      d.purpose === 'unleash' ||
      d.purpose === 'replacement' ||
      d.purpose === 'meldOrder' ||
      d.purpose === 'mutatePosition' ||
      d.purpose === 'protectionColor' ||
      d.purpose === 'resolvingColor' ||
      d.purpose === 'manaColor' ||
      d.purpose === 'resolvingValue' ||
      d.purpose === 'resolvingCounterKind' ||
      d.purpose === 'resolvingCounterChange' ||
      d.purpose === 'protectionCardType' ||
      d.purpose === 'resolvingCardType' ||
      d.purpose === 'counterPick' ||
      d.purpose === 'drawRevealKind' ||
      d.purpose === 'sector' ||
      d.purpose === 'vote' ||
      d.purpose === 'secretNumber' ||
      d.purpose === 'numberGuess') &&
    d.options !== undefined
  ) {
    return namedOptionPrompt({
      purpose: d.purpose,
      options: d.options,
      sourceName: d.sourceName,
      ...(d.riotSoFar === undefined ? {} : { riotSoFar: d.riotSoFar }),
      ...(d.forCost === undefined ? {} : { forCost: d.forCost }),
      ...(d.addsCounters === undefined ? {} : { addsCounters: d.addsCounters }),
      ...(d.replacement === undefined ? {} : { replacement: d.replacement }),
      ...(d.vote === undefined ? {} : { vote: d.vote }),
      ...(d.meldOrder === undefined ? {} : { meldOrder: d.meldOrder }),
      ...(d.seat === undefined ? {} : { seat: d.seat }),
    });
  }
  // CR 614.12a (Guardian Archon).
  if (d.purpose === 'secretOpponent')
    return `As ${d.sourceName} enters, secretly choose an opponent.`;
  if (d.purpose === 'opponentControl')
    return `${d.sourceName} enters under the control of an opponent of your choice. Choose one.`;
  // CR 903.4b: asked before the opening hands. The colors offered are the ones the deck allows.
  if (d.purpose === 'commanderColor') {
    const some = d.options !== undefined && d.options.length < 5;
    return `Before the game begins, choose the color of your commander ${d.sourceName}. It is that color for the whole game, and the color joins your commander's color identity.${
      some ? ' Your deck allows only the colors shown.' : ''
    }`;
  }
  // CR 119.4, 614.12: "As ~ enters, pay any amount of life."
  if (d.purpose === 'lifePaid') return lifePaidPrompt(d);
  // D-303 (CR 700.3): the pile question has its own dialog and words (`piles-words.ts`); this is the plain fallback of a caller that reads the prompt anyway.
  if (d.purpose === 'pile') return `Pick a pile (${d.sourceName}).`;
  return `As ${d.sourceName} enters, choose a ${purposeNoun(d.purpose)}.`;
}

/** How many suggestions are listed before the full list. */
export const MAX_SUGGESTIONS = 8;

/**
 * The creature types worth offering first: those of the human's own permanents and of the cards in
 * their hand, most common first (ties keep the order they were seen in), then those of their
 * commander not listed yet. Only types the engine offers count (a Forest or an Aura is a subtype
 * too, but not a creature type).
 */
export function suggestedTypes(
  view: GameView,
  options: readonly string[],
  limit = MAX_SUGGESTIONS,
): readonly string[] {
  const offered = new Set(options);
  const me = view.seats[view.viewer];
  const own: readonly ObjectView[] = [
    ...view.battlefield.filter((o) => o.controller === view.viewer),
    ...(me?.hand ?? []),
  ];
  const counts = new Map<string, number>();
  for (const o of own) {
    for (const type of new Set(o.subtypes)) {
      if (offered.has(type)) counts.set(type, (counts.get(type) ?? 0) + 1);
    }
  }
  const common = [...counts.entries()]
    .map(([type, n], seen) => ({ type, n, seen }))
    .sort((a, b) => b.n - a.n || a.seen - b.seen)
    .map((c) => c.type);
  const commanders = [
    ...(me?.command ?? []),
    ...own.filter((o) => o.isCommander),
    ...view.battlefield.filter((o) => o.isCommander && o.owner === view.viewer),
  ].flatMap((o) => o.subtypes);
  const result: string[] = [];
  for (const type of [...common, ...commanders]) {
    if (offered.has(type) && !result.includes(type)) result.push(type);
  }
  return result.slice(0, limit);
}

/**
 * The options that match a search, best matches first: names that start with the text, then names
 * with a word that starts with it, then names that contain it; each group in the order of `options`.
 * Case is ignored, and so is space around the text. An empty search matches everything.
 */
export function filterOptions(options: readonly string[], query: string): readonly string[] {
  const q = query.trim().toLowerCase();
  if (q === '') return options;
  const prefix: string[] = [];
  const word: string[] = [];
  const inside: string[] = [];
  for (const option of options) {
    const lower = option.toLowerCase();
    if (lower.startsWith(q)) prefix.push(option);
    else if (lower.split(' ').some((w) => w.startsWith(q))) word.push(option);
    else if (lower.includes(q)) inside.push(option);
  }
  return [...prefix, ...word, ...inside];
}

export interface PickerRow {
  /** Unique in the list: a suggested type is listed twice, once in each group. */
  readonly key: string;
  readonly value: string;
  readonly group: 'suggested' | 'all';
}

/**
 * The rows of the list in the order the arrow keys walk them: with no search, the suggestions and
 * then every option alphabetically; with a search, only the matches.
 */
export function pickerRows(
  options: readonly string[],
  suggestions: readonly string[],
  query: string,
): readonly PickerRow[] {
  const all = [...options].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
  const row = (group: PickerRow['group'], value: string): PickerRow => ({
    key: `${group}:${value}`,
    value,
    group,
  });
  if (query.trim() !== '') {
    return filterOptions(all, query).map((value) => row('all', value));
  }
  return [...suggestions.map((v) => row('suggested', v)), ...all.map((v) => row('all', v))];
}

/** The highlighted row after an arrow key: it stops at the first and the last row. */
export function moveHighlight(active: number, delta: number, rows: number): number {
  if (rows === 0) return 0;
  return Math.min(rows - 1, Math.max(0, active + delta));
}
