/** The IndexedDB behind `DeckRecords`: a database of its own, so neither it nor the import feature's has to change the other's version. */
import { AppDatabase, createIdbKv, defaultFactory } from '../import/idb';
import type { DeckList } from './deck-record';
import { DeckRecords, type KeptGame } from './record-store';

const DATABASE = {
  name: 'commander-arena-records',
  version: 1,
  stores: ['games', 'lists', 'state'],
};

/** Fails soft like every store of the page: without IndexedDB the record lasts for this visit. */
export function createDeckRecords(factory: IDBFactory | null = defaultFactory()): DeckRecords {
  const database = new AppDatabase(factory, DATABASE);
  return new DeckRecords({
    games: createIdbKv<KeptGame>(database, 'games'),
    lists: createIdbKv<DeckList>(database, 'lists'),
    state: createIdbKv<number>(database, 'state'),
  });
}
