/**
 * The campaigns in the accounts' database (issue 1175, `migrations/0004_campaigns.sql`). Every rule that two requests at once
 * could break is kept by the database in one statement or one batch (a D1 batch is one transaction):
 *
 * - **At most 3 campaigns:** the insert counts the user's campaigns in the same statement.
 * - **One write per scene:** the scene's insert and the row's update are one batch, and both do nothing unless the row still has
 *   the version the save started from. The page never overwrites a newer save; it reloads instead.
 * - **At most 500 scenes:** both statements also check the count.
 *
 * Deleting a campaign deletes its scenes in the same batch; deleting the account deletes both (`accounts/store.ts`).
 */
import type { D1Database } from '../accounts/store';
import {
  CAMPAIGN_LIMITS,
  type CampaignCreate,
  type CampaignRecord,
  type CampaignSave,
  type CampaignStatus,
  type CampaignSummary,
  type SceneRecord,
} from './rules';

export type SaveOutcome =
  | { readonly kind: 'saved'; readonly version: number; readonly sceneCount: number }
  /** Another tab or device saved first: the page reloads. */
  | { readonly kind: 'conflict'; readonly version: number }
  | { readonly kind: 'scene cap' }
  | { readonly kind: 'not found' };

export interface CampaignDb {
  list(userId: string): Promise<CampaignSummary[]>;
  /** The new campaign, or null when the user already has the most campaigns. */
  create(
    userId: string,
    campaignId: string,
    input: CampaignCreate,
    now: number,
    writeId: string,
  ): Promise<CampaignSummary | null>;
  /** The campaign with its last scenes, oldest first, or null. */
  get(
    userId: string,
    campaignId: string,
  ): Promise<{ campaign: CampaignRecord; scenes: SceneRecord[] } | null>;
  /** A page of the journal: up to `limit` scenes before `before`, oldest first. */
  scenes(userId: string, campaignId: string, before: number, limit: number): Promise<SceneRecord[]>;
  save(
    userId: string,
    campaignId: string,
    input: CampaignSave,
    now: number,
    writeId: string,
  ): Promise<SaveOutcome>;
  /** False when there was no such campaign. */
  remove(userId: string, campaignId: string): Promise<boolean>;
}

interface Row {
  readonly campaign_id: string;
  readonly title: string;
  readonly status: CampaignStatus;
  readonly version: number;
  readonly scene_count: number;
  readonly cost_cents: number;
  readonly created_at: number;
  readonly updated_at: number;
}

interface FullRow extends Row {
  readonly deck: string;
  readonly state: string;
}

interface SceneRow {
  readonly seq: number;
  readonly text: string;
  readonly created_at: number;
}

const SUMMARY_COLUMNS =
  'campaign_id, title, status, version, scene_count, cost_cents, created_at, updated_at';

function summaryOf(row: Row): CampaignSummary {
  return {
    id: row.campaign_id,
    title: row.title,
    status: row.status,
    version: row.version,
    sceneCount: row.scene_count,
    costCents: row.cost_cents,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sceneOf(row: SceneRow): SceneRecord {
  return { seq: row.seq, text: row.text, createdAt: row.created_at };
}

export class D1CampaignDb implements CampaignDb {
  constructor(private readonly db: D1Database) {}

  async list(userId: string): Promise<CampaignSummary[]> {
    const { results } = await this.db
      .prepare(
        `SELECT ${SUMMARY_COLUMNS} FROM campaigns WHERE user_id = ? ORDER BY updated_at DESC, campaign_id`,
      )
      .bind(userId)
      .all<Row>();
    return results.map(summaryOf);
  }

  async create(
    userId: string,
    campaignId: string,
    input: CampaignCreate,
    now: number,
    writeId: string,
  ): Promise<CampaignSummary | null> {
    const row = await this.db
      .prepare(
        `INSERT INTO campaigns
           (user_id, campaign_id, title, status, deck, state, version, scene_count, cost_cents, write_id, created_at, updated_at)
         SELECT ?, ?, ?, 'active', ?, ?, 1, 0, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM campaigns WHERE user_id = ?) < ?
         RETURNING ${SUMMARY_COLUMNS}`,
      )
      .bind(
        userId,
        campaignId,
        input.title,
        input.deck,
        input.state,
        input.costCents,
        writeId,
        now,
        now,
        userId,
        CAMPAIGN_LIMITS.perUser,
      )
      .first<Row>();
    return row === null ? null : summaryOf(row);
  }

  async get(
    userId: string,
    campaignId: string,
  ): Promise<{ campaign: CampaignRecord; scenes: SceneRecord[] } | null> {
    const row = await this.db
      .prepare(
        `SELECT ${SUMMARY_COLUMNS}, deck, state FROM campaigns WHERE user_id = ? AND campaign_id = ?`,
      )
      .bind(userId, campaignId)
      .first<FullRow>();
    if (row === null) return null;
    const scenes = await this.scenes(
      userId,
      campaignId,
      row.scene_count + 1,
      CAMPAIGN_LIMITS.recentScenes,
    );
    return { campaign: { ...summaryOf(row), deck: row.deck, state: row.state }, scenes };
  }

  async scenes(
    userId: string,
    campaignId: string,
    before: number,
    limit: number,
  ): Promise<SceneRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT seq, text, created_at FROM campaign_scenes
         WHERE user_id = ? AND campaign_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?`,
      )
      .bind(userId, campaignId, before, limit)
      .all<SceneRow>();
    return results.map(sceneOf).reverse();
  }

  async save(
    userId: string,
    campaignId: string,
    input: CampaignSave,
    now: number,
    writeId: string,
  ): Promise<SaveOutcome> {
    const added = input.scene === undefined ? 0 : 1;
    const statements = [];
    if (input.scene !== undefined) {
      statements.push(
        this.db
          .prepare(
            `INSERT INTO campaign_scenes (user_id, campaign_id, seq, text, created_at)
             SELECT user_id, campaign_id, scene_count + 1, ?, ? FROM campaigns
             WHERE user_id = ? AND campaign_id = ? AND version = ? AND scene_count < ?`,
          )
          .bind(input.scene, now, userId, campaignId, input.baseVersion, CAMPAIGN_LIMITS.scenes),
      );
    }
    statements.push(
      this.db
        .prepare(
          `UPDATE campaigns SET title = ?, status = ?, deck = ?, state = ?, cost_cents = ?, updated_at = ?,
             version = version + 1, scene_count = scene_count + ?, write_id = ?
           WHERE user_id = ? AND campaign_id = ? AND version = ? AND scene_count + ? <= ?`,
        )
        .bind(
          input.title,
          input.status,
          input.deck,
          input.state,
          input.costCents,
          now,
          added,
          writeId,
          userId,
          campaignId,
          input.baseVersion,
          added,
          CAMPAIGN_LIMITS.scenes,
        ),
    );
    await this.db.batch(statements);
    // The batch tells nothing portable about which rows it changed, so read the row back: our write id means our save won.
    const after = await this.db
      .prepare(
        'SELECT version, scene_count, write_id FROM campaigns WHERE user_id = ? AND campaign_id = ?',
      )
      .bind(userId, campaignId)
      .first<{ version: number; scene_count: number; write_id: string }>();
    if (after === null) return { kind: 'not found' };
    if (after.write_id === writeId) {
      return { kind: 'saved', version: after.version, sceneCount: after.scene_count };
    }
    if (after.version !== input.baseVersion) return { kind: 'conflict', version: after.version };
    return { kind: 'scene cap' };
  }

  async remove(userId: string, campaignId: string): Promise<boolean> {
    const found = await this.db
      .prepare('SELECT 1 AS found FROM campaigns WHERE user_id = ? AND campaign_id = ?')
      .bind(userId, campaignId)
      .first();
    if (found === null) return false;
    // The scenes first, in the same transaction: not left to the foreign key's cascade alone.
    await this.db.batch([
      this.db
        .prepare('DELETE FROM campaign_scenes WHERE user_id = ? AND campaign_id = ?')
        .bind(userId, campaignId),
      this.db
        .prepare('DELETE FROM campaigns WHERE user_id = ? AND campaign_id = ?')
        .bind(userId, campaignId),
    ]);
    return true;
  }
}
