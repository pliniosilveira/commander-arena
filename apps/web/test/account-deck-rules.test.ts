// The deck merge rule shared by the Worker and the page (worker/accounts/deck-rules.ts): newest wins per deck, deletions kept as
// tombstones, ties settled the same way on every device. SYNTHETIC decks.
import { describe, expect, test } from 'vitest';
import {
  DECK_LIMITS,
  isNewer,
  planSync,
  readSyncDeck,
  type SyncDeck,
} from '../worker/accounts/deck-rules';

const T0 = Date.UTC(2026, 11, 1);

const live = (id: string, updatedAt: number, name = `Deck ${id}`): SyncDeck => ({
  id,
  name,
  text: '1 Synthetic Card',
  updatedAt,
  deleted: false,
});
const gone = (id: string, updatedAt: number): SyncDeck => ({
  id,
  name: '',
  text: '',
  updatedAt,
  deleted: true,
});

describe('isNewer', () => {
  test('the later stamp wins, whatever it is', () => {
    expect(isNewer(live('a', T0 + 1), live('a', T0))).toBe(true);
    expect(isNewer(live('a', T0), live('a', T0 + 1))).toBe(false);
    expect(isNewer(gone('a', T0 + 1), live('a', T0))).toBe(true);
    expect(isNewer(live('a', T0 + 1), gone('a', T0))).toBe(true);
  });

  test('on a tie the deletion wins, then the larger content; equal versions do not replace each other', () => {
    expect(isNewer(gone('a', T0), live('a', T0))).toBe(true);
    expect(isNewer(live('a', T0), gone('a', T0))).toBe(false);
    const x = live('a', T0, 'Xavier');
    const y = live('a', T0, 'Yara');
    // Exactly one of the two wins, so two devices settle on the same version.
    expect(isNewer(y, x)).toBe(true);
    expect(isNewer(x, y)).toBe(false);
    expect(isNewer(x, { ...x })).toBe(false);
  });
});

describe('planSync', () => {
  test('each side gets what it lacks or has older', () => {
    const local = [live('mine', T0), live('both', T0 + 5), live('stale', T0)];
    const remote = [live('theirs', T0), live('both', T0), live('stale', T0 + 9)];
    const plan = planSync(local, remote);
    expect(plan.upload.map((d) => d.id).sort()).toEqual(['both', 'mine']);
    expect(plan.apply.map((d) => d.id).sort()).toEqual(['stale', 'theirs']);
  });

  test('a newer deletion is uploaded; an older deletion loses to a later save', () => {
    const plan = planSync(
      [gone('deleted-here', T0 + 5), live('saved-again', T0 + 9)],
      [live('deleted-here', T0), gone('saved-again', T0 + 1), gone('deleted-there', T0)],
    );
    expect(plan.upload).toEqual([gone('deleted-here', T0 + 5), live('saved-again', T0 + 9)]);
    // A tombstone of a deck this device never had changes nothing here.
    expect(plan.apply).toEqual([]);
  });

  test('a local tombstone of a deck the server never had is not uploaded', () => {
    expect(planSync([gone('a', T0)], []).upload).toEqual([]);
  });

  test('two copies of one id on a side count as the newer one', () => {
    const plan = planSync([live('a', T0), gone('a', T0 + 1)], [live('a', T0)]);
    expect(plan.upload).toEqual([gone('a', T0 + 1)]);
  });

  test('after both sides apply the plan, they hold the same records', () => {
    const local = [live('a', T0 + 2), gone('b', T0 + 3), live('c', T0)];
    const remote = [live('a', T0), live('b', T0), live('c', T0 + 1, 'renamed'), live('d', T0)];
    const plan = planSync(local, remote);
    const merge = (base: SyncDeck[], changes: readonly SyncDeck[]) => {
      const map = new Map(base.map((d) => [d.id, d]));
      for (const d of changes) map.set(d.id, d);
      return [...map.values()].sort((x, y) => (x.id < y.id ? -1 : 1));
    };
    expect(merge(local, plan.apply)).toEqual(merge(remote, plan.upload));
  });
});

describe('readSyncDeck', () => {
  test('keeps a valid deck and drops unknown fields', () => {
    expect(readSyncDeck({ ...live('deck-a', T0), extra: 1 }, T0)).toEqual(live('deck-a', T0));
  });

  test('takes a list exactly at the size limit and refuses one character more', () => {
    const at = { ...live('deck-a', T0), text: 'x'.repeat(DECK_LIMITS.text) };
    expect(readSyncDeck(at, T0)).toEqual(at);
    expect(readSyncDeck({ ...at, text: `${at.text}x` }, T0)).toHaveProperty('refused');
  });

  test('a stamp up to a day ahead of the server is taken (device clocks drift); more is refused', () => {
    const day = 24 * 60 * 60 * 1000;
    expect(readSyncDeck(live('deck-a', T0 + day), T0)).not.toHaveProperty('refused');
    expect(readSyncDeck(live('deck-a', T0 + day + 1), T0)).toHaveProperty('refused');
  });

  test.each([null, 'deck', { id: 'deck-a' }, { ...live('deck-a', T0), deleted: 'no' }])(
    'refuses %j',
    (value) => {
      expect(readSyncDeck(value, T0)).toHaveProperty('refused');
    },
  );
});
