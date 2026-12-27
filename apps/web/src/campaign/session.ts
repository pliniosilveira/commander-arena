/**
 * One open campaign (issue 1175): its saved row, its state and its last scenes, and every step of the story with its save.
 *
 * A step calls the DM, checks and applies the reply, and saves once: the row and, for a scene, the new scene in one request
 * (`worker/campaigns/store.ts`). A step that fails (an API error, a reply that fails its check) changes nothing and can be
 * retried. A save refused because another tab or device saved first changes nothing here either: the player reloads.
 *
 * The DM reads the summary and every scene after it in full. When 10 scenes are past the summary, the oldest beyond the last 5
 * are folded into it by the cheaper model, before the next scene: a fold every 5 scenes, not every scene.
 *
 * A scene that starts a battle stops the story until the battle is played: its enemy deck is built once and saved
 * (`prepareBattle`), each game's result is saved (`recordResult`), and the DM tells the aftermath from that result
 * (`tellAftermath`). A boss beaten the player can fight again before that; an ordinary battle cannot.
 */
import { callCostUsd } from '../game/claude/prices';
import type { CampaignApi, CampaignRecord, SceneRecord as StoredScene } from './api';
import type { CardCheck, CardVerdict } from './cards';
import { pack, unpack } from './codec';
import { commanderNamesOf, mainCardsOf } from './deck';
import { type CallCost, type DmApi, foldSummary, playScene, proposePlan } from './dm';
import { battleReport } from './prompt';
import {
  type BattleResult,
  type BattleSpec,
  type CampaignLength,
  type CampaignState,
  type CodexEntry,
  campaignStateSchema,
  type Frequency,
  newCampaignState,
  SCENE_CAP,
  type SceneRecord,
  sceneRecordSchema,
} from './schema';
import {
  acceptPlan,
  applyCards,
  applyScene,
  awaitsBossChoice,
  type DeckChange,
  keepQuestCard,
  newChapter,
  putBack,
  questsToPlace,
  sceneRecordOf,
  scenesLeft,
  swapIn,
  unfinishedResult,
  withBattleResult,
  withBattleStarted,
  withEnemyDeck,
  withMentions,
  withPlayerTalk,
  withProposal,
  withSummary,
} from './world';

/** Scenes a fold leaves out of the summary: the DM reads at least these in full. */
export const RECENT_SCENES = 5;
/** Unfolded scenes, the last 5 included, that start a fold. */
export const FOLD_AT = 10;
/** The most scenes one fold reads. */
const FOLD_MAX = 20;

/** A scene with its number in the campaign. */
export interface NumberedScene {
  readonly seq: number;
  readonly scene: SceneRecord;
}

export type StepResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly problem: string; readonly reload?: boolean };

export interface NewCampaign {
  /** The decklist, copied into the campaign; the DM is told its commander (`commanderOf`). */
  readonly deck: string;
  readonly length: CampaignLength;
  readonly frequency: Frequency;
  readonly request: string;
}

/** An enemy deck built for a battle (`enemy.ts`), or why there is none; either way what building it cost. */
export type EnemyDeckResult =
  | { readonly ok: true; readonly name: string; readonly text: string; readonly costUsd: number }
  | { readonly ok: false; readonly problem: string; readonly costUsd: number };

/** Builds a battle's enemy deck from its spec, saying what it is doing in plain words as it goes. */
export type EnemyDecks = (
  spec: BattleSpec,
  onProgress?: (line: string) => void,
) => Promise<EnemyDeckResult>;

export interface SessionDeps {
  readonly dm: DmApi;
  readonly campaigns: CampaignApi;
  /** Builds a battle's enemy deck. Absent, battles cannot be prepared (the plan and the story still work). */
  readonly enemyDecks?: EnemyDecks;
  /** Checks the cards the DM gives (`cards.ts`). Absent, every card is refused and the DM is told why. */
  readonly cardCheck?: CardCheck;
}

const RESULT_WORDS = { win: 'Won', lose: 'Lost', draw: 'Drew' };

async function readState(packed: string): Promise<CampaignState> {
  const checked = campaignStateSchema.safeParse(await unpack(packed));
  if (!checked.success)
    throw new Error('this campaign was saved in a shape this version cannot read');
  return checked.data;
}

async function readScene(stored: StoredScene): Promise<NumberedScene> {
  const checked = sceneRecordSchema.safeParse(await unpack(stored.text));
  if (!checked.success) throw new Error(`scene ${stored.seq} cannot be read`);
  return { seq: stored.seq, scene: checked.data };
}

/**
 * The commanders named in a decklist's commander section (two for partners, joined with "and"), or the deck's first card: what
 * the DM is told.
 */
export function commanderOf(deck: string): string {
  const names = commanderNamesOf(deck);
  if (names.length > 0) return names.join(' and ');
  return mainCardsOf(deck)[0]?.name ?? 'unknown';
}

export class CampaignSession {
  private row: CampaignRecord;
  private stateNow: CampaignState;
  private scenes: NumberedScene[];
  /** The running cost in dollars; the row keeps it in whole cents. */
  private costUsd: number;

  private constructor(
    private readonly deps: SessionDeps,
    row: CampaignRecord,
    state: CampaignState,
    scenes: NumberedScene[],
  ) {
    this.row = row;
    this.stateNow = state;
    this.scenes = scenes;
    this.costUsd = row.costCents / 100;
  }

  /** A new campaign, saved, waiting for its plan. Null when the player already has the most campaigns. */
  static async create(deps: SessionDeps, input: NewCampaign): Promise<CampaignSession | null> {
    const state = newCampaignState(input.length, input.request, input.frequency);
    const summary = await deps.campaigns.create({
      title: 'New campaign',
      deck: input.deck,
      state: await pack(state),
      costCents: 0,
    });
    if (summary === null) return null;
    return new CampaignSession(deps, { ...summary, deck: input.deck, state: '' }, state, []);
  }

  static async open(deps: SessionDeps, id: string): Promise<CampaignSession> {
    const { campaign, scenes } = await deps.campaigns.open(id);
    const state = await readState(campaign.state);
    const session = new CampaignSession(
      deps,
      campaign,
      state,
      await Promise.all(scenes.map(readScene)),
    );
    // The Worker sends the last 5 scenes; the DM also reads those between the summary and them.
    const first = session.scenes[0]?.seq ?? campaign.sceneCount + 1;
    const from = Math.max(
      state.foldedThrough + 1,
      campaign.sceneCount - FOLD_MAX - RECENT_SCENES + 1,
    );
    if (from < first) {
      session.scenes = [...(await session.scenesBetween(from, first - 1)), ...session.scenes];
    }
    await session.readJournal();
    return session;
  }

  /**
   * Counts the chapter's battles and collects the codex from the journal, for a campaign saved before the state held them; saved
   * with the next step. If the journal cannot be read now, the DM is told no count, the codex shows no cards, and the next
   * opening tries again.
   */
  private async readJournal(): Promise<void> {
    const { battleScenes, codex, chapterStart } = this.stateNow;
    if (battleScenes !== null && codex !== null) return;
    // The codex holds every chapter's cards; the battle count is this chapter's only.
    const from = codex === null ? 0 : chapterStart;
    const found: number[] = [];
    const scenes: NumberedScene[] = [];
    try {
      let before = this.row.sceneCount + 1;
      while (before > from + 1) {
        const page = await readScenes(await this.deps.campaigns.scenes(this.row.id, before));
        const first = page[0];
        if (first === undefined) break;
        const inChapter = page.filter((s) => s.seq > chapterStart && s.scene.battle !== null);
        found.unshift(...inChapter.map((s) => s.seq));
        scenes.unshift(...page);
        before = first.seq;
      }
    } catch {
      return;
    }
    this.stateNow = {
      ...this.stateNow,
      battleScenes: battleScenes ?? found,
      codex:
        codex ??
        scenes.reduce<CodexEntry[]>((all, s) => withMentions(all, s.scene.mentions, s.seq), []),
    };
  }

  get id(): string {
    return this.row.id;
  }
  get title(): string {
    return this.row.title;
  }
  get deck(): string {
    return this.row.deck;
  }
  get state(): CampaignState {
    return this.stateNow;
  }
  get sceneCount(): number {
    return this.row.sceneCount;
  }
  /** The scenes this page holds, oldest first: at least the last 5. */
  get recentScenes(): readonly NumberedScene[] {
    return this.scenes;
  }
  get costCents(): number {
    return Math.round(this.costUsd * 100);
  }
  get commander(): string {
    return commanderOf(this.row.deck);
  }

  private charge(cost: CallCost | null): void {
    if (cost !== null) this.costUsd += callCostUsd(cost.model, cost.usage);
  }

  /** Saves `state` (and a new scene, and a changed deck) from the version this page has; on success the page holds them. */
  private async save(
    state: CampaignState,
    scene?: SceneRecord,
    deck?: string,
  ): Promise<StepResult> {
    const title = state.plan?.title ?? this.row.title;
    const status = state.phase === 'finished' ? 'finished' : 'active';
    const packedState = await pack(state);
    const nextDeck = deck ?? this.row.deck;
    const saved = await this.deps.campaigns.save(this.row.id, {
      title,
      deck: nextDeck,
      state: packedState,
      costCents: this.costCents,
      baseVersion: this.row.version,
      status,
      ...(scene === undefined ? {} : { scene: await pack(scene) }),
    });
    if (saved.kind === 'conflict') {
      return {
        ok: false,
        problem:
          'This campaign was changed in another tab or on another device. Reload it to go on.',
        reload: true,
      };
    }
    if (saved.kind === 'scene cap') {
      return {
        ok: false,
        problem: `This campaign reached ${SCENE_CAP} scenes, the most it can hold.`,
      };
    }
    this.row = {
      ...this.row,
      title,
      status,
      deck: nextDeck,
      version: saved.version,
      sceneCount: saved.sceneCount,
      costCents: this.costCents,
      state: packedState,
    };
    this.stateNow = state;
    if (scene !== undefined) {
      this.scenes = [...this.scenes, { seq: saved.sceneCount, scene }];
      this.scenes = this.scenes.slice(Math.max(0, this.scenes.length - FOLD_MAX - RECENT_SCENES));
    }
    return { ok: true };
  }

  /** Asks the DM for a plan; `message` is the player's words about the one on the table. */
  async proposePlan(message: string | null): Promise<StepResult> {
    if (this.stateNow.phase !== 'planning')
      return { ok: false, problem: 'The plan is already agreed.' };
    const asked = message === null ? this.stateNow : withPlayerTalk(this.stateNow, message);
    const result = await proposePlan(this.deps.dm, asked, this.commander);
    this.charge(result.cost);
    if (!result.ok) return { ok: false, problem: result.problem };
    return this.save(withProposal(asked, result.value));
  }

  /** The player accepts the plan on the table; the story starts with the next scene. */
  async acceptPlan(): Promise<StepResult> {
    if (this.stateNow.phase !== 'planning' || this.stateNow.plan === null) {
      return { ok: false, problem: 'There is no plan to accept yet.' };
    }
    return this.save(acceptPlan(this.stateNow, this.row.sceneCount));
  }

  /** The scenes `from` to `to`, from this page or the journal. */
  private async scenesBetween(from: number, to: number): Promise<NumberedScene[]> {
    const have = this.scenes.filter((s) => s.seq >= from && s.seq <= to);
    if (have.length === to - from + 1) return have;
    const stored = await this.deps.campaigns.scenes(this.row.id, to + 1);
    const read = await Promise.all(stored.filter((s) => s.seq >= from).map(readScene));
    return read.filter((s) => s.seq <= to);
  }

  /** Folds the oldest unfolded scenes into the summary when enough have piled up. A failed fold is tried again next scene. */
  private async foldIfDue(): Promise<void> {
    const state = this.stateNow;
    const last = this.row.sceneCount - RECENT_SCENES;
    if (this.row.sceneCount - state.foldedThrough < FOLD_AT || last <= state.foldedThrough) return;
    const to = Math.min(last, state.foldedThrough + FOLD_MAX);
    const scenes = await this.scenesBetween(state.foldedThrough + 1, to);
    if (scenes.length === 0) return;
    const result = await foldSummary(this.deps.dm, state.summary, scenes);
    this.charge(result.cost);
    // Kept on this page and saved with the next scene.
    if (result.ok) this.stateNow = withSummary(state, result.value, to);
  }

  /**
   * The next scene: the player's action (or a suggested choice), or null for a chapter's opening scene. `onNarration` gets the
   * narration as it arrives.
   */
  async play(input: string | null, onNarration?: (text: string) => void): Promise<StepResult> {
    if (this.stateNow.phase !== 'playing')
      return { ok: false, problem: 'The story is not running.' };
    if (this.stateNow.pending !== null) {
      return { ok: false, problem: 'A battle is waiting: play it before the story goes on.' };
    }
    return this.nextScene(input, input, undefined, onNarration);
  }

  /**
   * One scene and its save. `input` is what the DM reads as the player's words; `journal` what the journal shows for it;
   * `report` a battle's report, which also ends the waiting battle.
   */
  private async nextScene(
    input: string | null,
    journal: string | null,
    report: string | undefined,
    onNarration?: (text: string) => void,
  ): Promise<StepResult> {
    if (this.row.sceneCount >= SCENE_CAP) {
      return {
        ok: false,
        problem: `This campaign reached ${SCENE_CAP} scenes, the most it can hold.`,
      };
    }
    await this.foldIfDue();
    const state = report === undefined ? this.stateNow : { ...this.stateNow, pending: null };
    // Every scene not yet in the summary, so none falls between the two: 5 to 9 between folds.
    const recent = this.scenes.filter((s) => s.seq > state.foldedThrough);
    const result = await playScene(
      this.deps.dm,
      {
        state,
        recent,
        scenesLeft: scenesLeft(state, this.row.sceneCount),
        seq: this.row.sceneCount + 1,
        input,
        commander: this.commander,
        ...(report === undefined ? {} : { report }),
      },
      onNarration,
    );
    this.charge(result.cost);
    if (!result.ok) return { ok: false, problem: result.problem };
    const seq = this.row.sceneCount + 1;
    const reply = result.value;
    const verdicts = await this.checkCards(
      reply.cards.map((c) => c.name),
      state,
    );
    const given = applyCards(applyScene(state, reply, seq), reply, verdicts);
    let next = given.state;
    // No scene can follow the last one the campaign holds.
    if (seq >= SCENE_CAP && next.pending === null) next = { ...next, phase: 'finished' };
    const record = sceneRecordOf(reply, journal);
    return this.save(next, given.record.length === 0 ? record : { ...record, cards: given.record });
  }

  /** The check of the cards a scene gives; a check that cannot run refuses them all, with the reason. */
  private async checkCards(names: readonly string[], state: CampaignState): Promise<CardVerdict[]> {
    if (names.length === 0) return [];
    const refuseAll = (reason: string) =>
      names.map((name) => ({ ok: false as const, name, reason }));
    if (this.deps.cardCheck === undefined) return refuseAll('cards cannot be checked on this page');
    try {
      return await this.deps.cardCheck(names, {
        deck: this.row.deck,
        inventory: state.inventory,
        quests: state.quests.map((q) => q.card),
      });
    } catch {
      return refuseAll('it could not be checked right now');
    }
  }

  private async changeDeck(change: DeckChange): Promise<StepResult> {
    if (!change.ok) return { ok: false, problem: change.problem };
    return this.save(change.state, undefined, change.deck);
  }

  /** `card`, from the inventory or a quest card to place, goes into the deck in place of `cut`, which goes to the inventory. */
  swapIn(card: string, cut: string): Promise<StepResult> {
    return this.changeDeck(swapIn(this.stateNow, this.row.deck, card, cut));
  }

  /** A released quest card leaves the deck, and the card it replaced comes back. */
  putBack(offer: number): Promise<StepResult> {
    return this.changeDeck(putBack(this.stateNow, this.row.deck, offer));
  }

  /** The player keeps a released quest card in the deck. */
  keepQuestCard(offer: number): Promise<StepResult> {
    return this.save(keepQuestCard(this.stateNow, offer));
  }

  /** Builds and saves the waiting battle's enemy deck, once: a boss fought again meets the same deck. */
  async prepareBattle(onProgress?: (line: string) => void): Promise<StepResult> {
    const pending = this.stateNow.pending;
    if (pending === null) return { ok: false, problem: 'No battle is waiting.' };
    if (pending.deck !== null) return { ok: true };
    if (this.deps.enemyDecks === undefined) {
      return { ok: false, problem: 'Enemy decks cannot be built on this page.' };
    }
    const built = await this.deps.enemyDecks(pending.spec, onProgress);
    this.costUsd += built.costUsd;
    if (!built.ok) return { ok: false, problem: built.problem };
    return this.save(withEnemyDeck(this.stateNow, built));
  }

  /**
   * Marks the waiting battle as being fought, before its game starts: a game that never reports back (the page was reloaded or
   * closed) then counts as a loss when the campaign is opened again (`settleUnfinished`).
   */
  async startBattle(claude: boolean): Promise<StepResult> {
    const pending = this.stateNow.pending;
    if (pending === null || pending.deck === null) {
      return { ok: false, problem: 'The battle is not ready yet.' };
    }
    if (pending.result !== null && !awaitsBossChoice(pending)) {
      return { ok: false, problem: 'This battle was already fought.' };
    }
    const waiting = questsToPlace(this.stateNow);
    if (waiting.length > 0) {
      return {
        ok: false,
        problem: `Put ${waiting.map((q) => q.card).join(' and ')} in your deck first.`,
      };
    }
    return this.save(withBattleStarted(this.stateNow, claude));
  }

  /** A battle whose game started and never reported back is saved as lost; null when there was none. */
  async settleUnfinished(): Promise<StepResult | null> {
    const pending = this.stateNow.pending;
    const result = pending === null ? null : unfinishedResult(pending);
    if (result === null) return null;
    return this.save(withBattleResult(this.stateNow, result));
  }

  /** Saves a game of the waiting battle: its result and what Claude cost while playing the enemy. */
  async recordResult(result: BattleResult, costUsd = 0): Promise<StepResult> {
    const pending = this.stateNow.pending;
    if (pending === null || pending.deck === null) {
      return { ok: false, problem: 'No battle was being played.' };
    }
    // An ordinary battle is fought once: its first result stands.
    if (pending.result !== null && !awaitsBossChoice(pending)) return { ok: true };
    this.costUsd += costUsd;
    return this.save(withBattleResult(this.stateNow, result));
  }

  /** The scene after the battle, told from its result; the story goes on from there. */
  async tellAftermath(onNarration?: (text: string) => void): Promise<StepResult> {
    const pending = this.stateNow.pending;
    if (pending === null || pending.result === null) {
      return { ok: false, problem: 'The battle has not been played yet.' };
    }
    const { outcome, turn } = pending.result;
    const when = turn === null ? ', the game unfinished' : ` on turn ${turn}`;
    const journal = `${RESULT_WORDS[outcome]} "${pending.spec.title}"${when}`;
    return this.nextScene(null, journal, battleReport(pending), onNarration);
  }

  /** A finished campaign opens again for a new chapter, planned from `request` and the story so far. */
  async startChapter(request: string): Promise<StepResult> {
    if (this.stateNow.phase !== 'finished') {
      return { ok: false, problem: 'Only a finished campaign can start a new chapter.' };
    }
    if (SCENE_CAP - this.row.sceneCount < 10) {
      return {
        ok: false,
        problem: `This campaign is too close to ${SCENE_CAP} scenes for a new chapter.`,
      };
    }
    return this.save(newChapter(this.stateNow, request));
  }
}

/** Stored scenes, unpacked and checked: for the journal screen. */
export async function readScenes(stored: readonly StoredScene[]): Promise<NumberedScene[]> {
  return Promise.all(stored.map(readScene));
}
