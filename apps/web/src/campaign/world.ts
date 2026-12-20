/**
 * How the DM's replies change a campaign's state (issue 1175). Plain functions over checked values (`schema.ts`): the DM proposes,
 * this code decides. A reply never moves the enemy more than one step from the plan, a battle waits until it is played, and the
 * lists stay within the sizes the saved state allows.
 */
import {
  type BattleResult,
  type CampaignState,
  LENGTH_PRESETS,
  type PendingBattle,
  type PlanReply,
  SCENE_CAP,
  type SceneRecord,
  type SceneReply,
} from './schema';

const MAX_TALK = 40;
const MAX_CHARACTERS = 40;
const MAX_FACTIONS = 16;
const MAX_FLAGS = 40;

const key = (name: string) => name.trim().toLowerCase();

/** `list` with each of `changes` replacing the entry of the same name, or added at the end; the oldest go first past `max`. */
function upsert<T extends { readonly name: string }>(
  list: readonly T[],
  changes: readonly T[],
  max: number,
): T[] {
  const next = [...list];
  for (const change of changes) {
    const at = next.findIndex((item) => key(item.name) === key(change.name));
    if (at >= 0) next.splice(at, 1);
    next.push(change);
  }
  return next.slice(Math.max(0, next.length - max));
}

function withTalk(state: CampaignState, from: 'player' | 'dm', text: string): CampaignState {
  const talk = [...state.talk, { from, text: text.slice(0, 4000) }];
  return { ...state, talk: talk.slice(Math.max(0, talk.length - MAX_TALK)) };
}

/** The player's words about the plan, kept for the DM's next proposal. */
export function withPlayerTalk(state: CampaignState, text: string): CampaignState {
  return withTalk(state, 'player', text);
}

/** The DM's proposal on the table, and its message in the conversation. */
export function withProposal(state: CampaignState, reply: PlanReply): CampaignState {
  const { message, ...plan } = reply;
  return { ...withTalk(state, 'dm', message), plan };
}

/** The player accepts the plan on the table: the story starts (or the new chapter does). */
export function acceptPlan(state: CampaignState, sceneCount: number): CampaignState {
  if (state.plan === null) throw new Error('there is no plan to accept');
  return { ...state, phase: 'playing', talk: [], chapterStart: sceneCount };
}

/** Scenes the current chapter has left within its plan, and within the campaign's hard cap. */
export function scenesLeft(state: CampaignState, sceneCount: number): number {
  const planned = state.plan?.scenes ?? LENGTH_PRESETS[state.length].scenes;
  const used = sceneCount - state.chapterStart;
  return Math.max(0, Math.min(planned - used, SCENE_CAP - sceneCount));
}

/** The state after a scene, which is scene number `seq`. */
export function applyScene(state: CampaignState, reply: SceneReply, seq: number): CampaignState {
  const removed = new Set(reply.flagsRemoved.map(key));
  const flags = [...state.flags.filter((flag) => !removed.has(key(flag)))];
  for (const flag of reply.flagsAdded) {
    if (!flags.some((f) => key(f) === key(flag))) flags.push(flag);
  }
  const plan =
    state.plan === null || reply.secretNotes === null
      ? state.plan
      : { ...state.plan, secretNotes: reply.secretNotes };
  // A battle and an ending in one reply: the battle comes first, and the story can still end after it.
  return {
    ...state,
    phase: reply.end && reply.battle === null ? 'finished' : state.phase,
    plan,
    characters: upsert(state.characters, reply.characters, MAX_CHARACTERS),
    factions: upsert(state.factions, reply.factions, MAX_FACTIONS),
    flags: flags.slice(Math.max(0, flags.length - MAX_FLAGS)),
    enemyShift: reply.enemyShift,
    pending:
      reply.battle === null
        ? state.pending
        : { spec: reply.battle, scene: seq, deck: null, result: null, losses: 0 },
  };
}

/** The waiting battle with the enemy deck built for it. */
export function withEnemyDeck(
  state: CampaignState,
  deck: { readonly name: string; readonly text: string },
): CampaignState {
  if (state.pending === null) throw new Error('no battle is waiting');
  return { ...state, pending: { ...state.pending, deck: { name: deck.name, text: deck.text } } };
}

/** The waiting battle after a game: its result, and one more loss when a boss beat the player. */
export function withBattleResult(state: CampaignState, result: BattleResult): CampaignState {
  const pending = state.pending;
  if (pending === null) throw new Error('no battle is waiting');
  const lost = result.outcome === 'lose' ? 1 : 0;
  return { ...state, pending: { ...pending, result, losses: pending.losses + lost } };
}

/**
 * A boss beat the player and the player has not chosen yet: fight again, or go on with the defeat. Every other result goes
 * straight to its aftermath, since an ordinary battle is never fought twice.
 */
export function awaitsBossChoice(pending: PendingBattle | null): boolean {
  return pending?.spec.boss === true && pending.result?.outcome === 'lose';
}

/** The journal's record of a scene. */
export function sceneRecordOf(reply: SceneReply, input: string | null): SceneRecord {
  return {
    input,
    narration: reply.narration,
    choices: reply.battle === null && !reply.end ? reply.choices : [],
    battle: reply.battle?.title ?? null,
  };
}

/** The story folded into the summary through scene `through`. */
export function withSummary(state: CampaignState, summary: string, through: number): CampaignState {
  return { ...state, summary: summary.slice(0, 8000), foldedThrough: through };
}

/** A finished campaign opened again for a new chapter: planning, with the story so far kept. */
export function newChapter(state: CampaignState, request: string): CampaignState {
  if (state.phase !== 'finished') throw new Error('only a finished campaign gets a new chapter');
  return {
    ...state,
    phase: 'planning',
    chapter: state.chapter + 1,
    request,
    plan: null,
    talk: [],
    carriedNotes: state.plan?.secretNotes ?? '',
    pending: null,
    enemyShift: 0,
  };
}
