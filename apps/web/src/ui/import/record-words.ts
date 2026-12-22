/** The words of a deck's record (issue 1222). Pure, so the tests read them without rendering. */
import type { RecordedLoss } from '../../../worker/accounts/deck-game-rules';
import type { CardChange } from '../../records/deck-list';
import { SKIPPED_TURNS, type Tallied } from '../../records/deck-record';

const LOSS_WORDS: Readonly<Record<RecordedLoss, string>> = {
  life: 'Reduced to 0 life',
  emptyLibrary: 'Drew from an empty library',
  poison: '10 or more poison counters',
  commanderDamage: '21 or more damage from one commander',
  concede: 'Conceded',
  effect: 'An effect made you lose',
};

const counted = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;

/** "12 games, 5 wins (42%)": the line in the list of decks. */
export function recordLine({ games, wins }: Tallied): string {
  return `${counted(games, 'game')}, ${counted(wins, 'win')} (${Math.round((wins / games) * 100)}%)`;
}

export function recordRows(record: Tallied): readonly { label: string; text: string }[] {
  const { games, wins, draws, averageTurn, commonLoss } = record;
  return [
    { label: 'Games', text: String(games) },
    { label: 'Wins', text: `${wins} (${Math.round((wins / games) * 100)}%)` },
    ...(draws === 0 ? [] : [{ label: 'Draws', text: String(draws) }]),
    { label: 'Average length', text: counted(averageTurn, 'turn') },
    {
      label: 'Most common way of losing',
      text:
        commonLoss === null
          ? 'No losses yet'
          : `${LOSS_WORDS[commonLoss.reason]} (${commonLoss.times} of ${counted(commonLoss.losses, 'loss', 'losses')})`,
    },
  ];
}

export const changesText = (changes: readonly CardChange[]): string =>
  changes.map(({ name, count }) => (count === 1 ? name : `${count} ${name}`)).join(', ');

export const RECORD_NOTE = `Every game you finish counts, except one you concede in your first ${SKIPPED_TURNS} turns. The turn is the one in which you won or went out.`;
