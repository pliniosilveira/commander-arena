/**
 * How the DM's replies change a campaign's state (issue 1175). Plain functions over checked values (`schema.ts`): the DM proposes,
 * this code decides. A reply never moves the enemy more than one step from the plan, a battle waits until it is played, and the
 * lists stay within the sizes the saved state allows.
 */
import type { CardVerdict } from './cards';
import { mainCardsOf, sameCard, swapCard } from './deck';
import { namesCard } from './mentions';
import {
  type BattleResult,
  type CampaignState,
  CODEX_CAP,
  type CodexEntry,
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

type Attitude = CampaignState['factions'][number]['attitude'];
type Seen = CampaignState['factions'][number]['seen'];

/** `changes` marked as seen by the player in scene `seq`, each with the attitude it had before, when the player knew one. */
function markSeen<T extends { readonly name: string; readonly attitude: Attitude }>(
  known: readonly { readonly name: string; readonly attitude: Attitude; readonly seen: Seen }[],
  changes: readonly T[],
  seq: number,
): (T & { seen: Seen })[] {
  return changes.map((change) => {
    const before = known.find((k) => key(k.name) === key(change.name));
    const from = before === undefined || before.seen === null ? null : before.attitude;
    return { ...change, seen: { scene: seq, from } };
  });
}

/** The codex with the cards scene `seq` named: each card once, from the first scene that named it. */
export function withMentions(
  codex: readonly CodexEntry[],
  mentions: SceneRecord['mentions'],
  seq: number,
): CodexEntry[] {
  const next = [...codex];
  for (const mention of mentions ?? []) {
    if (!namesCard(mention) || next.some((e) => sameCard(e.card, mention.card))) continue;
    next.push({ card: mention.card, phrase: mention.phrase, scene: seq });
  }
  return next.slice(Math.max(0, next.length - CODEX_CAP));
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
    characters: upsert(
      state.characters,
      markSeen(state.characters, reply.characters, seq),
      MAX_CHARACTERS,
    ),
    factions: upsert(state.factions, markSeen(state.factions, reply.factions, seq), MAX_FACTIONS),
    codex: state.codex === null ? null : withMentions(state.codex, mentionsOf(reply), seq),
    flags: flags.slice(Math.max(0, flags.length - MAX_FLAGS)),
    enemyShift: reply.enemyShift,
    battleScenes:
      reply.battle === null || state.battleScenes === null
        ? state.battleScenes
        : [...state.battleScenes, seq],
    pending:
      reply.battle === null
        ? state.pending
        : { spec: reply.battle, scene: seq, deck: null, result: null, losses: 0, fighting: null },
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
  return {
    ...state,
    pending: { ...pending, result, losses: pending.losses + lost, fighting: null },
  };
}

/** The waiting battle as its game starts: marked, so a game left without a result (a reload) still counts. */
export function withBattleStarted(state: CampaignState, claude: boolean): CampaignState {
  if (state.pending === null) throw new Error('no battle is waiting');
  return { ...state, pending: { ...state.pending, fighting: { claude } } };
}

export const UNFINISHED_BATTLE =
  'The game did not finish: the page was closed or reloaded during it.';

/**
 * The result of a battle whose game started and never reported back: a loss, as leaving the game is. Without it, reloading the
 * page would let the player fight an ordinary battle again.
 */
export function unfinishedResult(pending: PendingBattle): BattleResult | null {
  if (pending.fighting === null) return null;
  return {
    outcome: 'lose',
    reason: UNFINISHED_BATTLE,
    turn: null,
    playerLife: null,
    enemyLife: null,
    claude: pending.fighting.claude,
    moments: [],
  };
}

/**
 * A boss beat the player and the player has not chosen yet: fight again, or go on with the defeat. Every other result goes
 * straight to its aftermath, since an ordinary battle is never fought twice.
 */
export function awaitsBossChoice(pending: PendingBattle | null): boolean {
  return pending?.spec.boss === true && pending.result?.outcome === 'lose';
}

/** The reply's mentions whose words really stand in the narration: only those can be highlighted. */
function mentionsOf(reply: SceneReply): SceneReply['mentions'] {
  return reply.mentions.filter((m) => reply.narration.includes(m.phrase));
}

/** The journal's record of a scene. */
export function sceneRecordOf(reply: SceneReply, input: string | null): SceneRecord {
  return {
    input,
    narration: reply.narration,
    choices: reply.battle === null && !reply.end ? reply.choices : [],
    battle: reply.battle?.title ?? null,
    mentions: mentionsOf(reply),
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
    battleScenes: [],
    enemyShift: 0,
  };
}

/** The scene record's account of the cards a scene gave. */
export type CardRecord = NonNullable<SceneRecord['cards']>[number];

const without = (list: readonly string[], name: string): string[] => {
  const at = list.findIndex((n) => sameCard(name, n));
  return at < 0 ? [...list] : [...list.slice(0, at), ...list.slice(at + 1)];
};

/**
 * The cards of a scene: released quests first (a card the player placed offers its replaced card back), then each card the check
 * passed, a found card to the inventory and a quest card to the quests (one quest at a time). The refused ones become notes for
 * the DM's next scene, which replace the notes this scene was told.
 */
export function applyCards(
  state: CampaignState,
  reply: Pick<SceneReply, 'cards' | 'questsReleased'>,
  verdicts: readonly CardVerdict[],
): { state: CampaignState; record: CardRecord[] } {
  let quests = [...state.quests];
  const offers = [...state.offers];
  for (const name of reply.questsReleased) {
    const quest = quests.find((q) => sameCard(name, q.card));
    if (quest === undefined) continue;
    quests = quests.filter((q) => q !== quest);
    if (quest.replaced !== null) offers.push({ card: quest.card, replaced: quest.replaced });
  }
  let inventory = [...state.inventory];
  const notes: string[] = [];
  const record: CardRecord[] = [];
  for (const [index, event] of reply.cards.entries()) {
    const verdict = verdicts[index];
    let refused: string | null =
      verdict === undefined ? 'it could not be checked' : verdict.ok ? null : verdict.reason;
    if (refused === null && event.kind === 'quest' && quests.length > 0) {
      refused = 'the player already has a quest card, and there is one quest at a time';
    }
    const name = verdict?.ok === true ? verdict.name : event.name;
    record.push({ name, kind: event.kind, refused });
    if (refused !== null) {
      notes.push(`${event.name} (${event.kind}): ${refused}.`);
    } else if (event.kind === 'found') {
      inventory.push(name);
    } else {
      quests.push({ card: name, reason: event.reason, replaced: null });
    }
  }
  inventory = inventory.slice(Math.max(0, inventory.length - 100));
  return {
    state: { ...state, inventory, quests, offers: offers.slice(-8), cardNotes: notes },
    record,
  };
}

/** Quest cards not yet in the deck: no battle starts until they are. */
export function questsToPlace(state: CampaignState): CampaignState['quests'] {
  return state.quests.filter((q) => q.replaced === null);
}

/** Can `name` leave the deck? Not a commander's slot, and not a quest card still on its quest. */
export function isLocked(state: CampaignState, name: string): boolean {
  return state.quests.some((q) => q.replaced !== null && sameCard(name, q.card));
}

export type DeckChange =
  | { readonly ok: true; readonly state: CampaignState; readonly deck: string }
  | { readonly ok: false; readonly problem: string };

/** `card` (from the inventory, or a quest card to place) goes into the deck in place of `cut`, which goes to the inventory. */
export function swapIn(state: CampaignState, deck: string, card: string, cut: string): DeckChange {
  const quest = state.quests.find((q) => q.replaced === null && sameCard(card, q.card));
  const fromInventory = state.inventory.some((n) => sameCard(card, n));
  if (quest === undefined && !fromInventory) {
    return { ok: false, problem: `${card} is not in your inventory.` };
  }
  if (!mainCardsOf(deck).some((e) => sameCard(cut, e.name))) {
    return { ok: false, problem: `${cut} is not one of the 99 cards of your deck.` };
  }
  if (isLocked(state, cut)) {
    return { ok: false, problem: `${cut} is on a quest and stays in your deck until it ends.` };
  }
  const next = swapCard(deck, cut, quest?.card ?? card);
  if (next === null) return { ok: false, problem: `${cut} could not be taken out.` };
  const inventory = [
    ...(quest === undefined ? without(state.inventory, card) : state.inventory),
    cut,
  ];
  const quests = state.quests.map((q) => (q === quest ? { ...q, replaced: cut } : q));
  return { ok: true, state: { ...state, inventory, quests }, deck: next };
}

/** A released quest card leaves the deck for the inventory, and the card it replaced comes back. */
export function putBack(state: CampaignState, deck: string, offer: number): DeckChange {
  const found = state.offers[offer];
  if (found === undefined) return { ok: false, problem: 'There is nothing to put back.' };
  const offers = state.offers.filter((_, i) => i !== offer);
  if (!state.inventory.some((n) => sameCard(found.replaced, n))) {
    // The replaced card was swapped back in some other way already: nothing to do but drop the offer.
    return { ok: true, state: { ...state, offers }, deck };
  }
  const next = swapCard(deck, found.card, found.replaced);
  if (next === null) return { ok: true, state: { ...state, offers }, deck };
  const inventory = [...without(state.inventory, found.replaced), found.card];
  return { ok: true, state: { ...state, inventory, offers }, deck: next };
}

/** The player keeps a released quest card in the deck. */
export function keepQuestCard(state: CampaignState, offer: number): CampaignState {
  return { ...state, offers: state.offers.filter((_, i) => i !== offer) };
}
