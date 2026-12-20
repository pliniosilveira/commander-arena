/**
 * The campaign records and their limits (issue 1175), shared by the Worker (`routes.ts`, `store.ts`) and the page
 * (`src/campaign/api.ts`). Plain checks with no dependency, like `accounts/deck-rules.ts`.
 *
 * `state` and a scene's `text` are gzipped JSON in base64url, packed by the page (`src/campaign/codec.ts`). The Worker checks
 * only that they are such a string and within size: what is inside is the page's business.
 */

export const CAMPAIGN_LIMITS = {
  /** Campaigns per account, active and finished together. */
  perUser: 3,
  /** Scenes per campaign, across all its chapters. */
  scenes: 500,
  titleChars: 120,
  deckChars: 32_768,
  stateChars: 262_144,
  /** About 8 KB of raw text, packed. */
  sceneChars: 16_384,
  /** A request body: the largest save with room to spare. */
  bodyBytes: 320 * 1024,
  /** Scenes sent with an opened campaign. */
  recentScenes: 5,
  /** Scenes in one page of the journal. */
  journalPage: 50,
} as const;

export type CampaignStatus = 'active' | 'finished';

/** A campaign in the list: no deck, no state. */
export interface CampaignSummary {
  readonly id: string;
  readonly title: string;
  readonly status: CampaignStatus;
  readonly version: number;
  readonly sceneCount: number;
  readonly costCents: number;
  /** Milliseconds since the epoch. */
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface CampaignRecord extends CampaignSummary {
  /** The campaign's own copy of the deck, as decklist text. */
  readonly deck: string;
  /** The packed state. */
  readonly state: string;
}

export interface SceneRecord {
  readonly seq: number;
  /** The packed scene. */
  readonly text: string;
  readonly createdAt: number;
}

export interface CampaignCreate {
  readonly title: string;
  readonly deck: string;
  readonly state: string;
  readonly costCents: number;
}

/** One save: the whole row, and at most one new scene, written together. */
export interface CampaignSave extends CampaignCreate {
  /** The version the page started from: a save is refused when the row has moved on. */
  readonly baseVersion: number;
  readonly status: CampaignStatus;
  readonly scene?: string;
}

const PACKED = /^[A-Za-z0-9_-]+$/;

function text(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.length <= max ? value : null;
}

function packed(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.length >= 1 && value.length <= max && PACKED.test(value)
    ? value
    : null;
}

function count(value: unknown, min: number): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min ? value : null;
}

/** The body of a new campaign, or what is wrong with it. */
export function readCreate(value: unknown): CampaignCreate | string {
  if (typeof value !== 'object' || value === null) return 'expected an object';
  const v = value as Record<string, unknown>;
  const title = text(v.title, CAMPAIGN_LIMITS.titleChars)?.trim();
  if (title === undefined || title === '')
    return `title: 1 to ${CAMPAIGN_LIMITS.titleChars} characters`;
  const deck = text(v.deck, CAMPAIGN_LIMITS.deckChars);
  if (deck === null) return `deck: at most ${CAMPAIGN_LIMITS.deckChars} characters`;
  const state = packed(v.state, CAMPAIGN_LIMITS.stateChars);
  if (state === null)
    return `state: packed text of at most ${CAMPAIGN_LIMITS.stateChars} characters`;
  const costCents = count(v.costCents, 0);
  if (costCents === null) return 'costCents: a whole number, 0 or more';
  return { title, deck, state, costCents };
}

/** The body of a save, or what is wrong with it. */
export function readSave(value: unknown): CampaignSave | string {
  const base = readCreate(value);
  if (typeof base === 'string') return base;
  const v = value as Record<string, unknown>;
  const baseVersion = count(v.baseVersion, 1);
  if (baseVersion === null) return 'baseVersion: a whole number, 1 or more';
  if (v.status !== 'active' && v.status !== 'finished') return 'status: active or finished';
  if (v.scene === undefined) return { ...base, baseVersion, status: v.status };
  const scene = packed(v.scene, CAMPAIGN_LIMITS.sceneChars);
  if (scene === null)
    return `scene: packed text of at most ${CAMPAIGN_LIMITS.sceneChars} characters`;
  return { ...base, baseVersion, status: v.status, scene };
}

/** A campaign id: 12 random bytes in base64url, like a table id. */
export function isCampaignId(value: string): boolean {
  return /^[A-Za-z0-9_-]{16}$/.test(value);
}
