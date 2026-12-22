/** The record of every deck that has one, by deck id, read again when a game or the account sync adds to it. */
import { useEffect, useState } from 'react';
import type { DeckRecord } from '../../records/deck-record';
import { useImportEnv } from './import-context';

const NONE: ReadonlyMap<string, DeckRecord> = new Map();

export function useDeckRecords(): ReadonlyMap<string, DeckRecord> {
  const { records } = useImportEnv();
  const [all, setAll] = useState(NONE);
  useEffect(() => {
    if (records === undefined) return;
    let live = true;
    const read = () =>
      void records.all().then(
        (next) => live && setAll(next),
        () => undefined,
      );
    read();
    const stop = records.subscribe(read);
    return () => {
      live = false;
      stop();
    };
  }, [records]);
  return all;
}
