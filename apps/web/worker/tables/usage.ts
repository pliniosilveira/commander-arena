/**
 * The daily caps of a signed-in host (SPEC 4.5): tables created and TURN relay credentials issued, per account and per UTC day, in
 * the accounts' database (`migrations/0003_table_usage.sql`). Deleting the account deletes its counts (`store.ts`).
 */
import type { D1Database } from '../accounts/store';

export type UsageKind = 'table' | 'turn';

/** Tables one account may create in a day. */
export const MAX_TABLES_PER_DAY = 40;
/** TURN credentials the tables of one account may be given in a day. */
export const MAX_TURN_PER_DAY = 200;

export const DAY_MS = 24 * 60 * 60 * 1000;

export interface UsageDb {
  /** Counts one more of `kind` for the user today and answers true, or answers false (and counts nothing) when `cap` is reached. */
  take(userId: string, kind: UsageKind, day: number, cap: number): Promise<boolean>;
}

export class D1UsageDb implements UsageDb {
  constructor(private readonly db: D1Database) {}

  async take(userId: string, kind: UsageKind, day: number, cap: number): Promise<boolean> {
    // One statement, so two requests at once cannot both pass the cap: the update does nothing when the cap is reached, and then
    // returns no row.
    const row = await this.db
      .prepare(
        `INSERT INTO usage (user_id, kind, day, count) VALUES (?, ?, ?, 1)
         ON CONFLICT (user_id, kind, day) DO UPDATE SET count = count + 1 WHERE count < ?
         RETURNING count`,
      )
      .bind(userId, kind, day, cap)
      .first<{ count: number }>();
    return row !== null;
  }
}

/** The usage counts in memory, for the tests. */
export class MemoryUsageDb implements UsageDb {
  readonly counts = new Map<string, number>();

  async take(userId: string, kind: UsageKind, day: number, cap: number): Promise<boolean> {
    const key = `${userId}/${kind}/${day}`;
    const count = this.counts.get(key) ?? 0;
    if (count >= cap) return false;
    this.counts.set(key, count + 1);
    return true;
  }
}
