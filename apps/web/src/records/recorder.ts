/** Records a game when it ends for the player (issue 1222): called by the page's store with the game's options and its snapshot. */
import type { NewGameOptions, Snapshot } from '../game/protocol';
import { outcomeFor, ownResult } from '../ui/screens/game-over-model';
import { hashText } from './deck-list';
import { gameOf, ownDeckOf } from './deck-record';
import type { DeckRecords } from './record-store';

const randomId = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

export class GameRecorder {
  /** The id of each game this page started, so that a last move taken back and played again is still one game. */
  private readonly ids = new WeakMap<NewGameOptions, string>();

  constructor(
    private readonly records: DeckRecords,
    private readonly isPrecon: (id: string) => boolean,
    private readonly now: () => number,
  ) {}

  async ended(options: NewGameOptions, snapshot: Snapshot): Promise<void> {
    const deck = ownDeckOf(options, this.isPrecon);
    if (deck === null) return;
    const kept = gameOf(snapshot, deck, this.idOf(options, snapshot), this.now());
    if (kept !== null) await this.records.add(kept);
  }

  /**
   * A table's game can be shown again, already over, to a page that was reloaded: its id is made from the game, so it is not
   * counted twice. Any other game gets a random one.
   */
  private idOf(options: NewGameOptions, { view, recap, playOn }: Snapshot): string {
    if (options.seatLabels !== undefined) {
      const { viewer, result } = view;
      // Only what no longer changes once the game is over for this player, though the others may play on.
      const won = result !== null && outcomeFor(ownResult(result, viewer, playOn), viewer);
      const out = recap?.markers.find((m) => m.kind === 'out' && m.seat === viewer);
      const told = [options.seatLabels, viewer, won, out, recap?.deck];
      return `table-${hashText(JSON.stringify(told))}`;
    }
    const id = this.ids.get(options) ?? randomId();
    this.ids.set(options, id);
    return id;
  }
}
