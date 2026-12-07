/**
 * The settings of the Claude opponent (issue 624), kept in this browser's localStorage only: the player's Anthropic
 * API key ("bring your own key"), the model choice and whether the next game is against Claude. The key is sent
 * only to Anthropic's API, from this browser (`client.ts`); it is never part of a game, a replay, a report or the
 * game history. Every storage access is wrapped: a private window or blocked storage simply has no key.
 */
import type { ModelRole } from '@commander-arena/ai';

export const CLAUDE_MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'] as const;
export type ClaudeModel = (typeof CLAUDE_MODELS)[number];

/** The tiers (the default): Haiku checks soft triggers, Sonnet plans, Opus takes the escalated plans. */
export const TIERS: Readonly<Record<ModelRole, ClaudeModel>> = {
  checker: 'claude-haiku-5-5',
  planner: 'claude-sonnet-5-5',
  escalation: 'claude-opus-5-5',
};

export const MODEL_NAMES: Readonly<Record<ClaudeModel, string>> = {
  'claude-haiku-5-5': 'Claude Haiku 5.5 (fast, cheap)',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-opus-5-5': 'Claude Opus 5.5 (strongest)',
};

/** `tiers`: the three models above. `single`: one model for every call. */
export type ModelMode =
  | { readonly kind: 'tiers' }
  | { readonly kind: 'single'; readonly model: ClaudeModel };

export const DEFAULT_MODE: ModelMode = { kind: 'tiers' };

/** The model a call of `role` goes to. */
export function modelFor(mode: ModelMode, role: ModelRole): ClaudeModel {
  return mode.kind === 'single' ? mode.model : TIERS[role];
}

const KEY = 'commander-arena.claude.key';
const MODE = 'commander-arena.claude.mode';
const OPPONENT = 'commander-arena.claude.opponent';

/** The storage the settings use: the page's localStorage, or a test's own. */
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function storage(): SettingsStorage | null {
  try {
    // `globalThis`, not `window`: the client is also loaded by a Node tool (tools/ai/plan-compare.ts), which has neither.
    return (globalThis as { localStorage?: SettingsStorage }).localStorage ?? null;
  } catch {
    return null;
  }
}

function read(key: string, from: SettingsStorage | null): string | null {
  try {
    return from?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string | null, to: SettingsStorage | null): void {
  try {
    if (value === null) to?.removeItem(key);
    else to?.setItem(key, value);
  } catch {
    // Blocked storage: the setting holds for this visit only, or not at all for the key.
  }
}

/** The stored API key, or null. A blank value counts as none. */
export function readKey(from: SettingsStorage | null = storage()): string | null {
  const key = read(KEY, from)?.trim() ?? '';
  return key === '' ? null : key;
}

export function storeKey(key: string, to: SettingsStorage | null = storage()): void {
  write(KEY, key.trim() === '' ? null : key.trim(), to);
}

/** "Forget key": removes the key from this browser. */
export function forgetKey(to: SettingsStorage | null = storage()): void {
  write(KEY, null, to);
  write(OPPONENT, null, to);
}

export function readMode(from: SettingsStorage | null = storage()): ModelMode {
  const value = read(MODE, from);
  if (value === null || value === 'tiers') return DEFAULT_MODE;
  const model = CLAUDE_MODELS.find((m) => m === value);
  return model === undefined ? DEFAULT_MODE : { kind: 'single', model };
}

export function storeMode(mode: ModelMode, to: SettingsStorage | null = storage()): void {
  write(MODE, mode.kind === 'tiers' ? 'tiers' : mode.model, to);
}

/** Whether the next game is against Claude (only with a key). */
export function readOpponent(from: SettingsStorage | null = storage()): boolean {
  return read(OPPONENT, from) === '1' && readKey(from) !== null;
}

export function storeOpponent(on: boolean, to: SettingsStorage | null = storage()): void {
  write(OPPONENT, on ? '1' : null, to);
}

/** The key as the settings show it once saved: its start and end only. */
export function maskedKey(key: string): string {
  return key.length <= 12 ? '••••' : `${key.slice(0, 7)}…${key.slice(-4)}`;
}

/** The prefix of an Anthropic API key. */
export const KEY_PREFIX = 'sk-ant-';

/**
 * What is wrong with a pasted key at a glance, or null: it must start with `sk-ant-` and hold no spaces. Only a
 * format check: the first call to the API is the real one (a refused key shows "Offline AI · API error").
 */
export function keyProblem(text: string): string | null {
  const key = text.trim();
  if (key === '') return 'Paste your API key.';
  if (/\s/.test(key)) return 'An API key has no spaces: check that you copied it whole.';
  if (!key.startsWith(KEY_PREFIX)) return `An Anthropic API key starts with ${KEY_PREFIX}.`;
  return null;
}
