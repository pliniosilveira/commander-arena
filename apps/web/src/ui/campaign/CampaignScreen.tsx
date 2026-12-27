/**
 * The story campaigns (issue 1175): the list, a new campaign, the plan, the story, its battles and its journal. Campaigns are saved
 * on the player's account, so the screen needs a signed-in player (on the site where accounts work) and the player's Anthropic
 * key (the Claude opponent's settings); without either it says what is missing and where to fix it.
 *
 * A battle leaves this screen for an ordinary game (`startBattle`); the game-over screen comes back here with the result
 * (`finishBattle`), which is saved and told as the next scene.
 */
import type { PrintingArtMap, ScryfallClient } from '@commander-arena/cards';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createBuilderApi } from '../../builder/claude';
import { type CampaignApi, type CampaignSummary, createCampaignApi } from '../../campaign/api';
import { type CardCheck, createCardCheck } from '../../campaign/cards';
import { createDmApi } from '../../campaign/claude';
import type { DmApi } from '../../campaign/dm';
import { createEnemyDecks } from '../../campaign/enemy';
import { dollars, estimateScenesUsd } from '../../campaign/estimate';
import type { CampaignState } from '../../campaign/schema';
import {
  CampaignSession,
  type EnemyDecks,
  type NumberedScene,
  readScenes,
  type StepResult,
} from '../../campaign/session';
import { awaitsBossChoice, questsToPlace } from '../../campaign/world';
import { gameCostEstimate } from '../../game/claude/session';
import { readKey, readMode } from '../../game/claude/settings';
import type { DeckStoreApi } from '../../import/types';
import { startBattleOptions } from '../../precons/start';
import type { BattleOver } from '../../store';
import { useAccount } from '../account-context';
import { DeckScreen } from '../import/DeckScreen';
import { useOptionalImportEnv } from '../import/import-context';
import { usePrecons } from '../precons-context';
import { randomSeed } from '../screens/menu-model';
import { useActions } from '../store-context';
import { useDeckChoices } from '../use-deck-choices';
import { CampaignList } from './CampaignList';
import { NewCampaign, type NewCampaignInput } from './NewCampaign';
import { CardClientContext } from './Paragraphs';
import { PlanView } from './PlanView';
import { JournalView, StoryView } from './StoryView';
import '../screens/screens.css';
import '../import/import.css';
import './campaign.css';

const NO_SUBSCRIBE = () => () => undefined;

/**
 * The picture links kept with the player's decks and the precons, by printing. The campaign's copy of a deck is only its list, so
 * these are what lets the deck screen draw its printings without asking Scryfall for each.
 */
async function keptArt(
  precons: readonly { readonly printingArt?: PrintingArtMap }[],
  decks: DeckStoreApi | undefined,
): Promise<PrintingArtMap> {
  try {
    const saved = decks === undefined ? [] : [await decks.overrides(), await decks.list()].flat();
    return Object.assign({}, ...[...precons, ...saved].map((deck) => deck.printingArt));
  } catch {
    // No device storage: the deck screen looks the pictures up.
    return Object.assign({}, ...precons.map((deck) => deck.printingArt));
  }
}

/** A battle waits for every quest card to be in the deck. */
function questBlock(state: CampaignState): string | null {
  const waiting = questsToPlace(state);
  if (waiting.length === 0) return null;
  return `Put ${waiting.map((q) => q.card).join(' and ')} in your deck first: a quest card goes with you into every battle.`;
}

export interface CampaignDeps {
  readonly dm: DmApi;
  readonly campaigns: CampaignApi;
  /** Builds a battle's enemy deck; absent where the card search is not available. */
  readonly enemyDecks?: EnemyDecks;
  /** Checks the cards the DM gives; absent where the card lookup is not available. */
  readonly cardCheck?: CardCheck;
  /** Looks cards up for their pictures in the deck panel. */
  readonly client?: ScryfallClient;
}

/** Signed in, and a key saved: the campaigns themselves. Otherwise what is missing. */
export function CampaignScreen({ deps }: { deps?: CampaignDeps }) {
  const actions = useActions();
  const account = useAccount();
  const status = useSyncExternalStore(
    account?.subscribe ?? NO_SUBSCRIBE,
    () => account?.view().status ?? null,
    () => account?.view().status ?? null,
  );
  const env = useOptionalImportEnv();
  const [key] = useState(() => readKey());
  const ready = deps !== undefined || (status?.user != null && key !== null);
  const live = useMemo<CampaignDeps>(() => {
    if (deps !== undefined) return deps;
    const apiKey = key ?? '';
    const { search, client, support } = env ?? {};
    return {
      dm: createDmApi({ apiKey, mode: readMode() }),
      campaigns: createCampaignApi((url, init) => fetch(url, init)),
      ...(client === undefined || support === undefined
        ? {}
        : { client, cardCheck: createCardCheck({ client, support }) }),
      ...(search === undefined || client === undefined || support === undefined
        ? {}
        : {
            enemyDecks: createEnemyDecks({
              api: createBuilderApi({ apiKey, mode: readMode() }),
              builder: {
                search,
                client,
                support,
                yieldNow: () => new Promise((resolve) => setTimeout(resolve, 0)),
              },
            }),
          }),
    };
  }, [deps, key, env]);
  /** The campaign's deck, open on the deck screen (read-only: it changes only by swaps); the campaign waits behind it. */
  const [viewing, setViewing] = useState<{
    name: string;
    text: string;
    printingArt: PrintingArtMap;
  } | null>(null);
  const precons = usePrecons();
  const service = env?.service;
  return (
    <>
      {viewing !== null && service !== undefined && (
        <DeckScreen
          {...viewing}
          service={service}
          backLabel="Back to the campaign"
          onBack={() => setViewing(null)}
        />
      )}
      <main className="cmp-screen" hidden={viewing !== null}>
        <header className="cmp-head">
          <button type="button" className="scr-btn" onClick={() => actions.backToMenu()}>
            ← Menu
          </button>
          <h1>Story campaigns</h1>
        </header>
        {ready ? (
          <Campaigns
            deps={live}
            {...(service === undefined
              ? {}
              : {
                  onViewDeck: (name: string, text: string) =>
                    void keptArt(precons.list, env?.decks).then((printingArt) =>
                      setViewing({ name, text, printingArt }),
                    ),
                })}
          />
        ) : (
          <div className="cmp-needs">
            <p>
              Claude tells the story as your Dungeon Master, and the battles are real games. Your
              campaigns are saved on your account.
            </p>
            {status?.user == null && (
              <p role="note">
                {status?.available ? (
                  <>
                    Sign in to play a campaign.{' '}
                    <button
                      type="button"
                      className="scr-btn"
                      onClick={() => actions.openSettings()}
                    >
                      Open Settings
                    </button>
                  </>
                ) : (
                  'Campaigns need an account, and sign-in is not available on this site.'
                )}
              </p>
            )}
            {key === null && (
              <p role="note">
                Campaigns use your own Anthropic API key, and you see what they cost as you play.{' '}
                <button type="button" className="scr-btn" onClick={() => actions.openClaude()}>
                  Add your API key
                </button>
              </p>
            )}
          </div>
        )}
      </main>
    </>
  );
}

type View = 'list' | 'new' | 'story' | 'journal';

function Campaigns({
  deps,
  onViewDeck,
}: {
  deps: CampaignDeps;
  onViewDeck?: (name: string, text: string) => void;
}) {
  const actions = useActions();
  const precons = usePrecons();
  const { choices } = useDeckChoices();
  const mode = useMemo(() => readMode(), []);
  const [view, setView] = useState<View>('list');
  const [list, setList] = useState<readonly CampaignSummary[] | null>(null);
  const [session, setSession] = useState<CampaignSession | null>(null);
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [reload, setReload] = useState(false);
  const [retry, setRetry] = useState<(() => Promise<StepResult>) | null>(null);
  const [streaming, setStreaming] = useState<string | null>(null);
  /** The deck builder's progress while an enemy deck is built. */
  const [progress, setProgress] = useState<readonly string[]>([]);
  const [journal, setJournal] = useState<readonly NumberedScene[] | null>(null);

  useEffect(() => {
    if (view !== 'list' || list !== null) return;
    let current = true;
    void deps.campaigns.list().then(
      (campaigns) => {
        if (current) setList(campaigns);
      },
      (error: unknown) => {
        if (current) setProblem(`Your campaigns could not be loaded: ${messageOf(error)}`);
      },
    );
    return () => {
      current = false;
    };
  }, [deps, view, list]);

  /** Runs one step; a failed step keeps its problem and can be tried again. */
  const run = async (step: () => Promise<StepResult>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    setReload(false);
    try {
      const result = await step();
      if (!result.ok) {
        setProblem(result.problem);
        setReload(result.reload === true);
        setRetry(() => step);
      } else {
        setRetry(null);
      }
      return result.ok;
    } catch (error) {
      setProblem(messageOf(error));
      setRetry(() => step);
      return false;
    } finally {
      setBusy(false);
      setStreaming(null);
      setTick((n) => n + 1);
    }
  };

  const play = (s: CampaignSession, input: string | null) =>
    run(() => {
      setStreaming('');
      return s.play(input, (text) => setStreaming(text));
    });

  const aftermath = (s: CampaignSession) =>
    run(() => {
      setStreaming('');
      return s.tellAftermath((text) => setStreaming(text));
    });

  /** Back from a battle: its result is saved, then the story goes on from it, unless a boss beat the player. */
  const returnFromBattle = async (over: BattleOver) => {
    setBusy(true);
    setProblem(null);
    let s: CampaignSession;
    try {
      s = await CampaignSession.open(deps, over.campaignId);
    } catch (error) {
      setProblem(`The campaign of this battle could not be opened: ${messageOf(error)}`);
      setBusy(false);
      return;
    }
    setSession(s);
    setView('story');
    setBusy(false);
    const saved = await run(() => s.recordResult(over.result, over.costUsd));
    if (saved && !awaitsBossChoice(s.state.pending)) await aftermath(s);
  };

  // Once, on arrival: a battle that just ended (React's double effects in development find nothing the second time).
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on arrival, whatever changes later
  useEffect(() => {
    const over = actions.takeBattleOver();
    if (over !== null) void returnFromBattle(over);
  }, []);

  /** Leaves for the battle's game: the campaign's copy of the player's deck against the enemy deck built for it. */
  const fight = async (s: CampaignSession, claude: boolean) => {
    const pending = s.state.pending;
    if (pending === null || pending.deck === null || questsToPlace(s.state).length > 0) return;
    setBusy(true);
    setProblem(null);
    try {
      const result = await startBattleOptions(precons, {
        seed: randomSeed(),
        human: { name: s.commander, text: s.deck },
        enemy: pending.deck,
        ai: claude ? 'claude' : 'normal',
      });
      if (!result.ok) {
        setProblem(`The battle cannot start. ${result.reason}`);
        setBusy(false);
        return;
      }
      const marked = await s.startBattle(claude);
      if (!marked.ok) {
        setProblem(`The battle cannot start. ${marked.problem}`);
        setBusy(false);
        return;
      }
      await actions.startBattle(
        { ...result.options, intro: true },
        { campaignId: s.id, title: pending.spec.title, boss: pending.spec.boss },
      );
    } catch (error) {
      setProblem(`The battle cannot start: ${messageOf(error)}`);
      setBusy(false);
    }
  };

  const open = async (id: string) => {
    setBusy(true);
    setProblem(null);
    let s: CampaignSession;
    try {
      s = await CampaignSession.open(deps, id);
      setSession(s);
      setView('story');
    } catch (error) {
      setProblem(`This campaign could not be opened: ${messageOf(error)}`);
      return;
    } finally {
      setBusy(false);
    }
    // A battle left without a result (the page was reloaded during its game) counts as lost, and the story goes on from it.
    if (s.state.pending?.fighting == null) return;
    const settled = await run(async () => (await s.settleUnfinished()) ?? { ok: true });
    if (settled && !awaitsBossChoice(s.state.pending)) await aftermath(s);
  };

  const start = async (input: NewCampaignInput) => {
    setBusy(true);
    setProblem(null);
    try {
      // Only a valid deck of supported cards can play the battles.
      const prepared = await precons.prepare(input.deckId);
      if (!prepared.ok) {
        setProblem(`This deck cannot be used: ${prepared.reason}`);
        return;
      }
      const deck = prepared.replay.decklist;
      if (deck === undefined) {
        setProblem('This deck has no decklist to copy into the campaign.');
        return;
      }
      const created = await CampaignSession.create(deps, {
        deck,
        length: input.length,
        frequency: input.frequency,
        request: input.request,
      });
      if (created === null) {
        setProblem('You already have 3 campaigns. Delete one to start another.');
        return;
      }
      setSession(created);
      setList(null);
      setView('story');
      setBusy(false);
      await run(() => created.proposePlan(null));
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    try {
      await deps.campaigns.remove(id);
      setList((current) => current?.filter((c) => c.id !== id) ?? null);
    } catch (error) {
      setProblem(`The campaign could not be deleted: ${messageOf(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const readJournal = async (s: CampaignSession) => {
    setView('journal');
    setJournal(null);
    const all: NumberedScene[] = [];
    let before = s.sceneCount + 1;
    try {
      while (before > 1) {
        const page = await readScenes(await deps.campaigns.scenes(s.id, before));
        if (page.length === 0) break;
        all.unshift(...page);
        before = page[0]?.seq ?? 1;
      }
      setJournal(all);
    } catch (error) {
      setProblem(`The journal could not be loaded: ${messageOf(error)}`);
      setJournal(all);
    }
  };

  const backToList = () => {
    setSession(null);
    setProblem(null);
    setRetry(null);
    setList(null);
    setView('list');
  };

  if (view === 'new') {
    return (
      <NewCampaign
        decks={choices}
        busy={busy}
        problem={problem}
        onStart={(input) => void start(input)}
        onCancel={() => setView('list')}
      />
    );
  }

  if ((view === 'story' || view === 'journal') && session !== null) {
    const state = session.state;
    return (
      <CardClientContext.Provider value={deps.client}>
        <div className="cmp-open">
          <div className="cmp-open-head">
            <button type="button" className="scr-btn" disabled={busy} onClick={backToList}>
              ← Your campaigns
            </button>
            <h2>{session.title}</h2>
            <span className="cmp-help">
              {state.chapter > 1 ? `Chapter ${state.chapter} · ` : ''}cost so far{' '}
              {dollars(session.costCents / 100)}
            </span>
          </div>
          {reload && (
            <div className="cmp-problem" role="alert">
              <p>{problem}</p>
              <button type="button" className="scr-btn" onClick={() => void open(session.id)}>
                Reload the campaign
              </button>
            </div>
          )}
          {view === 'journal' ? (
            <JournalView
              scenes={journal ?? []}
              loading={journal === null}
              onBack={() => setView('story')}
            />
          ) : state.phase === 'planning' ? (
            <>
              <PlanView
                state={state}
                estimate={(scenes) => estimateScenesUsd(scenes, mode)}
                busy={busy}
                onAsk={(message) => void run(() => session.proposePlan(message))}
                onAccept={() =>
                  void run(() => session.acceptPlan()).then((ok) => {
                    if (ok) void play(session, null);
                  })
                }
              />
              {problem !== null && !reload && (
                <div className="cmp-problem" role="alert">
                  <p>{problem}</p>
                  {retry !== null && (
                    <button type="button" className="scr-btn" onClick={() => void run(retry)}>
                      Try again
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <StoryView
              state={state}
              scenes={session.recentScenes}
              streaming={streaming}
              busy={busy}
              problem={reload ? null : problem}
              onPlay={(input) => void play(session, input)}
              onRetry={() => {
                if (retry !== null) void run(retry);
              }}
              onNewChapter={(request) =>
                void run(() => session.startChapter(request)).then((ok) => {
                  if (ok) void run(() => session.proposePlan(null));
                })
              }
              onJournal={() => void readJournal(session)}
              {...(onViewDeck === undefined
                ? {}
                : { onViewDeck: () => onViewDeck(session.commander, session.deck) })}
              battle={{
                canPrepare: deps.enemyDecks !== undefined,
                claudeBoss: true,
                claudeGameUsd: gameCostEstimate(readMode()),
                onPrepare: () => {
                  setProgress([]);
                  void run(() =>
                    session.prepareBattle((line) => setProgress((lines) => [...lines, line])),
                  );
                },
                progress,
                ...(deps.client === undefined ? {} : { client: deps.client }),
                onFight: (claude) => void fight(session, claude),
                onAftermath: () => void aftermath(session),
                blocked: questBlock(state),
              }}
              deck={{
                deck: session.deck,
                editable: state.phase !== 'finished',
                actions: {
                  onSwap: (card, cut) => void run(() => session.swapIn(card, cut)),
                  onPutBack: (offer) => void run(() => session.putBack(offer)),
                  onKeep: (offer) => void run(() => session.keepQuestCard(offer)),
                },
                ...(deps.client === undefined ? {} : { client: deps.client }),
              }}
            />
          )}
        </div>
      </CardClientContext.Provider>
    );
  }

  return (
    <>
      {problem !== null && (
        <p className="scr-error" role="alert">
          {problem}
        </p>
      )}
      {list === null && problem === null ? (
        <p className="cmp-help">Loading your campaigns…</p>
      ) : (
        <CampaignList
          campaigns={list ?? []}
          busy={busy}
          onOpen={(id) => void open(id)}
          onNew={() => {
            setProblem(null);
            setView('new');
          }}
          onDelete={(id) => void remove(id)}
        />
      )}
    </>
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
